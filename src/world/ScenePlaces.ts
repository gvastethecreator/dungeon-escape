import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import { selectKeyPlacements } from "./KeyPlacement";

const shrines = ["altar", "cell", "remains", "table"] as const;
const trades = ["workshop", "store", "nest", "archive", "workbench", "vigil"] as const;
export interface ScenePlace {
  readonly kind:
    | (typeof shrines)[number]
    | (typeof trades)[number]
    | "arrival"
    | "camp"
    | "barricade";
  readonly x: number;
  readonly z: number;
  /** Radians about Y. Local +Z faces into the room. */
  readonly yaw: number;
}

// Work from the immutable floor plan so lighting and set dressing agree even
// when their batches are built in a different order.
export function scenePlaces(dungeon: DungeonData, tileSize: number): readonly ScenePlace[] {
  const { spawn, exit, grid, rooms, seedHash } = dungeon;
  const places: ScenePlace[] = [];
  const keys = selectKeyPlacements(dungeon);
  const direction = Math.atan2(exit.x - spawn.x, exit.y - spawn.y);
  const fx = Math.sin(direction),
    fy = Math.cos(direction);
  const side = seedHash & 1 ? 1 : -1;
  const assigned = new Map<number, ScenePlace["kind"]>();
  let trade = 0;
  for (const room of [...rooms].sort(
    (a, b) => Number(b.role === "entrance") - Number(a.role === "entrance"),
  )) {
    const entry = room.role === "entrance",
      gate = room.role === "exit";
    const key = keys.findIndex((k) => k.room.id === room.id);
    const center = entry ? spawn : gate ? exit : (keys[key]?.cell ?? room.center);
    let best = -Infinity;
    let seat: GridCell | undefined;
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) {
        if (!grid[y]?.[x]) continue;
        const dx = x - center.x,
          dy = y - center.y;
        if (!dx || !dy || (dungeon.shotgunSeat?.x === x && dungeon.shotgunSeat.y === y)) continue;
        const wall = !grid[y]?.[x + Math.sign(dx)] || !grid[y + Math.sign(dy)]?.[x];
        const occupied = dungeon.decoration?.some((p) => p.x === x && p.y === y);
        const forward = dx * fx + dy * fy;
        const across = (dx * fy - dy * fx) * side;
        const distance =
          entry || gate
            ? Math.hypot(forward - (entry ? 1 : -2), across - 1)
            : Math.abs(Math.hypot(dx, dy) - 2.25);
        const score =
          (wall && !entry ? 1 : 0) -
          distance -
          (occupied ? 5 : 0) +
          0.18 * Math.sin(x * 13 + y * 31 + seedHash);
        if (score > best) {
          best = score;
          seat = { x, y };
        }
      }
    }
    if (!seat) continue;
    let kind: ScenePlace["kind"] = entry
      ? "camp"
      : gate
        ? "barricade"
        : key >= 0
          ? shrines[key]!
          : trades[(trade++ + (seedHash >>> 0)) % trades.length]!;
    if (!entry && !gate && key < 0) {
      const neighbours = new Set(
        dungeon.topology?.doorways
          .filter((d) => d.roomId === room.id)
          .map((d) => assigned.get(d.connectedRoomId)),
      );
      for (let i = 0; i < trades.length && neighbours.has(kind); i++)
        kind = trades[(trade++ + (seedHash >>> 0)) % trades.length]!;
    }
    assigned.set(room.id, kind);
    const p = gridToWorld(dungeon, seat, tileSize);
    const yaw = Math.atan2(center.x - seat.x, center.y - seat.y);
    if (entry) {
      // Pull the bedroll inside the initial field of view, beside the lane.
      p.x += (fx * 0.23 - fy * side * 0.28) * tileSize;
      p.z += (fy * 0.23 + fx * side * 0.28) * tileSize;
    }
    places.push({ kind, ...p, yaw });
  }
  return places;
}
