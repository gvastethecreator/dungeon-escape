import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";

// The central aisle can run straight across the entrance and exit rooms,
// without a corridor cell. Keep its crossing away from the gate lights.
export function livingPassages(
  dungeon: DungeonData,
  tile: number,
  place: (x: number, z: number, yaw: number, phase: number) => void,
) {
  const { spawn, exit, topology } = dungeon;
  const origin = gridToWorld(dungeon, spawn, tile);
  const gate = gridToWorld(dungeon, exit, tile);
  const used: { x: number; z: number }[] = [];
  function cross(cell: GridCell, dx: number, dz: number) {
    if (!dungeon.grid[cell.y]?.[cell.x]) return;
    const p = gridToWorld(dungeon, cell, tile);
    if (
      Math.hypot(p.x - gate.x, p.z - gate.z) < 7 ||
      Math.hypot(p.x - origin.x, p.z - origin.z) < 10 ||
      used.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 36)
    )
      return;
    used.push(p);
    place(p.x, p.z, Math.atan2(dx, dz), cell.x * 31 + cell.y * 47);
  }
  const dx = exit.x - spawn.x,
    dz = exit.y - spawn.y;
  if (!dx || !dz) {
    // In an eight-tile hall the fourth tile is still inside the arrival
    // pool. The fifth leaves three full tiles before the gate.
    const steps = Math.min(6, Math.max(5, Math.round(Math.hypot(dx, dz) / 2)));
    cross({ x: spawn.x + Math.sign(dx) * steps, y: spawn.y + Math.sign(dz) * steps }, dx, dz);
  }
  if (!topology?.routes) return;
  for (const route of topology.routes) {
    const run = route.filter((c) => topology.corridors[c.y * dungeon.width + c.x]);
    const mid = Math.floor(run.length / 2);
    const a = run[mid - 1],
      b = run[mid];
    if (a && b) cross(b, b.x - a.x, b.y - a.y);
  }
}
