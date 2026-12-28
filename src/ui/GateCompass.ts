import type { GateNeedle } from "./GateNeedle";
import { gateRoute } from "../world/GatePassage";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";

const routes = new WeakMap<DungeonData, ReturnType<typeof gateRoute>>();

/** Follow decreasing distances, skipping steps only when the whole lane is clear.
 * Four samples across the player's footprint keep the needle off blind corners. */
export function gateBearing(d: DungeonData, x: number, y: number): number | null {
  let route = routes.get(d);
  if (!route) {
    route = gateRoute(d);
    routes.set(d, route);
  }
  const { front, grid, distances: distance } = route;
  const w = d.width;
  let i = Math.floor(y) * w + Math.floor(x),
    steps = distance[i] ?? -1;
  // Once on the approach tile, the waypoint behind the player is no longer useful.
  if (steps === 0 || i === d.exit.y * w + d.exit.x)
    return Math.atan2(d.exit.x + 0.5 - x, y - d.exit.y - 0.5);
  if (steps < 0) return null;
  let tx = front.x + 0.5,
    ty = front.y + 0.5;
  for (let n = 0; n < 10 && steps > 0; n++) {
    steps--;
    if (distance[i - 1] === steps) i--;
    else if (distance[i + 1] === steps) i++;
    else if (distance[i - w] === steps) i -= w;
    else i += w;
    const u = (i % w) + 0.5,
      v = Math.floor(i / w) + 0.5;
    if (n > 0 && !clearLane(grid, x, y, u - x, v - y)) break;
    tx = u;
    ty = v;
  }
  return Math.atan2(tx - x, y - ty);
}

function clearLane(grid: DungeonData["grid"], x: number, y: number, dx: number, dy: number) {
  const count = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 5);
  for (let j = 1; j < count; j++) {
    const a = x + (dx * j) / count,
      b = y + (dy * j) / count;
    const l = Math.floor(a - 0.17),
      r = Math.floor(a + 0.17),
      t = grid[Math.floor(b - 0.17)],
      s = grid[Math.floor(b + 0.17)];
    if (t?.[l] !== FLOOR || t[r] !== FLOOR || s?.[l] !== FLOOR || s[r] !== FLOOR) return false;
  }
  return true;
}

export class GateCompass {
  private last = NaN;
  private heading = 0;
  private x = NaN;
  private y = NaN;
  private aim: number | null = null;
  private floor?: DungeonData;
  constructor(private readonly dial: Pick<GateNeedle, "hidden" | "point">) {}
  sync(
    d: DungeonData,
    position: { x: number; z: number },
    yaw: number,
    active: boolean,
    mirror: boolean,
    delta = 0,
  ) {
    if (!active) {
      if (!this.dial.hidden) this.dial.hidden = true;
      this.last = NaN;
      return;
    }
    const x = position.x / WORLD_TILE_SIZE + d.width / 2,
      y = position.z / WORLD_TILE_SIZE + d.height / 2;
    if (this.floor !== d || Math.abs(this.x - x) > 0.04 || Math.abs(this.y - y) > 0.04) {
      if (this.floor !== d) this.last = NaN;
      this.floor = d;
      this.x = x;
      this.y = y;
      this.aim = gateBearing(d, x, y);
    }
    if (this.aim === null) {
      if (!this.dial.hidden) this.dial.hidden = true;
      this.last = NaN;
      return;
    }
    // Dampen waypoint changes, but track the camera immediately. Both
    // angles take the short path through the seam, including in a mirror.
    const first = Number.isNaN(this.last);
    const gap = nearest(this.aim, this.heading) - this.heading;
    this.heading =
      first || !delta || Math.abs(gap) < 0.001
        ? this.aim
        : this.heading + gap * (1 - Math.exp(-16 * delta));
    const angle = (this.heading + yaw) * (mirror ? -1 : 1);
    const next = first ? angle : nearest(angle, this.last);
    if (Math.abs(next - this.last) < 0.0005) return;
    this.last = next;
    this.dial.point(next);
    if (this.dial.hidden) this.dial.hidden = false;
  }
}

const turn = 2 * Math.PI;
function nearest(angle: number, previous: number): number {
  return angle + turn * Math.round((previous - angle) / turn);
}
