import { FLOOR, WALL } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { KeyId } from "../ui/copy";
import { selectKeyPlacements } from "../world/KeyPlacement";

export const EDITOR_CELL_KIND = Object.freeze({
  empty: 0,
  wall: 1,
  floor: 2,
  corridor: 3,
  door: 4,
});

export interface EditorProjectionKey {
  cell: GridCell;
  id: KeyId;
}

export interface DungeonEditorProjection {
  width: number;
  height: number;
  cells: Uint8Array;
  keys: EditorProjectionKey[];
}

function isVisibleNeighbor(cells: Uint8Array, x: number, y: number, width: number, height: number) {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const kind = cells[y * width + x];
  return kind !== EDITOR_CELL_KIND.empty && kind !== EDITOR_CELL_KIND.wall;
}

export function createDungeonEditorProjection(dungeon: DungeonData): DungeonEditorProjection {
  const cells = new Uint8Array(dungeon.width * dungeon.height);
  const topology = dungeon.topology;

  for (let y = 0; y < dungeon.height; y += 1) {
    for (let x = 0; x < dungeon.width; x += 1) {
      const index = y * dungeon.width + x;
      if (dungeon.grid[y]?.[x] === FLOOR) {
        cells[index] = topology?.corridors[index]
          ? EDITOR_CELL_KIND.corridor
          : EDITOR_CELL_KIND.floor;
      }
    }
  }

  for (let y = 0; y < dungeon.height; y += 1) {
    for (let x = 0; x < dungeon.width; x += 1) {
      const index = y * dungeon.width + x;
      if (dungeon.grid[y]?.[x] !== WALL || cells[index] !== EDITOR_CELL_KIND.empty) continue;
      if (
        isVisibleNeighbor(cells, x - 1, y, dungeon.width, dungeon.height) ||
        isVisibleNeighbor(cells, x + 1, y, dungeon.width, dungeon.height) ||
        isVisibleNeighbor(cells, x, y - 1, dungeon.width, dungeon.height) ||
        isVisibleNeighbor(cells, x, y + 1, dungeon.width, dungeon.height)
      )
        cells[index] = EDITOR_CELL_KIND.wall;
    }
  }

  for (const { cell } of topology?.doorways ?? []) {
    cells[cell.y * dungeon.width + cell.x] = EDITOR_CELL_KIND.door;
  }

  const keys = selectKeyPlacements(dungeon).map((placement) => ({
    cell: { ...placement.cell },
    id: placement.keyId,
  }));

  return {
    width: dungeon.width,
    height: dungeon.height,
    cells,
    keys,
  };
}
