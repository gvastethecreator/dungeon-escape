import { enemyFootRadius } from "./EnemyArchetypes";
import type { EnemySimBody } from "./EnemySim";
import type { DungeonData } from "../dungeon/types";
import { isFloorCell } from "../dungeon/generateDungeon";
import {
  WorldColliderSpatialIndex,
  overlapsWorldCollider,
  type WorldCollider,
  type WorldPoint,
} from "../dungeon/gridCollision";
import { isDoorPassable } from "./DoorOpenPolicy";
import type { StaticDoorActor } from "./StaticDungeonActorTypes";

interface Obstacle extends WorldCollider {
  door?: StaticDoorActor;
  padding?: number;
}

// Separating axes of a box and a swept disc: the two box axes, the normal
// of the stride, and the nearest corner at either end of the stride.
function intersects(
  b: WorldCollider,
  x: number,
  z: number,
  tx: number,
  tz: number,
  r: number,
): boolean {
  if (
    Math.max(x, tx) + r < b.minX ||
    Math.min(x, tx) - r > b.maxX ||
    Math.max(z, tz) + r < b.minZ ||
    Math.min(z, tz) - r > b.maxZ
  )
    return false;
  const dx = tx - x,
    dz = tz - z;
  const nx = x - Math.max(b.minX, Math.min(x, b.maxX)),
    nz = z - Math.max(b.minZ, Math.min(z, b.maxZ));
  if (nx * dx + nz * dz >= 0) return nx * nx + nz * nz <= r * r;
  const ex = tx - Math.max(b.minX, Math.min(tx, b.maxX)),
    ez = tz - Math.max(b.minZ, Math.min(tz, b.maxZ));
  if (ex * dx + ez * dz <= 0) return ex * ex + ez * ez <= r * r;
  const gap =
    Math.abs((b.minX + b.maxX - 2 * x) * dz - (b.minZ + b.maxZ - 2 * z) * dx) -
    (b.maxX - b.minX) * Math.abs(dz) -
    (b.maxZ - b.minZ) * Math.abs(dx);
  return gap <= 0 || gap * gap <= 4 * r * r * (dx * dx + dz * dz);
}

export class EnemyClearance {
  private readonly index: WorldColliderSpatialIndex;
  private readonly nearby: number[] = [];
  gate: WorldCollider | null = null;

  constructor(
    dungeon: DungeonData,
    tileSize: number,
    props: readonly WorldCollider[],
    doors: readonly StaticDoorActor[],
  ) {
    const boxes: Obstacle[] = [...props];
    // Merge solid runs once. Both route shortcuts and real strides use the
    // same swept volume, including corners between diagonal floor cells.
    for (let row = 0; row < dungeon.height; row++) {
      const minZ = (row - dungeon.height / 2) * tileSize;
      for (let col = 0; col < dungeon.width; col++) {
        if (isFloorCell(dungeon, col, row)) continue;
        const minX = (col - dungeon.width / 2) * tileSize;
        while (col + 1 < dungeon.width && !isFloorCell(dungeon, col + 1, row)) col++;
        boxes.push({
          minX,
          maxX: (col + 1 - dungeon.width / 2) * tileSize,
          minZ,
          maxZ: minZ + tileSize,
        });
      }
    }
    for (const door of doors) {
      if (isDoorPassable(door.openness)) continue;
      const { x, z } = door.root.position;
      const sideways = Math.abs(Math.sin(door.root.rotation.y)) > 0.5;
      const halfX = sideways ? 0.2 : tileSize / 2,
        halfZ = sideways ? tileSize / 2 : 0.2;
      boxes.push({ door, minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ });
    }
    this.index = new WorldColliderSpatialIndex(boxes, tileSize * 2);
  }

  private readonly obstacles: Obstacle[] = [];
  private readonly corners = Array.from({ length: 128 }, () => ({
    x: 0,
    z: 0,
    cost: 0,
    estimate: 0,
    first: 0,
  }));

  private readonly blockers: Obstacle[] = Array.from({ length: 8 }, () => ({
    minX: 0,
    maxX: 0,
    minZ: 0,
    maxZ: 0,
  }));
  private blockerCount = 0;

  private visible(from: WorldPoint, to: WorldPoint, r: number): boolean {
    for (let i = 0; i < this.blockerCount; i++) {
      const box = this.blockers[i]!;
      if (intersects(box, from.x, from.z, to.x, to.z, r + box.padding!)) return false;
    }
    return this.clear(from, to.x, to.z, r, true);
  }

  // Around dense furniture a usable passage can fall entirely between
  // sampled lanes. Search just the nearby corners with this body's radius.
  detourInto(
    start: WorldPoint,
    goal: WorldPoint,
    r: number,
    out: WorldPoint,
    peers?: readonly EnemySimBody[],
  ): boolean {
    const span = 4.8;
    this.index.queryAabbInto(
      Math.min(start.x, goal.x) - span,
      Math.max(start.x, goal.x) + span,
      Math.min(start.z, goal.z) - span,
      Math.max(start.z, goal.z) + span,
      this.obstacles,
    );
    if (this.gate) this.obstacles.push(this.gate);
    this.blockerCount = 0;
    if (peers)
      for (const other of peers) {
        const { x, z } = other.position;
        const padding = enemyFootRadius(other.kind);
        const distance = Math.hypot(x - start.x, z - start.z);
        if (
          other.defeated ||
          other.phaseVisibility < 0.2 ||
          distance <= r + padding ||
          distance > 2
        )
          continue;
        const box = this.blockers[this.blockerCount++]!;
        box.minX = box.maxX = x;
        box.minZ = box.maxZ = z;
        box.padding = padding;
        this.obstacles.push(box);
        if (this.blockerCount === this.blockers.length) break;
      }
    const nodes = this.corners;
    const origin = nodes[0]!;
    origin.x = start.x;
    origin.z = start.z;
    origin.cost = 0;
    origin.first = 0;
    origin.estimate = 0;
    let count = 1;
    for (const box of this.obstacles) {
      if (box.door) continue;
      const pad = r + 0.006 + (box.padding ?? 0);
      for (let i = 0; i < 8 && count < nodes.length; i++) {
        const p = nodes[count]!;
        // Two tangent points per corner let a disc round a diagonal gap
        // which the corner of a square footprint would clip.
        const offsetX = i & 4 ? pad : pad * (Math.SQRT2 - 1);
        const offsetZ = i & 4 ? pad * (Math.SQRT2 - 1) : pad;
        p.x = i & 1 ? box.maxX + offsetX : box.minX - offsetX;
        p.z = i & 2 ? box.maxZ + offsetZ : box.minZ - offsetZ;
        if (Math.abs(p.x - start.x) > 14 || Math.abs(p.z - start.z) > 14 || !this.visible(p, p, r))
          continue;
        p.cost = Infinity;
        p.estimate = Math.hypot(p.x - goal.x, p.z - goal.z);
        count++;
      }
    }
    for (;;) {
      let best = Infinity,
        next = -1;
      for (let i = 0; i < count; i++) {
        const node = nodes[i]!;
        if (node.cost + node.estimate < best) {
          next = i;
          best = node.cost + node.estimate;
        }
      }
      if (next < 0) return false;
      const from = nodes[next]!;
      from.estimate = Infinity;
      if (next && this.visible(from, goal, r)) {
        const first = nodes[from.first]!;
        out.x = first.x;
        out.z = first.z;
        return true;
      }
      for (let i = 1; i < count; i++) {
        const to = nodes[i]!;
        if (to.estimate === Infinity || to.cost <= from.cost) continue;
        const dx = from.x - to.x,
          dz = from.z - to.z;
        const cost = from.cost + Math.sqrt(dx * dx + dz * dz);
        if (cost >= to.cost || !this.visible(from, to, r)) continue;
        to.cost = cost;
        to.first = from.first || i;
      }
    }
  }

  // The floor can extend under props, but not through masonry or closed doors.
  wallsAround(p: WorldPoint, radius: number, out: WorldCollider[]) {
    this.index.queryAroundInto(p, radius, out);
    let count = 0;
    for (const box of out as Obstacle[]) {
      if (box.maxY !== undefined || (box.door && isDoorPassable(box.door.openness))) continue;
      if (overlapsWorldCollider(p, radius, box)) out[count++] = box;
    }
    out.length = count;
    if (this.gate && overlapsWorldCollider(p, radius, this.gate)) out.push(this.gate);
  }

  clear(p: WorldPoint, x: number, z: number, radius: number, planning = false): boolean {
    if (this.gate && intersects(this.gate, p.x, p.z, x, z, radius)) return false;
    this.index.queryAabbIndicesInto(
      Math.min(p.x, x) - radius,
      Math.max(p.x, x) + radius,
      Math.min(p.z, z) - radius,
      Math.max(p.z, z) + radius,
      this.nearby,
    );
    for (const index of this.nearby) {
      const box = this.index.colliders[index] as Obstacle;
      // Automatic doors admit routes. Wait for the leaves before crossing.
      if (box.door && (planning || isDoorPassable(box.door.openness))) continue;
      if (intersects(box, p.x, p.z, x, z, radius)) return false;
    }
    return true;
  }
}
