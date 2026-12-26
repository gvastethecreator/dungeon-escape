import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { CellOccupancyQuery } from "./FloorOccupancyGrid";
import { isPlacementOccupied, type PlacementOccupancyQuery } from "./PropPlacement";

const CARDINALS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** Keep floor shotguns off the first hallway tiles beside spawn. */
export const SHOTGUN_FLOOR_MIN_SPAWN_DISTANCE = 5;
function chebyshev(a: GridCell, b: GridCell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function pathDistance(dungeon: DungeonData, cell: GridCell): number {
  return dungeon.distances[cell.y * dungeon.width + cell.x] ?? -1;
}

function blockTraversalCell(dungeon: DungeonData, blocked: Uint8Array, cell: GridCell): void {
  if (cell.x < 0 || cell.y < 0 || cell.x >= dungeon.width || cell.y >= dungeon.height) return;
  blocked[cell.y * dungeon.width + cell.x] = 1;
}

function floorNeighborCount(dungeon: DungeonData, x: number, y: number): number {
  let count = 0;
  for (const [dx, dy] of CARDINALS) {
    if (dungeon.grid[y + dy]?.[x + dx] === FLOOR) count += 1;
  }
  return count;
}

/**
 * Walkable corridor tiles for floor loot and hall scenery. Door mouths, spawn,
 * exit, and room interiors stay clear. Topology corridors
 * are allowed even when they are wider than one cell.
 */
export function collectCorridorFloorSeats(dungeon: DungeonData): GridCell[] {
  const seats: GridCell[] = [];
  const blocked = new Uint8Array(dungeon.width * dungeon.height);
  blockTraversalCell(dungeon, blocked, dungeon.spawn);
  blockTraversalCell(dungeon, blocked, dungeon.exit);
  for (const doorway of dungeon.topology?.doorways ?? []) {
    blockTraversalCell(dungeon, blocked, doorway.cell);
    blockTraversalCell(dungeon, blocked, doorway.outside);
  }

  for (let y = 1; y < dungeon.height - 1; y += 1) {
    for (let x = 1; x < dungeon.width - 1; x += 1) {
      const index = y * dungeon.width + x;
      if (dungeon.grid[y]?.[x] !== FLOOR || blocked[index]) continue;
      const structuralRoomId = dungeon.topology?.roomIds[index] ?? -1;
      if (structuralRoomId >= 0) continue;
      const authored = Boolean(dungeon.topology?.corridors[index]);
      const neighbors = floorNeighborCount(dungeon, x, y);
      if (!authored && (neighbors === 0 || neighbors > 2)) continue;
      seats.push({ x, y });
    }
  }
  return seats;
}

export function collectCorridorPickupSeats(
  dungeon: DungeonData,
  excluded: CellOccupancyQuery,
): GridCell[] {
  return collectCorridorFloorSeats(dungeon).filter((cell) => !excluded.isOccupied(cell.x, cell.y));
}

function sortByRoute(dungeon: DungeonData, seats: readonly GridCell[]): GridCell[] {
  return [...seats].sort((left, right) => {
    const distance = pathDistance(dungeon, left) - pathDistance(dungeon, right);
    if (distance !== 0) return distance;
    return left.y - right.y || left.x - right.x;
  });
}

/** Reserve a single reachable position halfway along the route, away from spawn. */
export function selectShotgunFloorSeats(
  dungeon: DungeonData,
  count: number,
  occupied: PlacementOccupancyQuery,
  roomFallbackSeats: readonly GridCell[] = [],
): GridCell[] {
  if (count < 1) return [];
  for (const candidates of [collectCorridorFloorSeats(dungeon), roomFallbackSeats]) {
    const ordered = sortByRoute(
      dungeon,
      candidates.filter(
        (cell) =>
          !isPlacementOccupied(occupied, cell) &&
          chebyshev(cell, dungeon.spawn) >= SHOTGUN_FLOOR_MIN_SPAWN_DISTANCE &&
          pathDistance(dungeon, cell) >= 0,
      ),
    );
    const seat = ordered[Math.floor(ordered.length / 2)];
    if (seat) return [seat];
  }
  return [];
}
