import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { generateDungeon } from "../src/dungeon/generateDungeon";
import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { getDungeonMood } from "../src/systems/DungeonMood";
import type { AssetLibrary } from "../src/world/AssetLibrary";
import type { ChestKit } from "../src/world/RoomPropFactory";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import { createRoomSurfaceMaterials } from "../src/world/RoomSurfaceMaterials";
import { StaticDungeonScene } from "../src/world/StaticDungeonScene";
import { StaticResourceCatalog } from "../src/world/StaticResourceCatalog";
import { DungeonWorld } from "../src/world/DungeonWorld";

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

function createScene(group: THREE.Group, catalog: StaticResourceCatalog): StaticDungeonScene {
  const materials = createDungeonMaterials();
  const surfaceMaterials = createRoomSurfaceMaterials();
  return new StaticDungeonScene({
    group,
    assets: createAssets(),
    materials,
    surfaceMaterials,
    tileSize: 2.4,
    wallHeight: 4.4,
    resourceCatalog: catalog,
  });
}

interface BatchSnapshot {
  name: string;
  geometry: THREE.BufferGeometry;
  materials: readonly THREE.Material[];
  count: number;
  matrices: readonly number[];
  bounds: readonly number[] | null;
  sphere: readonly number[] | null;
  groups: readonly { start: number; count: number; materialIndex: number }[];
  castShadow: boolean;
  receiveShadow: boolean;
}

function catalogBatchSnapshots(root: THREE.Object3D): BatchSnapshot[] {
  const snapshots: BatchSnapshot[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh)) return;
    if (
      !object.name.startsWith("Map ") &&
      !object.name.startsWith("Runtime chest ") &&
      !object.name.startsWith("Runtime door frame ")
    )
      return;
    const matrix = new THREE.Matrix4();
    const matrices: number[] = [];
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, matrix);
      matrices.push(...matrix.toArray());
    }
    snapshots.push({
      name: object.name,
      geometry: object.geometry,
      materials: Array.isArray(object.material) ? object.material : [object.material],
      count: object.count,
      matrices,
      bounds: object.boundingBox
        ? [...object.boundingBox.min.toArray(), ...object.boundingBox.max.toArray()]
        : null,
      sphere: object.boundingSphere
        ? [...object.boundingSphere.center.toArray(), object.boundingSphere.radius]
        : null,
      groups: object.geometry.groups.map(
        ({
          start,
          count,
          materialIndex,
        }: {
          start: number;
          count: number;
          materialIndex: number;
        }) => ({
          start,
          count,
          materialIndex,
        }),
      ),
      castShadow: object.castShadow,
      receiveShadow: object.receiveShadow,
    });
  });
  return snapshots.sort((left, right) => left.name.localeCompare(right.name));
}

function expectBatchParity(
  before: readonly BatchSnapshot[],
  after: readonly BatchSnapshot[],
): void {
  expect(after.map((batch) => batch.name)).toEqual(before.map((batch) => batch.name));
  after.forEach((batch, index) => {
    const expected = before[index]!;
    expect(batch.geometry).toBe(expected.geometry);
    expect(batch.materials).toHaveLength(expected.materials.length);
    batch.materials.forEach((material, materialIndex) => {
      expect(material).toBe(expected.materials[materialIndex]);
    });
    expect(batch.count).toBe(expected.count);
    expect(batch.matrices).toEqual(expected.matrices);
    expect(batch.bounds).toEqual(expected.bounds);
    expect(batch.sphere).toEqual(expected.sphere);
    expect(batch.groups).toEqual(expected.groups);
    expect(batch.castShadow).toBe(expected.castShadow);
    expect(batch.receiveShadow).toBe(expected.receiveShadow);
  });
}

function reservationSnapshot(handles: ReturnType<StaticDungeonScene["build"]>) {
  return {
    object: [...handles.objectOccupiedCells].sort(),
    solid: [...handles.solidCells.entries()].sort(([left], [right]) => left.localeCompare(right)),
    wallSprite: [...handles.wallSpriteOccupiedCells].sort(),
    clearance: [...handles.objectiveClearanceCells].sort(),
    colliders: handles.solidColliders.map((collider) => ({ ...collider })),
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

function stableFingerprint(value: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

const CHEST_SEMANTIC_BASELINE = Object.freeze({
  lid: Object.freeze({
    name: "Chest lid hinge",
    localMatrix: Object.freeze(new THREE.Matrix4().makeTranslation(0, 0.6, -0.37).toArray()),
    userData: Object.freeze({
      sculptPartId: "chest-lid",
      sculptPartDefinition: true,
      destructionGroup: "chest-lid",
      hinge: Object.freeze({
        axis: Object.freeze([1, 0, 0]),
        closedRadians: 0,
        openRadians: -Math.PI * 0.58,
      }),
    }),
  }),
  loot: Object.freeze({
    name: "Chest loot socket",
    localMatrix: Object.freeze(new THREE.Matrix4().makeTranslation(0, 0.5, 0).toArray()),
    userData: Object.freeze({ socket: Object.freeze({ type: "loot" }) }),
  }),
  interaction: Object.freeze({
    name: "Chest interaction socket",
    localMatrix: Object.freeze(new THREE.Matrix4().makeTranslation(0, 0.42, 0.78).toArray()),
    userData: Object.freeze({ socket: Object.freeze({ type: "interaction" }) }),
  }),
});

const CHEST_SEMANTIC_GROUPS = Object.freeze([
  Object.freeze({ name: "Chest framed plank body", id: "chest-body", parent: "root" }),
  Object.freeze({ name: "Chest lid hinge", id: "chest-lid", parent: "root" }),
]);

function expectMatrixClose(actual: THREE.Matrix4, expected: THREE.Matrix4): void {
  actual.elements.forEach((value, index) => {
    expect(value).toBeCloseTo(expected.elements[index]!, 8);
  });
}

function expectChestSemanticContract(kit: Pick<ChestKit, "root" | "lid">): void {
  kit.root.updateMatrixWorld(true);
  for (const semantic of CHEST_SEMANTIC_GROUPS) {
    const node = kit.root.getObjectByName(semantic.name);
    expect(node).toBeInstanceOf(THREE.Group);
    expect(node?.userData).toMatchObject({
      sculptPartId: semantic.id,
      sculptPartDefinition: true,
    });
    expect(semantic.parent === "root" ? node?.parent : node?.parent?.name).toBe(
      semantic.parent === "root" ? kit.root : semantic.parent,
    );
  }

  const contracts = [
    [kit.lid, CHEST_SEMANTIC_BASELINE.lid],
    [kit.root.getObjectByName(CHEST_SEMANTIC_BASELINE.loot.name), CHEST_SEMANTIC_BASELINE.loot],
    [
      kit.root.getObjectByName(CHEST_SEMANTIC_BASELINE.interaction.name),
      CHEST_SEMANTIC_BASELINE.interaction,
    ],
  ] as const;
  for (const [node, baseline] of contracts) {
    expect(node).toBeDefined();
    expect(node?.name).toBe(baseline.name);
    expect(node?.userData).toEqual(baseline.userData);
    node!.updateMatrix();
    expect(Array.from(node!.matrix.elements)).toEqual(Array.from(baseline.localMatrix));
    node!.updateWorldMatrix(true, false);
    expectMatrixClose(
      node!.matrixWorld,
      kit.root.matrixWorld
        .clone()
        .multiply(new THREE.Matrix4().fromArray([...baseline.localMatrix])),
    );
  }
}

function geometryPayloadFingerprint(geometry: THREE.BufferGeometry, roundFloats = false): string {
  let hash = 2_166_136_261;
  let bytes = 0;
  const updateBytes = (value: Uint8Array): void => {
    bytes += value.byteLength;
    for (const byte of value) {
      hash ^= byte;
      hash = Math.imul(hash, 16_777_619);
    }
  };
  const updateText = (value: string): void => updateBytes(new TextEncoder().encode(value));
  const updateAttribute = (
    label: string,
    attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  ): void => {
    const array =
      attribute instanceof THREE.InterleavedBufferAttribute
        ? attribute.data.array
        : attribute.array;
    const values = roundFloats && array instanceof Float32Array ? array.map(rounded) : array;
    updateText(
      `${label}:${values.constructor.name}:${attribute.itemSize}:${Number(attribute.normalized)}:`,
    );
    updateBytes(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
  };

  if (geometry.index) updateAttribute("index", geometry.index);
  for (const name of Object.keys(geometry.attributes).sort()) {
    updateAttribute(name, geometry.getAttribute(name) as THREE.BufferAttribute);
  }
  const morphAttributes = geometry.morphAttributes as Record<
    string,
    Array<THREE.BufferAttribute | THREE.InterleavedBufferAttribute>
  >;
  for (const name of Object.keys(geometry.morphAttributes).sort()) {
    morphAttributes[name]!.forEach((attribute, index) => {
      updateAttribute(`morph:${name}:${index}`, attribute);
    });
  }
  updateText(
    JSON.stringify({
      groups: geometry.groups,
      drawRange: geometry.drawRange,
      morphTargetsRelative: geometry.morphTargetsRelative,
    }),
  );
  return `${bytes}:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function isRdl05Renderable(object: THREE.Object3D): object is THREE.Mesh {
  if (!(object instanceof THREE.Mesh)) return false;
  return (
    object.name.startsWith("Map ") ||
    object.name.startsWith("Runtime chest ") ||
    object.name.startsWith("Runtime door frame ") ||
    object.name.startsWith("Runtime left door leaf ") ||
    object.name.startsWith("Runtime right door leaf ") ||
    object.name.startsWith("Room wall artwork ") ||
    object.name === "Static prop contact shadows" ||
    object.name.includes("closed iron-bound door leaf") ||
    object.name.includes("door iron straps") ||
    object.name.includes("office push bar")
  );
}

function exactGeometryCopies(root: THREE.Object3D): {
  identities: number;
  payloads: number;
  copies: number;
} {
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((object) => {
    if (isRdl05Renderable(object)) geometries.add(object.geometry);
  });
  const payloads = new Set([...geometries].map((geometry) => geometryPayloadFingerprint(geometry)));
  return {
    identities: geometries.size,
    payloads: payloads.size,
    copies: geometries.size - payloads.size,
  };
}

/**
 * Frozen pre-migration contract. Numeric transforms, bounds and vertex data use five decimals,
 * because sine and cosine differ by about 1e-16 between Windows and Linux.
 * Objects sort by name and world matrix. Instance matrices keep their authored order.
 */
const PREMIGRATION_PARITY_VERSION = "rdl05-runtime-batching-v2";

function rounded(value: number): number {
  const result = Math.round(value * 100_000) / 100_000;
  return Object.is(result, -0) ? 0 : result;
}

function roundedArray(values: ArrayLike<number>): number[] {
  return Array.from(values, rounded);
}

function boxSnapshot(box: THREE.Box3 | null): readonly number[] | null {
  return box ? roundedArray([...box.min.toArray(), ...box.max.toArray()]) : null;
}

function sphereSnapshot(sphere: THREE.Sphere | null): readonly number[] | null {
  return sphere ? roundedArray([...sphere.center.toArray(), sphere.radius]) : null;
}

function materialParitySnapshot(material: THREE.Material) {
  const standard = material as THREE.MeshStandardMaterial;
  return {
    type: material.type,
    name: material.name,
    color: standard.color?.getHexString() ?? null,
    emissive: standard.emissive?.getHexString() ?? null,
    roughness: standard.roughness === undefined ? null : rounded(standard.roughness),
    metalness: standard.metalness === undefined ? null : rounded(standard.metalness),
    opacity: rounded(material.opacity),
    transparent: material.transparent,
    alphaTest: rounded(material.alphaTest),
    side: material.side,
    depthTest: material.depthTest,
    depthWrite: material.depthWrite,
    maps: [
      standard.map?.name ?? null,
      standard.normalMap?.name ?? null,
      standard.roughnessMap?.name ?? null,
      standard.metalnessMap?.name ?? null,
      standard.aoMap?.name ?? null,
    ],
  };
}

function geometryParitySnapshot(geometry: THREE.BufferGeometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return {
    type: geometry.type,
    payload: geometryPayloadFingerprint(geometry, true),
    index: geometry.index
      ? {
          array: geometry.index.array.constructor.name,
          count: geometry.index.count,
          itemSize: geometry.index.itemSize,
          normalized: geometry.index.normalized,
        }
      : null,
    attributes: Object.keys(geometry.attributes)
      .sort()
      .map((name) => {
        const attribute = geometry.getAttribute(name);
        const array =
          attribute instanceof THREE.InterleavedBufferAttribute
            ? attribute.data.array
            : attribute.array;
        return {
          name,
          array: array.constructor.name,
          count: attribute.count,
          itemSize: attribute.itemSize,
          normalized: attribute.normalized,
        };
      }),
    groups: geometry.groups.map(({ start, count, materialIndex }) => ({
      start,
      count,
      materialIndex,
    })),
    box: boxSnapshot(geometry.boundingBox),
    sphere: sphereSnapshot(geometry.boundingSphere),
  };
}

function renderableParitySnapshot(object: THREE.Mesh, familyVariant = object.name) {
  object.updateWorldMatrix(true, false);
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  const instanceLocal: number[][] = [];
  const instanceWorld: number[][] = [];
  if (object instanceof THREE.InstancedMesh) {
    const local = new THREE.Matrix4();
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, local);
      instanceLocal.push(roundedArray(local.elements));
      instanceWorld.push(
        roundedArray(new THREE.Matrix4().multiplyMatrices(object.matrixWorld, local).elements),
      );
    }
    if (!object.boundingBox) object.computeBoundingBox();
    if (!object.boundingSphere) object.computeBoundingSphere();
  }
  return {
    name: object.name,
    familyVariant,
    kind: object instanceof THREE.InstancedMesh ? "instanced" : "mesh",
    count: object instanceof THREE.InstancedMesh ? object.count : 1,
    localMatrix: roundedArray(object.matrix.elements),
    worldMatrix: roundedArray(object.matrixWorld.elements),
    instanceLocal,
    instanceWorld,
    geometry: geometryParitySnapshot(object.geometry),
    materials: materials.map(materialParitySnapshot),
    castShadow: object.castShadow,
    receiveShadow: object.receiveShadow,
    box: object instanceof THREE.InstancedMesh ? boxSnapshot(object.boundingBox) : null,
    sphere: object instanceof THREE.InstancedMesh ? sphereSnapshot(object.boundingSphere) : null,
  };
}

function sortParityRenderables(renderables: ReturnType<typeof renderableParitySnapshot>[]) {
  return renderables.sort((left, right) => {
    const byName = left.name.localeCompare(right.name);
    if (byName !== 0) return byName;
    return JSON.stringify(left.worldMatrix).localeCompare(JSON.stringify(right.worldMatrix));
  });
}

function familyVariantCounts(renderables: ReturnType<typeof renderableParitySnapshot>[]) {
  const counts = new Map<string, { objects: number; instances: number }>();
  for (const renderable of renderables) {
    const familyVariant = renderable.familyVariant
      .replace(/ chunk -?\d+,-?\d+/g, "")
      .replace(/ global batch \d+$/, "")
      .replace(/ batch \d+$/, "");
    const current = counts.get(familyVariant) ?? { objects: 0, instances: 0 };
    current.objects += 1;
    current.instances += renderable.count;
    counts.set(familyVariant, current);
  }
  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, counts]) => `${name}|${counts.objects}|${counts.instances}`);
}

function reservationParitySnapshot(handles: ReturnType<StaticDungeonScene["build"]>) {
  return {
    objectOccupied: [...handles.objectOccupiedCells].sort(),
    solid: [...handles.solidCells.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, cell]) => [key, cell.x, cell.y]),
    wallSprite: [...handles.wallSpriteOccupiedCells].sort(),
    objectiveClearance: [...handles.objectiveClearanceCells].sort(),
    colliders: handles.solidColliders.map((collider) =>
      Object.fromEntries(
        Object.entries(collider).map(([key, value]) => [
          key,
          typeof value === "number" ? rounded(value) : value,
        ]),
      ),
    ),
  };
}

function sceneParityBaseline(
  fixture: string,
  root: THREE.Object3D,
  handles: ReturnType<StaticDungeonScene["build"]>,
) {
  root.updateMatrixWorld(true);
  const renderables: ReturnType<typeof renderableParitySnapshot>[] = [];
  root.traverse((object) => {
    if (!isRdl05Renderable(object)) return;
    renderables.push(renderableParitySnapshot(object));
  });
  sortParityRenderables(renderables);
  const reservations = reservationParitySnapshot(handles);
  return {
    version: PREMIGRATION_PARITY_VERSION,
    fixture,
    renderableObjects: renderables.length,
    renderableInstances: renderables.reduce((total, renderable) => total + renderable.count, 0),
    familyVariants: familyVariantCounts(renderables),
    doors: handles.doors.length,
    objectOccupied: handles.objectOccupiedCells.size,
    solid: handles.solidCells.size,
    wallSprite: handles.wallSpriteOccupiedCells.size,
    colliders: handles.solidColliders.length,
    reservationsFingerprint: stableFingerprint(JSON.stringify(reservations)),
    fingerprint: stableFingerprint(JSON.stringify({ renderables, reservations })),
  };
}

function doorParityBaseline(fixture: string, handles: ReturnType<StaticDungeonScene["build"]>) {
  const renderables: ReturnType<typeof renderableParitySnapshot>[] = [];
  const batchRoots = new Set<THREE.Object3D>();
  const actors = handles.doors.map(({ root, left, right, runtimeBatch }) => {
    root.updateMatrixWorld(true);
    if (runtimeBatch) batchRoots.add(runtimeBatch.root);
    return {
      root: roundedArray(root.matrixWorld.elements),
      left: roundedArray(left.matrix.elements),
      right: roundedArray(right.matrix.elements),
    };
  });
  for (const batchRoot of batchRoots) {
    batchRoot.updateMatrixWorld(true);
    batchRoot.traverse((object) => {
      if (object instanceof THREE.Mesh) renderables.push(renderableParitySnapshot(object));
    });
  }
  sortParityRenderables(renderables);
  return {
    version: PREMIGRATION_PARITY_VERSION,
    fixture,
    actors: actors.length,
    renderableObjects: renderables.length,
    renderableInstances: renderables.reduce((total, renderable) => total + renderable.count, 0),
    familyVariants: familyVariantCounts(renderables),
    fingerprint: stableFingerprint(JSON.stringify({ actors, renderables })),
  };
}

const SCENE_CLASSIC_BASELINE = Object.freeze({
  version: "rdl05-runtime-batching-v2",
  fixture: "classic:RDL05-CLASSIC-PARITY:rooms10:ash:decor0.72",
  renderableObjects: 24,
  renderableInstances: 198,
  familyVariants: [
    "Map pillar|7|11",
    "Map sarco|2|2",
    "Room wall artwork 1|3|3",
    "Room wall artwork 3|1|1",
    "Runtime chest body|2|18",
    "Runtime chest lid|4|36",
    "Runtime door frame|2|44",
    "Runtime left door leaf|1|22",
    "Runtime right door leaf|1|22",
    "Static prop contact shadows|1|39",
  ],
  doors: 22,
  // Early Ash loot moves chest seats and changes which decoration cells overlap.
  objectOccupied: 199,
  solid: 33,
  wallSprite: 67,
  colliders: 38,
  // The scene also includes the dimmer wall artwork. Door geometry stays independent.
  reservationsFingerprint: "fnv1a-2a63c08e",
  fingerprint: "fnv1a-f03fbf42",
});
const SCENE_DOOR_BASELINE = Object.freeze({
  version: "rdl05-runtime-batching-v2",
  fixture: "classic:RDL05-CLASSIC-PARITY:doors",
  actors: 22,
  renderableObjects: 4,
  renderableInstances: 88,
  familyVariants: [
    "Runtime door frame|2|44",
    "Runtime left door leaf|1|22",
    "Runtime right door leaf|1|22",
  ],
  fingerprint: "fnv1a-6a9f1990",
});

function runWithDoorCloneCounter(run: () => void): number {
  const originalClone = THREE.BufferGeometry.prototype.clone;
  let clones = 0;
  THREE.BufferGeometry.prototype.clone = function cloneWithCounter() {
    const stack = new Error().stack ?? "";
    if (stack.includes("cloneStaticPropTemplateBatches") && stack.includes("addDoorsAndRoomProps"))
      clones += 1;
    return originalClone.call(this);
  };
  try {
    run();
  } finally {
    THREE.BufferGeometry.prototype.clone = originalClone;
  }
  return clones;
}

type DisposableThreeResource = THREE.BufferGeometry | THREE.Material | THREE.Texture;

function trackDisposals(resources: Iterable<DisposableThreeResource>) {
  const counts = new Map<DisposableThreeResource, number>();
  for (const resource of resources) {
    if (counts.has(resource)) continue;
    counts.set(resource, 0);
    resource.addEventListener("dispose", () => {
      counts.set(resource, (counts.get(resource) ?? 0) + 1);
    });
  }
  return counts;
}

function expectExactDisposals(
  counts: ReadonlyMap<DisposableThreeResource, number>,
  expected: number,
): void {
  expect(counts.size).toBeGreaterThan(0);
  expect([...counts.values()]).toEqual([...counts].map(() => expected));
}

// Hardware is carved into each leaf. Both leaf meshes share the same
// name, so resolve them under their distinct hinges.
function doorParts(root: THREE.Object3D) {
  return [
    root.getObjectByName("Joined stone door frame"),
    root.getObjectByName("Ancient frame"),
    ...["Door leaf hinge", "Right door leaf hinge"].map((name) =>
      root.getObjectByName(name)?.getObjectByName("Ancient leaf"),
    ),
  ];
}

describe("RDL-05 rigid prop catalog", () => {
  test("preserves the authored semantic chest contract for every room chest", () => {
    const restoreDocument = installCanvasDocument();
    const catalog = new StaticResourceCatalog();
    const staticScene = createScene(new THREE.Group(), catalog);
    try {
      const dungeon = generateDungeon("RDL05-CHESTS", { roomTarget: 9 });
      const handles = staticScene.build(dungeon, getDungeonMood("backrooms"), 0.7);
      // Eight non-entrance rooms. Both curses need a lid when the floor is full.
      expect(handles.chests).toHaveLength(8);
      expect(handles.pickups.filter((pickup) => pickup.kind.endsWith("-curse"))).toHaveLength(2);
      expect(
        handles.chests
          .map((chest) => chest.reward.kind)
          .filter((kind) => kind.endsWith("-curse"))
          .sort(),
      ).toEqual(["gloom-curse", "slow-curse"]);
      for (const chest of handles.chests) {
        expect(chest.root.getObjectByName(CHEST_SEMANTIC_BASELINE.lid.name)).toBe(chest.lid);
        expectChestSemanticContract(chest);
      }
    } finally {
      staticScene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  });

  test("keeps cached door geometry alive through rebuilds and releases it once", () => {
    const restoreDocument = installCanvasDocument();
    const catalog = new StaticResourceCatalog();
    const staticScene = createScene(new THREE.Group(), catalog);
    const internals = staticScene as unknown as {
      createRuntimeDoor(width: number): THREE.Group;
      runtimeDoorTemplates: Map<string, THREE.Group>;
    };
    try {
      internals.createRuntimeDoor(2.4 * 1.12);
      expect(internals.runtimeDoorTemplates.size).toBe(1);
      const template = [...internals.runtimeDoorTemplates.values()][0]!;
      const geometries = doorParts(template).map((mesh) => {
        expect(mesh).toBeInstanceOf(THREE.Mesh);
        return (mesh as THREE.Mesh).geometry;
      });
      expect(new Set(geometries).size).toBe(4);
      const disposals = new Map(geometries.map((geometry) => [geometry, 0]));
      for (const geometry of geometries) {
        geometry.addEventListener("dispose", () => {
          disposals.set(geometry, (disposals.get(geometry) ?? 0) + 1);
        });
      }

      const dungeon = generateDungeon("RDL05-DOOR-OWNERSHIP", { roomTarget: 10 });
      const first = staticScene.build(dungeon, getDungeonMood("ash"), 0.72);
      expect(first.doors.length).toBeGreaterThan(0);
      const expectedDoorCount = first.doors.length;
      expect([...disposals.values()]).toEqual(geometries.map(() => 0));
      for (const door of first.doors) {
        expect(doorParts(door.root)).toEqual([undefined, undefined, undefined, undefined]);
        expect(door.runtimeBatch).not.toBeNull();
      }
      const doorBatches = first.residentFloors[0]!.doorBatchRoots[0]!.children.filter(
        (object): object is THREE.InstancedMesh => object instanceof THREE.InstancedMesh,
      );
      expect(doorBatches).toHaveLength(4);
      expect(doorBatches.every((batch) => batch.count === expectedDoorCount)).toBe(true);

      const second = staticScene.build(dungeon, getDungeonMood("ash"), 0.72);
      expect(second.doors).toHaveLength(expectedDoorCount);
      expect([...disposals.values()]).toEqual(geometries.map(() => 0));
      expect(
        internals.runtimeDoorTemplates.get([...internals.runtimeDoorTemplates.keys()][0]!),
      ).toBe(template);

      const invalid = { ...dungeon, exit: { x: -1, y: -1 } };
      expect(() => staticScene.build(invalid, getDungeonMood("ash"), 0.72)).toThrow(
        "reachable descent gate seat",
      );
      expect([...disposals.values()]).toEqual(geometries.map(() => 0));
      staticScene.clear();
      expect([...disposals.values()]).toEqual(geometries.map(() => 0));
      staticScene.dispose();
      staticScene.dispose();
      expect([...disposals.values()]).toEqual(geometries.map(() => 1));
    } finally {
      staticScene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  });

  test("keeps immutable rigid geometry scoped to each DungeonWorld", () => {
    const restoreDocument = installCanvasDocument();
    const leftScene = new THREE.Scene();
    const rightScene = new THREE.Scene();
    const leftWorld = new DungeonWorld(leftScene);
    const rightWorld = new DungeonWorld(rightScene);
    const dungeon = generateDungeon("RDL05-TWO-WORLDS", { roomTarget: 10 });
    try {
      leftWorld.setDungeon(dungeon, getDungeonMood("ash"));
      rightWorld.setDungeon(dungeon, getDungeonMood("ash"));

      const left = catalogBatchSnapshots(leftScene).filter((batch) =>
        batch.name.startsWith("Map "),
      );
      const right = catalogBatchSnapshots(rightScene).filter((batch) =>
        batch.name.startsWith("Map "),
      );
      expect(left.length).toBeGreaterThan(0);
      expect(right.map((batch) => batch.name)).toEqual(left.map((batch) => batch.name));
      left.forEach((batch, index) => {
        expect(right[index]!.geometry).not.toBe(batch.geometry);
      });

      const leftCatalog = leftWorld.getStaticResourceCatalogSnapshot();
      const rightCatalog = rightWorld.getStaticResourceCatalogSnapshot();
      expect(leftCatalog.keys).toEqual(rightCatalog.keys);
      expect(Object.isFrozen(leftCatalog.keys)).toBe(true);
      expect(leftCatalog.live).toBeGreaterThan(0);
      expect(rightCatalog.live).toBeGreaterThan(0);

      const leftDoorTemplates = (
        leftWorld as unknown as {
          staticScene: { runtimeDoorTemplates: Map<string, THREE.Group> };
        }
      ).staticScene.runtimeDoorTemplates;
      const rightDoorTemplates = (
        rightWorld as unknown as {
          staticScene: { runtimeDoorTemplates: Map<string, THREE.Group> };
        }
      ).staticScene.runtimeDoorTemplates;
      expect([...leftDoorTemplates.keys()]).toEqual([...rightDoorTemplates.keys()]);
      for (const key of leftDoorTemplates.keys()) {
        const leftTemplate = leftDoorTemplates.get(key)!;
        const rightTemplate = rightDoorTemplates.get(key)!;
        const rightParts = doorParts(rightTemplate);
        for (const [i, part] of doorParts(leftTemplate).entries()) {
          expect(part).toBeInstanceOf(THREE.Mesh);
          expect(rightParts[i]).toBeInstanceOf(THREE.Mesh);
          expect((part as THREE.Mesh).geometry).not.toBe((rightParts[i] as THREE.Mesh).geometry);
        }
      }

      const leftDisposals = new Map<THREE.BufferGeometry, number>();
      const rightDisposals = new Map<THREE.BufferGeometry, number>();
      for (const batch of new Map(left.map((entry) => [entry.geometry, entry])).values()) {
        leftDisposals.set(batch.geometry, 0);
        batch.geometry.addEventListener("dispose", () => {
          leftDisposals.set(batch.geometry, (leftDisposals.get(batch.geometry) ?? 0) + 1);
        });
      }
      for (const batch of new Map(right.map((entry) => [entry.geometry, entry])).values()) {
        rightDisposals.set(batch.geometry, 0);
        batch.geometry.addEventListener("dispose", () => {
          rightDisposals.set(batch.geometry, (rightDisposals.get(batch.geometry) ?? 0) + 1);
        });
      }

      leftWorld.dispose();
      expect([...leftDisposals.values()].every((count) => count >= 1)).toBe(true);
      expect(Math.max(0, ...leftDisposals.values())).toBeLessThanOrEqual(2);
      expect([...rightDisposals.values()]).toEqual([...rightDisposals].map(() => 0));
      rightWorld.dispose();
      expect([...rightDisposals.values()].every((count) => count >= 1)).toBe(true);
    } finally {
      leftWorld.dispose();
      rightWorld.dispose();
      restoreDocument();
    }
  });

  test("disposes every DungeonWorld resource owner exactly once", () => {
    const restoreDocument = installCanvasDocument();
    const scene = new THREE.Scene();
    const world = new DungeonWorld(scene);
    const internals = world as unknown as {
      group: THREE.Group;
      assets: {
        ownedTextures: Set<THREE.Texture>;
        dispose(): void;
      };
      materials: Record<string, THREE.Material>;
      surfaceMaterials: Record<string, Record<string, THREE.Material>>;
      enemyShadowMaterial: THREE.Material;
      staticResourceCatalog: {
        geometries: Map<string, { geometry: THREE.BufferGeometry }>;
        dispose(): void;
      };
      staticScene: {
        runtimeDoorTemplates: Map<string, THREE.Group>;
        runtimeDoorTemplateGeometries: Set<THREE.BufferGeometry>;
        dispose(): void;
      };
    };
    try {
      world.setDungeon(
        generateDungeon("RDL05-WORLD-DISPOSE-ONCE", { roomTarget: 10 }),
        getDungeonMood("ash"),
      );

      const assetTextures = trackDisposals(internals.assets.ownedTextures);
      const catalogGeometries = trackDisposals(
        [...internals.staticResourceCatalog.geometries.values()].map(({ geometry }) => geometry),
      );
      const doorGeometries = trackDisposals(internals.staticScene.runtimeDoorTemplateGeometries);
      const ownedMaterials = new Set<THREE.Material>([
        ...Object.values(internals.materials),
        ...Object.values(internals.surfaceMaterials).flatMap((set) => Object.values(set)),
        internals.enemyShadowMaterial,
      ]);
      for (const template of internals.staticScene.runtimeDoorTemplates.values()) {
        template.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => ownedMaterials.add(material));
        });
      }
      const materialDisposals = trackDisposals(ownedMaterials);
      expect({
        assetTextures: assetTextures.size,
        catalogGeometries: catalogGeometries.size,
        doorGeometries: doorGeometries.size,
        materials: materialDisposals.size,
      }).toEqual({
        // Relief atlases, batched props and the lit door surround
        // participate in the same exact-once disposal checks below.
        assetTextures: 28,
        // This layout also selects both parts of a hanging oil lantern.
        catalogGeometries: 59,
        doorGeometries: 4,
        materials: 42,
      });

      let assetOwnerCalls = 0;
      const disposeAssets = internals.assets.dispose.bind(internals.assets);
      internals.assets.dispose = () => {
        assetOwnerCalls += 1;
        disposeAssets();
      };
      let catalogOwnerCalls = 0;
      const disposeCatalog = internals.staticResourceCatalog.dispose.bind(
        internals.staticResourceCatalog,
      );
      internals.staticResourceCatalog.dispose = () => {
        catalogOwnerCalls += 1;
        disposeCatalog();
      };
      let staticSceneOwnerCalls = 0;
      const disposeStaticScene = internals.staticScene.dispose.bind(internals.staticScene);
      internals.staticScene.dispose = () => {
        staticSceneOwnerCalls += 1;
        disposeStaticScene();
      };

      expectExactDisposals(assetTextures, 0);
      expectExactDisposals(catalogGeometries, 0);
      expectExactDisposals(doorGeometries, 0);
      expectExactDisposals(materialDisposals, 0);
      world.dispose();
      world.dispose();

      expect(assetOwnerCalls).toBe(1);
      expect(staticSceneOwnerCalls).toBe(1);
      expect(catalogOwnerCalls).toBe(1);
      expectExactDisposals(assetTextures, 1);
      expectExactDisposals(catalogGeometries, 1);
      expectExactDisposals(doorGeometries, 1);
      expectExactDisposals(materialDisposals, 1);
      expect(scene.children).not.toContain(internals.group);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("sets the DungeonWorld dispose guard before cleanup can throw", () => {
    const restoreDocument = installCanvasDocument();
    const world = new DungeonWorld(new THREE.Scene());
    const internals = world as unknown as {
      disposed: boolean;
      clear(): void;
    };
    const clear = internals.clear.bind(world);
    let calls = 0;
    internals.clear = () => {
      calls += 1;
      throw new Error("RDL05 intentional dispose failure");
    };
    try {
      expect(() => world.dispose()).toThrow("RDL05 intentional dispose failure");
      expect(() => world.dispose()).not.toThrow();
      expect(calls).toBe(1);
      expect(internals.disposed).toBe(true);
    } finally {
      internals.clear = clear;
      internals.disposed = false;
      world.dispose();
      restoreDocument();
    }
  });

  test("preserves classic, door-frame and chest batch contracts across rebuilds", () => {
    const restoreDocument = installCanvasDocument();
    const catalog = new StaticResourceCatalog();
    const group = new THREE.Group();
    const staticScene = createScene(group, catalog);
    try {
      const classicDungeon = generateDungeon("RDL05-CLASSIC-PARITY", { roomTarget: 10 });
      const classicFirst = staticScene.build(classicDungeon, getDungeonMood("ash"), 0.72);
      const classicBatches = catalogBatchSnapshots(group);
      const classicReservations = reservationSnapshot(classicFirst);
      const classicCatalog = catalog.snapshot();
      const classicBaseline = sceneParityBaseline(
        "classic:RDL05-CLASSIC-PARITY:rooms10:ash:decor0.72",
        group,
        classicFirst,
      );
      expect(classicBaseline).toEqual(SCENE_CLASSIC_BASELINE);
      expect(classicBatches.some((batch) => batch.name.startsWith("Map "))).toBe(true);

      const classicSecond = staticScene.build(classicDungeon, getDungeonMood("ash"), 0.72);
      expectBatchParity(classicBatches, catalogBatchSnapshots(group));
      expect(reservationSnapshot(classicSecond)).toEqual(classicReservations);
      expect(catalog.snapshot().live).toBe(classicCatalog.live);
      expect(catalog.snapshot().hits).toBeGreaterThan(classicCatalog.hits);

      const doorBaseline = doorParityBaseline("classic:RDL05-CLASSIC-PARITY:doors", classicSecond);
      expect(doorBaseline).toEqual(SCENE_DOOR_BASELINE);
      expect(classicBatches.some((batch) => batch.name.startsWith("Runtime door frame "))).toBe(
        true,
      );
      expect(classicBatches.some((batch) => batch.name.startsWith("Runtime chest "))).toBe(true);
      expect(classicCatalog.keys.some((key) => key.includes("family:door-frame"))).toBe(true);
      expect(classicCatalog.keys.some((key) => key.includes("family:chest"))).toBe(true);

      const disposalCounts = new Map<THREE.BufferGeometry, number>();
      for (const batch of catalogBatchSnapshots(group)) {
        disposalCounts.set(batch.geometry, 0);
        batch.geometry.addEventListener("dispose", () => {
          disposalCounts.set(batch.geometry, (disposalCounts.get(batch.geometry) ?? 0) + 1);
        });
      }
      staticScene.clear();
      expect([...disposalCounts.values()].every((count) => count === 0)).toBe(true);
      staticScene.dispose();
      expect([...disposalCounts.values()].every((count) => count === 0)).toBe(true);
      catalog.dispose();
      expect([...disposalCounts.values()].every((count) => count >= 1)).toBe(true);
    } finally {
      staticScene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  });

  test("reuses geometry across cold, hot and single-floor Backrooms builds", () => {
    const restoreDocument = installCanvasDocument();
    const catalog = new StaticResourceCatalog();
    const group = new THREE.Group();
    const staticScene = createScene(group, catalog);
    const stack = generateDungeonFloorSet("RDL05-MAP-BACKROOMS-4", backroomsOptions(), 4);
    try {
      expect(stack.floors).toHaveLength(4);
      expect(stack.floors.every((floor) => floor.width === 105 && floor.height === 105)).toBe(true);
      expect(backroomsOptions().roomTarget).toBe(34);

      const buildCampaign = () => {
        for (const floor of stack.floors)
          staticScene.build(floor, getDungeonMood("backrooms"), 0.88);
      };
      const coldClones = runWithDoorCloneCounter(() => buildCampaign());
      const coldExactCopies = exactGeometryCopies(group);
      const warmSnapshot = catalog.snapshot();
      expect(coldClones).toBeLessThanOrEqual(79);
      expect(coldExactCopies.copies).toBeLessThanOrEqual(61);
      for (let rebuild = 0; rebuild < 2; rebuild += 1) {
        const hotClones = runWithDoorCloneCounter(() => buildCampaign());
        expect(hotClones).toBeLessThanOrEqual(79);
        expect(catalog.snapshot().live).toBe(warmSnapshot.live);
        expect(catalog.snapshot().keys).toEqual(warmSnapshot.keys);
      }

      staticScene.build(stack.floors[0]!, getDungeonMood("backrooms"), 0.88);
      expect(catalog.snapshot().live).toBe(warmSnapshot.live);
      buildCampaign();
      expect(catalog.snapshot().live).toBe(warmSnapshot.live);
    } finally {
      staticScene.dispose();
      catalog.dispose();
      restoreDocument();
    }
  }, 15_000);
});
