import { floodFill, FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";

const routes = new WeakMap<DungeonData, Int32Array>();

/** Follow decreasing distances, skipping steps only when the whole lane is clear.
 * Four samples across the player's footprint keep the needle off blind corners. */
export function gateBearing(d: DungeonData, x: number, y: number): number | null {
  let distance = routes.get(d);
  if (!distance) {
    distance = floodFill(d.grid, d.exit).distances;
    routes.set(d, distance);
  }
  const w = d.width;
  let i = Math.floor(y) * w + Math.floor(x),
    steps = distance[i] ?? -1;
  if (steps < 0) return null;
  let tx = d.exit.x + 0.5,
    ty = d.exit.y + 0.5;
  for (let n = 0; n < 10 && steps > 0; n++) {
    steps--;
    if (distance[i - 1] === steps) i--;
    else if (distance[i + 1] === steps) i++;
    else if (distance[i - w] === steps) i -= w;
    else i += w;
    const u = (i % w) + 0.5,
      v = Math.floor(i / w) + 0.5;
    if (n > 0 && !clearLane(d, x, y, u - x, v - y)) break;
    tx = u;
    ty = v;
  }
  return Math.atan2(tx - x, y - ty);
}

function clearLane(d: DungeonData, x: number, y: number, dx: number, dy: number) {
  const count = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 5);
  for (let j = 1; j < count; j++) {
    const a = x + (dx * j) / count,
      b = y + (dy * j) / count;
    const l = Math.floor(a - 0.17),
      r = Math.floor(a + 0.17),
      t = d.grid[Math.floor(b - 0.17)],
      s = d.grid[Math.floor(b + 0.17)];
    if (t?.[l] !== FLOOR || t[r] !== FLOOR || s?.[l] !== FLOOR || s[r] !== FLOOR) return false;
  }
  return true;
}

export class GateCompass {
  private last = NaN;
  private x = NaN;
  private y = NaN;
  private aim: number | null = null;
  private floor?: DungeonData;
  constructor(private readonly dial: HTMLElement) {}
  sync(
    d: DungeonData,
    position: { x: number; z: number },
    yaw: number,
    active: boolean,
    mirror: boolean,
  ) {
    if (!active) {
      if (!this.dial.hidden) this.dial.hidden = true;
      this.last = NaN;
      return;
    }
    const x = position.x / WORLD_TILE_SIZE + d.width / 2,
      y = position.z / WORLD_TILE_SIZE + d.height / 2;
    if (this.floor !== d || Math.abs(this.x - x) > 0.04 || Math.abs(this.y - y) > 0.04) {
      this.floor = d;
      this.x = x;
      this.y = y;
      this.aim = gateBearing(d, x, y);
    }
    if (this.aim === null) {
      if (!this.dial.hidden) this.dial.hidden = true;
      return;
    }
    const degrees = Math.round(((this.aim + yaw) * (mirror ? -180 : 180)) / Math.PI);
    const previous = this.last;
    const next = Number.isNaN(previous)
      ? degrees
      : degrees + 360 * Math.round((previous - degrees) / 360);
    if (next === previous) return;
    this.last = next;
    this.dial.style.setProperty("--bearing", next + "deg");
    this.dial.classList.toggle("aligned", Math.abs(next - 360 * Math.round(next / 360)) <= 12);
    if (this.dial.hidden) this.dial.hidden = false;
  }
}
