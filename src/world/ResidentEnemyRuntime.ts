import { inHiddenRoom } from "../dungeon/HiddenRoom";
import { CastShadows } from "./CastShadows";
import { FOOT_CLEARANCE } from "../player/VerticalMotion";
import * as THREE from "three";

import { createSeededRandom } from "../core/random";
import {
  canOccupy,
  gridToWorld,
  worldToGrid,
  WorldColliderSpatialIndex,
  type WorldCollider,
} from "../dungeon/gridCollision";
import { isFloorCell } from "../dungeon/generateDungeon";
import { PACE } from "../game/PaceTuning";
import { fastEscapeSeconds } from "./FastEscape";
import type { DungeonData, DungeonRoom, GridCell } from "../dungeon/types";
import {
  DEFAULT_DIFFICULTY,
  ENEMY_ACTIVATION_SPREAD,
  ENEMY_HARD_CAP,
  isEnemyKindUnlocked,
  resolveDifficultySnapshot,
  resolveDifficultyTuning,
  type DifficultySnapshot,
} from "../game/DifficultyDirector";
import type { DungeonMood } from "../systems/DungeonMood";
import { AssetLibrary } from "./AssetLibrary";
import {
  filterEnemyActivationCandidates,
  preferEnemyActivationPool,
  resolveSafeSpawnDistance,
} from "./EnemyActivation";
import {
  createEnemyBillboardMaterial,
  setEnemyBillboardFrame,
  setEnemyBillboardInstanceFrame,
} from "./EnemyBillboardMaterial";
import {
  enemyCeilingY,
  enemyGroundY,
  enemyFootRadius,
  getEnemySpriteRenderMetrics,
  type EnemyKind,
} from "./EnemyArchetypes";
import {
  EnemyPresentation,
  type EnemyAnimationBatch,
  type EnemyPresentationActor,
} from "./EnemyPresentation";
import {
  buildDistributedEnemySpawns,
  buildInitialRoomEnemyQuotas,
  selectEnemyKindsForSpawns,
  totalEnemySeatBudget,
} from "./EnemySpawnPlan";
import {
  Neighbours,
  PLAYER_COMBAT_EYE_HEIGHT,
  tickEnemySim,
  type EnemySimBody,
  type EnemySimContext,
  type EnemySimResult,
} from "./EnemySim";
import { ENEMY_ROSTER, enemyAnimationSetsForMood } from "./EnemySpriteAtlas";
import {
  FloorOccupancyBit,
  FloorOccupancyOverlay,
  type CellOccupancyQuery,
} from "./FloorOccupancyGrid";
import { resolveEnemyArchetypeTable } from "./EnemyBiomeMods";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import { EnemyPathField } from "./EnemyPathField";
import { InfernoWaves } from "./InfernoWaves";
import {
  PURSUER_CAP,
  PURSUER_SPAWN_MIN_DISTANCE,
  PURSUER_KINDS,
  PURSUER_PRESENTATION,
  activatePursuer,
  choosePursuerSpawn,
  createPursuerState,
  pursuerLimitForKeys,
  type PursuerPoint,
  type PursuerSpawnQuery,
} from "./Pursuer";
import { hasGridLineOfSight } from "./LightOcclusion";
import { swarmTargetEnemies } from "../game/SwarmCurse";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { ThreeResourceDisposer } from "./ThreeResourceDisposer";

export type ResidentEnemyActor = EnemySimBody & EnemyPresentationActor;

export interface ResidentEnemyRuntime {
  readonly projections: CastShadows;
  readonly floorIndex: number;
  readonly dungeon: DungeonData;
  readonly root: THREE.Group;
  readonly floorSlabY: number;
  readonly actors: readonly ResidentEnemyActor[];
  readonly reserveActors: readonly ResidentEnemyActor[];
  readonly billboardBatches: ReadonlySet<THREE.InstancedMesh>;
  readonly shadowBatches: ReadonlySet<THREE.InstancedMesh>;
  readonly visibilityAttributes: ReadonlySet<THREE.InterleavedBufferAttribute>;
  readonly animationBatches: ReadonlyMap<EnemyKind, EnemyAnimationBatch>;
  readonly colliders: readonly WorldCollider[];
  readonly colliderIndex: WorldColliderSpatialIndex;
  readonly roomCount: number;
  readonly simulationElapsed: number;
  readonly animationElapsed: number;
  readonly difficultyElapsed: number;
  readonly biomeEventCycle: number;
  readonly difficultyState: Readonly<DifficultySnapshot>;
  readonly buildDurationMs: number;
  readonly neighbours: Neighbours;
  readonly seatCount: number;
  readonly activeCount: number;
  readonly retiredDefeats: number;
  readonly reserveCount: number;
  readonly rawBatchCount: number;
  readonly isDisposed: boolean;
  consumePursuerWarning(): ResidentEnemyActor | undefined;
  localPlayerPosition(player: THREE.Vector3Like): THREE.Vector3;
  worldPositionInto(position: THREE.Vector3Like, target: THREE.Vector3): THREE.Vector3;
  dispose(resourceDisposer: ThreeResourceDisposer): void;
}

export interface ResidentEnemyActivationInput {
  readonly mode: "opening" | "play" | "resume";
  readonly difficulty: number;
  readonly keysFound: number;
  readonly swarmCurseActive: boolean;
  readonly pulseActive: boolean;
  readonly pulseRadius: number;
  readonly torchActive: boolean;
  readonly torchRadius: number;
}

export interface ResidentEnemyPresentationInput {
  readonly handTorchBurn?: number;
  readonly player: THREE.Vector3Like;
  readonly delta: number;
  readonly revealSeconds: number;
  readonly frozen: boolean;
  readonly moodId: string;
  readonly trail: Parameters<EnemyPresentation["update"]>[0]["trail"];
}

export interface ResidentEnemyRuntimeBuildInput {
  readonly dungeon: DungeonData;
  readonly floorRuntime: ResidentFloorRuntime;
  readonly assets: AssetLibrary;
  readonly textureSink?: SceneTextureSink;
  readonly mood: DungeonMood;
  readonly shadowMaterial: THREE.MeshBasicMaterial;
  readonly tileSize: number;
  readonly wallHeight: number;
  readonly difficulty: number;
}

function roomDistance(dungeon: DungeonData, room: DungeonRoom): number {
  return dungeon.distances[room.center.y * dungeon.width + room.center.x] ?? -1;
}

function nowMs(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

/**
 * Owns the mutable enemy state for one resident dungeon slab. Its root uses
 * floor-local coordinates and attaches exactly once to the static floor root.
 */
export class ResidentEnemyRuntimeOwner implements ResidentEnemyRuntime {
  static practiceSeats?: { kind: EnemyKind; count: number };
  readonly floorIndex: number;
  readonly dungeon: DungeonData;
  readonly root = new THREE.Group();
  readonly floorSlabY: number;
  readonly path: EnemyPathField;
  private archetypes?: EnemySimContext["archetypes"];
  private lastDifficulty = -1;
  private readonly pursuerSeats: ResidentEnemyActor[] = [];
  private readonly spawnQuery: PursuerSpawnQuery;
  private readonly firstAmbush?: readonly PursuerPoint[];
  private spawnedPursuers = 0;
  private waves?: InfernoWaves;
  private readonly warnings: ResidentEnemyActor[] = [];
  private nextWarning = 0;
  private readonly announcePursuer = (actor: EnemySimBody) => {
    this.warnings.push(actor as ResidentEnemyActor);
  };

  private readonly mutableActors: ResidentEnemyActor[] = [];
  readonly actors: readonly ResidentEnemyActor[] = this.mutableActors;
  private readonly mutableReserveActors: ResidentEnemyActor[] = [];
  readonly reserveActors: readonly ResidentEnemyActor[] = this.mutableReserveActors;
  private readonly mutableBillboardBatches = new Set<THREE.InstancedMesh>();
  readonly billboardBatches: ReadonlySet<THREE.InstancedMesh> = this.mutableBillboardBatches;
  private readonly mutableShadowBatches = new Set<THREE.InstancedMesh>();
  readonly shadowBatches: ReadonlySet<THREE.InstancedMesh> = this.mutableShadowBatches;
  private readonly mutableVisibilityAttributes = new Set<THREE.InterleavedBufferAttribute>();
  readonly visibilityAttributes: ReadonlySet<THREE.InterleavedBufferAttribute> =
    this.mutableVisibilityAttributes;
  private readonly mutableAnimationBatches = new Map<EnemyKind, EnemyAnimationBatch>();
  readonly animationBatches: ReadonlyMap<EnemyKind, EnemyAnimationBatch> =
    this.mutableAnimationBatches;
  readonly neighbours = new Neighbours();
  readonly colliders: readonly WorldCollider[];
  readonly colliderIndex: WorldColliderSpatialIndex;
  readonly roomCount: number;
  readonly projections = new CastShadows();
  readonly presentation = new EnemyPresentation();
  private readonly localPlayer = new THREE.Vector3();
  private activationRandom: ReturnType<typeof createSeededRandom>;
  private simulationElapsedValue = 0;
  private animationElapsedValue = 0;
  private difficultyElapsedValue = 0;
  private difficultySecond = -1;
  private lastProgressWaves = 0;
  private lastReplenishElapsed = 0;
  private wasSwarmActive = false;
  private biomeEventCycleValue = -1;
  private kindRotation = 0;
  private readonly fastSeconds: number;
  private difficultyStateValue: DifficultySnapshot = resolveDifficultySnapshot(
    DEFAULT_DIFFICULTY,
    0,
    1,
    0,
    0,
    0,
  );
  private buildDurationMsValue = 0;
  private built = false;
  private disposed = false;

  constructor(private readonly input: ResidentEnemyRuntimeBuildInput) {
    this.floorIndex = input.floorRuntime.floorIndex;
    this.dungeon = input.dungeon;
    const keys = input.floorRuntime.pickups
      .filter((pickup) => pickup.kind === "key")
      .map((pickup) => worldToGrid(this.dungeon, pickup.object.position, input.tileSize));
    this.fastSeconds = fastEscapeSeconds(this.dungeon, keys, input.tileSize);
    this.floorSlabY = input.floorRuntime.root.position.y;
    this.colliders = input.floorRuntime.colliders;
    this.colliderIndex = new WorldColliderSpatialIndex(this.colliders, input.tileSize * 2);
    this.path = new EnemyPathField(
      this.dungeon,
      input.tileSize,
      this.colliders,
      input.floorRuntime.doors,
    );
    if (this.dungeon.options.circuit === "campaign" && this.dungeon.options.biome === "ancient") {
      // Enter from a side passage, out of sight. The gallery itself stays open
      // so the runner can turn into the court instead of meeting the chase.
      this.firstAmbush = this.path.candidates.filter((point) => {
        const { x, y } = worldToGrid(this.dungeon, point, input.tileSize);
        const floor = (dx: number, dy: number) => isFloorCell(this.dungeon, x + dx, y + dy);
        return (!floor(1, 0) && !floor(-1, 0)) || (!floor(0, 1) && !floor(0, -1));
      });
    }
    this.spawnQuery = {
      player: this.localPlayer,
      candidates: this.path.candidates,
      canOccupy: (point) => {
        if (!this.path.reachable(point)) return false;
        if (this.dungeon.hiddenRoom) {
          const cell = worldToGrid(this.dungeon, point, input.tileSize);
          if (inHiddenRoom(this.dungeon.hiddenRoom, cell.x, cell.y, true)) return false;
        }
        for (const actor of this.mutableActors) {
          if (
            !actor.defeated &&
            Math.hypot(point.x - actor.position.x, point.z - actor.position.z) <
              ENEMY_ACTIVATION_SPREAD
          )
            return false;
        }
        return true;
      },
      hasLineOfSight: (point) =>
        hasGridLineOfSight(this.dungeon, this.spawnQuery.player, point, input.tileSize),
    };
    this.roomCount = Math.max(1, input.dungeon.rooms.filter((room) => room.role === "room").length);
    this.activationRandom = createSeededRandom(`${input.dungeon.seed}:difficulty-activation`);
    this.root.name = `Dungeon resident enemies ${this.floorIndex + 1}`;
    this.root.userData.floorIndex = this.floorIndex;
    this.root.visible = false;
  }

  get simulationElapsed(): number {
    return this.simulationElapsedValue;
  }

  get animationElapsed(): number {
    return this.animationElapsedValue;
  }

  get difficultyElapsed(): number {
    return this.difficultyElapsedValue;
  }

  get biomeEventCycle(): number {
    return this.biomeEventCycleValue;
  }

  get difficultyState(): Readonly<DifficultySnapshot> {
    return this.difficultyStateValue;
  }

  get buildDurationMs(): number {
    return this.buildDurationMsValue;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get seatCount(): number {
    return this.mutableActors.length + this.mutableReserveActors.length;
  }

  get rawBatchCount(): number {
    return this.mutableBillboardBatches.size + this.mutableShadowBatches.size;
  }

  get activeCount(): number {
    return this.mutableActors.length;
  }

  get retiredDefeats(): number {
    return this.waves?.retiredDefeats ?? 0;
  }

  get reserveCount(): number {
    return this.mutableReserveActors.length;
  }

  /** Build immutable batches and all mutable enemy seats once for this floor. */
  build(): void {
    this.assertActive();
    if (this.built) throw new Error("ResidentEnemyRuntime cannot build twice.");
    const startedAt = nowMs();
    try {
      const { dungeon, assets, mood, shadowMaterial, tileSize, wallHeight, difficulty } =
        this.input;
      const random = createSeededRandom(`${dungeon.seed}:actors`);
      const enemyRooms = dungeon.rooms
        .filter((room) => room.role === "room")
        .sort((left, right) => roomDistance(dungeon, left) - roomDistance(dungeon, right));
      const kinds: readonly EnemyKind[] = ENEMY_ROSTER;
      const seatBudget = Math.max(enemyRooms.length * 2, totalEnemySeatBudget(enemyRooms));
      // Compact/higher-difficulty floors expand per-room seat caps so dense
      // encounters (e.g. Ancient, Molten, Grim) scale cleanly with shotgun ammo
      // while capping late mega-maps so Swarm stays playable and fast.
      const roomCapMultiplier =
        mood.id === "ancient" ? 1.25 : Math.min(1.4, 1 + Math.max(0, difficulty - 0.35) * 0.72);
      const distributedTarget = Math.min(
        ENEMY_HARD_CAP - PURSUER_CAP,
        Math.max(seatBudget, Math.round(seatBudget * roomCapMultiplier)),
      );
      const explicitExclusions = new FloorOccupancyOverlay(dungeon.width, dungeon.height);
      explicitExclusions.mark(dungeon.spawn.x, dungeon.spawn.y, FloorOccupancyBit.Object);
      explicitExclusions.mark(dungeon.exit.x, dungeon.exit.y, FloorOccupancyBit.Object);
      const excludedBits =
        FloorOccupancyBit.Object |
        FloorOccupancyBit.Solid |
        FloorOccupancyBit.Hazard |
        FloorOccupancyBit.Objective;
      const excludedSpawnCells: CellOccupancyQuery = {
        // Rooms can hold pillars and inner walls.
        isOccupied: (x, y) =>
          !isFloorCell(dungeon, x, y) ||
          (!!dungeon.hiddenRoom && inHiddenRoom(dungeon.hiddenRoom, x, y, true)) ||
          this.input.floorRuntime.occupancy.hasAny(x, y, excludedBits) ||
          explicitExclusions.isOccupied(x, y),
      };
      const entrance = gridToWorld(dungeon, dungeon.spawn, tileSize);
      this.path.aimAt(entrance);
      const inferno = mood.id === "inferno";
      const approaches = [];
      const waveSpawns = [];
      for (const point of this.path.candidates) {
        const cell = worldToGrid(dungeon, point, tileSize);
        if (excludedSpawnCells.isOccupied(cell.x, cell.y)) continue;
        if (inferno) {
          waveSpawns.push(point);
          continue;
        }
        if (hasGridLineOfSight(dungeon, entrance, point, tileSize) || !this.path.reachable(point))
          continue;
        approaches.push(cell);
      }
      const spawnRecords = inferno
        ? []
        : buildDistributedEnemySpawns(
            dungeon.seed,
            enemyRooms,
            distributedTarget,
            excludedSpawnCells,
            approaches,
            roomCapMultiplier,
          );
      const entranceRoom = enemyRooms.find(
        (room) =>
          dungeon.spawn.x >= room.x &&
          dungeon.spawn.x < room.x + room.width &&
          dungeon.spawn.y >= room.y &&
          dungeon.spawn.y < room.y + room.height,
      );
      const openingTuning = resolveDifficultyTuning(
        difficulty,
        enemyRooms.length,
        spawnRecords.length,
        this.fastSeconds,
        !!this.firstAmbush,
      );
      if (this.firstAmbush) {
        // Assign a room's opening quota to the nearest concealed approach.
        // Keep its other seats for reinforcements deeper in the map.
        const distance = (cell: GridCell) =>
          (cell.x - dungeon.spawn.x) ** 2 + (cell.y - dungeon.spawn.y) ** 2;
        spawnRecords.sort((a, b) => distance(a.cell) - distance(b.cell));
      }
      const available = new Map<number, number>();
      const hidden = new Set<(typeof spawnRecords)[number]>();
      for (const spawn of spawnRecords) {
        const point = gridToWorld(dungeon, spawn.cell, tileSize);
        if (
          Math.hypot(point.x - entrance.x, point.z - entrance.z) <
            openingTuning.safeSpawnDistance + 0.4 ||
          hasGridLineOfSight(dungeon, entrance, point, tileSize)
        )
          continue;
        hidden.add(spawn);
        available.set(spawn.roomId, (available.get(spawn.roomId) ?? 0) + 1);
      }
      const openingQuotas = buildInitialRoomEnemyQuotas(
        enemyRooms,
        openingTuning.initialEnemies,
        available,
        entranceRoom?.id,
      );
      const usedOpeningSlots = new Map<number, number>();
      const plannedSpawns = spawnRecords
        .map((spawn) => {
          const used = usedOpeningSlots.get(spawn.roomId) ?? 0;
          const quota = openingQuotas.get(spawn.roomId) ?? 0;
          const startsActive = hidden.has(spawn) && used < quota;
          if (startsActive) usedOpeningSlots.set(spawn.roomId, used + 1);
          return { ...spawn, startsActive, hidden: hidden.has(spawn) };
        })
        .sort(
          (a, b) =>
            Number(b.startsActive) - Number(a.startsActive) || Number(b.hidden) - Number(a.hidden),
        );
      // Keep the first wave of reserve seats at startTier so early kills can
      // replenish before the first timer pulse; subsequent reserves climb 1..4.
      let openingIndex = 0;
      let reserveIndex = 0;
      const startTier = openingTuning.startingTier;
      const earlyReserveSlots = Math.max(2, openingTuning.enemiesPerWave);
      for (const spawn of plannedSpawns) {
        if (spawn.startsActive) {
          spawn.tier = startTier > 0 ? openingIndex++ % (startTier + 1) : 0;
        } else if (reserveIndex < earlyReserveSlots) {
          spawn.tier = startTier;
          reserveIndex += 1;
        } else {
          const climbed = reserveIndex - earlyReserveSlots;
          reserveIndex += 1;
          spawn.tier = Math.min(
            4,
            Math.max(
              startTier,
              1 + Math.floor(climbed / Math.max(2, 2 * openingTuning.enemiesPerWave)),
            ),
          );
        }
      }
      this.activationRandom = createSeededRandom(`${dungeon.seed}:difficulty-activation`);
      this.kindRotation = 0;
      const selectedKinds = selectEnemyKindsForSpawns(
        dungeon.seed,
        plannedSpawns.map((spawn) => ({ tier: spawn.tier, roomId: spawn.roomId })),
      );
      const spawnColliders: WorldCollider[] = [];
      const actorSpecs = plannedSpawns.map((spawn, index) => {
        const kind = selectedKinds[index] ?? kinds[index % kinds.length] ?? "goblin";
        const sprite = getEnemySpriteRenderMetrics(kind, mood.id);
        const p = gridToWorld(dungeon, spawn.cell, tileSize);
        const position = new THREE.Vector3(
          p.x + (random.next() - 0.5) * 0.56,
          0,
          p.z + (random.next() - 0.5) * 0.56,
        );
        const radius = enemyFootRadius(kind);
        if (
          !canOccupy(
            dungeon,
            position,
            tileSize,
            radius,
            undefined,
            this.colliderIndex.queryAroundInto(position, radius, spawnColliders),
          )
        ) {
          position.set(p.x, 0, p.z);
        }
        const spawnY =
          kind === "imp"
            ? enemyCeilingY(kind, wallHeight, 0.38, mood.id)
            : enemyGroundY(kind, mood.id);
        return {
          kind,
          width: sprite.planeWidth,
          height: sprite.planeHeight,
          tier: spawn.tier,
          startsActive: spawn.startsActive,
          position: position.setY(spawnY),
          phase: index * 1.37 + 1.1,
          shadowInstanceIndex: index,
        };
      });
      const addSeats = (kind: EnemyKind, count: number, tier: number) => {
        const sprite = getEnemySpriteRenderMetrics(kind, mood.id);
        const y =
          kind === "imp"
            ? enemyCeilingY(kind, wallHeight, 0.38, mood.id)
            : enemyGroundY(kind, mood.id);
        for (let i = 0; i < count; i++)
          actorSpecs.push({
            kind,
            width: sprite.planeWidth,
            height: sprite.planeHeight,
            tier,
            startsActive: false,
            position: new THREE.Vector3(0, y, 0),
            phase: (inferno ? actorSpecs.length : i) * 1.37,
            shadowInstanceIndex: actorSpecs.length,
          });
      };
      if (inferno) for (const kind of kinds) addSeats(kind, 5, 0);
      // Extra practice instances stay outside the difficulty tiers.
      if (import.meta.env.DUNGEON_DEBUG && ResidentEnemyRuntimeOwner.practiceSeats) {
        const { kind, count } = ResidentEnemyRuntimeOwner.practiceSeats;
        addSeats(kind, count, 99);
      }
      // Keep three dormant instances outside the ordinary pool so even a
      // fully populated map can honour keys collected late or on resume.
      const ordinaryCount = actorSpecs.length;
      for (const kind of PURSUER_KINDS) {
        const sprite = getEnemySpriteRenderMetrics(kind, mood.id);
        const scale = PURSUER_PRESENTATION.scale;
        actorSpecs.push({
          kind,
          width: sprite.planeWidth * scale,
          height: sprite.planeHeight * scale,
          tier: 0,
          startsActive: false,
          position: new THREE.Vector3(0, enemyGroundY(kind, mood.id) * scale, 0),
          phase: actorSpecs.length * 1.37 + 1.1,
          shadowInstanceIndex: actorSpecs.length,
        });
      }
      const sharedShadowBatch =
        actorSpecs.length > 0
          ? new THREE.InstancedMesh(
              new THREE.PlaneGeometry(1, 1),
              shadowMaterial,
              actorSpecs.length,
            )
          : null;
      if (sharedShadowBatch) {
        sharedShadowBatch.name = `Enemy shared contact shadow batch floor ${this.floorIndex + 1}`;
        sharedShadowBatch.renderOrder = 1;
        sharedShadowBatch.frustumCulled = false;
      }
      const moodAnimationSets = enemyAnimationSetsForMood(mood.id);
      for (const kind of kinds) {
        const specs = actorSpecs.filter((spec) => spec.kind === kind);
        if (specs.length === 0) continue;
        const animations = moodAnimationSets[kind];
        const animation = animations.movement;
        const texture = assets.enemyAnimation(animation);
        const material = createEnemyBillboardMaterial(texture, mood);
        setEnemyBillboardFrame(material, animation, 0);
        // One upload per kind for the attributes that animate together.
        // Sharing the buffer also keeps normal-mapped quads below WebGPU's
        // guaranteed limit of eight vertex buffers.
        const stride = material.normalMap ? 21 : 19;
        const details = new THREE.InstancedInterleavedBuffer(
          new Float32Array(specs.length * stride),
          stride,
        ).setUsage(THREE.DynamicDrawUsage);
        const atlasFrameAttribute = new THREE.InterleavedBufferAttribute(details, 4, 0);
        const eyeAttribute = new THREE.InterleavedBufferAttribute(details, 4, 4);
        const visibilityAttribute = new THREE.InterleavedBufferAttribute(details, 1, 8);
        this.mutableAnimationBatches.set(kind, {
          eyeAttribute,
          kind,
          material,
          animation,
          attackAnimation: animations.attack,
          atlasFrameAttribute,
          frame: 0,
          phaseOffset: this.mutableAnimationBatches.size * 0.03125,
        });
        const billboardGeometry = new THREE.PlaneGeometry(1, 1);
        billboardGeometry.setAttribute(
          "aExtraEyes",
          new THREE.InterleavedBufferAttribute(details, 4, 9),
        );
        billboardGeometry.setAttribute(
          "aIris",
          new THREE.InterleavedBufferAttribute(details, 2, 13),
        );
        billboardGeometry.setAttribute(
          "aCoat",
          new THREE.InterleavedBufferAttribute(details, 4, 15),
        );
        if (material.normalMap) {
          // WebGPU rotates the instance normal but not a shared tangent. At
          // quarter turns they coincide, so derive the frame from the rotated quad.
          if (material.userData.enemyBillboardShaderMode === "glsl")
            billboardGeometry.computeTangents();
          billboardGeometry.setAttribute(
            "aShaft",
            new THREE.InterleavedBufferAttribute(details, 2, 19),
          );
        }
        billboardGeometry.setAttribute("aEnemyEyes", eyeAttribute);
        billboardGeometry.setAttribute("aEnemyVisibility", visibilityAttribute);
        billboardGeometry.setAttribute("aEnemyAtlasFrame", atlasFrameAttribute);
        this.mutableVisibilityAttributes.add(visibilityAttribute);
        const batch = new THREE.InstancedMesh(billboardGeometry, material, specs.length);
        batch.name = `Enemy billboard batch ${kind} floor ${this.floorIndex + 1}`;
        batch.renderOrder = 2;
        // FloorSight tests the live positions. A spawn-time sphere can
        // drop an entire group after a long pursuit, including its shadows.
        batch.frustumCulled = false;
        const padding = getEnemySpriteRenderMetrics(kind, mood.id);
        specs.forEach((spec, instanceIndex) => {
          setEnemyBillboardInstanceFrame(atlasFrameAttribute, instanceIndex, animation, 0);
          if (!sharedShadowBatch) return;
          const actor: ResidentEnemyActor = {
            kind,
            position: spec.position,
            batch,
            shadowBatch: sharedShadowBatch,
            instanceIndex,
            authoredPose: !!animation.turns,
            shadowInstanceIndex: spec.shadowInstanceIndex,
            hitCooldown: 0,
            baseY: spec.position.y,
            topPaddingRatio: padding.topPaddingRatio,
            bottomPaddingRatio: padding.bottomPaddingRatio,
            baseScale: new THREE.Vector2(spec.width, spec.height),
            phase: spec.phase,
            attackPulse: 0,
            scaleX: spec.width,
            scaleY: spec.height,
            roll: 0,
            yaw: 0,
            phaseEpoch: -1,
            phaseVisibility: 1,
            spawnReveal: 0,
            startsActive: spec.startsActive,
            moving: false,
            visibilityAttribute,
            tier: spec.tier,
            defeated: false,
          };
          if (spec.shadowInstanceIndex >= ordinaryCount) {
            actor.pursuer = createPursuerState();
            this.pursuerSeats[spec.shadowInstanceIndex - ordinaryCount] = actor;
          } else this.mutableReserveActors.push(actor);
          batch.setMatrixAt(
            instanceIndex,
            new THREE.Matrix4().compose(
              actor.position,
              new THREE.Quaternion(),
              new THREE.Vector3(actor.scaleX, actor.scaleY, 1),
            ),
          );
          if (actor.startsActive) {
            this.presentation.writeContactShadow(actor, 1, mood.id);
          } else {
            sharedShadowBatch.setMatrixAt(
              spec.shadowInstanceIndex,
              new THREE.Matrix4().compose(
                new THREE.Vector3(actor.position.x, 0.028, actor.position.z),
                new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
                new THREE.Vector3(0, 0, 1),
              ),
            );
          }
        });
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.instanceMatrix.needsUpdate = true;
        this.mutableBillboardBatches.add(batch);
        this.root.add(batch);
      }
      this.projections.register(this.root, this.mutableAnimationBatches.values());
      if (sharedShadowBatch) {
        sharedShadowBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        sharedShadowBatch.instanceMatrix.needsUpdate = true;
        this.mutableShadowBatches.add(sharedShadowBatch);
        this.root.add(sharedShadowBatch);
      }
      if (inferno) {
        this.waves = new InfernoWaves(
          this.path,
          this.mutableActors,
          this.mutableReserveActors,
          waveSpawns,
          this.spawnQuery.hasLineOfSight,
        );
      }
      this.activateEnemiesToTarget(entrance, {
        mode: "opening",
        difficulty,
        keysFound: 0,
        swarmCurseActive: false,
        pulseActive: false,
        pulseRadius: 0,
        torchActive: false,
        torchRadius: 0,
      });
      this.neighbours.build(this.mutableActors);
      this.built = true;
    } finally {
      this.buildDurationMsValue = Math.max(0, nowMs() - startedAt);
    }
  }

  setActive(active: boolean): void {
    this.assertActive();
    this.root.visible = active;
  }

  localPlayerPosition(player: THREE.Vector3Like): THREE.Vector3 {
    return this.localPlayer.set(player.x, player.y - this.floorSlabY, player.z);
  }

  worldPositionInto(position: THREE.Vector3Like, target: THREE.Vector3): THREE.Vector3 {
    return target.set(position.x, position.y + this.floorSlabY, position.z);
  }

  advanceTimers(delta: number, frozen: boolean): void {
    this.assertActive();
    if (frozen) return;
    const safeDelta = Math.max(0, delta);
    this.animationElapsedValue += safeDelta;
    this.simulationElapsedValue += safeDelta;
    this.difficultyElapsedValue += safeDelta;
  }

  private livingOrdinaryCount(): number {
    let living = 0;
    for (const actor of this.mutableActors) {
      if (!actor.defeated && !actor.pursuer) living += 1;
    }
    return living;
  }

  refreshDifficulty(difficulty: number, keysFound: number): Readonly<DifficultySnapshot> {
    this.assertActive();
    this.difficultyStateValue = resolveDifficultySnapshot(
      difficulty,
      this.difficultyElapsedValue,
      this.roomCount,
      this.mutableActors.length - this.spawnedPursuers,
      this.mutableReserveActors.length,
      this.fastSeconds,
      keysFound,
      !!this.firstAmbush,
    );
    let livingTotal = 0;
    for (const actor of this.mutableActors) {
      if (!actor.defeated) livingTotal += 1;
    }
    this.difficultyStateValue.activeEnemies = livingTotal;
    return this.difficultyStateValue;
  }

  updateDifficulty(
    player: { x: number; z: number },
    input: Omit<ResidentEnemyActivationInput, "mode">,
  ): void {
    this.assertActive();
    const second = Math.floor(this.difficultyElapsedValue);
    if (
      this.waves
        ? !this.waves.due(this.difficultyElapsedValue, input.keysFound)
        : second === this.difficultySecond
    )
      return;
    this.difficultySecond = second;
    this.activateEnemiesToTarget(player, { ...input, mode: "play" });
  }

  consumePursuerWarning(): ResidentEnemyActor | undefined {
    if (this.simulationElapsedValue < this.nextWarning) return;
    while (this.warnings.length) {
      const actor = this.warnings.shift()!;
      if (actor.defeated) continue;
      this.nextWarning = this.simulationElapsedValue + 0.6;
      return actor;
    }
    return undefined;
  }

  private activatePursuers(player: PursuerPoint, keys: number, safeDistance: number): void {
    const limit = pursuerLimitForKeys(keys);
    if (this.spawnedPursuers >= limit) return;
    this.path.aimAt(player);
    const query = this.spawnQuery;
    query.player = player;
    query.minDistance = Math.max(PURSUER_SPAWN_MIN_DISTANCE, safeDistance);
    while (this.spawnedPursuers < limit) {
      const actor = this.pursuerSeats[this.spawnedPursuers]!;
      query.candidates =
        this.spawnedPursuers === 0 && this.firstAmbush
          ? this.firstAmbush
          : (this.waves?.candidates ?? this.path.candidates);
      if (!choosePursuerSpawn(query, actor.position)) break;
      activatePursuer(actor.pursuer!);
      actor.hitCooldown = this.difficultyStateValue.revealSeconds;
      this.mutableActors.push(actor);
      this.spawnedPursuers++;
    }
  }

  activateSeat(actor: ResidentEnemyActor) {
    const index = this.mutableReserveActors.indexOf(actor);
    if (index < 0) return;
    this.mutableReserveActors.splice(index, 1);
    this.mutableActors.push(actor);
  }

  activateEnemiesToTarget(
    player: { x: number; z: number },
    input: ResidentEnemyActivationInput,
  ): void {
    this.assertActive();
    const difficultyState = this.refreshDifficulty(input.difficulty, input.keysFound);
    const target = Math.min(
      ENEMY_HARD_CAP,
      swarmTargetEnemies(difficultyState.targetEnemies, input.swarmCurseActive),
    );
    const safeSpawnDistance = resolveSafeSpawnDistance({
      base: difficultyState.safeSpawnDistance,
      pulseActive: input.pulseActive,
      pulseRadius: input.pulseRadius,
      torchActive: input.torchActive,
      torchRadius: input.torchRadius,
    });
    if (this.waves) {
      this.spawnQuery.player = player;
      this.waves.update(
        player,
        input,
        this.difficultyElapsedValue,
        safeSpawnDistance,
        difficultyState.revealSeconds,
      );
      this.activatePursuers(player, input.keysFound, safeSpawnDistance);
      this.refreshDifficulty(input.difficulty, input.keysFound);
      return;
    }
    this.activatePursuers(player, input.keysFound, safeSpawnDistance);
    const activatedThisPulse: THREE.Vector3[] = [];
    const unlockedMaxTier = difficultyState.unlockedMaxTier;
    const desiredLiving = Math.min(target, ENEMY_HARD_CAP - PURSUER_CAP);
    let activationBudget = Number.POSITIVE_INFINITY;
    if (input.mode === "play") {
      const waveAdvanced = difficultyState.progressWaves > this.lastProgressWaves;
      const swarmStarted = input.swarmCurseActive && !this.wasSwarmActive;
      this.wasSwarmActive = input.swarmCurseActive;
      if (swarmStarted) {
        this.lastProgressWaves = difficultyState.progressWaves;
        this.lastReplenishElapsed = this.difficultyElapsedValue;
        activationBudget = Math.max(difficultyState.enemiesPerWave * 2, 6);
      } else if (waveAdvanced) {
        this.lastProgressWaves = difficultyState.progressWaves;
        this.lastReplenishElapsed = this.difficultyElapsedValue;
        activationBudget = Math.max(
          difficultyState.enemiesPerWave,
          Math.ceil(difficultyState.enemiesPerWave * 1.5),
        );
      } else if (
        this.difficultyElapsedValue - this.lastReplenishElapsed >=
        (input.swarmCurseActive ? 2 : 3)
      ) {
        this.lastReplenishElapsed = this.difficultyElapsedValue;
        activationBudget = input.swarmCurseActive
          ? Math.max(3, difficultyState.enemiesPerWave)
          : Math.max(2, Math.ceil(difficultyState.enemiesPerWave * 0.75));
      } else {
        activationBudget = 0;
      }
    } else {
      this.wasSwarmActive = input.swarmCurseActive;
      this.lastProgressWaves = difficultyState.progressWaves;
      this.lastReplenishElapsed = this.difficultyElapsedValue;
    }
    let livingOrdinary = this.livingOrdinaryCount();
    const livingPositions: THREE.Vector3[] = [];
    for (const actor of this.mutableActors) {
      if (!actor.defeated) livingPositions.push(actor.position);
    }
    const flankContext = input.mode === "play" ? { player, maxEngageDistance: 34 } : undefined;
    while (livingOrdinary < desiredLiving && activatedThisPulse.length < activationBudget) {
      const candidates = filterEnemyActivationCandidates(this.mutableReserveActors, {
        mode: input.mode,
        player,
        unlockedMaxTier,
        safeSpawnDistance,
        minSpread: ENEMY_ACTIVATION_SPREAD,
        isKindUnlocked: (kind) =>
          isEnemyKindUnlocked(
            kind as EnemyKind,
            this.difficultyElapsedValue,
            difficultyState,
            input.keysFound,
          ),
        isObjectOccupied: (position) => {
          const cell = worldToGrid(this.dungeon, position, this.input.tileSize);
          return this.input.floorRuntime.occupancy.hasAny(
            cell.x,
            cell.y,
            FloorOccupancyBit.Object | FloorOccupancyBit.Solid,
          );
        },
        hasLineOfSight: (position) =>
          hasGridLineOfSight(this.dungeon, player, position, this.input.tileSize),
      });
      if (candidates.length === 0) break;
      const pool = preferEnemyActivationPool(
        this.mutableReserveActors,
        candidates,
        livingPositions,
        activatedThisPulse,
        unlockedMaxTier,
        ENEMY_ACTIVATION_SPREAD,
        flankContext,
      );
      // The room deck already mixes kinds. Preserve the same spread, danger
      // tier and random draw when several rooms join the pursuit.
      const start = this.activationRandom.integer(0, pool.length - 1);
      let selectedIndex = pool[start]!;
      let fewest = Infinity;
      for (let offset = 0; offset < pool.length; offset++) {
        const index = pool[(start + offset) % pool.length]!;
        const kind = this.mutableReserveActors[index]!.kind;
        let count = 0;
        for (const active of this.mutableActors) {
          if (!active.defeated && active.kind === kind) count++;
        }
        if (count < fewest) {
          selectedIndex = index;
          fewest = count;
          if (!count) break;
        }
      }
      const [enemy] = this.mutableReserveActors.splice(selectedIndex, 1);
      if (!enemy) break;
      enemy.spawnReveal = input.mode === "play" ? 0 : 1;
      enemy.hitCooldown = Math.max(
        enemy.hitCooldown,
        PACE.entranceGrace - this.difficultyElapsedValue,
        input.mode === "play" ? difficultyState.revealSeconds : 0,
      );
      this.kindRotation += 1;
      this.mutableActors.push(enemy);
      livingPositions.push(enemy.position);
      activatedThisPulse.push(enemy.position);
      livingOrdinary += 1;
    }
    this.refreshDifficulty(input.difficulty, input.keysFound);
  }

  tick(
    input: Omit<EnemySimContext, "elapsed" | "dungeon" | "solidColliders" | "solidColliderIndex">,
  ): EnemySimResult {
    this.assertActive();

    const difficulty = input.difficulty ?? this.input.difficulty;
    if (difficulty !== this.lastDifficulty) {
      this.lastDifficulty = difficulty;
      this.archetypes = resolveEnemyArchetypeTable(this.input.mood.id, difficulty);
    }
    return tickEnemySim(
      this.mutableActors,
      {
        ...input,
        playerEyeHeight: input.playerEyeHeight ?? PLAYER_COMBAT_EYE_HEIGHT - FOOT_CLEARANCE,
        archetypes: input.archetypes ?? this.archetypes,
        path: this.path,
        announcePursuer: this.announcePursuer,
        elapsed: this.simulationElapsedValue,
        dungeon: this.dungeon,
        solidColliders: this.colliders,
        solidColliderIndex: this.colliderIndex,
      },
      this.neighbours,
    );
  }

  present(input: ResidentEnemyPresentationInput): void {
    this.assertActive();
    this.presentation.update({
      handTorchBurn: input.handTorchBurn,
      actors: this.mutableActors,
      billboardBatches: this.mutableBillboardBatches,
      shadowBatches: this.mutableShadowBatches,
      visibilityAttributes: this.mutableVisibilityAttributes,
      animationBatches: this.mutableAnimationBatches,
      animationElapsed: this.animationElapsedValue,
      revealSeconds: input.revealSeconds,
      frozen: input.frozen,
      player: input.player,
      delta: input.delta,
      moodId: input.moodId,
      trail: input.trail,
    });
  }

  defeat(actor: ResidentEnemyActor): void {
    this.assertActive();
    actor.defeated = true;
    actor.scaleX = 0;
    actor.scaleY = 0;
    actor.phaseVisibility = 0;
    actor.spawnReveal = 0;
    actor.moving = false;
  }

  restoreDifficultyElapsed(value: number): void {
    this.assertActive();
    this.difficultyElapsedValue = Math.max(0, value);
    this.difficultySecond = Math.floor(this.difficultyElapsedValue);
    this.lastReplenishElapsed = this.difficultyElapsedValue;
  }

  setBiomeEventCycle(cycle: number): void {
    this.assertActive();
    this.biomeEventCycleValue = Number.isFinite(cycle) ? Math.floor(cycle) : -1;
  }

  dispose(resourceDisposer: ThreeResourceDisposer): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.parent?.remove(this.root);
    try {
      resourceDisposer.dispose(this.root);
    } finally {
      this.root.clear();
      this.mutableActors.length = 0;
      this.mutableReserveActors.length = 0;
      this.pursuerSeats.length = 0;
      this.mutableBillboardBatches.clear();
      this.mutableShadowBatches.clear();
      this.mutableVisibilityAttributes.clear();
      this.mutableAnimationBatches.clear();
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error("ResidentEnemyRuntime has been disposed.");
  }
}
