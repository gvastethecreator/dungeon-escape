import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, DungeonDoorway, DungeonRoom, GridCell } from "../dungeon/types";
import type { PropFamily } from "./DungeonPropKit";
import {
  facingRotation,
  isProtectedTraversalCell,
  wallHugWorldOffset,
  type WallSeat,
} from "./PropPlacement";
import type { RoomTheme } from "./RoomArtDirection";

/**
 * Room furniture follows the beat of the room, not a random list:
 * - arena: open middle, four low covers around it, racks on the walls;
 * - treasure: one altar on the wall opposite the door, a symmetric frame around it;
 * - stone and exit: walls only, so that the objective stays the one thing to see;
 * - safe: a table group in a quiet corner;
 * - skirmish: supplies stacked in corners.
 */

export interface RoomPropPlacement {
  family: PropFamily;
  variant: number;
  cell: GridCell;
  rotation: number;
  offsetX: number;
  offsetZ: number;
}

export interface RoomCompositionInput {
  dungeon: DungeonData;
  room: DungeonRoom;
  theme: RoomTheme;
  tileSize: number;
  /** 1 is the authored amount. */
  density: number;
  doorways: readonly DungeonDoorway[];
  wallSeats: readonly WallSeat[];
  interiorSeats: readonly GridCell[];
  /** Cells that already hold an object, an objective, a hazard or a stair. */
  isBlocked(cell: GridCell): boolean;
  /** One reliquary for each floor. */
  allowReliquary: boolean;
}

interface Slot {
  family: PropFamily;
  on: "wall" | "floor";
  /** Position from -1 to 1: `side` across the room, `back` toward the wall opposite the door. */
  side: number;
  back: number;
  /** Pull the prop against the previous one and face it. */
  joinsPrevious?: boolean;
}

/** Half the depth of each family, so that its back touches the masonry. */
const WALL_DEPTH: Partial<Record<PropFamily, number>> = {
  reliquary: 0.52,
  bookshelf: 0.32,
  coffin: 0.5,
  bench: 0.3,
  urns: 0.42,
};

const wall = (family: PropFamily, side: number, back: number): Slot => ({
  family,
  on: "wall",
  side,
  back,
});
const floor = (family: PropFamily, side: number, back: number, joinsPrevious = false): Slot => ({
  family,
  on: "floor",
  side,
  back,
  joinsPrevious,
});

function slotsFor(kind: string, theme: RoomTheme, allowReliquary: boolean): readonly Slot[] {
  switch (kind) {
    case "arena":
      return [
        floor("crates", -0.55, 0.5),
        floor("barrels", 0.55, -0.5),
        wall("weapon-rack", 0, 1),
        floor("barrels", 0.55, 0.5),
        floor("crates", -0.55, -0.5),
      ];
    case "treasure":
      return [
        wall(allowReliquary ? "reliquary" : "coffin", 0, 1),
        wall("urns", -0.5, 1),
        wall("urns", 0.5, 1),
        wall("crates", -1, -0.6),
        wall("barrels", 1, -0.6),
      ];
    case "stone":
      return [
        wall("lectern", 0, 1),
        wall("urns", -0.6, 1),
        wall("urns", 0.6, 1),
        wall("bench", -1, 0),
        wall("bench", 1, 0),
      ];
    case "exit":
      return [
        wall("urns", -1, 0.5),
        wall("urns", 1, 0.5),
        wall("weapon-rack", -1, -0.5),
        wall("weapon-rack", 1, -0.5),
      ];
    case "skirmish":
      return [
        wall("crates", -0.9, 0.9),
        wall("weapon-rack", 0.4, 1),
        wall("barrels", -1, 0.3),
        wall(theme === "crypt" ? "coffin" : "bench", 1, -0.4),
      ];
    default:
      if (theme === "crypt")
        return [
          wall("coffin", -0.5, 1),
          wall("coffin", 0.5, 1),
          wall("urns", 0, 1),
          wall("bench", -1, 0),
        ];
      return [
        floor("table", -0.4, 0.4),
        floor("chair", -0.4, 0.4, true),
        wall("bookshelf", 0.3, 1),
        floor("chair", -0.4, 0.4, true),
        wall(theme === "library" ? "bookshelf" : "barrels", 0.8, 1),
      ];
  }
}

/** Direction of the wall that the player sees on entry: opposite the doors when possible. */
function backDirection(doorways: readonly DungeonDoorway[]): readonly [number, number] {
  const sides = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ] as const;
  const doorCount = ([dx, dy]: readonly [number, number]): number =>
    doorways.filter((door) => door.outDx === dx && door.outDy === dy).length;
  const score = (side: readonly [number, number]): number =>
    doorCount([-side[0], -side[1]]) - doorCount(side) * 3;
  return sides.reduce<readonly [number, number]>(
    (best, side) => (score(side) > score(best) ? side : best),
    sides[0],
  );
}

const CARDINALS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** True when the free cells around `cell` still reach each other without it. */
export function keepsNeighboursJoined(
  room: DungeonRoom,
  cell: GridCell,
  isFree: (cell: GridCell) => boolean,
): boolean {
  const open = (next: GridCell): boolean =>
    next.x >= room.x &&
    next.y >= room.y &&
    next.x < room.x + room.width &&
    next.y < room.y + room.height &&
    !(next.x === cell.x && next.y === cell.y) &&
    isFree(next);
  const key = (next: GridCell): number => next.y * 4096 + next.x;
  const neighbours = CARDINALS.map(([dx, dy]) => ({ x: cell.x + dx, y: cell.y + dy })).filter(open);
  if (neighbours.length < 2) return true;
  const queue = [neighbours[0]!];
  const seen = new Set(queue.map(key));
  for (const at of queue) {
    for (const [dx, dy] of CARDINALS) {
      const next = { x: at.x + dx, y: at.y + dy };
      if (seen.has(key(next)) || !open(next)) continue;
      seen.add(key(next));
      queue.push(next);
    }
  }
  return neighbours.every((next) => seen.has(key(next)));
}

/** Quarter turn that shows the front of an object in `cell` to the nearest door of the room. */
export function rotationToNearestDoor(
  dungeon: DungeonData,
  roomId: number,
  cell: GridCell,
): number {
  let best: readonly [number, number] = [0, 1];
  let bestDistance = Infinity;
  for (const door of dungeon.topology?.doorways ?? []) {
    if (door.roomId !== roomId) continue;
    const dx = door.cell.x - cell.x;
    const dy = door.cell.y - cell.y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0 || distance >= bestDistance) continue;
    bestDistance = distance;
    best = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  }
  return facingRotation(best[0], best[1]);
}

export function composeRoomProps(input: RoomCompositionInput): RoomPropPlacement[] {
  const { dungeon, room, theme, tileSize, doorways, wallSeats, interiorSeats } = input;
  const beat = dungeon.beats[room.id];
  const slots = slotsFor(beat?.kind ?? "skirmish", theme, input.allowReliquary);
  const area = room.width * room.height;
  const budget = Math.min(
    area <= 36 ? 3 : slots.length,
    Math.max(2, Math.round(slots.length * slotShare(input.density))),
  );

  const [backX, backY] = backDirection(doorways);
  // Mirror every other room, so that two arenas are not the same picture.
  const mirror = (room.id + dungeon.seedHash) % 2 === 0 ? 1 : -1;
  const [sideX, sideY] = [-backY * mirror, backX * mirror];
  const halfX = (room.width - 1) / 2;
  const halfY = (room.height - 1) / 2;
  const centerX = room.x + halfX;
  const centerY = room.y + halfY;

  const used = new Set<string>();
  const isFree = (cell: GridCell): boolean =>
    dungeon.grid[cell.y]?.[cell.x] === FLOOR &&
    !input.isBlocked(cell) &&
    !used.has(`${cell.x},${cell.y}`);
  const nearDoor = (cell: GridCell): boolean =>
    doorways.some(
      (door) => Math.max(Math.abs(door.cell.x - cell.x), Math.abs(door.cell.y - cell.y)) <= 1,
    );
  const nearSpawn = (cell: GridCell): boolean =>
    Math.max(Math.abs(dungeon.spawn.x - cell.x), Math.abs(dungeon.spawn.y - cell.y)) <= 1;
  const usable = (cell: GridCell): boolean =>
    isFree(cell) &&
    !nearSpawn(cell) &&
    !isProtectedTraversalCell(dungeon, cell) &&
    keepsNeighboursJoined(room, cell, isFree);

  const placements: RoomPropPlacement[] = [];
  let anchor: RoomPropPlacement | null = null;
  // One look for each room: pairs match, and equal props share their draw batch.
  const variant = room.id % 3;
  for (const slot of slots) {
    if (placements.length >= budget) break;
    const targetX = centerX + (sideX * slot.side + backX * slot.back) * halfX;
    const targetY = centerY + (sideY * slot.side + backY * slot.back) * halfY;

    if (slot.joinsPrevious) {
      if (!anchor) continue;
      const table: RoomPropPlacement = anchor;
      const seat = [
        [sideX, sideY],
        [-sideX, -sideY],
        [-backX, -backY],
        [backX, backY],
      ]
        .map(([dx, dy]) => ({ dx: dx!, dy: dy!, x: table.cell.x + dx!, y: table.cell.y + dy! }))
        .find((cell) => usable(cell) && !nearDoor(cell));
      if (!seat) continue;
      // The cell is a full tile away; pull the chair up to the table edge.
      const pull = Math.max(0, tileSize - 1.02);
      placements.push({
        family: slot.family,
        variant,
        cell: { x: seat.x, y: seat.y },
        rotation: facingRotation(-seat.dx, -seat.dy),
        offsetX: -seat.dx * pull,
        offsetZ: -seat.dy * pull,
      });
      used.add(`${seat.x},${seat.y}`);
      continue;
    }

    if (slot.on === "wall") {
      let best: WallSeat | null = null;
      let bestCost = 3.2;
      for (const seat of wallSeats) {
        let cost = Math.hypot(seat.cell.x - targetX, seat.cell.y - targetY);
        // A slot on the back wall must face the door.
        if (slot.back === 1 && (seat.intoDx !== -backX || seat.intoDy !== -backY)) cost += 2;
        if (cost >= bestCost || nearDoor(seat.cell) || !usable(seat.cell)) continue;
        best = seat;
        bestCost = cost;
      }
      if (!best) continue;
      const hug = wallHugWorldOffset(
        best.intoDx,
        best.intoDy,
        tileSize,
        WALL_DEPTH[slot.family] ?? 0.36,
      );
      placements.push({
        family: slot.family,
        variant,
        cell: { ...best.cell },
        rotation: facingRotation(best.intoDx, best.intoDy),
        offsetX: hug.x,
        offsetZ: hug.z,
      });
      used.add(`${best.cell.x},${best.cell.y}`);
      continue;
    }

    let best: GridCell | null = null;
    let bestCost = 2.3;
    for (const seat of interiorSeats) {
      const cost = Math.hypot(seat.x - targetX, seat.y - targetY);
      if (cost >= bestCost || nearDoor(seat)) continue;
      // The middle of the room stays open for the fight.
      if (Math.hypot(seat.x - centerX, seat.y - centerY) < 1.4) continue;
      if (!usable(seat)) continue;
      best = seat;
      bestCost = cost;
    }
    if (!best) continue;
    const placement: RoomPropPlacement = {
      family: slot.family,
      variant,
      cell: { ...best },
      rotation: facingRotation(sideX, sideY),
      offsetX: 0,
      offsetZ: 0,
    };
    placements.push(placement);
    used.add(`${best.x},${best.y}`);
    if (slot.family === "table") anchor = placement;
  }
  if (placements.length === 0) {
    const corner = cornerProp(input, usable);
    if (corner) placements.push(corner);
  }
  return placements;
}

/**
 * Doors on every side or a stone in the middle can reject each composed slot. The
 * room still gets one small prop in a corner, clear of the step inside each door.
 */
function cornerProp(
  { dungeon, room, theme, tileSize, doorways }: RoomCompositionInput,
  usable: (cell: GridCell) => boolean,
): RoomPropPlacement | null {
  const inDoorPath = (cell: GridCell): boolean =>
    doorways.some(
      ({ cell: door, outDx, outDy }) =>
        (door.x === cell.x && door.y === cell.y) ||
        (door.x - outDx === cell.x && door.y - outDy === cell.y),
    );
  let best: { cell: GridCell; walls: (readonly [number, number])[] } | null = null;
  for (let y = room.y; y < room.y + room.height; y += 1) {
    for (let x = room.x; x < room.x + room.width; x += 1) {
      const cell = { x, y };
      const walls = CARDINALS.filter(([dx, dy]) => dungeon.grid[y + dy]?.[x + dx] !== FLOOR);
      if (walls.length <= (best?.walls.length ?? 0)) continue;
      if (inDoorPath(cell) || !usable(cell)) continue;
      best = { cell, walls };
    }
  }
  if (!best) return null;
  const [wallX, wallY] = best.walls[0]!;
  const hug = wallHugWorldOffset(-wallX, -wallY, tileSize, WALL_DEPTH.urns!);
  return {
    family: theme === "crypt" || room.id % 2 === 0 ? "urns" : "barrels",
    variant: room.id % 3,
    cell: best.cell,
    rotation: facingRotation(-wallX, -wallY),
    offsetX: hug.x,
    offsetZ: hug.z,
  };
}

/** Biome density changes the amount a little, but never empties a composition. */
function slotShare(density: number): number {
  return Math.min(1, Math.max(0.6, density));
}
