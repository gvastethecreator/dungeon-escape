import { isFloorCell } from "../dungeon/generateDungeon";
import { gridToWorld, type WorldCollider, type WorldPoint } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { WORLD_TILE_SIZE as tile } from "./WorldMetrics";

export interface RoomEntrance {
  yaw: number;
  lookYaw: number;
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

  const sightlines: { direction: number; clear: number }[] = [];
  let best = -Infinity;
  let yaw = 0;
  let depth = 0;
  let ahead = 0;
  for (const [x, z] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ] as const) {
    // At a four-way crossing a straight avenue can run into fog in every
    // direction. Enter from a corner instead. Never cut across a solid tile.
    const diagonal = x !== 0 && z !== 0;
    const length = diagonal ? Math.SQRT2 : 1;
    const reach = (sign: number) => {
      let i = 1;
      for (; i <= 5; i++) {
        const u = spawn.x + x * sign * i;
        const v = spawn.y + z * sign * i;
        if (!isFloorCell(dungeon, u, v)) break;
        if (
          diagonal &&
          (!isFloorCell(dungeon, u - x * sign, v) || !isFloorCell(dungeon, u, v - z * sign))
        )
          break;
      }
      return (i - 0.5) * tile * length;
    };
    const wall = reach(1);
    let behind = wall;
    let view = reach(-1);
    for (const box of barriers) {
      if ((box.maxY ?? Infinity) < 0.2) continue;
      // Parametric ray vs. expanded collider, in both directions from spawn.
      let start = -Infinity;
      let end = Infinity;
      if (x) {
        const a = (box.minX - origin.x - 0.5) * x * length;
        const b = (box.maxX - origin.x + 0.5) * x * length;
        start = Math.min(a, b);
        end = Math.max(a, b);
      } else if (origin.x < box.minX - 0.5 || origin.x > box.maxX + 0.5) continue;
      if (z) {
        const a = (box.minZ - origin.z - 0.5) * z * length;
        const b = (box.maxZ - origin.z + 0.5) * z * length;
        start = Math.max(start, Math.min(a, b));
        end = Math.min(end, Math.max(a, b));
      } else if (origin.z < box.minZ - 0.5 || origin.z > box.maxZ + 0.5) continue;
      if (end < start) continue;
      if (end > 0) behind = Math.min(behind, start);
      if (start < 0) view = Math.min(view, -end);
    }
    // Prefer a clear threshold against masonry, a long sightline into the
    // room, then a heading towards the exit. Bound the walk in large halls.
    const facing = (spawn.x - exit.x) * x + (spawn.y - exit.y) * z;
    const score =
      (behind === wall && wall <= 6 ? 15 : 0) -
      (diagonal ? 5 : 0) +
      Math.min(behind, 2) * 2 +
      Math.min(view, 8) -
      Math.min(wall, 12) * 0.35 +
      Math.sign(facing);
    sightlines.push({ direction: Math.atan2(x, z), clear: view });
    if (score > best) {
      best = score;
      ahead = view;
      yaw = Math.atan2(x, z);
      depth = Math.max(0, Math.min(behind, 6) - (diagonal ? 0.46 : 0.18));
    }
  }
  // A diagonal approach from a corner can face the opposite pier. Let the
  // eyes lead into the adjoining aisle before the player takes the next step.
  let lookYaw = yaw;
  if (ahead < 3 * tile) {
    for (const { direction, clear } of sightlines) {
      if (Math.cos(direction - yaw) > 0.7 && clear > ahead + tile) {
        lookYaw = direction;
        ahead = clear;
      }
    }
  }
  return { yaw, lookYaw, depth };
}
