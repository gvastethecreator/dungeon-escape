import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import type { DungeonData, LiquidMasks } from "../dungeon/types";
import { hasGridLineOfSight } from "../world/LightOcclusion";
import type { AudioPosition } from "./GameAudio";

interface Door {
  center: AudioPosition;
  acrossX: boolean;
  leaf: { openness: number };
}

export type RoomSize = "corridor" | "room" | "hall";

export class AcousticMap {
  constructor(
    readonly map: DungeonData,
    readonly tile: number,
    private readonly doors: readonly Door[],
    private readonly liquids: LiquidMasks | undefined,
    readonly floorY: number,
    readonly hangingIron: readonly AudioPosition[] = [],
  ) {}

  sizeAt(p: AudioPosition): RoomSize {
    const { x, y } = worldToGrid(this.map, p, this.tile);
    const id = this.map.topology?.roomIds[y * this.map.width + x];
    const room =
      id === undefined
        ? this.map.rooms.find(
            (r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height,
          )
        : this.map.rooms.find((r) => r.id === id);
    if (!room || Math.min(room.width, room.height) <= 3) return "corridor";
    return room.width * room.height >= 80 ? "hall" : "room";
  }

  // Only called when an acoustic frame arrives or a voice starts.
  obstruction(from: AudioPosition, to: AudioPosition): number {
    if (!hasGridLineOfSight(this.map, from, to, this.tile)) return 1;
    let loss = 0;
    for (const { center, acrossX, leaf } of this.doors) {
      if (leaf.openness >= 0.98) continue;
      const a = acrossX ? from.x - center.x : from.z - center.z;
      const b = acrossX ? to.x - center.x : to.z - center.z;
      if (a * b >= 0 || Math.abs(b) < 0.05) continue;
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
    const { x, y } = worldToGrid(this.map, p, this.tile);
    return this.wet(x, y);
  }

  nearestWater(p: AudioPosition): AudioPosition | undefined {
    if (!this.liquids) return;
    const cell = worldToGrid(this.map, p, this.tile);
    let nearest: AudioPosition | undefined;
    let best = 9;
    for (let y = cell.y - 4; y <= cell.y + 4; y++) {
      for (let x = cell.x - 4; x <= cell.x + 4; x++) {
        if (!this.wet(x, y)) continue;
        const point = gridToWorld(this.map, { x, y }, this.tile);
        const distance = Math.hypot(p.x - point.x, p.z - point.z);
        if (distance >= best) continue;
        best = distance;
        nearest = { ...point, y: this.floorY + 0.08 };
      }
    }
    return nearest;
  }
}
