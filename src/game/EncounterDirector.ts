/**
 * Turns the room beats of one floor into fights: tension, peak, rest. Pure rules;
 * ResidentEnemyRuntime places the enemies that it orders.
 *
 * - `arena` rooms run a set piece: start, waves, clear with a reward.
 * - A bound stone springs an ambush and restocks the closest cleared rooms.
 * - Long quiet walks end with a hunter pack. `safe` rooms slow that clock down.
 * - The escape sends hunter packs until the player reaches the portal.
 */
import type { RoomBeat } from "../dungeon/types";
import { PACE, paceMix } from "./PaceTuning";

export type SpawnRole = "melee" | "ranged" | "charger";

export interface SpawnOrder {
  /** `room` seats the pack in `roomId`; `hunt` and `ahead` place it out of sight nearby. */
  placement: "room" | "hunt" | "ahead";
  roomId: number | null;
  roles: SpawnRole[];
  /** Danger tier for melee picks, 0..4. */
  tier: number;
  /** The set piece waits for these enemies. */
  counted: boolean;
}

export type EncounterEvent =
  | { kind: "arena-start"; waves: number }
  | { kind: "wave"; wave: number; waves: number }
  | { kind: "arena-clear" }
  | { kind: "ambush" }
  | { kind: "ambush-clear" }
  | { kind: "hunters" };

export interface EncounterStatus {
  active: boolean;
  kind: "arena" | "ambush" | null;
  wave: number;
  waves: number;
  /** Enemies of this set piece still alive. */
  alive: number;
}

export interface EncounterInput {
  delta: number;
  /** Room that holds the player, null in corridors. */
  roomId: number | null;
  /** Player is past the door line of that room. */
  insideRoom: boolean;
  /** Living enemies of the running set piece. */
  countedAlive: number;
  /** Arenas cleared in this run, on every floor. */
  arenasCleared: number;
  /** Living hunters on this floor. */
  hunters: number;
  /** A strike, a wound or a close enemy this tick. */
  fighting: boolean;
  difficulty: number;
  stonesFound: number;
  /** The player bound a stone on this floor since the last tick. */
  stoneRoomId: number | null;
  /** Null before the cave-in; 0..1 share of the clock already spent. */
  escape: number | null;
}

interface SetPiece {
  kind: "arena" | "ambush";
  roomId: number;
  tier: number;
  danger: number;
  wave: number;
  waves: number;
  /** Written waves of a teaching arena; null when the size sets the waves. */
  script: readonly (readonly SpawnRole[])[] | null;
  size: number;
  sinceWave: number;
  away: number;
}

const IDLE_STATUS: EncounterStatus = { active: false, kind: null, wave: 0, waves: 0, alive: 0 };

/** Enemies seated in a room before the player opens the door. */
export function openingPackSize(beat: RoomBeat, difficulty: number): number {
  if (beat.kind !== "skirmish" && beat.kind !== "treasure" && beat.kind !== "stone") return 0;
  const swing = (difficulty * 2 - 1) * PACE.openingPack.difficultySwing;
  const size = Math.round(paceMix(PACE.openingPack[beat.kind], beat.intensity) + swing);
  const limit = PACE.openingPack.nearEntrance[beat.depth - 1] ?? size;
  return Math.max(1, Math.min(limit, size));
}

/** How far the run has climbed toward the escape, 0..1. */
export function runDanger(stonesFound: number, arenasCleared: number): number {
  return Math.min(1, stonesFound * PACE.rise.perStone + arenasCleared * PACE.rise.perArena);
}

/** Rooms that the map-wide refill may fill. Set pieces and safe rooms stay as designed. */
export function beatAllowsRefill(beat: RoomBeat | undefined): boolean {
  return beat?.kind === "skirmish" || beat?.kind === "treasure" || beat?.kind === "stone";
}

/** Danger tier 0..4: the room sets a part and the progress of the run sets the rest. */
export function beatTier(intensity: number, danger = 0): number {
  return Math.min(4, Math.max(0, Math.round(intensity * 1.4 + danger * 2.6)));
}

/** Each later wave adds a different problem: first melee, then bolts, then a charge. */
export function composePack(size: number, wave: number, danger: number): SpawnRole[] {
  const roles: SpawnRole[] = Array.from({ length: Math.max(0, size) }, () => "melee");
  const ranged = wave < 2 ? 0 : Math.min(3, 1 + Math.floor(size / 4));
  for (let index = 0; index < ranged && index < roles.length; index += 1) roles[index] = "ranged";
  if (wave >= 3 || (wave === 2 && danger >= PACE.rise.chargerFrom))
    roles[roles.length - 1] = "charger";
  return roles;
}

export class EncounterDirector {
  private readonly beats = new Map<number, RoomBeat>();
  private readonly cleared = new Set<number>();
  /** Rooms that the player has entered, oldest first. */
  private readonly visited = new Set<number>();
  private piece: SetPiece | null = null;
  private quiet = 0;
  private rest = 0;
  private escapeTimer = 0;
  private escapePacks = 0;
  private orders: SpawnOrder[] = [];
  private readonly statusValue: EncounterStatus = { ...IDLE_STATUS };

  constructor(beats: readonly RoomBeat[]) {
    beats.forEach((beat) => this.beats.set(beat.roomId, beat));
  }

  get status(): Readonly<EncounterStatus> {
    return this.statusValue;
  }

  get clearedArenas(): number[] {
    return [...this.cleared].filter((roomId) => this.beats.get(roomId)?.kind === "arena");
  }

  restoreClearedArenas(rooms: readonly number[]): void {
    for (const roomId of rooms) this.cleared.add(roomId);
  }

  /** The refill clock waits during a set piece, its rest and the escape. */
  get holdsRefill(): boolean {
    return this.piece !== null || this.rest > 0 || this.escapePacks > 0;
  }

  /** Orders from the last tick. The caller places them in the same tick. */
  get spawnOrders(): readonly SpawnOrder[] {
    return this.orders;
  }

  tick(input: EncounterInput): EncounterEvent | null {
    this.orders = [];
    const event = this.advance(input);
    const piece = this.piece;
    this.statusValue.active = piece !== null;
    this.statusValue.kind = piece?.kind ?? null;
    this.statusValue.wave = piece?.wave ?? 0;
    this.statusValue.waves = piece?.waves ?? 0;
    this.statusValue.alive = piece ? input.countedAlive : 0;
    return event;
  }

  private advance(input: EncounterInput): EncounterEvent | null {
    const delta = Number.isFinite(input.delta) ? Math.max(0, input.delta) : 0;
    if (input.escape !== null) return this.advanceEscape(input, delta);
    if (input.roomId !== null && input.insideRoom) this.visited.add(input.roomId);

    if (input.stoneRoomId !== null) {
      const danger = runDanger(input.stonesFound, input.arenasCleared);
      const tier = beatTier(this.beats.get(input.stoneRoomId)?.intensity ?? 0.5, danger);
      this.restockBehind(input.stoneRoomId, tier);
      // A stone inside a running set piece does not cut it short.
      if (!this.piece) return this.startAmbush(input, input.stoneRoomId, tier, danger);
    }
    if (this.piece) return this.advancePiece(this.piece, input, delta);

    this.rest = Math.max(0, this.rest - delta);
    const beat = input.roomId === null ? undefined : this.beats.get(input.roomId);
    if (beat?.kind === "arena" && input.insideRoom && !this.cleared.has(beat.roomId)) {
      return this.startArena(beat, input);
    }
    return this.advanceQuiet(input, delta, beat);
  }

  private startArena(beat: RoomBeat, input: EncounterInput): EncounterEvent {
    const danger = runDanger(input.stonesFound, input.arenasCleared);
    const peak = beat.intensity * danger;
    const lesson = PACE.lessons.find(({ below }) => danger < below);
    const waves = lesson?.waves.length ?? Math.round(paceMix(PACE.arena.waves, peak));
    const size = Math.round(
      paceMix(PACE.arena.firstWave, peak) + input.difficulty * PACE.arena.difficultyBonus,
    );
    this.piece = {
      kind: "arena",
      roomId: beat.roomId,
      tier: lesson?.tier ?? beatTier(beat.intensity, danger),
      danger,
      wave: 0,
      waves,
      script: lesson?.waves ?? null,
      size,
      sinceWave: 0,
      away: 0,
    };
    this.orderWave(this.piece);
    return { kind: "arena-start", waves };
  }

  private startAmbush(
    input: EncounterInput,
    roomId: number,
    tier: number,
    danger: number,
  ): EncounterEvent {
    this.cleared.add(roomId);
    this.piece = {
      kind: "ambush",
      roomId,
      tier,
      danger,
      wave: 1,
      waves: 1,
      script: null,
      size: PACE.ambush.base + PACE.ambush.perStone * input.stonesFound,
      sinceWave: 0,
      away: 0,
    };
    this.orders.push({
      placement: "room",
      roomId,
      roles: composePack(this.piece.size, 2, danger),
      tier,
      counted: true,
    });
    return { kind: "ambush" };
  }

  /** The way back is not empty: the most recent rooms get a new pack with a shooter. */
  private restockBehind(stoneRoomId: number, tier: number): void {
    const behind = [...this.visited].reverse();
    let restocked = 0;
    for (const roomId of behind) {
      if (restocked >= PACE.ambush.restockRooms) break;
      if (roomId === stoneRoomId || !beatAllowsRefill(this.beats.get(roomId))) continue;
      restocked += 1;
      const roles = composePack(PACE.ambush.restockPack, 2, 0);
      this.orders.push({ placement: "room", roomId, roles, tier, counted: false });
    }
  }

  private orderWave(piece: SetPiece): void {
    piece.wave += 1;
    piece.sinceWave = 0;
    const lesson = piece.script?.[piece.wave - 1];
    this.orders.push({
      placement: "room",
      roomId: piece.roomId,
      roles: lesson ? [...lesson] : composePack(this.waveSize(piece), piece.wave, piece.danger),
      tier: lesson ? piece.tier : Math.min(4, piece.tier + piece.wave - 1),
      counted: true,
    });
  }

  private waveSize(piece: SetPiece): number {
    const size = piece.size + (piece.wave - 1) * PACE.arena.growth;
    return piece.script?.[piece.wave - 1]?.length ?? Math.min(PACE.arena.maxWave, size);
  }

  private advancePiece(
    piece: SetPiece,
    input: EncounterInput,
    delta: number,
  ): EncounterEvent | null {
    piece.sinceWave += delta;
    piece.away = input.roomId === piece.roomId ? 0 : piece.away + delta;
    if (piece.away >= PACE.arena.abandonSeconds) {
      this.piece = null;
      this.quiet = 0;
      return null;
    }
    const lastWave = piece.wave >= piece.waves;
    if (lastWave) {
      if (input.countedAlive > 0 || piece.sinceWave < delta * 1.5) return null;
      this.piece = null;
      this.quiet = 0;
      this.rest = PACE.restSeconds;
      this.cleared.add(piece.roomId);
      return { kind: piece.kind === "arena" ? "arena-clear" : "ambush-clear" };
    }
    const left = Math.floor(this.waveSize(piece) * PACE.arena.nextWaveAliveShare);
    const thinned = input.countedAlive <= left;
    const late =
      piece.sinceWave >= PACE.arena.maxWaveSeconds &&
      input.countedAlive <= PACE.arena.maxAliveForWave;
    if (late || (thinned && piece.sinceWave >= PACE.arena.minWaveSeconds)) {
      this.orderWave(piece);
      return { kind: "wave", wave: piece.wave, waves: piece.waves };
    }
    return null;
  }

  private advanceQuiet(
    input: EncounterInput,
    delta: number,
    beat: RoomBeat | undefined,
  ): EncounterEvent | null {
    if (input.fighting) {
      this.quiet = 0;
      return null;
    }
    if (this.rest > 0) return null;
    this.quiet += delta * (beat?.kind === "safe" ? PACE.lull.safeRoomRate : 1);
    if (this.quiet < PACE.lull.seconds || input.hunters >= PACE.lull.maxHunters) return null;
    this.quiet = 0;
    const danger = runDanger(input.stonesFound, input.arenasCleared);
    this.orders.push({
      placement: "hunt",
      roomId: null,
      roles: composePack(Math.round(paceMix(PACE.lull.pack, danger)), 1, 0),
      tier: beatTier(beat?.intensity ?? 0.4, danger),
      counted: false,
    });
    return { kind: "hunters" };
  }

  private advanceEscape(input: EncounterInput, delta: number): EncounterEvent | null {
    this.piece = null;
    const spent = input.escape ?? 0;
    const tier = beatTier(0.8, runDanger(input.stonesFound, input.arenasCleared));
    if (this.escapePacks === 0) {
      for (const beat of this.beats.values()) {
        if (beat.kind !== "exit") continue;
        this.orders.push({
          placement: "room",
          roomId: beat.roomId,
          roles: composePack(PACE.escape.portalGuards, 3, 1),
          tier,
          counted: false,
        });
      }
    }
    this.escapeTimer -= delta;
    if (this.escapeTimer > 0 && this.escapePacks > 0) return null;
    // Count the beat even at the cap so the exit guards spawn only once.
    this.escapePacks += 1;
    this.escapeTimer = paceMix(PACE.escape.packSeconds, spent);
    if (input.hunters >= PACE.escape.maxHunters) return null;
    // Two light packs block the way for each heavy one that chases.
    const chasing = this.escapePacks % 3 === 0;
    this.orders.push({
      placement: chasing ? "hunt" : "ahead",
      roomId: null,
      roles: composePack(Math.round(paceMix(PACE.escape.pack, spent)), this.escapePacks % 4, 0),
      tier: chasing ? tier : Math.min(tier, PACE.escape.aheadTier),
      counted: false,
    });
    return { kind: "hunters" };
  }
}
