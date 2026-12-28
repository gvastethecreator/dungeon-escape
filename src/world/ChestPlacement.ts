import type { Box3 } from "three";
import type { ControllerPose, FirstPersonController } from "../player/FirstPersonController";
import type { StaticChestActor } from "./StaticDungeonActorTypes";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, DungeonRoom, GridCell } from "../dungeon/types";
import { keepsNeighboursJoined, isProtectedTraversalCell, pickSpreadSeats } from "./PropPlacement";

/** Keep an outer enemy lane beside masonry. Feet pass under the iron overhang. */
export function clearChestLanes(dungeon: DungeonData, cell: GridCell, bounds: Box3): Box3 {
  const { x, y } = cell;
  const cx = (bounds.min.x + bounds.max.x) / 2;
  const cz = (bounds.min.z + bounds.max.z) / 2;
  // 0.8 m lane spacing, 0.32 m foot radius, 0.05 m inset in registerSolidBounds.
  const edge = 0.52;
  if (dungeon.grid[y]?.[x - 1] !== FLOOR) bounds.min.x = Math.max(bounds.min.x, cx - edge);
  if (dungeon.grid[y]?.[x + 1] !== FLOOR) bounds.max.x = Math.min(bounds.max.x, cx + edge);
  if (dungeon.grid[y - 1]?.[x] !== FLOOR) bounds.min.z = Math.max(bounds.min.z, cz - edge);
  if (dungeon.grid[y + 1]?.[x] !== FLOOR) bounds.max.z = Math.min(bounds.max.z, cz + edge);
  return bounds;
}

/** A saved position beside the old case may now be inside the wood. Keep the same side and view. */
export function restoreBesideChest(
  controller: Pick<FirstPersonController, "restorePose">,
  pose: ControllerPose,
  chests: readonly StaticChestActor[],
) {
  for (const { root } of chests) {
    const dx = pose.x - root.position.x;
    const dz = pose.z - root.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 1.16) continue;
    const yaw = distance > 0 ? Math.atan2(dx, dz) : pose.yaw;
    for (const turn of [0, Math.PI / 4, -Math.PI / 4]) {
      for (let r = distance + 0.05; r <= 1.2; r += 0.05) {
        if (
          controller.restorePose({
            ...pose,
            x: root.position.x + r * Math.sin(yaw + turn),
            z: root.position.z + r * Math.cos(yaw + turn),
          })
        )
          return;
      }
    }
  }
}

/** A treasure room of this many cells has space for a pair of chests. */
const LARGE_TREASURE_CELLS = 36;

export interface ChestSeat {
  room: DungeonRoom;
  cell: GridCell;
  rotation?: number;
}

export interface ChestSeatPlannerInput {
  dungeon: DungeonData;
  isOccupied(x: number, y: number): boolean;
  interiorSeats(room: DungeonRoom): readonly GridCell[];
}

/** One chest for each room, or two in a large treasure room. */
export function chestCapacity(dungeon: DungeonData, room: DungeonRoom): number {
  if (room.role === "entrance") return 0;
  const large = room.width * room.height >= LARGE_TREASURE_CELLS;
  return dungeon.beats[room.id]?.kind === "treasure" && large ? 2 : 1;
}

/**
 * Spreads the chests of one floor. Treasure rooms come first, then ordinary rooms.
 * Rooms with a key or the gate get a chest only when no other room is free.
 */
export class ChestSeatPlanner {
  private readonly rooms: readonly DungeonRoom[];
  private readonly mapped = new Map<number, ChestSeat>();
  private readonly counts = new Map<number, number>();
  private readonly input: ChestSeatPlannerInput;

  constructor(input: ChestSeatPlannerInput) {
    this.input = input;
    const { dungeon } = input;
    for (const item of dungeon.decoration ?? []) {
      if (item.kind !== "chest") continue;
      const room = dungeon.rooms.find((room) => room.id === item.roomId);
      if (room && !isProtectedTraversalCell(dungeon, item))
        this.mapped.set(room.id, { room, cell: { x: item.x, y: item.y }, rotation: item.rot });
    }
    const distance = (room: DungeonRoom): number =>
      dungeon.distances[room.center.y * dungeon.width + room.center.x] ?? 0;
    this.rooms = dungeon.rooms
      .filter((room) => room.role !== "entrance")
      .sort((left, right) => distance(left) - distance(right));
  }

  get remainingCapacity(): number {
    return this.rooms.reduce(
      (sum, room) =>
        sum + Math.max(0, chestCapacity(this.input.dungeon, room) - this.countIn(room.id)),
      0,
    );
  }

  /** Seat for a chest near `depthFraction` of the route, or null when each room is full. */
  takeChestSeat(depthFraction: number, salt: number): ChestSeat | null {
    const free = this.rooms.filter(
      (room) => this.countIn(room.id) < chestCapacity(this.input.dungeon, room),
    );
    return this.takeFrom(free, depthFraction, salt, true);
  }

  /** Seat for a reward that found no room for its chest. */
  takeLooseSeat(depthFraction: number, salt: number): ChestSeat | null {
    return this.takeFrom([...this.rooms], depthFraction, salt);
  }

  private countIn(roomId: number): number {
    return this.counts.get(roomId) ?? 0;
  }

  private takeFrom(
    rooms: DungeonRoom[],
    depthFraction: number,
    salt: number,
    useMap = false,
  ): ChestSeat | null {
    const { dungeon } = this.input;
    const last = Math.max(1, this.rooms.length - 1);
    const cost = (room: DungeonRoom): number => {
      const kind = dungeon.beats[room.id]?.kind;
      if (useMap && this.mapped.has(room.id))
        return -2 + Math.abs(this.rooms.indexOf(room) / last - depthFraction);
      const tier = this.countIn(room.id) > 0 ? 2 : kind === "treasure" ? 0 : 1;
      const objective = kind === "key" || kind === "exit" ? 3 : 0;
      return Math.max(tier, objective) + Math.abs(this.rooms.indexOf(room) / last - depthFraction);
    };
    const ranked = rooms
      .map((room) => ({ room, cost: cost(room) }))
      .sort((left, right) => left.cost - right.cost);
    for (const { room } of ranked) {
      const mapped = useMap && this.mapped.get(room.id);
      if (mapped) {
        this.mapped.delete(room.id);
        this.counts.set(room.id, this.countIn(room.id) + 1);
        return mapped;
      }
      const cell = this.seatIn(room, salt);
      if (!cell) continue;
      this.counts.set(room.id, this.countIn(room.id) + 1);
      return { room, cell };
    }
    return null;
  }

  private seatIn(room: DungeonRoom, salt: number): GridCell | undefined {
    const { dungeon, isOccupied, interiorSeats } = this.input;
    const isFree = (cell: GridCell): boolean =>
      dungeon.grid[cell.y]?.[cell.x] === FLOOR && !isOccupied(cell.x, cell.y);
    const usable = (cell: GridCell): boolean =>
      isFree(cell) &&
      !isProtectedTraversalCell(dungeon, cell) &&
      keepsNeighboursJoined(room, cell, isFree);
    let seats = interiorSeats(room).filter(usable);
    if (seats.length === 0) {
      // Small rooms with a hazard still have space along the walls.
      const cells = Array.from({ length: room.width * room.height }, (_, index) => ({
        x: room.x + (index % room.width),
        y: room.y + Math.floor(index / room.width),
      }));
      seats = cells.filter(usable);
    }
    return pickSpreadSeats(seats, 1, dungeon.seedHash + room.id * salt)[0];
  }
}
