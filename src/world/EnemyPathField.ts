import { EnemyClearance } from "./EnemyClearance";
import type { StaticDoorActor } from "./StaticDungeonActorTypes";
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
  readonly clearance: EnemyClearance;
  private readonly sample = { x: 0, z: 0 };
  private readonly gateCells: Uint8Array;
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

  constructor(
    dungeon: DungeonData,
    tileSize: number,
    colliders: readonly WorldCollider[],
    doors: readonly StaticDoorActor[] = [],
    radius = MAX_ENEMY_FOOT_RADIUS,
  ) {
    this.clearance = new EnemyClearance(dungeon, tileSize, colliders, doors);
    this.width = dungeon.width * LANES;
    this.height = dungeon.height * LANES;
    this.stride = tileSize / LANES;
    this.offsets = [1, -1, this.width, -this.width];
    const size = this.width * this.height;
    this.open = new Uint8Array(size);
    this.gateCells = new Uint8Array(size);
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

  setGate(gate: WorldCollider | null): void {
    if (gate === this.clearance.gate) return;
    this.clearance.gate = gate;
    this.goal = -1;
    this.gateCells.fill(0);
    if (!gate) return;
    const r = MAX_ENEMY_FOOT_RADIUS;
    for (let y = this.row(gate.minZ - r); y <= this.row(gate.maxZ + r); y++) {
      for (let x = this.col(gate.minX - r); x <= this.col(gate.maxX + r); x++) {
        const i = y * this.width + x;
        this.center(i, this.sample);
        if (overlapsWorldCollider(this.sample, r, gate)) this.gateCells[i] = 1;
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
        if (
          !this.open[next] ||
          this.gateCells[next] ||
          this.distances[next] !== -1 ||
          this.blocked(cell, next)
        )
          continue;
        this.distances[next] = this.distances[cell]! + 1;
        this.queue[this.end++] = next;
      }
    }
  }

  travelDistance(point: WorldPoint): number {
    const cell = this.index(point);
    this.expandTo(cell);
    const steps = this.distances[cell]!;
    return steps > 0 ? steps * this.stride : Infinity;
  }

  reachable(point: WorldPoint): boolean {
    return Number.isFinite(this.travelDistance(point));
  }

  // The closest lane may lie inside furniture, even though the feet are
  // clear. Pick a reachable point from the actual position, not from that
  // lane's centre. Looking ahead across several links cuts open corners.
  steerInto(position: WorldPoint, target: WorldPoint, radius: number, out: WorldPoint): boolean {
    this.aimAt(target);
    if (!this.open[this.pending] || this.gateCells[this.pending]) {
      let nearest = Infinity;
      const origin = this.pending;
      for (let row = -2; row <= 2; row++)
        for (let col = -2; col <= 2; col++) {
          const i = origin + row * this.width + col;
          if (!this.open[i] || this.gateCells[i]) continue;
          this.center(i, this.sample);
          const distance = Math.hypot(this.sample.x - target.x, this.sample.z - target.z);
          if (
            distance < nearest &&
            this.clearance.clear(target, this.sample.x, this.sample.z, 0, true)
          ) {
            nearest = distance;
            this.pending = i;
          }
        }
    }
    const cell = this.index(position);
    this.expandTo(cell);
    const stepsToGoal = this.distances[cell]!;
    const direct = Math.hypot(target.x - position.x, target.z - position.z);
    if (
      direct < 12 &&
      (stepsToGoal < 0 || stepsToGoal * this.stride > direct * 1.6 + 1) &&
      this.clearance.detourInto(position, target, radius, out)
    )
      return true;
    let best = Infinity;
    for (let row = -3; row <= 3; row++)
      for (let col = -3; col <= 3; col++) {
        const i = cell + row * this.width + col;
        const steps = this.distances[i];
        if (steps === undefined || steps < 0 || steps >= best) continue;
        this.center(i, this.sample);
        const travel = Math.hypot(position.x - this.sample.x, position.z - this.sample.z);
        if (travel < 0.06) continue;
        const score = steps + (travel * 0.8) / this.stride;
        if (
          score >= best ||
          !this.clearance.clear(position, this.sample.x, this.sample.z, radius, true)
        )
          continue;
        best = score;
        out.x = this.sample.x;
        out.z = this.sample.z;
      }
    return best < Infinity;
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
