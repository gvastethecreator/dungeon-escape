import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { createAncientLava } from "./AncientLava";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell, LiquidMasks } from "../dungeon/types";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type { DungeonMaterials } from "./MaterialLibrary";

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
/** Boundary rim center height (thin lip on the floor edge, not a raised platform). */
export const LIQUID_RIM_Y = 0.012;
export const LIQUID_RIM_HEIGHT = 0.04;

export interface LiquidSurface {
  cooling?: boolean;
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

function createLiquidPattern(kind: LiquidKind): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const wave =
        Math.sin((x + y * 0.6) * 0.65) * 0.5 +
        Math.sin((x * 0.25 - y) * 0.48) * 0.35 +
        Math.sin((x + y) * 0.18) * 0.15;
      const value = Math.round((kind === "lake" ? 178 : 148) + wave * (kind === "lake" ? 34 : 46));
      const index = (y * size + x) * 4;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = `${kind} connected surface pattern`;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function applyLiquidMaterialGlsl(
  material: THREE.MeshStandardMaterial,
  kind: LiquidKind,
  liquidTime: { value: number },
  lava: boolean,
): void {
  const lake = kind === "lake";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLiquidTime = liquidTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uLiquidTime;\nvarying vec2 vLiquidUv;",
      )
      .replace(
        "#include <begin_vertex>",
        `vLiquidUv = uv;
         #include <begin_vertex>
         float liquidWave = sin(position.x * 1.65 + uLiquidTime * 1.15)
           + sin(position.z * 2.2 - uLiquidTime * 0.82);
         // Keep ripples shallow so the surface stays coplanar with the floor.
         transformed.y += liquidWave * ${lake ? "0.003" : "0.006"};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uLiquidTime;\nvarying vec2 vLiquidUv;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         float liquidRippleA = sin(vLiquidUv.x * 7.4 + uLiquidTime * 0.95);
         float liquidRippleB = sin(vLiquidUv.y * 9.1 - uLiquidTime * 0.72);
         float liquidRipple = liquidRippleA * liquidRippleB;
         diffuseColor.rgb *= 0.91 + liquidRipple * ${lake ? "0.035" : "0.075"};`,
      );
    if (lava) {
      shader.vertexShader =
        "attribute vec4 liquidShared; varying vec4 vShared;\n" +
        shader.vertexShader.replace("vLiquidUv = uv;", "vLiquidUv = uv; vShared = liquidShared;");
      shader.fragmentShader =
        "varying vec4 vShared;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        vec4 distances = vec4(1.0-vLiquidUv.y, 1.0-vLiquidUv.x, vLiquidUv.y, vLiquidUv.x) + vShared;
        float rim = min(min(distances.x, distances.y), min(distances.z, distances.w));
        diffuseColor.a *= smoothstep(0.04, 0.29, rim + 0.045*sin(12.566*vLiquidUv.x + 18.85*vLiquidUv.y));`,
        );
    }
  };
  material.customProgramCacheKey = () => `connected-liquid-wave-${kind}-v3${lava ? "-lava" : ""}`;
}

export function createLiquidMaterial(
  kind: LiquidKind,
  textureSink?: SceneTextureSink,
  mode?: ShaderProgramMode,
  lava = false,
): THREE.MeshStandardMaterial {
  registerLiquidShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(LIQUID_SHADER_FACTORY_ID, resolved);

  const lake = kind === "lake";
  const liquidTime = { value: 0 };
  const map = createLiquidPattern(kind);
  textureSink?.register(map);
  const common = {
    name: lake ? "Connected frost lake material" : "Connected dark water material",
    map,
    color: lake ? 0x60777c : 0x253943,
    emissive: lake ? 0x12262b : 0x101c22,
    emissiveIntensity: lake ? 0.38 : 0.24,
    roughness: lake ? 0.58 : 0.72,
    metalness: 0,
    envMapIntensity: lake ? 0.34 : 0.24,
    transparent: true,
    opacity: lake ? 0.86 : 0.78,
    depthWrite: false,
    side: THREE.FrontSide,
  } as const;

  if (resolved === "tsl") {
    const build =
      requireTslBuilder<typeof import("./LiquidSectionKit.tsl").createLiquidMaterialTsl>(
        LIQUID_SHADER_FACTORY_ID,
      );
    return build(common, kind, liquidTime, map, lava);
  }

  const material = new THREE.MeshStandardMaterial(common);
  material.userData.liquidTime = liquidTime;
  material.userData.liquidShaderMode = "glsl";
  applyLiquidMaterialGlsl(material, kind, liquidTime, lava);
  return material;
}

function createBoundaryRim(
  dungeon: DungeonData,
  sections: readonly LiquidSection[],
  mask: Uint8Array,
  tileSize: number,
  material: THREE.Material,
  kind: LiquidKind,
  broken: boolean,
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
  const pieces = broken ? 8 : 1;
  const rim = new THREE.InstancedMesh(
    broken ? new THREE.DodecahedronGeometry(1) : new THREE.BoxGeometry(1, 1, 1),
    material,
    edges.length * pieces,
  );
  const random = broken ? createSeededRandom(dungeon.seed + ":lava-edge") : null;
  rim.name = `${kind} boundary rim`;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  edges.forEach((edge, index) => {
    const center = gridToWorld(dungeon, edge.cell, tileSize);
    if (random) {
      for (let j = 0; j < pieces; j++) {
        const along = ((j + 0.28 + 0.44 * random.next()) / pieces - 0.5) * tileSize;
        const across = tileSize * 0.5 - 0.13 * random.next();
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
          0.12 + 0.19 * random.next(),
          0.034 + 0.08 * random.next(),
          0.105 + 0.13 * random.next(),
        );
        rim.setMatrixAt(index * pieces + j, matrix.compose(position, rotation, scale));
      }
      return;
    }
    position.set(
      center.x + edge.dx * tileSize * 0.49,
      LIQUID_RIM_Y,
      center.z + edge.dy * tileSize * 0.49,
    );
    scale.set(
      edge.dx === 0 ? tileSize * 0.98 : 0.16,
      LIQUID_RIM_HEIGHT,
      edge.dy === 0 ? tileSize * 0.98 : 0.16,
    );
    rim.setMatrixAt(index, matrix.compose(position, rotation, scale));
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
  materials: DungeonMaterials,
  tileSize: number,
  textureSink?: SceneTextureSink,
  ancient = false,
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
    const biome = dungeon.options.biome;
    const lava = biome === "molten" || biome === "obsidian";
    const cooling = ancient && lava;
    const material = cooling
      ? createAncientLava(textureSink)
      : createLiquidMaterial(kind, textureSink, undefined, lava);
    const ice = biome === "frost";
    if (!cooling) {
      const slime = biome === "fungal";
      material.color.setHex(lava ? 0xff881b : ice ? 0xb5eaff : slime ? 0xb6d845 : 0x38989a);
      material.emissive.setHex(lava ? 0xf97940 : ice ? 0x68c7ee : slime ? 0x91c82f : 0x176771);
      material.emissiveMap = material.map;
      material.roughness = ice ? 0.22 : lava ? 0.94 : 0.36;
      material.opacity = lava ? 0.98 : 0.88;
      material.userData.glow = material.emissiveIntensity = lava ? 1.22 : ice ? 0.85 : 0.74;
    }
    material.name = `${biome} ${kind}`;
    // All islands of one material share one draw. The rim follows the mask,
    // so adjacent tiles have no internal ledge.
    const geometry = new THREE.PlaneGeometry(tileSize, tileSize).rotateX(-Math.PI / 2);
    const cells = sections.flatMap((section) => section.cells);
    if (lava && !cooling) {
      // An offset of one hides a shared edge from the shader's distance test.
      const shared = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 4), 4);
      cells.forEach((cell, index) => {
        for (const [edge, [dx, dy]] of NEIGHBORS.entries()) {
          const x = cell.x + dx,
            y = cell.y + dy;
          if (inBounds(x, y, dungeon.width, dungeon.height) && mask[y * dungeon.width + x])
            shared.setComponent(index, edge, 1);
        }
      });
      geometry.setAttribute("liquidShared", shared);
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
    surfaces.push({ kind, mesh, material, cooling });
    const rim = createBoundaryRim(
      dungeon,
      sections,
      mask,
      tileSize,
      ice ? materials.ice : materials.darkStone,
      kind,
      cooling,
    );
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

export function tickLiquidSections(surfaces: readonly LiquidSurface[], time: number): void {
  const updated = new Set<THREE.MeshStandardMaterial>();
  for (const surface of surfaces) {
    if (updated.has(surface.material)) continue;
    updated.add(surface.material);
    const { map, emissiveMap } = surface.material;
    if (surface.cooling && map && emissiveMap) {
      // Keep the seam and the hot core aligned as the crust drifts.
      map.offset.set(time * 0.0025, -time * 0.001);
      emissiveMap.offset.copy(map.offset);
      surface.material.emissiveIntensity = 0.91 + 0.14 * Math.sin(time * 0.83);
      continue;
    }
    const liquidTime = surface.material.userData.liquidTime as { value: number } | undefined;
    if (liquidTime) liquidTime.value = time;
    const liquidTimeUniform = surface.material.userData.liquidTimeUniform as
      | { value: number }
      | undefined;
    if (liquidTimeUniform) liquidTimeUniform.value = time;
    const speed = surface.kind === "lake" ? 0.004 : 0.012;
    if (surface.material.map) {
      surface.material.map.offset.x = time * speed;
      surface.material.map.offset.y = -time * speed * 0.57;
    }
    const base = surface.material.userData.glow ?? (surface.kind === "lake" ? 0.38 : 0.24);
    surface.material.emissiveIntensity = base + Math.sin(time * 0.75) * 0.025;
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
        if ("emissiveMap" in material && material.emissiveMap instanceof THREE.Texture)
          textures.add(material.emissiveMap);
        if ("map" in material && material.map instanceof THREE.Texture) textures.add(material.map);
      }
    });
    geometries.forEach((geometry) => clean(() => geometry.dispose()));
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
