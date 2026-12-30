import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { gridToWorld, overlapsWorldCollider, worldToGrid } from "../src/dungeon/gridCollision";
import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { enemyFootRadius } from "../src/world/EnemyArchetypes";
import { hasGridLineOfSight } from "../src/world/LightOcclusion";
import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import type { DungeonData } from "../src/dungeon/types";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { getDungeonMood } from "../src/systems/DungeonMood";
import { DungeonLoadTrace } from "../src/systems/DungeonLoadTrace";
import { createResidentDungeonPlan } from "../src/world/ResidentDungeonPlan";
import { PlayRuntime } from "../src/game/PlayRuntime";
import { DungeonWorld } from "../src/world/DungeonWorld";
import {
  StaticDungeonScene,
  type StaticDungeonSceneHandles,
} from "../src/world/StaticDungeonScene";
import type { ResidentEnemyRuntime } from "../src/world/ResidentEnemyRuntime";
import { WORLD_TILE_SIZE } from "../src/world/WorldMetrics";

type EnemyActorSnapshot = {
  readonly pool: "active" | "reserve";
  readonly kind: string;
  readonly tier: number;
  readonly startsActive: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

type DungeonWorldEnemyInternals = {
  readonly enemies: readonly EnemyActor[];
  readonly enemyReserve: readonly EnemyActor[];
  readonly staticHandles: StaticDungeonSceneHandles;
  readonly staticScene: StaticDungeonScene;
  readonly activeFloorRuntime: StaticDungeonSceneHandles["residentFloors"][number] | null;
};

type EnemyActor = {
  readonly kind: string;
  readonly tier: number;
  readonly startsActive: boolean;
  readonly position: THREE.Vector3;
};

const ENEMY_FLOOR_FIXTURE = Object.freeze([
  {
    floorIndex: 0,
    count: 193,
    active: 54,
    reserve: 139,
    billboardKinds: 11,
    rawBatches: 12,
    hash: "13424673",
  },
  {
    floorIndex: 1,
    count: 174,
    active: 54,
    reserve: 120,
    billboardKinds: 11,
    rawBatches: 12,
    hash: "2bba611f",
  },
  {
    floorIndex: 2,
    count: 185,
    active: 54,
    reserve: 131,
    billboardKinds: 11,
    rawBatches: 12,
    hash: "abdfaa39",
  },
  {
    floorIndex: 3,
    count: 189,
    active: 54,
    reserve: 135,
    billboardKinds: 11,
    rawBatches: 12,
    hash: "a327faf2",
  },
]);

function installCanvasDocument(): () => void {
  const previous = globalThis.document;
  const context = {
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() {},
    set fillStyle(_value: string) {},
  };
  const image = () => ({
    addEventListener() {},
    removeEventListener() {},
    set src(_value: string) {},
    get src() {
      return "";
    },
  });
  globalThis.document = {
    createElementNS: () => image(),
    createElement: (name: string) =>
      name === "canvas" ? { width: 0, height: 0, getContext: () => context } : image(),
  } as unknown as Document;
  return () => {
    globalThis.document = previous;
  };
}

function backroomsOptions() {
  const params = biomeCampaignParams("backrooms");
  return {
    roomTarget: params.roomTarget,
    extraConnectionRate: params.loopRate / 100,
    width: params.mapWidth,
    height: params.mapHeight,
    minRoomSize: params.minRoomSize,
    maxRoomSize: params.maxRoomSize,
    corridorRadius: params.corridorRadius,
    roomPadding: params.roomPadding,
  };
}

function enemyInternals(world: DungeonWorld): DungeonWorldEnemyInternals {
  return world as unknown as DungeonWorldEnemyInternals;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function enemySnapshotForRuntime(runtime: ResidentEnemyRuntime): EnemyActorSnapshot[] {
  const { actors: enemies, reserveActors: enemyReserve } = runtime;
  const toSnapshot = (pool: EnemyActorSnapshot["pool"], enemy: EnemyActor): EnemyActorSnapshot => ({
    pool,
    kind: enemy.kind,
    tier: enemy.tier,
    startsActive: enemy.startsActive,
    x: round6(enemy.position.x),
    y: round6(enemy.position.y),
    z: round6(enemy.position.z),
  });
  return [
    ...enemies.map((enemy) => toSnapshot("active", enemy)),
    ...enemyReserve.map((enemy) => toSnapshot("reserve", enemy)),
  ].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
}

function enemySeatKeys(runtime: ResidentEnemyRuntime, dungeon: DungeonData): string[] {
  const { actors: enemies, reserveActors: enemyReserve } = runtime;
  return [...enemies, ...enemyReserve].map((enemy) => {
    const cell = worldToGrid(dungeon, enemy.position, WORLD_TILE_SIZE);
    return `${cell.x},${cell.y}`;
  });
}

function fnv1a32(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function snapshotHash(snapshot: readonly EnemyActorSnapshot[]): string {
  return fnv1a32(JSON.stringify(snapshot));
}

function residentFloorIndex(
  object: THREE.Object3D,
  handles: StaticDungeonSceneHandles,
): number | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const runtime = handles.residentFloors.find((candidate) => candidate.root === current);
    if (runtime) return runtime.floorIndex;
    current = current.parent;
  }
  return null;
}

function createWorld(): DungeonWorld {
  const world = new DungeonWorld(new THREE.Scene());
  // Freeze the tuned fixture instead of relying on mutable UI defaults.
  world.setDecorDensity(0.6);
  world.setEnemyDensity(0.5);
  return world;
}

/** Hydrate every resident slab so interactives exist for cross-floor assertions. */
describe("DungeonWorld per-floor enemy occupancy", () => {
  test("plans before scene commit and exchanges one prepared floor at the open sill", async () => {
    const restoreDocument = installCanvasDocument();
    const world = createWorld();
    try {
      const trace = new DungeonLoadTrace({ clock: () => 0, loadId: "RDL16-plan-trace" });
      const floorSet = generateDungeonFloorSet("RDL16-plan-trace", { roomTarget: 8 }, 2);
      world.setDungeon(floorSet.floors[0]!, getDungeonMood("ash"), {
        loadTrace: trace,
        legacyMap: "heart-taken",
      });
      const snapshot = trace.finish("error", "test-only snapshot");
      expect(snapshot?.plan).toBeDefined();
      expect(snapshot?.sceneCommit).toBeDefined();
      expect(snapshot?.plan?.startedAtMs).toBeLessThanOrEqual(
        snapshot?.sceneCommit?.startedAtMs ?? Number.POSITIVE_INFINITY,
      );

      // From this saved position the nearest hidden spawn at 15 m is inside the gate.
      world.restoreSession(["bone"]);
      world.restoreRuntimeProgress({ difficultyElapsed: 47 }, { x: 64.05, z: -35.3 });
      const hunter = world.getActiveEnemyRuntime()!.actors.find((actor) => actor.pursuer?.active)!;
      expect(hunter.kind).toBe("ratling");
      expect(
        overlapsWorldCollider(
          hunter.position,
          enemyFootRadius(hunter.kind),
          world.getLockedGateCollider()!,
        ),
      ).toBe(false);

      const runtime = new PlayRuntime(world);
      const next = floorSet.floors[1]!;
      const active = world.getActiveFloorRuntime()!;
      expect(active.fixedSceneEffects.eyePositions).toHaveLength(6);
      expect(active.pickups.find((p) => p.abandonedHeart)?.collected).toBe(true);
      const gate = new THREE.Vector3().copy(world.gatePosition);
      const axis = new THREE.Vector3(Math.sin(world.gateYaw), 0, Math.cos(world.gateYaw));
      const before = gate.clone().addScaledVector(axis, 0.2);
      const after = gate.clone().addScaledVector(axis, -0.15);
      runtime.restore({
        resolve: 60,
        maxHearts: 7,
        foundKeyIds: ["bone", "iron", "eye", "crown"],
        gateOpen: true,
        runMode: "playing",
        exitReached: false,
        runSeconds: 47,
      });
      world.update(3, before, false);
      const failure = new Error("suspended build");
      await expect(
        world.prepareFloor(next, async () => {
          throw failure;
        }),
      ).rejects.toThrow(failure);
      expect(world.getActiveFloorRuntime()).toBe(active);
      expect(world.getLockedGateCollider()).not.toBeNull();
      expect(world.residentFloorCount).toBe(1);

      await world.prepareFloor(
        next,
        async () => {},
        async (floor) => {
          expect(world.floorAtThreshold(before, after)).toBeUndefined();
          expect(world.getActiveFloorRuntime()).toBe(active);
          expect(world.getActiveEnemyRuntime()).toBe(active.enemyRuntime);
          let extraLights = 0;
          floor.root.traverseVisible((object) => {
            if (object instanceof THREE.PointLight && object.layers.isEnabled(0)) extraLights++;
          });
          expect(extraLights).toBe(0);
        },
      );
      expect(world.residentFloorCount).toBe(2);
      expect(world.floorAtThreshold(after, before)).toBeUndefined();
      expect(world.floorAtThreshold(before, before)).toBeUndefined();
      const lens = new THREE.PerspectiveCamera();
      lens.position.copy(gate).addScaledVector(axis, -0.044).setY(1.54);
      lens.rotation.y = world.gateYaw;
      const step = gate.clone().addScaledVector(axis, 0.000008);
      const stair = active.root.getObjectByName("Floor stair")!;
      world.updateSight(lens);
      expect(stair.visible).toBe(false);
      world.updateSight(lens, step);
      expect(stair.visible).toBe(true);
      expect(world.floorAtThreshold(before, step)).toBeUndefined();
      expect(world.floorAtThreshold(step, before)).toBeUndefined();
      expect(world.floorAtThreshold(before, after)).toBe(next);
      Object.assign(world.powers.shotgun, {
        armed: true,
        shells: 4,
        fireLoaded: 2,
        spare: 4,
        fireSpare: 1,
      });
      const spawn = gridToWorld(floorSet.floors[0]!, floorSet.floors[0]!.spawn, WORLD_TILE_SIZE);
      const eye = new THREE.Vector3(spawn.x, 1.54, spawn.z);
      const shot = world.update(0, eye, false, false, true, { x: 0, y: -1, z: 0 });
      expect(shot.shotgunFire?.fireShell).toBe(true);
      expect(world.activeFirePatchCount).toBeGreaterThan(0);
      world.powers.shotgun.pumpSeconds = 0.27;
      world.powers.luminousWardSeconds = 3.75;
      world.powers.mapRevealed = true;
      const elapsed = world.getDifficultyState().elapsedSeconds;
      world.enterFloor();
      runtime.enterFloor();
      expect(world.getActiveFloorRuntime()?.floorIndex).toBe(1);
      expect(active.root.parent).toBeNull();
      expect(world.getActiveFloorRuntime()?.fixedSceneEffects.eyePositions).toHaveLength(6);
      expect(world.residentFloorCount).toBe(1);
      expect(world.floorAtThreshold(before, after)).toBeUndefined();
      expect(world.getDifficultyState().elapsedSeconds).toBeCloseTo(elapsed);
      expect(world.getActiveEnemyRuntime()?.floorIndex).toBe(1);
      expect(world.getActiveFloorRuntime()?.enemyRuntime).toBe(world.getActiveEnemyRuntime());
      expect(world.activeFirePatchCount).toBe(0);
      expect(world.shotgunShells).toBe(3);
      expect(world.shotgunFireShells).toBe(1);
      expect(world.spareShells).toBe(4);
      expect(world.fireSpareShells).toBe(1);
      expect(world.shotgunPumpRemaining).toBe(0.27);
      expect(world.luminousWardRemaining).toBe(3.75);
      expect(world.isMapRevealed).toBe(false);
      expect(world.keysTotal).toBe(4);
      expect(runtime.snapshot()).toMatchObject({
        runMode: "playing",
        runSeconds: 47,
        resolve: 60,
        maxHearts: 7,
        gateOpen: false,
        foundKeyIds: [],
      });
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("keeps a safe Ancient opening and floor-owned seats across map changes", () => {
    const restoreDocument = installCanvasDocument();
    const mapWorld = createWorld();
    try {
      const floorSet = generateDungeonFloorSet("LOAD-PIPELINE-BACKROOMS-4", backroomsOptions(), 4);
      const mood = getDungeonMood("backrooms");
      const internals = enemyInternals(mapWorld);

      // On this floor every room interior was occupied by scenery.
      const params = biomeCampaignParams("ancient");
      const { dungeon: ancient } = generateDungeonBuild({ seed: "CAMPAIGN-17", params });
      mapWorld.setEnemyDensity(params.enemyDensity / 100);
      mapWorld.setDecorDensity(params.decorDensity / 100);
      mapWorld.setDungeon(ancient, getDungeonMood("ancient"));
      const opening = mapWorld.getActiveEnemyRuntime()!;
      const start = gridToWorld(ancient, ancient.spawn, WORLD_TILE_SIZE);
      expect(opening.activeCount).toBeGreaterThan(1);
      expect(opening.difficultyState.fastSeconds).toBeCloseTo(35.1, 1);
      for (const enemy of opening.actors) {
        expect(enemy.hitCooldown).toBeGreaterThanOrEqual(3);
        expect(hasGridLineOfSight(ancient, start, enemy.position, WORLD_TILE_SIZE)).toBe(false);
      }
      const { activeCount, difficultyState } = opening;
      mapWorld.update(
        difficultyState.waveSeconds,
        new THREE.Vector3(start.x, 1.62, start.z),
        false,
      );
      expect(opening.activeCount).toBe(activeCount + difficultyState.enemiesPerWave);
      // Defeating living actors must allow paced reserve replenishment instead of counting corpses.
      const beforeReplenish = opening.activeCount;
      for (const actor of opening.actors.slice(0, 4)) {
        (opening as unknown as { defeat: (a: typeof actor) => void }).defeat(actor);
      }
      for (let sec = 0; sec < 4; sec++) {
        mapWorld.update(1, new THREE.Vector3(start.x, 1.62, start.z), false);
      }
      expect(opening.activeCount).toBeGreaterThan(beforeReplenish);
      mapWorld.setEnemyDensity(0.5);
      mapWorld.setDecorDensity(0.6);

      for (const expected of ENEMY_FLOOR_FIXTURE) {
        const dungeon = floorSet.floors[expected.floorIndex]!;
        expect(dungeon.floor?.index).toBe(expected.floorIndex);
        mapWorld.setDungeon(dungeon, mood);
        const runtime = mapWorld.getActiveEnemyRuntime()!;
        expect(runtime.floorIndex).toBe(expected.floorIndex);
        const floorRuntime = internals.staticHandles.residentFloors.find(
          (candidate) => candidate.floorIndex === expected.floorIndex,
        );
        expect(floorRuntime).toBeDefined();
        const mapSnapshot = enemySnapshotForRuntime(runtime);
        const mapSeats = enemySeatKeys(runtime, dungeon);
        expect(mapSnapshot).toHaveLength(expected.count);
        expect(snapshotHash(mapSnapshot)).toBe(expected.hash);
        expect(new Set(mapSeats).size).toBe(mapSeats.length);
        expect(runtime.root.parent).toBe(floorRuntime!.detailRoot);
        expect(runtime.seatCount).toBe(expected.count);
        expect(runtime.activeCount).toBe(expected.active);
        expect(runtime.reserveCount).toBe(expected.reserve);
        expect(runtime.billboardBatches.size).toBe(expected.billboardKinds);
        expect(runtime.shadowBatches.size).toBe(1);
        expect(runtime.rawBatchCount).toBe(expected.rawBatches);
        expect(mapWorld.getResidentEnemyBuildDiagnostics()).toEqual([
          {
            floorIndex: expected.floorIndex,
            seats: expected.count,
            active: expected.active,
            reserve: expected.reserve,
            rawBatches: expected.rawBatches,
            buildDurationMs: expect.any(Number),
          },
        ]);
      }
    } finally {
      mapWorld.dispose();
      restoreDocument();
    }
  });

  test("updates and reveals a second-map chest in world coordinates", () => {
    const restoreDocument = installCanvasDocument();
    const world = createWorld();
    try {
      const floorSet = generateDungeonFloorSet("RDL12-runtime-map-fixture", { roomTarget: 8 }, 4);
      const upperFloor = 1;
      world.setDungeon(floorSet.floors[upperFloor]!, getDungeonMood("ash"));
      const handles = enemyInternals(world).staticHandles;
      expect(handles.residentFloors.map((runtime) => runtime.floorIndex)).toEqual([upperFloor]);

      const chest = handles.chests.find(
        (candidate) => residentFloorIndex(candidate.root, handles) === upperFloor,
      )!;
      const chestPosition = chest.root.getWorldPosition(new THREE.Vector3());
      // Put both targets in reach and turn in place. The prompt and E must agree.
      const player = chestPosition.clone().add(new THREE.Vector3(1.5, 1.55, 0));
      const exit = handles.exitPosition.clone();
      handles.exitPosition.copy(chestPosition).add(new THREE.Vector3(1.5, 0, -2));
      handles.gateRoot!.rotation.y = 0;
      const towardGate = { x: 0, y: 0, z: -1 };
      const locked = world.update(0.016, player, false, true, false, towardGate);
      expect(locked.interactionPrompt).toBe("locked-gate");
      expect(locked.interactionAnchor).toMatchObject(handles.exitPosition);
      expect(locked.gateDescent).toBe(false);
      expect(chest.opened).toBe(false);
      world.restoreSession(["bone", "iron", "eye", "crown"]);
      const through = world.update(0.016, player, false, true, false, towardGate);
      expect(through.interactionPrompt).toBeNull();
      expect(through.gateDescent).toBe(false);
      world.update(3, player, false, false, false, towardGate);
      const threshold = player.clone();
      threshold.z -= 1.4;
      const back = { x: 0, y: 0, z: 1 };
      world.setPlayerTraversalState({ jumpHeight: 0, forwardFrom: player });
      expect(world.update(0.016, threshold, true, false, false, back).gateDescent).toBe(false);
      world.setPlayerTraversalState({ jumpHeight: 0, forwardFrom: threshold });
      expect(world.update(0.016, threshold, true, true, false, towardGate).gateDescent).toBe(false);
      world.setPlayerTraversalState({ jumpHeight: 0, forwardFrom: player });
      expect(world.update(0.016, threshold, true, false, false, towardGate).gateDescent).toBe(true);
      expect(chest.opened).toBe(false);
      const towardChest = { x: -1, y: 0, z: 0 };
      const selected = world.update(0.016, player, false, false, false, towardChest);
      expect(selected.interactionPrompt).toBe("open-chest");
      const foot = new THREE.Vector3().copy(selected.interactionAnchor!);
      expect(foot.y).toBeCloseTo(chestPosition.y + 0.24 * chest.root.scale.y);
      expect(foot.x).toBeGreaterThan(chestPosition.x);
      expect(foot.z).toBeCloseTo(chestPosition.z);
      const local = chest.root.worldToLocal(foot);
      expect(
        Math.max(Math.abs(local.x) / 0.62, Math.abs(local.z / chest.lid.position.z)),
      ).toBeCloseTo(1);
      const opening = world.update(0.016, player, false, true, false, towardChest);
      expect(opening.gateDescent).toBe(false);
      expect(opening.interactionAnchor).toBeNull();
      handles.exitPosition.copy(exit);
      expect(chest.opened).toBe(true);
      expect(opening.chestSound?.position).toMatchObject({
        x: chestPosition.x,
        y: chestPosition.y + 0.72,
        z: chestPosition.z,
      });

      world.update(0.6, chestPosition.clone().add(new THREE.Vector3(12, 0, 0)), false);
      expect(chest.reward.available).toBe(true);
      expect(chest.reward.object.position.y).toBeGreaterThan(chest.reward.baseY - 0.06);
      expect(chest.reward.object.position.y).toBeLessThan(chest.reward.baseY + 0.06);
      const rewardWorldY = chest.reward.object.getWorldPosition(new THREE.Vector3()).y;
      expect(rewardWorldY - chest.reward.object.position.y).toBeCloseTo(0, 5);

      const upperFire = handles.fireEffects.find(
        (candidate) =>
          residentFloorIndex(candidate.root, handles) === upperFloor && candidate.audio !== false,
      )!;
      const firePosition = upperFire.root.getWorldPosition(new THREE.Vector3());
      world.updateEffects(0.016, firePosition);
      // The nearest fire must light its own slab via a pooled light.
      const flame = upperFire.flame.getWorldPosition(new THREE.Vector3());
      const light = handles.residentFloors[0]!.root.children.find(
        (object): object is THREE.PointLight =>
          object instanceof THREE.PointLight &&
          object.intensity > 0 &&
          object.layers.isEnabled(0) &&
          object.position.distanceTo(flame) < 0.0001,
      )!;
      expect(upperFire.light).toBeNull();
      expect(residentFloorIndex(light, handles)).toBe(upperFloor);
      expect(light.position.y).toBeGreaterThan(0);
      expect(light.position.y).toBeLessThan(4.4);
      expect(light.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(light.position.y, 5);
      const audio = world.getAudioFrame();
      expect(
        audio.fires.some(
          (anchor) =>
            Math.abs(anchor.x - firePosition.x) < 0.0001 &&
            Math.abs(anchor.z - firePosition.z) < 0.0001 &&
            Math.abs(anchor.y - (firePosition.y + upperFire.baseY)) < 0.0001,
        ),
      ).toBe(true);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("warms one representative per pickup model, including both healing models", () => {
    const restoreDocument = installCanvasDocument();
    const world = createWorld();
    try {
      const floorSet = generateDungeonFloorSet(
        "pickup-warmup-representatives",
        { roomTarget: 8 },
        4,
      );
      const heartFloor = createResidentDungeonPlan(floorSet.floors).floors.find((floor) =>
        floor.rewards.freePickups.some((p) => p.source === "abandoned-heart"),
      )!;
      world.setDungeon(floorSet.floors[heartFloor.floorIndex]!, getDungeonMood("ash"));
      const handles = enemyInternals(world).staticHandles;
      const hasVisibleMesh = (root: THREE.Object3D): boolean => {
        let visible = false;
        root.traverse((object) => {
          if (object instanceof THREE.Mesh && object.visible) visible = true;
        });
        return visible;
      };

      world.setPickupEffectsWarmupVisible(true);
      const representatives = handles.pickups.filter((pickup) => hasVisibleMesh(pickup.object));
      const healing = representatives.filter((p) => p.kind === "resolve");
      expect(healing.filter((p) => p.abandonedHeart)).toHaveLength(1);
      expect(healing.filter((p) => !p.abandonedHeart)).toHaveLength(1);
      const keys = representatives.map((pickup) =>
        pickup.abandonedHeart
          ? "abandoned-heart"
          : pickup.kind === "key"
            ? `key:${pickup.keyId ?? pickup.id}`
            : pickup.kind,
      );
      expect(representatives.length).toBeGreaterThan(0);
      expect(new Set(keys).size).toBe(keys.length);
      expect(
        representatives.every(
          (pickup) =>
            handles.residentFloors.find((floor) => floor.floorIndex === pickup.floorIndex)?.root
              .visible === true,
        ),
      ).toBe(true);

      world.setPickupEffectsWarmupVisible(false);
      expect(
        handles.pickups
          .filter((pickup) => pickup.collected || !pickup.available)
          .every((pickup) => !hasVisibleMesh(pickup.object)),
      ).toBe(true);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });
});
