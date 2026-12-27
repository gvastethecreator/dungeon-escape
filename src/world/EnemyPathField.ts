import { MAX_ENEMY_FOOT_RADIUS } from "./EnemyArchetypes";
import { isFloorCell } from "../dungeon/generateDungeon";
import {
  gridToWorld,
  overlapsWorldCollider,
  type WorldPoint,
  type WorldCollider,
} from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";

// A pillar can block the centre of a tile while both sides remain passable.
// Sample three lanes per tile, including the centre, for all pursuers on this map.
const LANES = 3;
export class EnemyPathField {
  private readonly width: number;
  private readonly height: number;
  private readonly stride: number;
  private readonly open: Uint8Array;
  // At index i, bit 1 closes i → east, bit 2 closes i → south.
  private readonly blockedEdges: Uint8Array;
  private readonly distances: Int32Array;
  private readonly queue: Int32Array;
  private readonly offsets: number[];
  private goal = -1;
  private pending = -1;
  private head = 0;
  private end = 0;
  readonly candidates: WorldPoint[] = [];

  constructor(dungeon: DungeonData, tileSize: number, colliders: readonly WorldCollider[]) {
    this.width = dungeon.width * LANES;
    this.height = dungeon.height * LANES;
    this.stride = tileSize / LANES;
    this.offsets = [1, -1, this.width, -this.width];
    const size = this.width * this.height;
    this.open = new Uint8Array(size);
    this.blockedEdges = new Uint8Array(size);
    this.distances = new Int32Array(size).fill(-1);
    this.queue = new Int32Array(size);
    for (let y = 0; y < dungeon.height; y++) {
      for (let x = 0; x < dungeon.width; x++) {
        if (!isFloorCell(dungeon, x, y)) continue;
        for (let row = 0; row < LANES; row++) {
          const i = (y * LANES + row) * this.width + x * LANES;
          this.open.fill(1, i, i + LANES);
        }
        this.candidates.push(gridToWorld(dungeon, { x, y }, tileSize));
      }
    }
    const point = { x: 0, z: 0 };
    // All hunters share one field. A routed lane must admit the largest torso.
    const radius = MAX_ENEMY_FOOT_RADIUS;
    for (const box of colliders) {
      const right = Math.min(this.width - 1, this.col(box.maxX + radius));
      const bottom = Math.min(this.height - 1, this.row(box.maxZ + radius));
      for (let row = Math.max(0, this.row(box.minZ - radius) - 1); row <= bottom; row++) {
        for (let col = Math.max(0, this.col(box.minX - radius) - 1); col <= right; col++) {
          const i = row * this.width + col;
          this.center(i, point);
          if (overlapsWorldCollider(point, radius, box)) this.open[i] = 0;
          // A thin prop can cross a link even if both endpoints are clear.
          const x = point.x;
          point.x = Math.max(x, Math.min(x + this.stride, box.minX));
          if (overlapsWorldCollider(point, radius, box))
            this.blockedEdges[i] = this.blockedEdges[i]! | 1;
          point.x = x;
          point.z = Math.max(point.z, Math.min(point.z + this.stride, box.minZ));
          if (overlapsWorldCollider(point, radius, box))
            this.blockedEdges[i] = this.blockedEdges[i]! | 2;
        }
      }
    }
  }

  private col(x: number): number {
    return Math.floor(x / this.stride + this.width / 2);
  }
  private row(z: number): number {
    return Math.floor(z / this.stride + this.height / 2);
  }
  private index(p: WorldPoint): number {
    return this.row(p.z) * this.width + this.col(p.x);
  }
  private center(i: number, out: WorldPoint): void {
    out.x = ((i % this.width) + 0.5 - this.width / 2) * this.stride;
    out.z = (Math.floor(i / this.width) + 0.5 - this.height / 2) * this.stride;
  }

  private blocked(cell: number, next: number): boolean {
    const horizontal = Math.abs(cell - next) === 1;
    const start = Math.min(cell, next);
    if (horizontal && start % this.width === this.width - 1) return true;
    return (this.blockedEdges[start]! & (horizontal ? 1 : 2)) !== 0;
  }

  /** Only flood when an obstructed hunter needs a route or a spawn is requested. */
  aimAt(player: WorldPoint): void {
    this.pending = this.index(player);
  }
  // Resume the same breadth-first search for farther actors. Once a cell
  // has a distance, all shorter paths to neighbouring cells are known.
  private expandTo(target: number): void {
    if (this.pending !== this.goal) {
      this.goal = this.pending;
      this.distances.fill(-1);
      this.distances[this.goal] = 0;
      this.queue[0] = this.goal;
      this.head = 0;
      this.end = 1;
    }
    while (this.head < this.end && this.distances[target] === -1) {
      const cell = this.queue[this.head++]!;
      for (const offset of this.offsets) {
        const next = cell + offset;
        if (!this.open[next] || this.distances[next] !== -1 || this.blocked(cell, next)) continue;
        this.distances[next] = this.distances[cell]! + 1;
        this.queue[this.end++] = next;
      }
    }
  }

  reachable(point: WorldPoint): boolean {
    const cell = this.index(point);
    this.expandTo(cell);
    return this.distances[cell]! > 0;
  }

  nextStepInto(position: WorldPoint, out: WorldPoint): boolean {
    const cell = this.index(position);
    this.expandTo(cell);
    const here = this.distances[cell]!;
    if (here === 0) return false;
    let best = here < 0 ? Infinity : here;
    let next = -1;
    for (const offset of this.offsets) {
      const candidate = cell + offset;
      const steps = this.distances[candidate]!;
      if (steps === undefined || steps < 0 || steps >= best || this.blocked(cell, candidate))
        continue;
      next = candidate;
      best = steps;
    }
    if (next < 0) return false;
    this.center(next, out);
    return true;
  }
}
