import { inBreach, wallSide } from "./Breach";
import { WALL, isFloorCell } from "./generateDungeon";
import type { DungeonData, GridCell } from "./types";

export interface WorldPoint {
  x: number;
  z: number;
}

export interface WorldCollider {
  /** Fixed open leaf. Its hinge already supplies the wood impact receiver. */
  doorLeaf?: true;
  minX: number;
  maxX: number;
  /** World-space vertical bounds. Missing values keep legacy full-height blocking. */
  minY?: number;
  maxY?: number;
  minZ: number;
  maxZ: number;
}

export interface VerticalCollisionRange {
  minY: number;
  maxY: number;
}

type DungeonGrid = Pick<DungeonData, "width" | "height" | "grid" | "hiddenRoom">;
export type CellBlocker = (cell: GridCell) => boolean;

export interface CollisionResult {
  position: WorldPoint;
  blockedX: boolean;
  blockedZ: boolean;
}

/** Static broadphase for authored prop/chest colliders. */
export class WorldColliderSpatialIndex {
  private readonly columns = new Map<number, Map<number, number[]>>();
  private readonly marks: Uint32Array;
  private readonly queryIndices: number[] = [];
  private generation = 0;

  constructor(
    readonly colliders: readonly WorldCollider[],
    private readonly bucketSize: number,
  ) {
    if (!(bucketSize > 0)) throw new Error("Collider bucket size must be positive.");
    this.marks = new Uint32Array(colliders.length);
    for (let index = 0; index < colliders.length; index += 1) {
      const collider = colliders[index];
      if (!collider) continue;
      const minBucketX = Math.floor(collider.minX / bucketSize);
      const maxBucketX = Math.floor(collider.maxX / bucketSize);
      const minBucketZ = Math.floor(collider.minZ / bucketSize);
      const maxBucketZ = Math.floor(collider.maxZ / bucketSize);
      for (let bucketX = minBucketX; bucketX <= maxBucketX; bucketX += 1) {
        let column = this.columns.get(bucketX);
        if (!column) {
          column = new Map();
          this.columns.set(bucketX, column);
        }
        for (let bucketZ = minBucketZ; bucketZ <= maxBucketZ; bucketZ += 1) {
          let bucket = column.get(bucketZ);
          if (!bucket) {
            bucket = [];
            column.set(bucketZ, bucket);
          }
          bucket.push(index);
        }
      }
    }
  }

  queryAabbIndicesInto(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: number[],
  ): number[] {
    out.length = 0;
    this.generation += 1;
    if (this.generation === 0xffff_ffff) {
      this.marks.fill(0);
      this.generation = 1;
    }
    const generation = this.generation;
    const minBucketX = Math.floor(minX / this.bucketSize);
    const maxBucketX = Math.floor(maxX / this.bucketSize);
    const minBucketZ = Math.floor(minZ / this.bucketSize);
    const maxBucketZ = Math.floor(maxZ / this.bucketSize);
    for (let bucketX = minBucketX; bucketX <= maxBucketX; bucketX += 1) {
      const column = this.columns.get(bucketX);
      if (!column) continue;
      for (let bucketZ = minBucketZ; bucketZ <= maxBucketZ; bucketZ += 1) {
        const bucket = column.get(bucketZ);
        if (!bucket) continue;
        for (const index of bucket) {
          if (this.marks[index] === generation) continue;
          this.marks[index] = generation;
          const collider = this.colliders[index];
          if (
            !collider ||
            collider.maxX < minX ||
            collider.minX > maxX ||
            collider.maxZ < minZ ||
            collider.minZ > maxZ
          ) {
            continue;
          }
          out.push(index);
        }
      }
    }
    return out;
  }

  queryAabbInto(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: WorldCollider[],
    excluded?: ReadonlySet<number>,
  ): WorldCollider[] {
    this.queryAabbIndicesInto(minX, maxX, minZ, maxZ, this.queryIndices);
    out.length = 0;
    for (const index of this.queryIndices) {
      if (excluded?.has(index)) continue;
      const collider = this.colliders[index];
      if (collider) out.push(collider);
    }
    return out;
  }

  queryAroundInto(
    position: WorldPoint,
    radius: number,
    out: WorldCollider[],
    excluded?: ReadonlySet<number>,
  ): WorldCollider[] {
    return this.queryAabbInto(
      position.x - radius,
      position.x + radius,
      position.z - radius,
      position.z + radius,
      out,
      excluded,
    );
  }

  querySweepInto(
    start: WorldPoint,
    delta: WorldPoint,
    radius: number,
    out: WorldCollider[],
    excluded?: ReadonlySet<number>,
  ): WorldCollider[] {
    return this.queryAabbInto(
      Math.min(start.x, start.x + delta.x) - radius,
      Math.max(start.x, start.x + delta.x) + radius,
      Math.min(start.z, start.z + delta.z) - radius,
      Math.max(start.z, start.z + delta.z) + radius,
      out,
      excluded,
    );
  }
}

// Hot-path scratch buffers. gridCollision runs for the player + every enemy each
// frame; these must never allocate. Single-threaded JS guarantees no reentrancy.
// Kept module-scoped so callers that hold the returned WorldPoint/GridCell briefly
// (read x/z immediately) are safe — long-lived retention must copy.
const scratchSampleCell: GridCell = { x: 0, y: 0 };
const scratchSamplePoint: WorldPoint = { x: 0, z: 0 };

export function overlapsWorldCollider(
  position: WorldPoint,
  radius: number,
  collider: WorldCollider,
): boolean {
  const nearestX = Math.max(collider.minX, Math.min(position.x, collider.maxX));
  const nearestZ = Math.max(collider.minZ, Math.min(position.z, collider.maxZ));
  const deltaX = position.x - nearestX;
  const deltaZ = position.z - nearestZ;
  return deltaX * deltaX + deltaZ * deltaZ <= radius * radius;
}

export function overlapsColliderHeight(
  collider: WorldCollider,
  verticalRange?: VerticalCollisionRange,
): boolean {
  if (!verticalRange) return true;
  const colliderMinY = collider.minY ?? Number.NEGATIVE_INFINITY;
  const colliderMaxY = collider.maxY ?? Number.POSITIVE_INFINITY;
  // Standing on a finite collider often leaves the computed sole a few ULPs
  // below its top (for example 0.21999999999999986 vs 0.22). Treat that as
  // contact, not penetration, or the tread blocks the next horizontal step.
  const contactEpsilon = 1e-5;
  return (
    verticalRange.maxY > colliderMinY + contactEpsilon &&
    verticalRange.minY < colliderMaxY - contactEpsilon
  );
}

/**
 * True when the capsule feet have cleared the top of a finite-height prop.
 * Full-height blockers (missing maxY) never vault.
 */
export function feetClearColliderTop(
  collider: WorldCollider,
  feetY: number,
  margin = 0.05,
): boolean {
  if (collider.maxY === undefined || !Number.isFinite(collider.maxY)) return false;
  return feetY >= collider.maxY - margin;
}

export function gridToWorld(dungeon: DungeonGrid, cell: GridCell, tileSize: number): WorldPoint {
  return {
    x: (cell.x - (dungeon.width - 1) / 2) * tileSize,
    z: (cell.y - (dungeon.height - 1) / 2) * tileSize,
  };
}

export function worldToGrid(
  dungeon: DungeonGrid,
  position: WorldPoint,
  tileSize: number,
): GridCell {
  return {
    x: Math.floor(position.x / tileSize + dungeon.width / 2),
    y: Math.floor(position.z / tileSize + dungeon.height / 2),
  };
}

/**
 * Alloc-free worldToGrid for hot paths. Writes the grid cell into `out` and
 * returns it. Use this inside per-frame loops; use `worldToGrid` when the caller
 * needs to retain the result across other grid calls.
 */
export function worldToGridInto(
  dungeon: DungeonGrid,
  position: WorldPoint,
  tileSize: number,
  out: GridCell,
): GridCell {
  out.x = Math.floor(position.x / tileSize + dungeon.width / 2);
  out.y = Math.floor(position.z / tileSize + dungeon.height / 2);
  return out;
}

export function canOccupy(
  dungeon: DungeonGrid,
  position: WorldPoint,
  tileSize: number,
  radius: number,
  isBlockedCell?: CellBlocker,
  colliders: readonly WorldCollider[] = [],
  verticalRange?: VerticalCollisionRange,
): boolean {
  const h = dungeon.hiddenRoom;
  if (h && verticalRange && inBreach(dungeon, h, position, tileSize, radius)) {
    if (
      verticalRange.minY < h.sill - 1e-5 ||
      verticalRange.maxY > h.sill + 1.23 ||
      Math.abs(wallSide(dungeon, h, position.x, position.z, tileSize)) + radius > 0.71
    )
      return false;
  }
  const diagonal = radius * Math.SQRT1_2;
  const px = position.x;
  const pz = position.z;
  // Centre + 4 axis + 4 diagonal samples. Written inline (no offset array) so
  // the hot path stays allocation-free. Each sample reuses the module scratch
  // point + cell and reads them immediately.
  // Order matches the original: centre, +X, -X, +Z, -Z, then the 4 diagonals.
  const blocked = isBlockedCell ?? noopCellBlocker;
  // Centre.
  if (!sampleClear(dungeon, px, pz, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px + radius, pz, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px - radius, pz, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px, pz + radius, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px, pz - radius, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px + diagonal, pz + diagonal, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px - diagonal, pz + diagonal, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px + diagonal, pz - diagonal, tileSize, blocked)) return false;
  if (!sampleClear(dungeon, px - diagonal, pz - diagonal, tileSize, blocked)) return false;
  for (let i = 0; i < colliders.length; i += 1) {
    const collider = colliders[i]!;
    if (
      overlapsColliderHeight(collider, verticalRange) &&
      overlapsWorldCollider(position, radius, collider)
    )
      return false;
  }
  return true;
}

const noopCellBlocker: CellBlocker = () => false;

/** Hot-path sample: floors one offset into the shared scratch and tests it. */
function sampleClear(
  dungeon: DungeonGrid,
  x: number,
  z: number,
  tileSize: number,
  isBlockedCell: CellBlocker,
): boolean {
  scratchSamplePoint.x = x;
  scratchSamplePoint.z = z;
  worldToGridInto(dungeon, scratchSamplePoint, tileSize, scratchSampleCell);
  return (
    isFloorCell(dungeon as DungeonData, scratchSampleCell.x, scratchSampleCell.y) &&
    !isBlockedCell(scratchSampleCell)
  );
}

function moveAlongAxis(
  dungeon: DungeonGrid,
  start: WorldPoint,
  axis: "x" | "z",
  distance: number,
  tileSize: number,
  radius: number,
  isBlockedCell?: CellBlocker,
  colliders: readonly WorldCollider[] = [],
  verticalRange?: VerticalCollisionRange,
  walls?: WorldPoint,
): { position: WorldPoint; blocked: boolean } {
  const steps = Math.max(1, Math.ceil(Math.abs(distance) / (tileSize * 0.25)));
  const increment = distance / steps;
  const position = { x: start.x, z: start.z };
  for (let step = 0; step < steps; step += 1) {
    if (axis === "x") position.x += increment;
    else position.z += increment;
    if (!canOccupy(dungeon, position, tileSize, radius, isBlockedCell, colliders, verticalRange)) {
      // A long frame used to return the previous broadphase step, leaving a
      // visible gap before a wall or prop. Refine the final safe fraction so
      // collision stays tight without reducing the fixed travel step.
      const safe = axis === "x" ? position.x - increment : position.z - increment;
      const attempted = axis === "x" ? position.x : position.z;
      let low = 0;
      let high = 1;
      for (let refine = 0; refine < 7; refine += 1) {
        const fraction = (low + high) * 0.5;
        if (axis === "x") position.x = safe + (attempted - safe) * fraction;
        else position.z = safe + (attempted - safe) * fraction;
        if (
          canOccupy(dungeon, position, tileSize, radius, isBlockedCell, colliders, verticalRange)
        ) {
          low = fraction;
        } else {
          high = fraction;
        }
      }
      if (walls) {
        // Inspect the actual rejected face. A diagonal corner, a sealed floor
        // cell or a collider flush with the masonry cannot launch a jump.
        position[axis] = safe + (attempted - safe) * high;
        const sign = Math.sign(increment);
        scratchSamplePoint.x = position.x + (axis === "x" ? sign * radius : 0);
        scratchSamplePoint.z = position.z + (axis === "z" ? sign * radius : 0);
        const cell = worldToGridInto(dungeon, scratchSamplePoint, tileSize, scratchSampleCell);
        if (dungeon.grid[cell.y]?.[cell.x] === WALL && !isBlockedCell?.(cell)) {
          walls[axis] = -sign;
          for (const collider of colliders) {
            if (
              overlapsColliderHeight(collider, verticalRange) &&
              overlapsWorldCollider(position, radius, collider)
            ) {
              walls[axis] = 0;
              break;
            }
          }
        }
      }
      if (axis === "x") position.x = safe + (attempted - safe) * low;
      else position.z = safe + (attempted - safe) * low;
      return { position, blocked: true };
    }
  }
  return { position, blocked: false };
}

export function moveWithCollision(
  dungeon: DungeonGrid,
  start: WorldPoint,
  delta: WorldPoint,
  tileSize: number,
  radius: number,
  isBlockedCell?: CellBlocker,
  colliders: readonly WorldCollider[] = [],
  verticalRange?: VerticalCollisionRange,
  walls?: WorldPoint,
): CollisionResult {
  if (walls) walls.x = walls.z = 0;
  const horizontal = moveAlongAxis(
    dungeon,
    start,
    "x",
    delta.x,
    tileSize,
    radius,
    isBlockedCell,
    colliders,
    verticalRange,
    walls,
  );
  const vertical = moveAlongAxis(
    dungeon,
    horizontal.position,
    "z",
    delta.z,
    tileSize,
    radius,
    isBlockedCell,
    colliders,
    verticalRange,
    walls,
  );
  return { position: vertical.position, blockedX: horizontal.blocked, blockedZ: vertical.blocked };
}

/** Default tile span for static InstancedMesh spatial chunks (PERF-35). */
export const STATIC_PROP_SPATIAL_CHUNK_TILES = 16;

export function spatialChunkCoord(
  cell: GridCell,
  chunkTiles: number = STATIC_PROP_SPATIAL_CHUNK_TILES,
): { cx: number; cy: number } {
  const size = Math.max(1, Math.floor(chunkTiles));
  return {
    cx: Math.floor(cell.x / size),
    cy: Math.floor(cell.y / size),
  };
}

/** Stable key for grouping prop instances into frustum-culled batches. */
export function spatialChunkKey(
  cell: GridCell,
  chunkTiles: number = STATIC_PROP_SPATIAL_CHUNK_TILES,
): string {
  const { cx, cy } = spatialChunkCoord(cell, chunkTiles);
  return `${cx},${cy}`;
}

export function parseSpatialChunkKey(key: string): { cx: number; cy: number } | null {
  const comma = key.indexOf(",");
  if (comma <= 0) return null;
  const cx = Number(key.slice(0, comma));
  const cy = Number(key.slice(comma + 1));
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  return { cx, cy };
}

/** Group placements so each InstancedMesh covers one spatial chunk. */
export function groupBySpatialChunk<T>(
  items: readonly T[],
  cellOf: (item: T) => GridCell,
  chunkTiles: number = STATIC_PROP_SPATIAL_CHUNK_TILES,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = spatialChunkKey(cellOf(item), chunkTiles);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
