import { floodFill } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import { PACE } from "../game/PaceTuning";

/** Four floods, 24 key orders, once when the resident floor is built. */
export function fastEscapeSeconds(dungeon: DungeonData, keys: GridCell[], tileSize: number) {
  const secondsPerCell = tileSize / (PACE.moveSpeed * PACE.sprintMultiplier);
  const fields = keys.map((key) => floodFill(dungeon.grid, key).distances);
  const index = (cell: GridCell) => cell.y * dungeon.width + cell.x;
  const exit = index(dungeon.exit);
  function remaining(from: Int32Array, visited: number): number {
    // The last key starts the gate opening while the player runs to it.
    if (visited === (1 << keys.length) - 1)
      return Math.max(PACE.gateOpen, from[exit]! * secondsPerCell);
    let best = Infinity;
    for (let i = 0; i < keys.length; i++) {
      if (visited & (1 << i)) continue;
      const travel = from[index(keys[i]!)]! * secondsPerCell;
      best = Math.min(best, travel + remaining(fields[i]!, visited | (1 << i)));
    }
    return best;
  }
  return remaining(dungeon.distances, 0) + keys.length * (PACE.pickupHold + PACE.pickupFinish);
}
