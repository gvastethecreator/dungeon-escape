import type { DungeonData, GridCell, LiquidMasks } from "../dungeon/types";

export type FootstepSurface = "stone" | "water";

/**
 * Resolve the audible floor under the player from the same masks that render
 * connected liquids.
 */
export function footstepSurfaceAt(
  dungeon: DungeonData,
  liquids: LiquidMasks,
  cell: GridCell,
): FootstepSurface {
  if (cell.x < 0 || cell.y < 0 || cell.x >= dungeon.width || cell.y >= dungeon.height) {
    return "stone";
  }
  const index = cell.y * dungeon.width + cell.x;
  return liquids.pools[index] || liquids.lakes[index] ? "water" : "stone";
}
