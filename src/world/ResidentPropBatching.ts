import * as THREE from "three";
import { bakeSkullTurns } from "./PropGaze";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { normalizeGeometryForMerge } from "./MergeGeometryNormalize";
import type { StaticResourceCatalog } from "./StaticResourceCatalog";

export interface StaticPropTemplateBatch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  castShadow: boolean;
  receiveShadow: boolean;
}

/** Snapshot kept across scene rebuilds; callers always receive cloned geometries. */
interface CachedStaticPropTemplateBatch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  castShadow: boolean;
  receiveShadow: boolean;
}

const staticPropTemplateBatchCache = new Map<string, CachedStaticPropTemplateBatch[]>();

export interface StaticPropTemplateBatchOptions {
  /** Legacy process-global clone cache for callers that own every returned geometry. */
  cacheKey?: string;
  /** Per-world owner for immutable final batches. Mutually exclusive with the clone cache. */
  resourceCatalog?: StaticResourceCatalog;
  /** Stable family/topology key; part index and material layout are appended here. */
  catalogKey?: string;
  /** Stable material role/layout token; do not return ephemeral material UUIDs. */
  materialKey?: (material: THREE.Material) => string;
  /** Diagnostic collision namespace for catalog entries. */
  resourceType?: string;
}

/** Test/helper: drop cached template batches (does not dispose live scene meshes). */
export function clearStaticPropTemplateBatchCache(): void {
  for (const batches of staticPropTemplateBatchCache.values()) {
    for (const batch of batches) batch.geometry.dispose();
  }
  staticPropTemplateBatchCache.clear();
}

export function staticPropTemplateBatchCacheSize(): number {
  return staticPropTemplateBatchCache.size;
}

function cloneStaticPropTemplateBatches(
  batches: readonly CachedStaticPropTemplateBatch[],
): StaticPropTemplateBatch[] {
  return batches.map((batch) => ({
    geometry: batch.geometry.clone(),
    material: batch.material,
    castShadow: batch.castShadow,
    receiveShadow: batch.receiveShadow,
  }));
}

function cloneCachedStaticPropTemplateBatches(cacheKey: string): StaticPropTemplateBatch[] | null {
  const cached = staticPropTemplateBatchCache.get(cacheKey);
  return cached ? cloneStaticPropTemplateBatches(cached) : null;
}

export function staticPropMaterialLayout(
  material: THREE.Material | THREE.Material[],
  materialKey: ((material: THREE.Material) => string) | undefined,
): string {
  const role = (candidate: THREE.Material) =>
    encodeURIComponent(
      materialKey?.(candidate) ?? `${candidate.type}:${candidate.name || "unnamed"}`,
    );
  return Array.isArray(material)
    ? `array:${material.length}:${material.map(role).join(",")}`
    : `single:${role(material)}`;
}

function borrowStaticPropTemplateBatches(
  batches: readonly StaticPropTemplateBatch[],
  options: StaticPropTemplateBatchOptions,
): StaticPropTemplateBatch[] {
  const catalog = options.resourceCatalog;
  const catalogKey = options.catalogKey?.trim();
  if (!catalog || !catalogKey) return [...batches];

  const resourceType = options.resourceType?.trim() || "static-prop-template-batch/v2";
  const borrowed: StaticPropTemplateBatch[] = [];
  const released = new Set<THREE.BufferGeometry>();
  try {
    for (const [partIndex, part] of batches.entries()) {
      const layout = staticPropMaterialLayout(part.material, options.materialKey);
      const geometry = catalog.borrowGeometry(
        `${catalogKey}:part:${partIndex}:layout:${layout}`,
        () => part.geometry,
        `${resourceType}:${layout}`,
      );
      if (geometry !== part.geometry) {
        part.geometry.dispose();
        released.add(part.geometry);
      }
      borrowed.push({ ...part, geometry });
    }
  } catch (error) {
    for (const part of batches) {
      if (!catalog.ownsGeometry(part.geometry) && !released.has(part.geometry)) {
        part.geometry.dispose();
      }
    }
    throw error;
  }
  return borrowed;
}

function prepareStaticPropGeometry(part: THREE.Mesh): THREE.BufferGeometry {
  if (!(part instanceof THREE.InstancedMesh))
    return normalizeGeometryForMerge(part.geometry, part.matrixWorld, {
      keepColor: part.geometry.getAttribute("color")?.itemSize === 4,
    });

  // The outer batch instances whole props. First bake the local placements
  // of collars, rivets and feet so a unit primitive cannot replace them.
  const matrix = new THREE.Matrix4();
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < part.count; i++) {
    part.getMatrixAt(i, matrix);
    pieces.push(normalizeGeometryForMerge(part.geometry, matrix.premultiply(part.matrixWorld)));
  }
  const geometry = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!geometry) throw new Error(`Cannot batch instances of ${part.name}`);
  return geometry;
}

function buildStaticPropTemplateBatches(template: THREE.Object3D): StaticPropTemplateBatch[] {
  const groups = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      meshes: THREE.Mesh[];
    }
  >();
  const unmerged: THREE.Mesh[] = [];
  template.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || (child instanceof THREE.InstancedMesh && !child.count))
      return;
    if (Array.isArray(child.material)) {
      unmerged.push(child);
      return;
    }
    const key = `${child.material.uuid}:${Number(child.castShadow)}:${Number(child.receiveShadow)}`;
    const group = groups.get(key) ?? {
      material: child.material,
      castShadow: child.castShadow,
      receiveShadow: child.receiveShadow,
      meshes: [] as THREE.Mesh[],
    };
    group.meshes.push(child);
    groups.set(key, group);
  });

  const batches: StaticPropTemplateBatch[] = [];
  for (const group of groups.values()) {
    const geometries = group.meshes.map(prepareStaticPropGeometry);
    const geometry = geometries.length === 1 ? geometries[0]! : mergeGeometries(geometries, false);
    if (geometry) {
      bakeSkullTurns(geometry, group.meshes, geometries);
      if (geometries.length > 1) geometries.forEach((candidate) => candidate.dispose());
      batches.push({
        geometry,
        material: group.material,
        castShadow: group.castShadow,
        receiveShadow: group.receiveShadow,
      });
      continue;
    }
    geometries.forEach((candidate) =>
      batches.push({
        geometry: candidate,
        material: group.material,
        castShadow: group.castShadow,
        receiveShadow: group.receiveShadow,
      }),
    );
  }
  for (const part of unmerged) {
    batches.push({
      geometry: prepareStaticPropGeometry(part),
      material: part.material,
      castShadow: part.castShadow,
      receiveShadow: part.receiveShadow,
    });
  }
  return batches;
}

/**
 * Bake a static prop template into as few instanced parts as its materials allow.
 * Creation maps may reuse hundreds of props; one draw per source mesh caused the
 * full-width play view to exceed 600 calls even though the props were instanced.
 * Optional cacheKey reuses merge work across dungeon rebuilds; each caller still
 * owns a geometry clone it may dispose freely.
 */
export function createStaticPropTemplateBatches(
  template: THREE.Object3D,
  options?: StaticPropTemplateBatchOptions,
): StaticPropTemplateBatch[] {
  const cacheKey = options?.cacheKey?.trim() || "";
  const catalogKey = options?.catalogKey?.trim() || "";
  if (options?.resourceCatalog && !catalogKey) {
    throw new Error("Static prop catalog consumers require a stable catalogKey.");
  }
  if (cacheKey && options?.resourceCatalog) {
    throw new Error(
      "Static prop batches cannot use the clone cache and a resource catalog together.",
    );
  }
  if (cacheKey) {
    const hit = cloneCachedStaticPropTemplateBatches(cacheKey);
    if (hit) return hit;
  }

  template.updateMatrixWorld(true);
  const built = buildStaticPropTemplateBatches(template);
  const batches = options?.resourceCatalog
    ? borrowStaticPropTemplateBatches(built, options)
    : built;
  if (cacheKey) {
    staticPropTemplateBatchCache.set(
      cacheKey,
      batches.map((batch) => ({
        geometry: batch.geometry.clone(),
        material: batch.material,
        castShadow: batch.castShadow,
        receiveShadow: batch.receiveShadow,
      })),
    );
  }
  return batches;
}

export function disposeTemplateGeometries(template: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  template.traverse((child) => {
    if (child instanceof THREE.Mesh) geometries.add(child.geometry);
  });
  geometries.forEach((geometry) => geometry.dispose());
}
