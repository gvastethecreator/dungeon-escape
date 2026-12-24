/**
 * Everything that threatens the player apart from enemy melee: encounters, enemy bolts
 * and the cave-in. DungeonWorld feeds it once per tick and draws it once per frame.
 */
import * as THREE from "three";
import { canOccupy } from "../dungeon/gridCollision";
import { CaveIn } from "../game/CaveIn";
import type { EncounterEvent, EncounterStatus } from "../game/EncounterDirector";
import { PACE } from "../game/PaceTuning";
import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import type { EnemyKind } from "./EnemyArchetypes";
import { EnemyAttackVfx } from "./EnemyAttackVfx";
import type { EnemyBolt } from "./EnemyBolts";
import { EnemyEncounterRuntime } from "./EnemyEncounters";
import { impactEnemy } from "./EnemyImpact";
import type { EnemySimBody } from "./EnemySim";
import { CaveInVfx } from "./CaveInVfx";
import type { FloorOccupancyGrid } from "./FloorOccupancyGrid";
import type { ResidentEnemyActor, ResidentEnemyRuntimeOwner } from "./ResidentEnemyRuntime";

type Point = { x: number; y: number; z: number };

/** One sound or flash for the presentation, in world space. */
export interface ThreatCue {
  kind: "bolt-throw" | "bolt-break" | "bolt-deflect" | "bolt-hit-enemy" | "rock-land";
  position: Point;
  /** Horizontal distance to the player. */
  distance: number;
}

export interface FloorThreatFrame {
  delta: number;
  /** Floor-local eye position. */
  player: Point;
  frozen: boolean;
  engaged: boolean;
  difficulty: number;
  stonesFound: number;
  /** Null before the cave-in; 0..1 share of the clock already spent. */
  escape: number | null;
  shieldRadius: number;
}

export interface FloorThreatResult {
  damage: number;
  knockX: number;
  knockZ: number;
  /** Shooter kind and floor-local position of a bolt that hit the player. */
  boltHit: { kind: EnemyKind; position: Point } | null;
  rockHit: boolean;
  event: EncounterEvent | null;
}

const IDLE_STATUS: EncounterStatus = { active: false, kind: null, wave: 0, waves: 0, alive: 0 };
const DEFLECT_CONE = Math.cos(0.95);

export class FloorThreats {
  readonly root = new THREE.Group();
  /** Cues since the last update, for sound and camera. */
  readonly cues: ThreatCue[] = [];
  private readonly encounters = new Map<number, EnemyEncounterRuntime>();
  private readonly caveIn = new CaveIn(Math.random);
  private readonly attackVfx: EnemyAttackVfx;
  private readonly caveInVfx: CaveInVfx;
  private enemies: ResidentEnemyRuntimeOwner | null = null;
  private active: EnemyEncounterRuntime | null = null;
  private readonly player: Point = { x: 0, y: 0, z: 0 };
  private readonly viewer = new THREE.Vector3();
  private readonly result: FloorThreatResult = {
    damage: 0,
    knockX: 0,
    knockZ: 0,
    boltHit: null,
    rockHit: false,
    event: null,
  };

  constructor(
    private readonly tileSize: number,
    wallHeight: number,
    textureSink?: SceneTextureSink,
  ) {
    this.root.name = "Floor threats";
    this.attackVfx = new EnemyAttackVfx(textureSink);
    this.caveInVfx = new CaveInVfx(wallHeight, textureSink);
    this.root.add(this.attackVfx.root, this.caveInVfx.root);
  }

  get status(): Readonly<EncounterStatus> {
    return this.active?.status ?? IDLE_STATUS;
  }

  set reducedMotion(reduced: boolean) {
    this.caveInVfx.calm = reduced;
  }

  get holdsRefill(): boolean {
    return this.active?.holdsRefill ?? false;
  }

  get clearedArenas(): Record<string, number[]> {
    const cleared: Record<string, number[]> = {};
    for (const [floor, encounter] of this.encounters) {
      const rooms = encounter.clearedArenas;
      if (rooms.length > 0) cleared[floor] = rooms;
    }
    return cleared;
  }

  restoreClearedArenas(cleared: Readonly<Record<string, readonly number[]>>): void {
    for (const [floor, encounter] of this.encounters) {
      encounter.restoreClearedArenas(cleared[floor] ?? []);
    }
  }

  addFloor(enemies: ResidentEnemyRuntimeOwner, occupancy: FloorOccupancyGrid): void {
    this.encounters.set(
      enemies.floorIndex,
      new EnemyEncounterRuntime(enemies, occupancy, this.tileSize),
    );
  }

  bindFloor(enemies: ResidentEnemyRuntimeOwner | null): void {
    this.active?.bolts.clear();
    this.caveIn.clear();
    this.attackVfx.reset();
    this.caveInVfx.reset();
    this.enemies = enemies;
    this.active = enemies ? (this.encounters.get(enemies.floorIndex) ?? null) : null;
    this.root.position.y = enemies?.floorSlabY ?? 0;
  }

  /** The part of the enemy simulation context that this class owns. */
  simContext(
    player: Point,
  ): Pick<Parameters<ResidentEnemyRuntimeOwner["tick"]>[0], "path" | "onBolt"> {
    this.cues.length = 0;
    this.player.x = player.x;
    this.player.y = player.y;
    this.player.z = player.z;
    this.active?.path.aimAt(player);
    return { path: this.active?.path, onBolt: this.throwBolt };
  }

  bindStone(position: Point): void {
    this.active?.bindStone(position);
  }

  update(frame: FloorThreatFrame): Readonly<FloorThreatResult> {
    const { result } = this;
    result.damage = 0;
    result.knockX = 0;
    result.knockZ = 0;
    result.boltHit = null;
    result.rockHit = false;
    result.event = null;
    const { active, enemies } = this;
    if (!active || !enemies) return result;
    if (!frame.frozen) {
      let arenasCleared = 0;
      for (const encounter of this.encounters.values()) {
        arenasCleared += encounter.clearedArenas.length;
      }
      result.event = active.update({ ...frame, arenasCleared });
      active.bolts.tick<ResidentEnemyActor>({
        delta: frame.delta,
        dungeon: enemies.dungeon,
        tileSize: this.tileSize,
        collidersNear: active.collidersNear,
        player: frame.player,
        eyeHeight: PLAYER_COMBAT_EYE_HEIGHT,
        shieldRadius: frame.shieldRadius,
        targets: enemies.actors.filter((actor) => !actor.defeated && (actor.health ?? 1) > 0),
        onPlayerHit: this.hitPlayer,
        onEnemyHit: this.hitEnemy,
        onBreak: (bolt) => {
          this.attackVfx.burst(bolt, bolt.deflected);
          this.cue("bolt-break", bolt);
        },
      });
    }
    this.dropRocks(frame, enemies);
    return result;
  }

  /** A swinging melee weapon sends bolts back along the aim. */
  deflectBolts(origin: Point, aim: Point, strikeRange: number): number {
    const bolts = this.active?.bolts;
    if (!bolts || bolts.bolts.length === 0) return 0;
    const count = bolts.deflect(origin, aim, strikeRange + PACE.bolt.deflectReach, DEFLECT_CONE);
    if (count > 0) {
      const at = { x: origin.x + aim.x, y: origin.y + aim.y, z: origin.z + aim.z };
      this.attackVfx.burst(at, true);
      this.cue("bolt-deflect", at);
    }
    return count;
  }

  /** `viewer` is in world space. */
  present(elapsed: number, delta: number, urgency: number, viewer: THREE.Vector3Like): void {
    this.viewer.set(viewer.x, viewer.y - this.root.position.y, viewer.z);
    this.attackVfx.update(
      this.enemies?.actors ?? [],
      this.active?.bolts.bolts ?? [],
      elapsed,
      delta,
      this.viewer,
    );
    this.caveInVfx.update(this.caveIn.rocks, urgency, delta, this.viewer);
  }

  setWarmupVisible(visible: boolean): void {
    this.attackVfx.setWarmupVisible(visible);
    this.caveInVfx.setWarmupVisible(visible);
  }

  dispose(): void {
    this.attackVfx.dispose();
    this.caveInVfx.dispose();
    this.encounters.clear();
    this.active = null;
    this.enemies = null;
  }

  private dropRocks(frame: FloorThreatFrame, enemies: ResidentEnemyRuntimeOwner): void {
    const landed = this.caveIn.tick({
      delta: frame.delta,
      spent: frame.escape,
      player: frame.player,
      canLand: (x, z) => canOccupy(enemies.dungeon, { x, z }, this.tileSize, 0.4),
    });
    for (const rock of landed) {
      this.caveInVfx.land(rock);
      this.cue("rock-land", { x: rock.x, y: 0.2, z: rock.z });
      const away = Math.hypot(frame.player.x - rock.x, frame.player.z - rock.z);
      if (away >= PACE.caveIn.hitRadius) continue;
      this.result.damage += PACE.caveIn.damage;
      this.result.rockHit = true;
    }
  }

  private readonly throwBolt = (enemy: EnemySimBody, damage: number): void => {
    if (this.active?.bolts.launch(enemy.position, this.player, damage, enemy.kind)) {
      this.cue("bolt-throw", enemy.position);
    }
  };

  private readonly hitPlayer = (bolt: Readonly<EnemyBolt>): void => {
    this.result.damage += bolt.damage;
    this.result.knockX += bolt.vx;
    this.result.knockZ += bolt.vz;
    this.result.boltHit = {
      kind: bolt.source,
      position: { x: bolt.x - bolt.vx * 0.3, y: bolt.y, z: bolt.z - bolt.vz * 0.3 },
    };
    this.attackVfx.burst(bolt, false);
  };

  private readonly hitEnemy = (enemy: ResidentEnemyActor, bolt: Readonly<EnemyBolt>): void => {
    impactEnemy(enemy, {
      damage: PACE.bolt.deflectDamage,
      knockback: 9,
      lift: 3,
      awayX: bolt.vx,
      awayZ: bolt.vz,
    });
    this.attackVfx.burst(bolt, true);
    this.cue("bolt-hit-enemy", bolt);
  };

  private cue(kind: ThreatCue["kind"], at: Readonly<Point>): void {
    this.cues.push({
      kind,
      position: { x: at.x, y: at.y + this.root.position.y, z: at.z },
      distance: Math.hypot(at.x - this.player.x, at.z - this.player.z),
    });
  }
}
