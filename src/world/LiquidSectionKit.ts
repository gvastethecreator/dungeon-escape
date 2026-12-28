import { torchTint } from "../systems/LivingLight";
import { reflectionFunctions, waterReflection } from "./WaterReflection";
import { WALL } from "../dungeon/generateDungeon";
import { floorProjection } from "./ResidentShell";
import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import type { BiomeId } from "../systems/BiomeIdentity";
import { createLiquidBed } from "./LiquidBed";
import { createLavaMaps } from "./AncientLava";
import { gridToWorld, worldToGridInto } from "../dungeon/gridCollision";
import type { DungeonData, GridCell, LiquidMasks } from "../dungeon/types";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

export const LIQUID_SHADER_FACTORY_ID = "liquid-surface";

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerLiquidShaderFactory(registry = getShaderProgramModeRegistry()): void {
  registry.register({
    id: LIQUID_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerLiquidShaderFactory();
onShaderProgramModeRegistryChange(registerLiquidShaderFactory);

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export interface LiquidSection {
  cells: GridCell[];
}

export type LiquidKind = "pool" | "lake";

/**
 * Floor boxes are centered at y=-0.05 with height 0.1, so the walkable top is y=0.
 * Liquid quads sit a hair above that plane to avoid z-fight while reading coplanar.
 */
export const LIQUID_SURFACE_Y = 0.016;
export interface LiquidSurface {
  cooling?: boolean;
  containsStep?: (point: THREE.Vector3Like) => boolean;
  kind: LiquidKind;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
}

export interface LiquidSectionKit {
  masks: LiquidMasks;
  root: THREE.Group;
  surfaces: LiquidSurface[];
  stats: {
    sections: number;
    cells: number;
    boundaryEdges: number;
  };
  textureSink?: SceneTextureSink;
  disposed?: boolean;
}

function inBounds(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function collectLiquidSections(
  mask: Uint8Array,
  width: number,
  height: number,
): LiquidSection[] {
  const visited = new Uint8Array(mask.length);
  const sections: LiquidSection[] = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;
    const queue = [start];
    const cells: GridCell[] = [];
    visited[start] = 1;
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head]!;
      const x = current % width;
      const y = Math.floor(current / width);
      cells.push({ x, y });
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const next = ny * width + nx;
        if (!mask[next] || visited[next]) continue;
        visited[next] = 1;
        queue.push(next);
      }
    }
    sections.push({ cells });
  }
  return sections.sort((left, right) => right.cells.length - left.cells.length);
}

export function countLiquidBoundaryEdges(
  section: LiquidSection,
  mask: Uint8Array,
  width: number,
  height: number,
): number {
  let edges = 0;
  for (const cell of section.cells) {
    for (const [dx, dy] of NEIGHBORS) {
      const nx = cell.x + dx;
      const ny = cell.y + dy;
      if (!inBounds(nx, ny, width, height) || !mask[ny * width + nx]) edges += 1;
    }
  }
  return edges;
}

export interface LiquidMotion {
  time: { value: number };
  step: THREE.Vector3;
  eye: THREE.Vector4;
  hand: THREE.Vector4;
  lamp: THREE.Vector4;
  key: THREE.Vector4;
  wake: THREE.Vector3;
  floor: THREE.Texture;
  wall: THREE.Texture;
  tint: THREE.Vector3;
  slime: number;
  flame: THREE.Color;
  keyTint: THREE.Color;
}

function applyLiquidMaterialGlsl(
  material: THREE.MeshStandardMaterial,
  motion: LiquidMotion,
  lava: boolean,
  ice: boolean,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLiquidTime = motion.time;
    shader.uniforms.uDrift = { value: material.map!.offset };
    shader.uniforms.uStep = { value: motion.step };
    if (!lava)
      Object.assign(shader.uniforms, {
        uFlame: { value: motion.flame },
        uKeyTint: { value: motion.keyTint },
        uEyes: { value: motion.eye },
        uHand: { value: motion.hand },
        uLamp: { value: motion.lamp },
        uKey: { value: motion.key },
        uWake: { value: motion.wake },
        uFloor: { value: motion.floor },
        uWall: { value: motion.wall },
        uTint: { value: motion.tint },
        uSlime: { value: motion.slime },
      });
    shader.vertexShader =
      `attribute vec4 liquidShared;
${lava ? "" : "attribute vec4 liquidTile;attribute vec4 liquidRoom;"}
varying vec4 vShared;
${lava ? "" : "varying vec2 vTile;varying vec4 vRoom;"}
varying vec2 vLiquidUv, vWater;
uniform float uLiquidTime;
` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
#include <begin_vertex>
vShared=liquidShared; ${lava ? "" : "vTile=liquidTile.xy+liquidTile.zw*uv.yx;vRoom=liquidRoom;"}
vLiquidUv=uv;
vWater=(instanceMatrix * vec4(position,1.)).xz;
${
  ice || lava
    ? ""
    : `float liquidWave = sin(vWater.x * 1.65 + uLiquidTime * 1.15)
 + sin(vWater.y * 2.2 - uLiquidTime * 0.82);
transformed.y += liquidWave * 0.002;`
}`,
      );
    shader.fragmentShader =
      `varying vec4 vShared;
${lava ? "" : "varying vec2 vTile;varying vec4 vRoom;"}
varying vec2 vLiquidUv, vWater;
uniform vec3 uStep;
${lava ? "" : reflectionFunctions}
uniform vec2 uDrift;
uniform float uLiquidTime;
` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
vec4 edges = vec4(1.-vLiquidUv.y,1.-vLiquidUv.x,vLiquidUv.y,vLiquidUv.x)+vShared;
float rim = min(min(edges.x, edges.y),min(edges.z,edges.w));
float t = uLiquidTime;
vec2 p = vWater;
float curl = sin(p.x*5.3+p.y*7.)*.019+sin(p.y*13.-p.x*9.)*.013;
// Rotate the bed off the grid and warp the long seams independently.
vec2 flow = vec2(p.x+.29*p.y,p.y-.29*p.x) * ${lava ? "0.38" : "0.28"}
 + vec2(curl,-curl)*.23 + sin(p.yx*vec2(1.7,2.3))*.034 + uDrift;
vec4 bed=texture2D(map,flow);
${
  lava
    ? `float shore=rim+curl;
float depth=smoothstep(0.01,.32,shore);
diffuseColor.a *= smoothstep(.012,.135,shore)*mix(.66,1.,depth);
diffuseColor.rgb *= bed.rgb*mix(1.4,.66,depth);`
    : waterReflection(ice)
}
`,
      );
    if (lava)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance *= texture2D(emissiveMap,flow).rgb * mix(.36,1.,depth);",
      );
    else
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `outgoingLight=waterColor;
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `liquid-bed-${lava}-${ice}`;
}

export function createLiquidMaterial(
  kind: LiquidKind,
  textureSink?: SceneTextureSink,
  mode?: ShaderProgramMode,
  biome: BiomeId = "ancient",
  mood: BiomeId = biome,
  floor?: THREE.Texture | null,
  wall?: THREE.Texture | null,
): THREE.MeshStandardMaterial {
  registerLiquidShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(LIQUID_SHADER_FACTORY_ID, resolved);
  const lava = biome === "molten" || biome === "obsidian",
    ice = biome === "frost",
    slime = biome === "fungal";
  const bed = lava
    ? createLavaMaps(textureSink)
    : { map: createLiquidBed(ice || slime ? biome : mood) };
  if (!lava) textureSink?.register(bed.map);
  const motion: LiquidMotion = {
    time: { value: 0 },
    step: new THREE.Vector3(0, 0, -1),
    eye: new THREE.Vector4(0, 0, 0, 0),
    hand: new THREE.Vector4(0, 0, 0, 0),
    lamp: new THREE.Vector4(0, 0, 0, 0),
    key: new THREE.Vector4(0, 0, 0, 0),
    wake: new THREE.Vector3(0, 0, -1),
    floor: floor ?? bed.map,
    wall: wall ?? bed.map,
    tint: slime
      ? new THREE.Vector3(0.35, 0.54, 0.073)
      : mood === "verdant"
        ? new THREE.Vector3(0.16, 0.39, 0.09)
        : mood === "sunken"
          ? new THREE.Vector3(0.12, 0.39, 0.44)
          : new THREE.Vector3(0.23, 0.38, 0.39),
    flame: new THREE.Color(torchTint(mood, 0xffb77a)),
    keyTint: new THREE.Color(),
    slime: slime ? 1 : mood === "verdant" ? 0.68 : 0,
  };
  const common = {
    ...bed,
    name: biome + " " + kind,
    emissive: lava ? 0xffffff : slime ? 0x6c9012 : 0,
    emissiveIntensity: lava ? 0.91 : slime ? 0.018 : 0,
    roughness: lava ? 0.94 : ice ? 0.39 : 0.71,
    metalness: 0,
    envMapIntensity: 0.24,
    transparent: true,
    depthWrite: false,
    opacity: lava ? 1 : ice ? 0.93 : 0.965,
  };
  function build() {
    if (resolved === "tsl")
      return requireTslBuilder<typeof import("./LiquidSectionKit.tsl").createLiquidMaterialTsl>(
        LIQUID_SHADER_FACTORY_ID,
      )(common, motion, lava, ice);
    const mat = new THREE.MeshStandardMaterial(common);
    applyLiquidMaterialGlsl(mat, motion, lava, ice);
    return mat;
  }
  const material = build();
  material.userData.liquidTime = motion.time;
  material.userData.liquidShaderMode = resolved;
  material.userData.motion = motion;
  material.userData.frozen = ice;
  return material;
}

function createBoundaryRim(
  dungeon: DungeonData,
  sections: readonly LiquidSection[],
  mask: Uint8Array,
  tileSize: number,
  stone: THREE.MeshStandardMaterial,
  kind: LiquidKind,
): THREE.InstancedMesh | null {
  const edges: Array<{ cell: GridCell; dx: number; dy: number }> = [];
  for (const section of sections) {
    for (const cell of section.cells) {
      for (const [dx, dy] of NEIGHBORS) {
        const nx = cell.x + dx;
        const ny = cell.y + dy;
        if (inBounds(nx, ny, dungeon.width, dungeon.height) && mask[ny * dungeon.width + nx])
          continue;
        edges.push({ cell, dx, dy });
      }
    }
  }
  if (edges.length === 0) return null;
  const basalt = dungeon.options.biome === "molten" || dungeon.options.biome === "obsidian";
  const material = new THREE.MeshStandardMaterial({
    map: stone.map,
    color: basalt ? 0x756d67 : 0x988f80,
    roughness: basalt ? 0.8 : 0.35,
    vertexColors: true,
  });
  // Tilt the broken lip of a flagstone through the water plane. A chipped
  // bevel catches the flame along the step. The underside stays buried.
  const outline = [
    [-1, -0.57],
    [-0.56, -0.98],
    [0.32, -1],
    [0.65, -0.65],
    [1, -0.53],
    [0.91, 0.83],
    [0.43, 0.98],
    [-0.82, 0.82],
    [-1, 0.31],
  ] as const;
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const n = outline.length;
  for (const [ring, radius] of [1, 0.99, 0.93].entries()) {
    for (const [i, [x, z]] of outline.entries()) {
      const y = ring === 0 ? -1 : (ring === 1 ? 0.66 : 1) + 0.59 * z + 0.17 * Math.sin(i * 37);
      positions.push(x * radius, y, z * radius);
      const shade = ring === 0 ? 0.075 : ring === 1 ? 0.39 : 0.86;
      colors.push(shade, shade, shade);
      uv.push(0.52 + x * 0.093, 0.31 - z * 0.069);
      const j = ring * n + i,
        k = ring * n + ((i + 1) % n);
      if (ring < 2) indices.push(j, j + n, k, k, j + n, k + n);
      else if (i > 0 && i < n - 1) indices.push(n * 2, k, j);
    }
  }
  const rock = new THREE.BufferGeometry();
  rock.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  rock.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  rock.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  rock.setIndex(indices);
  rock.computeVertexNormals();
  const rim = new THREE.InstancedMesh(rock, material, edges.length * 12);
  rim.name = `${kind} boundary rim`;
  const random = createSeededRandom(dungeon.seed + ":shore");
  const matrix = new THREE.Matrix4(),
    rotation = new THREE.Quaternion(),
    scale = new THREE.Vector3(),
    position = new THREE.Vector3(),
    shade = new THREE.Color();
  let count = 0;
  for (const { cell, dx, dy } of edges) {
    const center = gridToWorld(dungeon, cell, tileSize);
    function fragment(
      along: number,
      across: number,
      w: number,
      h: number,
      d: number,
      turn: number,
    ) {
      position.set(
        center.x + dx * across + dy * along,
        -h * 0.52,
        center.z + dy * across - dx * along,
      );
      rotation.setFromEuler(
        new THREE.Euler(
          -0.04 * random.next(),
          Math.atan2(dx, dy) + turn,
          0.23 * random.next() - 0.115,
          "YXZ",
        ),
      );
      scale.set(w, h, d);
      rim.setColorAt(count, shade.setScalar(0.54 + random.next() * 0.57));
      rim.setMatrixAt(count++, matrix.compose(position, rotation, scale));
    }
    let along = -tileSize * 0.5;
    while (along < tileSize * 0.5 - 0.12) {
      const width = Math.min(0.44 + random.next() * 0.64, tileSize * 0.5 - along);
      if (random.next() < (basalt ? 0.84 : 0.46))
        fragment(
          along + width * 0.5,
          tileSize * 0.5 - 0.06 - random.next() * 0.15,
          width * 0.47,
          0.036 + random.next() * (basalt ? 0.102 : 0.052),
          0.15 + random.next() * 0.18,
          random.next() * 0.55 - 0.275,
        );
      along += width;
    }
    if (random.next() < 0.23) {
      const heap = (random.next() - 0.5) * tileSize * 0.68;
      for (let j = 0; j < 6; j++) {
        const r = 0.122 - j * 0.018;
        fragment(
          heap + (random.next() - 0.5) * 0.58,
          tileSize * 0.5 - random.next() * 0.38,
          r * 1.42,
          r * 0.79,
          r * 0.8,
          random.next() * 6,
        );
      }
    }
  }
  rim.count = count;
  rim.userData.floorSightInstances = true;
  rim.instanceMatrix.needsUpdate = true;
  rim.castShadow = false;
  rim.receiveShadow = true;
  return rim;
}

export function createLiquidSectionKit(
  dungeon: DungeonData,
  liquids: LiquidMasks,
  stone: THREE.MeshStandardMaterial,
  tileSize: number,
  textureSink?: SceneTextureSink,
  mood: BiomeId = dungeon.options.biome ?? "ancient",
  wall?: THREE.Texture | null,
): LiquidSectionKit | null {
  const root = new THREE.Group();
  root.name = "Connected liquid sections";
  const surfaces: LiquidSurface[] = [];
  let sectionCount = 0;
  let cellCount = 0;
  let boundaryEdges = 0;

  for (const kind of ["pool", "lake"] as const) {
    const source = kind === "pool" ? liquids.pools : liquids.lakes;
    const mask = source.slice();
    if (kind === "pool") {
      for (let index = 0; index < mask.length; index += 1)
        if (liquids.lakes[index]) mask[index] = 0;
    }
    const sections = collectLiquidSections(mask, dungeon.width, dungeon.height);
    if (sections.length === 0) continue;
    sectionCount += sections.length;
    cellCount += sections.reduce((total, section) => total + section.cells.length, 0);
    boundaryEdges += sections.reduce(
      (total, section) =>
        total + countLiquidBoundaryEdges(section, mask, dungeon.width, dungeon.height),
      0,
    );
    const biome = dungeon.options.biome ?? mood;
    const cooling = biome === "molten" || biome === "obsidian";
    const material = createLiquidMaterial(
      kind,
      textureSink,
      undefined,
      biome,
      mood,
      stone.map,
      wall,
    );
    const ice = biome === "frost";
    // All islands of one material share one draw. The rim follows the mask,
    // so adjacent tiles have no internal ledge.
    const geometry = new THREE.PlaneGeometry(tileSize, tileSize, 4, 4).rotateX(-Math.PI / 2);
    const cells = sections.flatMap((section) => section.cells);
    {
      // An offset of one hides a shared edge from the shader's distance test.
      const shared = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
      const tiles = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
      const rooms = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
      let index = 0;
      for (const section of sections) {
        // One box per island keeps the reflection continuous across internal seams.
        const bounds = new THREE.Box2();
        if (!cooling)
          for (const cell of section.cells) {
            for (const [dx, dy] of NEIGHBORS) {
              let n = 1;
              while (n < 4 && dungeon.grid[cell.y + dy * n]?.[cell.x + dx * n] !== WALL) n++;
              const { x, z } = gridToWorld(dungeon, cell, tileSize);
              bounds.expandByPoint(
                new THREE.Vector2(x + dx * (n - 0.5) * tileSize, z + dy * (n - 0.5) * tileSize),
              );
            }
          }
        for (const cell of section.cells) {
          if (!cooling) {
            tiles.setXYZW(index, ...floorProjection(cell, mood));
            rooms.setXYZW(index, bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y);
          }
          for (const [edge, [dx, dy]] of NEIGHBORS.entries()) {
            const x = cell.x + dx,
              y = cell.y + dy;
            if (inBounds(x, y, dungeon.width, dungeon.height) && mask[y * dungeon.width + x])
              shared.setComponent(index, edge, 1);
          }
          index++;
        }
      }
      geometry.setAttribute("liquidShared", shared);
      if (!cooling) {
        geometry.setAttribute("liquidTile", tiles);
        geometry.setAttribute("liquidRoom", rooms);
      }
    }
    const mesh = new THREE.InstancedMesh(geometry, material, cells.length);
    mesh.name = material.name;
    mesh.userData.floorSightInstances = true;
    mesh.renderOrder = 2;
    const matrix = new THREE.Matrix4();
    cells.forEach((cell, index) => {
      const center = gridToWorld(dungeon, cell, tileSize);
      mesh.setMatrixAt(index, matrix.makeTranslation(center.x, LIQUID_SURFACE_Y, center.z));
    });
    root.add(mesh);
    const grid = { x: 0, y: 0 };
    const containsStep = (point: THREE.Vector3Like) => {
      worldToGridInto(dungeon, point, tileSize, grid);
      return !!mask[grid.y * dungeon.width + grid.x];
    };
    surfaces.push({
      kind,
      mesh,
      material,
      cooling,
      containsStep: ice || cooling ? undefined : containsStep,
    });
    const rim = createBoundaryRim(dungeon, sections, mask, tileSize, stone, kind);
    if (rim) root.add(rim);
  }

  return sectionCount > 0
    ? {
        masks: liquids,
        root,
        surfaces,
        stats: { sections: sectionCount, cells: cellCount, boundaryEdges },
        textureSink,
      }
    : null;
}

export function tickLiquidSections(
  surfaces: readonly LiquidSurface[],
  time: number,
  viewer?: THREE.Vector3Like,
  eye?: THREE.Vector3Like,
  moving = false,
  sources?: {
    floorY?: number;
    hand?: THREE.Vector3Like;
    yaw?: number;
    lamp?: THREE.Vector3Like;
    key?: THREE.Vector3Like;
    keyTint?: number;
    walker?: THREE.Vector3Like;
  },
): void {
  const updated = new Set<THREE.MeshStandardMaterial>();
  for (const surface of surfaces) {
    if (updated.has(surface.material)) continue;
    updated.add(surface.material);
    const { map, emissiveMap } = surface.material;
    const motion = surface.material.userData.motion as LiquidMotion;
    if (viewer && motion && !surface.cooling) {
      if (
        moving &&
        (time < motion.step.z || time - motion.step.z > 0.48) &&
        surface.containsStep?.(viewer)
      )
        motion.step.set(viewer.x, viewer.z, time);
      // Eyes are floor-local. The hand, flames and pickups are world positions.
      const floorY = sources?.floorY ?? 0;
      const height = Math.max(0.01, viewer.y - floorY);
      const reflect = (
        target: THREE.Vector4,
        source: THREE.Vector3Like | undefined,
        gain: number,
        origin = floorY,
      ) => {
        target.z = height;
        target.w = 0;
        if (!source) return;
        const ratio = height / (height + Math.abs(source.y - origin));
        target.set(
          viewer.x + (source.x - viewer.x) * ratio,
          viewer.z + (source.z - viewer.z) * ratio,
          height,
          gain,
        );
      };
      reflect(motion.eye, eye, 0.37, 0);
      reflect(motion.lamp, sources?.lamp, 0.78);
      reflect(motion.key, sources?.key, 0.46);
      if (sources?.keyTint !== undefined) motion.keyTint.setHex(sources.keyTint);
      reflect(motion.hand, sources?.hand, 0.87);
      if (sources?.hand) {
        const yaw = sources.yaw ?? 0;
        motion.hand.x -= Math.sin(yaw) * 0.76;
        motion.hand.y -= Math.cos(yaw) * 0.76;
      }
      const walker = sources?.walker;
      if (
        walker &&
        (time < motion.wake.z || time - motion.wake.z > 0.53) &&
        surface.containsStep?.(walker)
      )
        motion.wake.set(walker.x, walker.z, time);
    }
    const liquidTime = surface.material.userData.liquidTime as { value: number } | undefined;
    if (liquidTime) liquidTime.value = time;
    const liquidTimeUniform = surface.material.userData.liquidTimeUniform as
      | { value: number }
      | undefined;
    if (liquidTimeUniform) liquidTimeUniform.value = time;
    if (surface.cooling && map && emissiveMap) {
      map.offset.set(time * 0.0025, -time * 0.001);
      emissiveMap.offset.copy(map.offset);
      surface.material.emissiveIntensity = 0.91 + 0.14 * Math.sin(time * 0.83);
    } else if (map && !surface.material.userData.frozen)
      map.offset.set(time * 0.012, -time * 0.00684);
  }
}

export function disposeLiquidSectionKit(kit: LiquidSectionKit): void {
  if (kit.disposed) return;
  kit.disposed = true;
  const geometries = new Set<THREE.BufferGeometry>();
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  let cleanupError: unknown;
  let hasCleanupError = false;
  const clean = (dispose: () => void): void => {
    try {
      dispose();
    } catch (error) {
      if (!hasCleanupError) {
        hasCleanupError = true;
        cleanupError = error;
      }
    }
  };
  try {
    kit.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.InstancedMesh) clean(() => object.dispose());
      geometries.add(object.geometry);
      const entries = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of entries) {
        if (material.userData.sharedDungeonMaterial) continue;
        materials.add(material);
      }
    });
    geometries.forEach((geometry) => clean(() => geometry.dispose()));
    // The bank borrows stone from the dungeon. Only the liquid owns maps.
    for (const { material } of kit.surfaces) {
      if (material.map) textures.add(material.map);
      if (material.emissiveMap) textures.add(material.emissiveMap);
    }
    textures.forEach((texture) => {
      clean(() => kit.textureSink?.unregister(texture));
      clean(() => texture.dispose());
    });
    materials.forEach((material) => clean(() => material.dispose()));
  } finally {
    // The owner explicitly releases liquid resources before the generic Three
    // walk. Removing the meshes prevents a second disposal pass and leaves no
    // registered texture owned by a retired floor.
    kit.root.clear();
    kit.surfaces.length = 0;
    kit.textureSink = undefined;
  }
  if (hasCleanupError) throw cleanupError;
}
