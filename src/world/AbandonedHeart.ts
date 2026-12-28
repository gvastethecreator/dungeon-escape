import type { DungeonData, GridCell } from "../dungeon/types";
import { FloorOccupancyBit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import type { KeyPlacement } from "./KeyPlacement";
import { isProtectedTraversalCell } from "./PropPlacement";

// Follow the downhill path from the nearest key. The first corridor ration
// becomes a reserved objective once lights and hazards have claimed their cells.
export function heartSeat(
  dungeon: DungeonData,
  keys: readonly KeyPlacement[],
  occupancy: FloorOccupancyGrid,
): GridCell {
  const { width, distances, shotgunSeat } = dungeon;
  const index = (cell: GridCell) => cell.y * width + cell.x;
  const target = 6 + (dungeon.seedHash % 5);
  let i = index(keys[0]!.cell);
  for (const key of keys) if (distances[index(key.cell)]! < distances[i]!) i = index(key.cell);
  let best = dungeon.spawn;
  let score = Infinity;
  const offsets = [-width, -1, width, 1];
  while (distances[i]! > 0) {
    const depth = distances[i]!;
    const cell = { x: i % width, y: Math.floor(i / width) };
    if (
      !occupancy.hasAny(
        cell.x,
        cell.y,
        FloorOccupancyBit.Solid | FloorOccupancyBit.Object | FloorOccupancyBit.Hazard,
      ) &&
      (!shotgunSeat || i !== index(shotgunSeat)) &&
      !keys.some((key) => index(key.cell) === i) &&
      index(dungeon.exit) !== i
    ) {
      const cost = Math.abs(depth - target) + (isProtectedTraversalCell(dungeon, cell) ? 12 : 0);
      if (cost < score) {
        best = cell;
        score = cost;
      }
    }
    const step = offsets.find((offset) => distances[i + offset] === depth - 1);
    if (!step) break;
    i += step;
  }
  return best;
}
