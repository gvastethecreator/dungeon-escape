import type { DungeonData, GridCell, LiquidMasks } from "../dungeon/types";

export type FootstepSurface = "stone" | "water" | "ice" | "metal" | "sand" | "moss" | "carpet";

export function biomeFloor(mood: string | null): FootstepSurface {
  switch (mood) {
    case "frost":
      return "ice";
    case "iron":
      return "metal";
    case "ash":
      return "sand";
    case "fungal":
    case "verdant":
      return "moss";
    case "backrooms":
      return "carpet";
    default:
      return "stone";
  }
}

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
