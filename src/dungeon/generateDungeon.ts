import { roomBeats } from "./roomBeats";
import { normalizeDungeonParams } from "../domain/core";

import { buildLayout } from "../../mapgen";
import type {
  DungeonData,
  DungeonDoorway,
  DungeonEdge,
  DungeonOptions,
  DungeonRoom,
  GridCell,
  NormalizedDungeonOptions,
} from "./types";

export const WALL = 0 as const;
export const FLOOR = 1 as const;

type RoomDraft = Omit<DungeonRoom, "role">;
function normalizeOptions(options: DungeonOptions = {}): NormalizedDungeonOptions {
  const params = normalizeDungeonParams(
    {
      roomTarget: options.roomTarget,
      decorDensity: options.decorDensity === undefined ? 100 : options.decorDensity * 100,
      loopRate:
        typeof options.extraConnectionRate === "number"
          ? options.extraConnectionRate * 100
          : undefined,
      mapWidth: options.width,
      mapHeight: options.height,
      minRoomSize: options.minRoomSize,
      maxRoomSize: options.maxRoomSize,
      corridorRadius: options.corridorRadius,
      roomPadding: options.roomPadding,
    },
    { profile: "generation-input" },
  );
  return {
    biome: options.biome ?? "ancient",
    decorDensity: params.decorDensity / 100,
    width: params.mapWidth,
    height: params.mapHeight,
    roomTarget: params.roomTarget,
    minRoomSize: params.minRoomSize,
    maxRoomSize: params.maxRoomSize,
    roomPadding: params.roomPadding,
    corridorRadius: params.corridorRadius,
    extraConnectionRate: params.loopRate / 100,
  };
}

function isInside(grid: readonly Uint8Array[], x: number, y: number): boolean {
  const firstRow = grid[0];
  if (!firstRow) return false;
  return y >= 0 && y < grid.length && x >= 0 && x < firstRow.length;
}

function cellIndex(width: number, x: number, y: number): number {
  return y * width + x;
}

export function floodFill(
  grid: readonly Uint8Array[],
  start: GridCell,
): { distances: Int32Array; visited: number } {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const distances = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  let visited = 0;
  if (!isInside(grid, start.x, start.y) || grid[start.y]?.[start.x] !== FLOOR)
    return { distances, visited };

  queue[tail++] = cellIndex(width, start.x, start.y);
  distances[queue[0] as number] = 0;
  while (head < tail) {
    const current = queue[head++] as number;
    visited += 1;
    const x = current % width;
    const y = Math.floor(current / width);
    const nextDistance = (distances[current] ?? -1) + 1;
    if (x > 0) {
      const next = current - 1;
      if (grid[y]?.[x - 1] === FLOOR && (distances[next] ?? -1) < 0) {
        distances[next] = nextDistance;
        queue[tail++] = next;
      }
    }
    if (x + 1 < width) {
      const next = current + 1;
      if (grid[y]?.[x + 1] === FLOOR && (distances[next] ?? -1) < 0) {
        distances[next] = nextDistance;
        queue[tail++] = next;
      }
    }
    if (y > 0) {
      const next = current - width;
      if (grid[y - 1]?.[x] === FLOOR && (distances[next] ?? -1) < 0) {
        distances[next] = nextDistance;
        queue[tail++] = next;
      }
    }
    if (y + 1 < height) {
      const next = current + width;
      if (grid[y + 1]?.[x] === FLOOR && (distances[next] ?? -1) < 0) {
        distances[next] = nextDistance;
        queue[tail++] = next;
      }
    }
  }
  return { distances, visited };
}

function countFloorCells(grid: readonly Uint8Array[]): number {
  let count = 0;
  for (const row of grid) for (let x = 0; x < row.length; x++) if (row[x] === FLOOR) count += 1;
  return count;
}

function findRoomAt(rooms: readonly RoomDraft[], cell: GridCell): RoomDraft {
  const containing = rooms.find(
    (room) =>
      cell.x >= room.x &&
      cell.x < room.x + room.width &&
      cell.y >= room.y &&
      cell.y < room.y + room.height,
  );
  if (containing) return containing;
  const first = rooms[0];
  if (!first) throw new Error("Dungeon has no rooms.");
  return rooms.reduce((nearest, room) => {
    const roomDistance = (room.center.x - cell.x) ** 2 + (room.center.y - cell.y) ** 2;
    const nearestDistance = (nearest.center.x - cell.x) ** 2 + (nearest.center.y - cell.y) ** 2;
    return roomDistance < nearestDistance ? room : nearest;
  }, first);
}

function selectExit(rooms: readonly RoomDraft[], distances: Int32Array, width: number): RoomDraft {
  const first = rooms[0];
  if (!first) throw new Error("Dungeon has no exit room.");
  return rooms.reduce((selected, room) => {
    const roomDistance = distances[cellIndex(width, room.center.x, room.center.y)] ?? -1;
    const selectedDistance =
      distances[cellIndex(width, selected.center.x, selected.center.y)] ?? -1;
    return roomDistance > selectedDistance ? room : selected;
  }, first);
}

function topologySignature(
  rooms: readonly RoomDraft[],
  edges: readonly DungeonEdge[],
  entranceId: number,
  exitId: number,
  doorways: readonly DungeonDoorway[] = [],
): string {
  const roomSignature = rooms
    .map((room) => `${room.id}@${room.x},${room.y},${room.width},${room.height}`)
    .join("|");
  const edgeSignature = edges.map((edge) => `${edge.left}-${edge.right}-${edge.kind}`).join("|");
  const doorwaySignature = doorways
    .map(
      (doorway) =>
        `${doorway.edgeIndex}:${doorway.roomId}@${doorway.cell.x},${doorway.cell.y},${doorway.outDx},${doorway.outDy}`,
    )
    .join("|");
  return `${entranceId}>${exitId}:${roomSignature}:${edgeSignature}:${doorwaySignature}`;
}

export function generateDungeon(
  seed = "BLACK-FLAG",
  inputOptions: DungeonOptions = {},
): DungeonData {
  const options = normalizeOptions(inputOptions);
  if (
    inputOptions.roomTarget &&
    inputOptions.roomTarget > 48 &&
    Number.isInteger(inputOptions.roomTarget)
  ) {
    options.roomTarget = Math.min(80, inputOptions.roomTarget);
    if (inputOptions.width === undefined) options.width = 127;
    if (inputOptions.height === undefined) options.height = 127;
  }
  return buildLayout(seed.trim() || "BLACK-FLAG", options);
}

export function generateForgeLayout(params: {
  seed: number;
  roomCount: number;
  loopChance: number;
  themeKey?: DungeonOptions["biome"];
  decorDensity?: number;
}): DungeonData {
  const size = Math.max(41, Math.ceil(Math.sqrt(params.roomCount)) * 14 + 1);
  return buildLayout(String(params.seed), {
    ...normalizeOptions({ biome: params.themeKey }),
    decorDensity: params.decorDensity,
    width: size,
    height: size,
    roomTarget: params.roomCount,
    extraConnectionRate: params.loopChance,
    minRoomSize: 5,
    maxRoomSize: 13,
  });
}

export function isExitReachable(dungeon: DungeonData): boolean {
  return (dungeon.distances[cellIndex(dungeon.width, dungeon.exit.x, dungeon.exit.y)] ?? -1) >= 0;
}

/** Refresh connectivity derived from a grid after structural floor edits. */
export function refreshDungeonConnectivity(dungeon: DungeonData): DungeonData {
  const fill = floodFill(dungeon.grid, dungeon.spawn);
  const exitDistance =
    fill.distances[cellIndex(dungeon.width, dungeon.exit.x, dungeon.exit.y)] ?? -1;
  return {
    ...dungeon,
    distances: fill.distances,
    stats: {
      ...dungeon.stats,
      floorCount: countFloorCells(dungeon.grid),
      reachableFloorCount: fill.visited,
      exitDistance,
    },
  };
}

export function isFloorCell(dungeon: Pick<DungeonData, "grid">, x: number, y: number): boolean {
  return isInside(dungeon.grid, x, y) && dungeon.grid[y]?.[x] === FLOOR;
}

export function setDungeonSpawn(dungeon: DungeonData, spawn: GridCell): DungeonData {
  if (!isFloorCell(dungeon, spawn.x, spawn.y))
    throw new Error("Spawn must be placed on a floor cell.");
  const entranceRoom = findRoomAt(dungeon.rooms, spawn);
  const fill = floodFill(dungeon.grid, spawn);
  const exitRoom = selectExit(dungeon.rooms, fill.distances, dungeon.width);
  const exit = { ...exitRoom.center };
  const exitDistance = fill.distances[cellIndex(dungeon.width, exit.x, exit.y)] ?? -1;
  return {
    ...dungeon,
    spawn: { ...spawn },
    exit,
    entranceRoomId: entranceRoom.id,
    exitRoomId: exitRoom.id,
    rooms: dungeon.rooms.map((room) => ({
      ...room,
      role: room.id === entranceRoom.id ? "entrance" : room.id === exitRoom.id ? "exit" : "room",
    })),
    distances: fill.distances,
    beats: roomBeats(
      dungeon.rooms,
      dungeon.edges,
      entranceRoom.id,
      exitRoom.id,
      dungeon.forge?.rooms,
    ),
    topologySignature: topologySignature(
      dungeon.rooms,
      dungeon.edges,
      entranceRoom.id,
      exitRoom.id,
      dungeon.topology?.doorways,
    ),
    stats: { ...dungeon.stats, reachableFloorCount: fill.visited, exitDistance },
  };
}
