import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld, worldToGrid, worldToGridInto } from "../dungeon/gridCollision";
import type { DungeonData, LiquidMasks } from "../dungeon/types";
import { hasGridLineOfSight } from "../world/LightOcclusion";
import { RoomField } from "./RoomField";
import type { AudioPosition } from "./GameAudio";

interface Door {
  center: AudioPosition;
  acrossX: boolean;
  leaf: { openness: number };
}

export class AcousticMap {
  constructor(
    readonly map: DungeonData,
    readonly tile: number,
    private readonly doors: readonly Door[],
    private readonly liquids: LiquidMasks | undefined,
    readonly floorY: number,
    readonly hangingIron: readonly AudioPosition[] = [],
    readonly hearth?: AudioPosition,
  ) {
    this.field = new RoomField(map, tile);
    this.parent = new Int32Array(map.width * map.height);
    this.queue = new Int32Array(this.parent.length);
  }
  readonly field: RoomField;
  private readonly parent: Int32Array;
  private readonly queue: Int32Array;
  private origin = -1;
  private readonly bend = { x: 0, z: 0 };
  private readonly waterCell = { x: 0, y: 0 };
  private readonly waterPoint = { x: 0, y: 0, z: 0 };
  // Consumed immediately by the mixer. Reuse this scratch position for
  // every voice and the same bounded shortest-path tree for a listener cell.
  readonly arrival: AudioPosition = { x: 0, y: 0, z: 0 };
  private routes(origin: number): void {
    const { grid, width } = this.map;
    this.origin = origin;
    this.parent.fill(-1);
    this.queue[0] = origin;
    this.parent[origin] = origin;
    let end = 1;
    const radius = Math.ceil(32 / this.tile);
    for (let i = 0; i < end; i++) {
      const at = this.queue[i]!;
      const x = at % width,
        z = Math.floor(at / width);
      if (Math.abs(x - (origin % width)) + Math.abs(z - Math.floor(origin / width)) >= radius)
        continue;
      for (let k = 0; k < 4; k++) {
        const next = at + (k === 0 ? 1 : k === 1 ? -1 : k === 2 ? width : -width);
        if (
          this.parent[next] !== -1 ||
          Math.abs((next % width) - x) > 1 ||
          !grid[Math.floor(next / width)]?.[next % width]
        )
          continue;
        this.parent[next] = at;
        this.queue[end++] = next;
      }
    }
  }

  obstruction(from: AudioPosition, to: AudioPosition): number {
    const a = this.arrival;
    a.x = to.x;
    a.y = to.y;
    a.z = to.z;
    if (hasGridLineOfSight(this.map, from, to, this.tile)) return this.doorLoss(from, to);
    const origin = this.field.index(from);
    if (origin !== this.origin) this.routes(origin);
    const target = this.field.index(to);
    let at = target;
    if (this.parent[at] === undefined || this.parent[at] === -1) return 1;
    const { width, height } = this.map;
    const b = this.bend;
    let travel = 0,
      door = 0;
    while (at !== origin) {
      b.x = ((at % width) - (width - 1) / 2) * this.tile;
      b.z = (Math.floor(at / width) - (height - 1) / 2) * this.tile;
      if (at !== target && hasGridLineOfSight(this.map, from, b, this.tile)) break;
      at = this.parent[at]!;
      const x = ((at % width) - (width - 1) / 2) * this.tile;
      const z = (Math.floor(at / width) - (height - 1) / 2) * this.tile;
      travel += Math.hypot(x - a.x, z - a.z);
      b.x = x;
      b.z = z;
      door = Math.max(door, this.doorLoss(a, b));
      a.x = x;
      a.z = z;
    }
    const dx = b.x - from.x,
      dz = b.z - from.z;
    const scale = 1 + travel / Math.max(0.1, Math.hypot(dx, dz));
    a.x = from.x + dx * scale;
    a.z = from.z + dz * scale;
    door = Math.max(door, this.doorLoss(from, b));
    return Math.min(1, 0.48 + travel * 0.023 + door * 0.47);
  }

  private doorLoss(from: { x: number; z: number }, to: { x: number; z: number }): number {
    let loss = 0;
    for (let i = 0; i < this.doors.length; i++) {
      const { center, acrossX, leaf } = this.doors[i]!;
      if (leaf.openness >= 0.98) continue;
      const a = acrossX ? from.x - center.x : from.z - center.z;
      const b = acrossX ? to.x - center.x : to.z - center.z;
      if (a * b > 0 || Math.abs(a - b) < 0.001) continue;
      const fraction = a / (a - b);
      const offset = acrossX
        ? from.z + (to.z - from.z) * fraction - center.z
        : from.x + (to.x - from.x) * fraction - center.x;
      if (Math.abs(offset) <= this.tile * 0.51) loss = Math.max(loss, 0.78 * (1 - leaf.openness));
    }
    return loss;
  }

  // Sample nearby masonry only when an irregular event is due.
  masonry(p: AudioPosition, above: boolean, distant: boolean): AudioPosition | undefined {
    const cell = worldToGrid(this.map, p, this.tile);
    const points: AudioPosition[] = [];
    const radius = Math.ceil((distant ? 18 : 9) / this.tile);
    for (let y = cell.y - radius; y <= cell.y + radius; y++) {
      for (let x = cell.x - radius; x <= cell.x + radius; x++) {
        if (this.map.grid[y]?.[x] !== WALL) continue;
        const point = gridToWorld(this.map, { x, y }, this.tile);
        const d = Math.hypot(p.x - point.x, p.z - point.z);
        if (d < (distant ? 10 : 1.5) || d > (distant ? 18 : 9)) continue;
        points.push({ ...point, y: this.floorY + (above ? 4.5 : 1.2) });
      }
    }
    return points[Math.floor(Math.random() * points.length)];
  }

  private wet(x: number, y: number): boolean {
    if (!this.liquids || x < 0 || x >= this.map.width || y < 0 || y >= this.map.height)
      return false;
    const i = y * this.map.width + x;
    return !!(this.liquids.pools[i] || this.liquids.lakes[i]);
  }

  waterAt(p: AudioPosition): boolean {
    const { x, y } = worldToGridInto(this.map, p, this.tile, this.waterCell);
    return this.wet(x, y);
  }

  nearestWater(p: AudioPosition): AudioPosition | undefined {
    if (!this.liquids) return;
    const cell = worldToGridInto(this.map, p, this.tile, this.waterCell);
    let nearest: AudioPosition | undefined;
    let best = 9;
    for (let y = cell.y - 4; y <= cell.y + 4; y++) {
      for (let x = cell.x - 4; x <= cell.x + 4; x++) {
        if (!this.wet(x, y)) continue;
        const wx = (x - (this.map.width - 1) / 2) * this.tile;
        const wz = (y - (this.map.height - 1) / 2) * this.tile;
        const distance = Math.hypot(p.x - wx, p.z - wz);
        if (distance >= best) continue;
        best = distance;
        nearest = this.waterPoint;
        nearest.x = wx;
        nearest.z = wz;
        nearest.y = this.floorY + 0.08;
      }
    }
    return nearest;
  }
}
