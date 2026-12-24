import type { DungeonData, GridCell, LiquidMasks } from "../dungeon/types";

export type FootstepSurface = "stone" | "water";

/**
 * Resolve the audible floor under the player from the same masks that render
 * connected liquids. Molten pools and frozen lakes keep a dry cue until they
 * gain their own traversal rules.
 */
export function footstepSurfaceAt(
  dungeon: DungeonData,
  liquids: LiquidMasks,
  biome: string,
  cell: GridCell,
): FootstepSurface {
  if (cell.x < 0 || cell.y < 0 || cell.x >= dungeon.width || cell.y >= dungeon.height) {
    return "stone";
  }
  if (biome === "molten" || biome === "frost") return "stone";
  const index = cell.y * dungeon.width + cell.x;
  return liquids.pools[index] || liquids.lakes[index] ? "water" : "stone";
}
