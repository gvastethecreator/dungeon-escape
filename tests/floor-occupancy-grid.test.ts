import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as THREE from "three";

import { generateDungeon } from "../src/dungeon/generateDungeon";
import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import type { DungeonData } from "../src/dungeon/types";
import { getDungeonMood } from "../src/systems/DungeonMood";
import type { AssetLibrary } from "../src/world/AssetLibrary";
import {
  createFloorOccupancyReport,
  FloorOccupancyBit,
  FloorOccupancyGrid,
} from "../src/world/FloorOccupancyGrid";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import { createRoomSurfaceMaterials } from "../src/world/RoomSurfaceMaterials";
import { StaticDungeonScene } from "../src/world/StaticDungeonScene";
import { StaticResourceCatalog } from "../src/world/StaticResourceCatalog";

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

function createAssets(): AssetLibrary {
  const albedo = new THREE.Texture();
  const data = new THREE.Texture();
  const layer = { albedo, normal: data, rough: data, depth: data };
  const pbr = { albedo, normal: data, rough: data, depth: data };
  return {
    getPassageMaps: () => ({ floor: albedo, wall: albedo }),
    getBiomeSurfaces: () => ({ floor: layer, wall: layer, ceiling: layer }),
    biomeDoor: () => albedo,
    biomeSpriteDecorAtlas: () => albedo,
    uncannyWallAtlas: () => albedo,
    wallArtPbr: () => pbr,
  } as unknown as AssetLibrary;
}

function createScene(
  group: THREE.Group,
  resourceCatalog?: StaticResourceCatalog,
): StaticDungeonScene {
  return new StaticDungeonScene({
    group,
    assets: createAssets(),
    materials: createDungeonMaterials(),
    surfaceMaterials: createRoomSurfaceMaterials(),
    tileSize: 2.4,
    wallHeight: 4.4,
    resourceCatalog,
  });
}

type TestBuildFloorContents = (
  dungeon: DungeonData,
  mood: unknown,
  floorBuild: unknown,
) => Generator<void, unknown, void>;

interface TestSceneInternals {
  buildFloorContents: TestBuildFloorContents;
  addDoorsAndRoomProps(dungeon: DungeonData, floorBuild?: unknown, floorPlan?: unknown): void;
  add(...objects: THREE.Object3D[]): void;
  clear(): void;
  activeFloorOccupancy: FloorOccupancyGrid | null;
  buildRoots: THREE.Object3D[];
  floorRenderGroups: THREE.Group[];
  currentFloorRenderGroup: THREE.Group | null;
}

function sceneInternals(scene: StaticDungeonScene): TestSceneInternals {
  return scene as unknown as TestSceneInternals;
}

function expectFailedBuildCleanup(scene: StaticDungeonScene, group: THREE.Group): void {
  const handles = scene.currentHandles;
  const internals = sceneInternals(scene);
  expect(group.children).toHaveLength(0);
  expect(internals.buildRoots).toHaveLength(0);
  expect(internals.floorRenderGroups).toHaveLength(0);
  expect(internals.currentFloorRenderGroup).toBeNull();
  expect(internals.activeFloorOccupancy).toBeNull();
  expect(handles.doors).toHaveLength(0);
  expect(handles.pickups).toHaveLength(0);
  expect(handles.chests).toHaveLength(0);
  expect(handles.fireEffects).toHaveLength(0);
  expect(handles.solidCells.size).toBe(0);
  expect(handles.objectOccupiedCells.size).toBe(0);
  expect(handles.solidColliders).toHaveLength(0);
  expect(handles.objectiveClearanceCells.size).toBe(0);
  expect(handles.hazardCells.size).toBe(0);
  expect(handles.wallSpriteOccupiedCells.size).toBe(0);
  expect(handles.keyBeams).toHaveLength(0);
  expect(handles.ambientBeams).toHaveLength(0);
  expect(handles.keyPlacements).toHaveLength(0);
  expect(handles.floorOccupancyGrids).toHaveLength(0);
  expect(handles.occupancyReport).toEqual({
    legacyFlatKeyCollisions: [],
    placementChanges: [],
    perFloor: [],
    memoryBytes: 0,
  });
}

describe("FloorOccupancyGrid", () => {
  test("stores every semantic bit densely, reports overlaps, and keeps reads bounded", () => {
    const grid = new FloorOccupancyGrid(3, 4, 3);
    const bits = Object.values(FloorOccupancyBit);
    bits.forEach((bit, index) => grid.mark(index % 4, Math.floor(index / 4), bit));
    grid.mark(0, 2, FloorOccupancyBit.Solid | FloorOccupancyBit.Object);
    grid.mark(0, 2, FloorOccupancyBit.Hazard | FloorOccupancyBit.Objective);

    bits.forEach((bit, index) => {
      expect(grid.has(index % 4, Math.floor(index / 4), bit)).toBe(true);
    });
    expect(grid.hasAny(0, 2, FloorOccupancyBit.Solid | FloorOccupancyBit.WallDecoration)).toBe(
      true,
    );
    expect(grid.has(0, 2, FloorOccupancyBit.Solid | FloorOccupancyBit.Object)).toBe(true);
    expect(grid.unmark(0, 2, FloorOccupancyBit.Object)).toBe(true);
    expect(grid.has(0, 2, FloorOccupancyBit.Object)).toBe(false);
    expect(grid.has(0, 2, FloorOccupancyBit.Solid)).toBe(true);
    expect(grid.memoryBytes).toBe(12);
    const diagnostics = grid.diagnostics();
    expect(diagnostics).toMatchObject({
      floorIndex: 3,
      width: 4,
      height: 3,
      memoryBytes: 12,
      occupiedCells: 7,
      overlapCells: 1,
    });
    expect(Object.isFrozen(diagnostics)).toBe(true);
    expect(Object.isFrozen(diagnostics.bitCounts)).toBe(true);
    expect(Reflect.ownKeys(grid)).not.toContain("cells");
    expect(() => grid.mark(-1, 0, FloorOccupancyBit.Solid)).toThrow(RangeError);
    expect(() => grid.unmark(4, 0, FloorOccupancyBit.Solid)).toThrow(RangeError);
    expect(grid.has(-1, 0, FloorOccupancyBit.Solid)).toBe(false);
    expect(grid.hasAny(0, 3, FloorOccupancyBit.Solid)).toBe(false);
  });

  test("keeps identical XZ cells independent between floors and separates a legacy collision from a placement change", () => {
    const floor0 = new FloorOccupancyGrid(0, 5, 5);
    const floor1 = new FloorOccupancyGrid(1, 5, 5);
    floor0.mark(2, 3, FloorOccupancyBit.Solid | FloorOccupancyBit.Object);
    floor1.mark(2, 3, FloorOccupancyBit.Solid | FloorOccupancyBit.Object);
    floor1.mark(1, 1, FloorOccupancyBit.Hazard | FloorOccupancyBit.Objective);

    const report = createFloorOccupancyReport(
      [floor1, floor0],
      [
        {
          floorIndex: 1,
          placementId: "moved-only-when-output-differs",
          kind: "moved",
          from: { x: 1, y: 1 },
          to: { x: 2, y: 1 },
        },
      ],
    );

    expect(floor0.has(2, 3, FloorOccupancyBit.Solid)).toBe(true);
    expect(floor1.has(2, 3, FloorOccupancyBit.Solid)).toBe(true);
    expect(report.legacyFlatKeyCollisions).toEqual([
      { category: "object", x: 2, y: 3, floorIndices: [0, 1] },
      { category: "solid", x: 2, y: 3, floorIndices: [0, 1] },
    ]);
    expect(report.placementChanges).toHaveLength(1);
    expect(report.memoryBytes).toBe(50);
  });

  test("cleans an early build failure and keeps external catalog resources resident", () => {
    const restoreDocument = installCanvasDocument();
    const group = new THREE.Group();
    const catalog = new StaticResourceCatalog();
    const persistentGeometry = catalog.borrowGeometry(
      "rdl10-transaction-persistent-probe",
      () => new THREE.BoxGeometry(1, 1, 1),
      "test-probe",
    );
    let persistentGeometryDisposals = 0;
    persistentGeometry.addEventListener("dispose", () => {
      persistentGeometryDisposals += 1;
    });
    const scene = createScene(group, catalog);
    const internals = sceneInternals(scene);
    const originalBuildFloorContents = internals.buildFloorContents;
    const dungeon = generateDungeon("RDL10-transaction-early", { roomTarget: 7 });
    try {
      scene.build(dungeon, getDungeonMood("ash"), 0.6);
      const catalogBeforeFailure = catalog.snapshot();
      const constructionError = new Error("RDL10 early construction failure");
      internals.buildFloorContents = function* () {
        yield* [];
        throw constructionError;
      };

      let thrown: unknown;
      try {
        scene.build(dungeon, getDungeonMood("ash"), 0.6);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBe(constructionError);
      expectFailedBuildCleanup(scene, group);
      expect(catalog.snapshot()).toEqual(catalogBeforeFailure);
      expect(persistentGeometryDisposals).toBe(0);

      internals.buildFloorContents = originalBuildFloorContents;
      const rebuilt = scene.build(dungeon, getDungeonMood("ash"), 0.6);
      expect(rebuilt.floorOccupancyGrids).toHaveLength(1);
      expect(group.children.length).toBeGreaterThan(0);
    } finally {
      internals.buildFloorContents = originalBuildFloorContents;
      scene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  });

  test("cleans a late build failure without replacing its original error", () => {
    const restoreDocument = installCanvasDocument();
    const group = new THREE.Group();
    const catalog = new StaticResourceCatalog();
    const persistentGeometry = catalog.borrowGeometry(
      "rdl10-transaction-stack-probe",
      () => new THREE.BoxGeometry(1, 1, 1),
      "test-probe",
    );
    let persistentGeometryDisposals = 0;
    persistentGeometry.addEventListener("dispose", () => {
      persistentGeometryDisposals += 1;
    });
    let catalogDisposeCalls = 0;
    const disposeCatalog = catalog.dispose.bind(catalog);
    catalog.dispose = () => {
      catalogDisposeCalls += 1;
      disposeCatalog();
    };
    const scene = createScene(group, catalog);
    const internals = sceneInternals(scene);
    const originalBuildFloorContents = internals.buildFloorContents;
    const floors = generateDungeonFloorSet("RDL10-transaction-stack", { roomTarget: 7 }, 3).floors;
    try {
      scene.build(floors[0]!, getDungeonMood("ash"), 0.55);
      const constructionError = new Error("RDL10 late construction failure");
      const cleanupError = new Error("RDL10 cleanup failure");
      let cleanupDisposeCalls = 0;
      internals.buildFloorContents = function* (dungeon, mood, floorBuild) {
        yield* originalBuildFloorContents.call(scene, dungeon, mood, floorBuild);
        const cleanupRoot = new THREE.Group();
        const cleanupMaterial = new THREE.MeshBasicMaterial();
        const disposeCleanupMaterial = cleanupMaterial.dispose.bind(cleanupMaterial);
        cleanupMaterial.dispose = () => {
          cleanupDisposeCalls += 1;
          disposeCleanupMaterial();
          throw cleanupError;
        };
        cleanupRoot.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cleanupMaterial));
        internals.add(cleanupRoot);
        throw constructionError;
      };

      let thrown: unknown;
      try {
        scene.build(floors[1]!, getDungeonMood("ash"), 0.55);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBe(constructionError);
      expect(cleanupDisposeCalls).toBe(1);
      expectFailedBuildCleanup(scene, group);
      expect(catalogDisposeCalls).toBe(0);
      expect(persistentGeometryDisposals).toBe(0);
      expect(
        catalog.borrowGeometry(
          "rdl10-transaction-stack-probe",
          () => new THREE.BoxGeometry(1, 1, 1),
          "test-probe",
        ),
      ).toBe(persistentGeometry);

      internals.buildFloorContents = originalBuildFloorContents;
      const rebuilt = scene.build(floors[1]!, getDungeonMood("ash"), 0.55);
      expect(rebuilt.floorOccupancyGrids).toHaveLength(1);
      expect(
        group.children.filter((child) => child.name.startsWith("Dungeon resident floor ")),
      ).toHaveLength(1);
    } finally {
      internals.buildFloorContents = originalBuildFloorContents;
      scene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  });

  test("keeps occupancy hot paths free of cell strings and room-sized set clones", () => {
    const gridSource = readFileSync("src/world/FloorOccupancyGrid.ts", "utf8");
    const sceneSource = readFileSync("src/world/StaticDungeonScene.ts", "utf8");
    const start = sceneSource.indexOf("private *addDoorsAndRoomProps");
    expect(start).toBeGreaterThanOrEqual(0);
    const end = sceneSource.indexOf("private createRuntimeChestKit", start);
    const classicSource = sceneSource.slice(start, end);

    expect(gridSource).not.toContain("`${");
    expect(gridSource).not.toContain("new Set");
    expect(gridSource).not.toContain("new Map");
    expect(classicSource).not.toContain("new Set");
    expect(classicSource).not.toContain("...this.objectOccupiedCells");
    expect(classicSource).not.toContain("...this.solidCells.keys()");
    expect(classicSource.match(/getRoomWallSeats\(dungeon, room\)/g) ?? []).toHaveLength(1);
    const seatCacheStart = sceneSource.indexOf("private getRoomWallSeats");
    const seatCacheEnd = sceneSource.indexOf("private getRoomInteriorSeats", seatCacheStart);
    expect(sceneSource.slice(seatCacheStart, seatCacheEnd)).toContain(
      "collectRoomWallSeats(dungeon, room)",
    );
  });
});
