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
  eye: THREE.Vector3;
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
    shader.uniforms.uEye = { value: motion.eye };
    shader.vertexShader =
      `attribute vec4 liquidShared;
attribute vec3 liquidDrop;
varying vec4 vShared;
varying vec3 vDrop;
varying vec2 vLiquidUv, vWater;
uniform float uLiquidTime;
` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
#include <begin_vertex>
vShared=liquidShared; vDrop=liquidDrop;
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
varying vec3 vDrop;
varying vec2 vLiquidUv, vWater;
uniform vec3 uStep,uEye;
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
float shore=rim+curl+${lava ? "0." : "(bed.a-.5)*.095"};
float depth=smoothstep(0.01,.32,shore);
diffuseColor.a *= smoothstep(.012,.135,shore)*mix(.66,1.,depth);
diffuseColor.rgb *= bed.rgb*mix(1.4,.66,depth);
${
  lava
    ? ""
    : `
vec2 grain = texture2D(map,p.yx*.54-vec2(.009,.004)*${ice ? "0." : "t"}).ra;
float liquidRipple = (grain.y-bed.a)*.36;
${
  ice
    ? ""
    : `
float wave=sin(p.x*16.+p.y*36.+bed.a*14.+grain.y*14.+t*1.16);
liquidRipple += wave*(.022+.082*grain.y);
float drop=fract(t*.32+vDrop.z);
float radius=length(vLiquidUv-vDrop.xy);
float delta=abs(radius-.288*drop);
float age=clamp(t-uStep.z,0.,1.);
float front=abs(length(p-uStep.xy)-age*1.13);
liquidRipple += (1.-smoothstep(.0,.016,delta))*(1.-drop)*.43
 +(1.-smoothstep(.0,.062,front))*(1.-age)*.49;
`
}
vec2 spot=(p-uEye.xy)*vec2(3.,2.)+liquidRipple;
float glint=max(0.,1.-dot(spot,spot))*uEye.z;
diffuseColor.rgb += vec3(.16,.085,.042)*glint;
diffuseColor.rgb *= 1.+liquidRipple;
diffuseColor.rgb += vec3(.014,.029,.044)*max(0.,liquidRipple-.057);
`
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
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
 normal=normalize(normal+mat3(viewMatrix)*vec3(liquidRipple,0.,(bed.a-.5)*.31-liquidRipple*.46));`,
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
): THREE.MeshStandardMaterial {
  registerLiquidShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(LIQUID_SHADER_FACTORY_ID, resolved);
  const lava = biome === "molten" || biome === "obsidian",
    ice = biome === "frost",
    slime = biome === "fungal";
  const motion: LiquidMotion = {
    time: { value: 0 },
    step: new THREE.Vector3(0, 0, -1),
    eye: new THREE.Vector3(),
  };
  const bed = lava
    ? createLavaMaps(textureSink)
    : { map: createLiquidBed(ice || slime ? biome : mood) };
  if (!lava) textureSink?.register(bed.map);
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
  // Borrow the stationary masonry texture. Lower faces stay in contact shadow while
  // the fractured, wet tops pick up the local lights.
  const pieces = 7;
  const material = new THREE.MeshStandardMaterial({
    map: stone.map,
    color: 0x9c9487,
    vertexColors: true,
    roughness: 0.74,
  });
  const rock = new THREE.DodecahedronGeometry(1);
  const pos = rock.getAttribute("position");
  const uv = rock.getAttribute("uv");
  const normal = rock.getAttribute("normal");
  const v = new THREE.Vector3();
  const tones = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    uv.setXY(i, 0.37 + x * 0.13 + y * 0.04, 0.61 + z * 0.13 - y * 0.04);
    const chip = Math.sin(14 * x + 17 * z + 9 * y);
    pos.setXYZ(i, x * (1 + chip * 0.14), y + chip * 0.12, z * (1 - chip * 0.15));
    // Preserve smooth highlights on the unindexed triangles after chipping.
    v.fromBufferAttribute(pos, i).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    const shade = (0.19 + 0.81 * Math.max(0, y)) * (0.9 + 0.31 * chip);
    tones.setXYZ(i, shade, shade * 0.87, shade * 0.69);
  }
  rock.setAttribute("color", tones);
  const rim = new THREE.InstancedMesh(rock, material, edges.length * pieces);
  const random = createSeededRandom(dungeon.seed + ":wet-edge");
  rim.name = `${kind} boundary rim`;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const shade = new THREE.Color();
  edges.forEach((edge, index) => {
    const center = gridToWorld(dungeon, edge.cell, tileSize);

    for (let j = 0; j < pieces; j++) {
      const along = ((j + 0.28 + 0.44 * random.next()) / pieces - 0.5) * tileSize;
      const across = tileSize * 0.5 - 0.34 * random.next();
      position.set(
        center.x + edge.dx * across + edge.dy * along,
        0.006,
        center.z + edge.dy * across + edge.dx * along,
      );
      rotation.setFromAxisAngle(
        THREE.Object3D.DEFAULT_UP,
        (edge.dx ? Math.PI / 2 : 0) + random.next() - 0.5,
      );
      scale.set(
        0.065 + 0.24 * random.next(),
        0.025 + 0.088 * random.next(),
        0.06 + 0.16 * random.next(),
      );
      rim.setColorAt(index * pieces + j, shade.setScalar(0.58 + 0.55 * random.next()));
      rim.setMatrixAt(index * pieces + j, matrix.compose(position, rotation, scale));
    }
  });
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
    const material = createLiquidMaterial(kind, textureSink, undefined, biome, mood);
    const ice = biome === "frost";
    if (!ice && !cooling) material.roughness = biome === "fungal" ? 0.45 : 0.295;
    // All islands of one material share one draw. The rim follows the mask,
    // so adjacent tiles have no internal ledge.
    const geometry = new THREE.PlaneGeometry(tileSize, tileSize, 4, 4).rotateX(-Math.PI / 2);
    const cells = sections.flatMap((section) => section.cells);
    {
      // An offset of one hides a shared edge from the shader's distance test.
      const shared = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
      const drops =
        ice || cooling
          ? null
          : new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 3), 3);
      const random = createSeededRandom(dungeon.seed + ":" + kind + ":drops");
      cells.forEach((cell, index) => {
        drops?.setXYZ(
          index,
          0.32 + 0.36 * random.next(),
          0.32 + 0.36 * random.next(),
          random.next(),
        );
        for (const [edge, [dx, dy]] of NEIGHBORS.entries()) {
          const x = cell.x + dx,
            y = cell.y + dy;
          if (inBounds(x, y, dungeon.width, dungeon.height) && mask[y * dungeon.width + x])
            shared.setComponent(index, edge, 1);
        }
      });
      geometry.setAttribute("liquidShared", shared);
      if (drops) geometry.setAttribute("liquidDrop", drops);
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
): void {
  const updated = new Set<THREE.MeshStandardMaterial>();
  for (const surface of surfaces) {
    if (updated.has(surface.material)) continue;
    updated.add(surface.material);
    const { map, emissiveMap } = surface.material;
    const motion = surface.material.userData.motion as LiquidMotion;
    if (viewer && motion) {
      if (
        moving &&
        (time < motion.step.z || time - motion.step.z > 0.48) &&
        surface.containsStep?.(viewer)
      )
        motion.step.set(viewer.x, viewer.z, time);
      motion.eye.z = 0;
      if (eye) {
        const ratio = viewer.y / (viewer.y + Math.abs(eye.y));
        motion.eye.set(
          viewer.x + (eye.x - viewer.x) * ratio,
          viewer.z + (eye.z - viewer.z) * ratio,
          0.65,
        );
      }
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
