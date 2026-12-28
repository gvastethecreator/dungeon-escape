import { floodFill } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import { ITEM_RULES } from "../game/ItemRules";
import { PACE } from "../game/PaceTuning";
import { WORLD_TILE_SIZE } from "./WorldMetrics";

// Once per floor, use the actual reachable key seats, including any relocated
// keys. The spawn field already exists. Four floods cover all 24 visit orders.
export function torchDurationForMap(
  dungeon: DungeonData,
  keys: readonly { cell: GridCell }[],
): number {
  const index = (p: GridCell) => p.y * dungeon.width + p.x;
  const fields = keys.map(({ cell }) => floodFill(dungeon.grid, cell).distances);
  const exit = index(dungeon.exit);
  function visit(from: Int32Array, left: number): number {
    if (!left) return from[exit]!;
    let best = Infinity;
    for (let i = 0; i < keys.length; i++) {
      const bit = 1 << i;
      if (left & bit)
        best = Math.min(best, from[index(keys[i]!.cell)]! + visit(fields[i]!, left ^ bit));
    }
    return best;
  }
  const tiles = visit(dungeon.distances, (1 << keys.length) - 1);
  const direct = (tiles * WORLD_TILE_SIZE) / PACE.moveSpeed;
  // Allow 80% extra walking for wrong turns and cover, a brief search per
  // room and five seconds at each of the four objectives and the gate.
  const seconds = 1.8 * direct + 3.25 * dungeon.rooms.length + 5 * (keys.length + 1);
  return Math.min(ITEM_RULES.fuelLimit, Math.max(120, Math.round(seconds)));
}
