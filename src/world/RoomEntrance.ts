import { isFloorCell } from "../dungeon/generateDungeon";
import { gridToWorld, type WorldCollider, type WorldPoint } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { WORLD_TILE_SIZE as tile } from "./WorldMetrics";

export interface RoomEntrance {
  yaw: number;
  depth: number;
}

/**
 * Look inward from a blind wall. Only the view travels to spawn. In particular,
 * never carve a cell, move a prop, or explore a tile on the player's behalf.
 */
export function findRoomEntrance(
  dungeon: DungeonData,
  solids: readonly WorldCollider[],
  actors: readonly { position: WorldPoint }[],
): RoomEntrance {
  const { spawn, exit } = dungeon;
  const origin = gridToWorld(dungeon, spawn, tile);
  const barriers = solids.slice();
  for (const { position: p } of actors) {
    barriers.push({ minX: p.x - 0.7, maxX: p.x + 0.7, minZ: p.z - 0.7, maxZ: p.z + 0.7 });
  }

  let best = -Infinity;
  let yaw = 0;
  let depth = 0;
  for (const [x, z] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const) {
    let cells = 0;
    while (isFloorCell(dungeon, spawn.x + x * (cells + 1), spawn.y + z * (cells + 1))) cells++;
    const wall = (cells + 0.5) * tile;
    let behind = wall;
    let ahead = 0;
    while (ahead < 5 && isFloorCell(dungeon, spawn.x - x * (ahead + 1), spawn.y - z * (ahead + 1)))
      ahead++;
    let view = (ahead + 0.5) * tile;
    for (const box of barriers) {
      if ((box.maxY ?? Infinity) < 0.2) continue;
      const side = x ? origin.z : origin.x;
      if (side < (x ? box.minZ : box.minX) - 0.5 || side > (x ? box.maxZ : box.maxX) + 0.5)
        continue;
      const a = x * (box.minX - origin.x) + z * (box.minZ - origin.z);
      const b = x * (box.maxX - origin.x) + z * (box.maxZ - origin.z);
      if (Math.max(a, b) > 0) behind = Math.min(behind, Math.min(a, b) - 0.4);
      if (Math.min(a, b) < 0) view = Math.min(view, -Math.max(a, b));
    }
    // Prefer a clear threshold against masonry, a long sightline into the
    // room, then a heading towards the exit. Bound the walk in large halls.
    const facing = (spawn.x - exit.x) * x + (spawn.y - exit.y) * z;
    const score =
      (behind === wall && wall <= 6 ? 8 : 0) +
      Math.min(behind, 2) * 2 +
      Math.min(view, 8) -
      Math.min(wall, 12) * 0.35 +
      Math.sign(facing);
    if (score > best) {
      best = score;
      yaw = Math.atan2(x, z);
      depth = Math.max(0, Math.min(behind, 6) - 0.18);
    }
  }
  return { yaw, depth };
}
