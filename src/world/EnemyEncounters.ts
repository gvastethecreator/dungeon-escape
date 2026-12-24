/**
 * Runs the encounter rules on one resident floor: it tells the director where the
 * player is, places the packs that the director orders and owns the enemy bolts.
 * All positions are floor-local.
 */
import { createSeededRandom } from "../core/random";
import { canOccupy, gridToWorld, worldToGrid, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData, DungeonRoom, GridCell } from "../dungeon/types";
import { ENEMY_DANGER_TIER } from "../game/DifficultyDirector";
import {
  EncounterDirector,
  type EncounterEvent,
  type EncounterStatus,
  type SpawnOrder,
  type SpawnRole,
} from "../game/EncounterDirector";
import { PACE } from "../game/PaceTuning";
import type { EnemyKind } from "./EnemyArchetypes";
import { EnemyBolts } from "./EnemyBolts";
import { EnemyPathField } from "./EnemyPathField";
import { enemySpecialKind } from "./EnemySpecialAttacks";
import { ENEMY_ROSTER } from "./EnemySpriteAtlas";
import { FloorOccupancyBit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { hasGridLineOfSight } from "./LightOcclusion";
import type { ResidentEnemyActor, ResidentEnemyRuntimeOwner } from "./ResidentEnemyRuntime";

/** A pack never appears closer to the player than this. */
const MIN_SPAWN_DISTANCE = 4;
const PACK_SPACING = 1.6;
const SPAWN_BLOCKERS =
  FloorOccupancyBit.Object |
  FloorOccupancyBit.Solid |
  FloorOccupancyBit.WallDecoration |
  FloorOccupancyBit.Hazard |
  FloorOccupancyBit.Objective;

export interface EnemyEncounterFrame {
  delta: number;
  player: { x: number; z: number };
  engaged: boolean;
  difficulty: number;
  stonesFound: number;
  /** Arenas cleared in this run, on every floor. */
  arenasCleared: number;
  /** Null before the cave-in; 0..1 share of the clock already spent. */
  escape: number | null;
}

function holds(room: DungeonRoom, cell: GridCell, inset = 0): boolean {
  return (
    cell.x >= room.x + inset &&
    cell.y >= room.y + inset &&
    cell.x < room.x + room.width - inset &&
    cell.y < room.y + room.height - inset
  );
}

export class EnemyEncounterRuntime {
  readonly bolts = new EnemyBolts();
  /** Way to the player from every cell. */
  readonly path: EnemyPathField;
  /** Way to the portal, or to the stairs that lead to it. */
  private readonly wayOut: EnemyPathField;
  private readonly director: EncounterDirector;
  private readonly dungeon: DungeonData;
  private readonly random: ReturnType<typeof createSeededRandom>;
  /** Enemies that the running set piece waits for. */
  private readonly counted = new Set<ResidentEnemyActor>();
  private readonly nearColliders: WorldCollider[] = [];

  constructor(
    private readonly enemies: ResidentEnemyRuntimeOwner,
    private readonly occupancy: FloorOccupancyGrid,
    private readonly tileSize: number,
  ) {
    this.dungeon = enemies.dungeon;
    this.director = new EncounterDirector(this.dungeon.beats);
    this.random = createSeededRandom(`${this.dungeon.seed}:encounters`);
    const walkable = this.walkableCells();
    this.path = new EnemyPathField(this.dungeon, tileSize, walkable);
    this.wayOut = new EnemyPathField(this.dungeon, tileSize, walkable);
    const upward = this.dungeon.floor?.stairs.find((stair) => stair.direction === "up");
    this.wayOut.aimAtCell(upward?.cell ?? this.dungeon.exit);
  }

  get status(): Readonly<EncounterStatus> {
    return this.director.status;
  }

  get holdsRefill(): boolean {
    return this.director.holdsRefill;
  }

  get clearedArenas(): number[] {
    return this.director.clearedArenas;
  }

  restoreClearedArenas(rooms: readonly number[]): void {
    this.director.restoreClearedArenas(rooms);
  }

  collidersNear = (position: { x: number; z: number }): readonly WorldCollider[] =>
    this.enemies.colliderIndex.queryAroundInto(position, 0.25, this.nearColliders);

  // A frozen floor must retain its own ambush until it ticks again.
  private readonly pendingStones: number[] = [];

  bindStone(position: { x: number; z: number }): void {
    const cell = worldToGrid(this.dungeon, position, this.tileSize);
    const room = this.dungeon.rooms.find((candidate) => holds(candidate, cell));
    if (room) this.pendingStones.push(room.id);
  }

  update(frame: EnemyEncounterFrame): EncounterEvent | null {
    for (const actor of this.counted) if (actor.defeated) this.counted.delete(actor);
    let hunters = 0;
    for (const actor of this.enemies.actors) if (actor.hunter && !actor.defeated) hunters += 1;
    const cell = worldToGrid(this.dungeon, frame.player, this.tileSize);
    const room = this.dungeon.rooms.find((candidate) => holds(candidate, cell)) ?? null;
    const event = this.director.tick({
      delta: frame.delta,
      roomId: room?.id ?? null,
      insideRoom: room !== null && holds(room, cell, Math.min(room.width, room.height) > 4 ? 1 : 0),
      countedAlive: this.counted.size,
      hunters,
      fighting: frame.engaged,
      difficulty: frame.difficulty,
      stonesFound: frame.stonesFound,
      stoneRoomId: this.pendingStones.shift() ?? null,
      arenasCleared: frame.arenasCleared,
      escape: frame.escape,
    });
    if (!this.director.status.active) this.counted.clear();
    for (const order of this.director.spawnOrders) this.place(order, frame.player, cell);
    return event;
  }

  private walkableCells(): Uint8Array {
    const { width, height } = this.dungeon;
    const walkable = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const center = gridToWorld(this.dungeon, { x, y }, this.tileSize);
        const near = this.collidersNear(center);
        const clear = canOccupy(this.dungeon, center, this.tileSize, 0.2, undefined, near);
        walkable[y * width + x] = clear ? 1 : 0;
      }
    }
    return walkable;
  }

  private place(order: SpawnOrder, player: { x: number; z: number }, playerCell: GridCell): void {
    const hidden = (): { x: number; z: number }[] =>
      this.hiddenCells(player, playerCell, order.placement === "ahead");
    // A small room holds a part of the pack; the rest comes in from the corridors.
    const cells =
      order.placement === "room"
        ? [...this.roomCells(order.roomId, player), ...(order.counted ? hidden() : [])]
        : hidden();
    const taken: { x: number; z: number }[] = [];
    const used = new Set<EnemyKind>();
    for (const role of order.roles) {
      const index = cells.findIndex((cell) =>
        taken.every((other) => Math.hypot(other.x - cell.x, other.z - cell.z) >= PACK_SPACING),
      );
      if (index < 0) return;
      const spot = cells.splice(index, 1)[0]!;
      const actor = this.enemies.summon(
        this.kindsFor(role, order.tier, used),
        spot,
        order.placement !== "room",
      );
      if (!actor) return;
      taken.push(spot);
      used.add(actor.kind);
      if (order.counted) this.counted.add(actor);
    }
  }

  private roomCells(
    roomId: number | null,
    player: { x: number; z: number },
  ): { x: number; z: number }[] {
    const room = this.dungeon.rooms.find((candidate) => candidate.id === roomId);
    if (!room) return [];
    const cells: { x: number; z: number }[] = [];
    for (let y = room.y; y < room.y + room.height; y += 1) {
      for (let x = room.x; x < room.x + room.width; x += 1) {
        const spot = this.spawnSpot(x, y);
        if (spot && Math.hypot(spot.x - player.x, spot.z - player.z) >= MIN_SPAWN_DISTANCE) {
          cells.push(spot);
        }
      }
    }
    return this.shuffle(cells);
  }

  /** Cells out of sight inside the hunter ring. `ahead` keeps the ones nearer to the way out. */
  private hiddenCells(
    player: { x: number; z: number },
    playerCell: GridCell,
    ahead: boolean,
  ): { x: number; z: number }[] {
    const [near, far] = PACE.hunterRing;
    const reach = Math.ceil(far / this.tileSize);
    const playerSteps = this.wayOut.stepsAt(playerCell.x, playerCell.y);
    const front: { x: number; z: number }[] = [];
    const around: { x: number; z: number }[] = [];
    for (let y = playerCell.y - reach; y <= playerCell.y + reach; y += 1) {
      for (let x = playerCell.x - reach; x <= playerCell.x + reach; x += 1) {
        const walk = this.path.stepsAt(x, y) * this.tileSize;
        if (walk < near || walk > far) continue;
        const spot = this.spawnSpot(x, y);
        if (!spot || hasGridLineOfSight(this.dungeon, player, spot, this.tileSize)) continue;
        const steps = this.wayOut.stepsAt(x, y);
        (steps >= 0 && steps < playerSteps ? front : around).push(spot);
      }
    }
    return ahead && front.length > 0 ? this.shuffle(front) : this.shuffle([...front, ...around]);
  }

  private spawnSpot(x: number, y: number): { x: number; z: number } | null {
    if (this.path.stepsAt(x, y) < 0 || this.occupancy.hasAny(x, y, SPAWN_BLOCKERS)) return null;
    return gridToWorld(this.dungeon, { x, y }, this.tileSize);
  }

  /** Best kinds first: the role, then new kinds for this pack, then the closest tier. */
  private kindsFor(role: SpawnRole, tier: number, used: ReadonlySet<EnemyKind>): EnemyKind[] {
    const rank = (kind: EnemyKind): number =>
      Math.abs(ENEMY_DANGER_TIER[kind] - tier) + (used.has(kind) ? 2.5 : 0) + this.random.next();
    const melee = ENEMY_ROSTER.filter((kind) => enemySpecialKind(kind) === null)
      .map((kind) => ({ kind, score: rank(kind) }))
      .sort((left, right) => left.score - right.score)
      .map(({ kind }) => kind);
    if (role === "melee") return melee;
    const special = role === "ranged" ? "bolt" : "charge";
    return [...ENEMY_ROSTER.filter((kind) => enemySpecialKind(kind) === special), ...melee];
  }

  private shuffle<T>(items: T[]): T[] {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swap = this.random.integer(0, index);
      [items[index], items[swap]] = [items[swap]!, items[index]!];
    }
    return items;
  }
}
