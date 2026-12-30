import { gridToWorld } from "../src/dungeon/gridCollision";
import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { getDungeonMood, listDungeonMoodIds } from "../src/systems/DungeonMood";
import type { AssetLibrary } from "../src/world/AssetLibrary";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import { createRoomSurfaceMaterials } from "../src/world/RoomSurfaceMaterials";
import { DungeonWorld } from "../src/world/DungeonWorld";
import {
  clearStaticPropTemplateBatchCache,
  StaticDungeonScene,
} from "../src/world/StaticDungeonScene";
import { KEY_ORDER } from "../src/ui/copy";
import { setPickupOpacity } from "../src/world/ItemFactory";
import { updateIdlePickupMotion } from "../src/world/PickupMotionPresentation";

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
    wallArtPbr: () => pbr,
  } as unknown as AssetLibrary;
}

function createScene(group: THREE.Group): StaticDungeonScene {
  const materials = createDungeonMaterials();
  const surfaceMaterials = createRoomSurfaceMaterials();
  return new StaticDungeonScene({
    group,
    assets: createAssets(),
    materials,
    surfaceMaterials,
    tileSize: 2.4,
    wallHeight: 4.4,
  });
}

function addOwnedBuildRoots(staticScene: StaticDungeonScene, ...roots: THREE.Object3D[]): void {
  (
    staticScene as unknown as {
      add(...objects: THREE.Object3D[]): void;
    }
  ).add(...roots);
}

function collectMapBatches(root: THREE.Object3D): THREE.InstancedMesh[] {
  const batches: THREE.InstancedMesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh && object.name.startsWith("Map ")) {
      batches.push(object);
    }
  });
  return batches.sort((left, right) => left.name.localeCompare(right.name));
}

function instanceMatrices(batch: THREE.InstancedMesh): number[][] {
  return Array.from({ length: batch.count }, (_, index) => {
    const matrix = new THREE.Matrix4();
    batch.getMatrixAt(index, matrix);
    return matrix.toArray();
  });
}

function createSharedDisposalProbe(): {
  roots: [THREE.Group, THREE.Group];
  material: THREE.MeshBasicMaterial;
  geometryDisposals: () => number;
  materialDisposals: () => number;
  borrowedMaterialDisposals: () => number;
} {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial();
  const borrowedMaterial = new THREE.MeshBasicMaterial();
  borrowedMaterial.userData.sharedDungeonMaterial = true;
  let geometryDisposals = 0;
  let materialDisposals = 0;
  let borrowedMaterialDisposals = 0;
  const disposeGeometry = geometry.dispose.bind(geometry);
  const disposeMaterial = material.dispose.bind(material);
  const disposeBorrowedMaterial = borrowedMaterial.dispose.bind(borrowedMaterial);
  geometry.dispose = () => {
    geometryDisposals += 1;
    disposeGeometry();
  };
  material.dispose = () => {
    materialDisposals += 1;
    disposeMaterial();
  };
  borrowedMaterial.dispose = () => {
    borrowedMaterialDisposals += 1;
    disposeBorrowedMaterial();
  };

  const first = new THREE.Group();
  const second = new THREE.Group();
  first.add(new THREE.Mesh(geometry, material));
  second.add(new THREE.Mesh(geometry, material));
  second.add(new THREE.Mesh(geometry, borrowedMaterial));
  return {
    roots: [first, second],
    material,
    geometryDisposals: () => geometryDisposals,
    materialDisposals: () => materialDisposals,
    borrowedMaterialDisposals: () => borrowedMaterialDisposals,
  };
}

describe("StaticDungeonScene", () => {
  test("uses the sculpted brazier base and its authored flame socket in the live scene", () => {
    const restoreDocument = installCanvasDocument();
    try {
      const group = new THREE.Group();
      const staticScene = createScene(group);
      (
        staticScene as unknown as { addBrazier(position: THREE.Vector3, phase: number): void }
      ).addBrazier(new THREE.Vector3(3, 0, 4), 2.4);

      const root = group.getObjectByName("brazier fire prop") as THREE.Group;
      const socket = root.getObjectByName("Brazier flame socket")!;
      const flame = root.getObjectByName("Brazier runtime procedural noise flame") as THREE.Mesh;
      const halo = root.getObjectByName("Brazier restrained flame halo") as THREE.Mesh;
      expect(root.userData.propFamily).toBe("brazier");
      expect(root.getObjectByName("Brazier broad octagonal lower foot")).toBeDefined();
      expect(root.getObjectByName("Brazier shallow octagonal iron bowl")).toBeDefined();
      expect(root.getObjectByName("Brazier recessed charcoal bed")).toBeDefined();
      expect(root.getObjectByName("Brazier restrained ember nodes")).toBeDefined();
      expect(flame.position.y).toBeCloseTo(socket.position.y);
      expect(
        Math.hypot(flame.position.x - socket.position.x, flame.position.z - socket.position.z),
      ).toBeLessThan(0.07);
      expect(flame.geometry.name).toBe("Procedural teardrop noise flame card");
      expect(flame.geometry.userData.sourceGeometry).toBe("createNoiseFlameGeometry");
      expect(flame.geometry.userData.referenceTechnique).toBe(
        "teardrop-noise-offset-threshold-palette",
      );
      expect(flame.geometry.getAttribute("position").count).toBe(4);
      expect(flame.material).toBeInstanceOf(THREE.ShaderMaterial);
      expect((flame.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending);
      expect((flame.material as THREE.ShaderMaterial).uniforms.uOpacity.value).toBeLessThanOrEqual(
        0.98,
      );
      const flameHeight = new THREE.Box3().setFromObject(flame).getSize(new THREE.Vector3()).y;
      expect(flameHeight).toBeCloseTo(0.76 * 0.8);
      const effect = staticScene.currentHandles.fireEffects[0]!;
      expect(effect.baseY).toBe(socket.position.y);
      expect(effect.baseIntensity).toBe(18);
      expect(effect.cutoffDistance).toBe(8);
      expect(effect.flameDetails).toHaveLength(1);
      expect(effect.flameDetails[0]).toBeInstanceOf(THREE.Points);
      expect(effect.halos).toEqual([halo]);
      expect((halo.material as THREE.MeshBasicMaterial).opacity).toBeLessThanOrEqual(0.035);
      expect(root.position.toArray()).toEqual([3, 0, 4]);
      staticScene.dispose();
    } finally {
      restoreDocument();
    }
  });

  test("keeps the Frost brazier blue and below clipping light and opacity limits", () => {
    const restoreDocument = installCanvasDocument();
    try {
      const group = new THREE.Group();
      const staticScene = createScene(group);
      const sceneInternals = staticScene as unknown as {
        activeMood: ReturnType<typeof getDungeonMood>;
        addBrazier(position: THREE.Vector3, phase: number): void;
      };
      sceneInternals.activeMood = getDungeonMood("frost");
      sceneInternals.addBrazier(new THREE.Vector3(), 0.6);

      const effect = staticScene.currentHandles.fireEffects[0]!;
      const material = effect.flame.material as THREE.ShaderMaterial;
      expect((material.uniforms.uOuterColor.value as THREE.Color).getHex()).toBe(0x287ed8);
      expect(material.uniforms.uOpacity.value).toBe(0.92);
      expect(material.blending).toBe(THREE.NormalBlending);
      expect(effect.baseIntensity).toBe(6.5);
      expect(effect.cutoffDistance).toBe(5.5);
      expect(effect.light).toBeNull(); // Nearby fixtures share the six pooled lights.
      expect(effect.flameDetails).toHaveLength(1);
      expect(effect.flameDetails[0]).toBeInstanceOf(THREE.Points);
      expect(effect.halos).toHaveLength(1);
      const emberNodes = effect.root.getObjectByName(
        "Brazier restrained ember nodes",
      ) as THREE.InstancedMesh;
      const emberMaterial = emberNodes.material as THREE.MeshStandardMaterial;
      expect(emberMaterial.emissiveIntensity).toBe(0.18);
      expect(emberMaterial.userData.biomeAdjustedEmber).toBe(true);
      staticScene.dispose();
    } finally {
      restoreDocument();
    }
  });

  test.each(listDungeonMoodIds())("places generated biome atlas props for %s", (moodId) => {
    const restoreDocument = installCanvasDocument();
    const group = new THREE.Group();
    const staticScene = createScene(group);
    try {
      const dungeon = generateDungeon(`RDL18-biome-atlas-${moodId}`, {
        roomTarget: 8,
        biome: moodId,
      });
      const handles = staticScene.build(dungeon, getDungeonMood(moodId), 0.6);
      const boxes = handles.pickups.filter((p) => p.kind === "shell-box");
      if (moodId === "inferno") {
        expect(boxes).toHaveLength(0);
        expect(handles.pickups.some((p) => p.kind === "shell" || p.kind === "shotgun")).toBe(false);
      } else {
        expect(boxes.length).toBeGreaterThanOrEqual(2);
      }
      expect(
        boxes.every((box) => !box.available && handles.chests.some((c) => c.ammunition === box)),
      ).toBe(true);
      const biomeSpriteNodes: THREE.Object3D[] = [];
      group.traverse((object) => {
        if (object.userData.biomeSpriteDecor) biomeSpriteNodes.push(object);
      });
      const mapped = collectMapBatches(group);
      const wet = dungeon.decoration!.filter(
        (item) => item.kind === "pool" || item.kind === "lake",
      );
      expect(handles.liquidKit?.stats.cells ?? 0).toBe(wet.length);
      for (const item of dungeon.decoration!) {
        const { kind, x, y, rot } = item;
        const pos = gridToWorld(dungeon, item, 2.4);
        const matches = (matrix: THREE.Matrix4) =>
          Math.abs(matrix.elements[12] - pos.x) < 0.001 &&
          Math.abs(matrix.elements[14] - pos.z) < 0.001 &&
          Math.abs(Math.atan2(matrix.elements[8], matrix.elements[10]) - rot) < 0.001;
        expect(handles.allHazardCells.has(`${x},${y}`)).toBe(false);
        if (kind === "pool" || kind === "lake") {
          expect(
            handles.liquidKit!.masks[kind === "lake" ? "lakes" : "pools"][y * dungeon.width + x],
          ).toBe(1);
          expect(handles.solidCells.has(`${x},${y}`)).toBe(false);
        } else if (kind === "chest") {
          expect(handles.chests.some((chest) => matches(chest.root.matrix))).toBe(true);
        } else if (kind === "campfire") {
          expect(
            handles.fireEffects.some((fire) => {
              fire.root.updateMatrix();
              return !fire.light && matches(fire.root.matrix);
            }),
          ).toBe(true);
        } else {
          expect(
            mapped.some(
              (batch) =>
                batch.name.startsWith(`Map ${kind} `) &&
                instanceMatrices(batch).some((values) =>
                  matches(new THREE.Matrix4().fromArray(values)),
                ),
            ),
          ).toBe(true);
        }
      }
      expect(
        handles.residentFloors[0]!.root.children.some((child) =>
          child.name.startsWith("Atmosphere "),
        ),
      ).toBe(true);
      const atmosphereChunks = handles.residentFloors[0]!.root.children.filter(
        (child) => child instanceof THREE.InstancedMesh && child.name.includes(" chunk "),
      );
      expect(atmosphereChunks.length).toBeGreaterThan(0);
      expect(
        atmosphereChunks.every(
          (child) =>
            typeof child.userData.spatialChunkKey === "string" && child.frustumCulled === true,
        ),
      ).toBe(true);
      if (moodId === "ancient") {
        expect(biomeSpriteNodes).toHaveLength(0);
        const meshes: THREE.InstancedMesh[] = [];
        const rooms = new Set<string>();
        group.traverse((o) => {
          if (!(o instanceof THREE.InstancedMesh)) return;
          if (o.userData.ancientProp) meshes.push(o);
          if (o.count && o.userData.ancientDebris) rooms.add(o.userData.ancientDebris);
        });
        const visible = meshes.filter((o) => o.count > 0);
        expect(rooms).toEqual(new Set(["lift", "grave", "store"]));
        expect(visible).toHaveLength(6);
        expect(meshes).toHaveLength(12);
        expect(new Set(visible.map((o) => o.userData.ancientProp.mount))).toEqual(
          new Set(["wall", "floor", "ceiling"]),
        );
        expect(new Set(visible.map((o) => o.material)).size).toBe(1);
        for (const mesh of visible) {
          expect(mesh.geometry.index!.count / 3).toBeLessThanOrEqual(2500);
          expect(mesh.geometry.index!.count / 3).toBeGreaterThanOrEqual(500);
          for (const values of instanceMatrices(mesh)) {
            const bounds = mesh.geometry
              .boundingBox!.clone()
              .applyMatrix4(new THREE.Matrix4().fromArray(values));
            if (mesh.userData.ancientProp.mount === "ceiling") {
              expect(bounds.min.y).toBeGreaterThan(2.5);
              expect(bounds.max.y).toBeCloseTo(4.4, 1);
            } else if (mesh.userData.ancientProp.mount === "floor") {
              expect(bounds.min.y).toBeCloseTo(0, 2);
              expect(
                handles.solidColliders.some(
                  (s) =>
                    Math.abs(s.minX - bounds.min.x - 0.05) < 0.001 &&
                    Math.abs(s.minZ - bounds.min.z - 0.05) < 0.001,
                ),
              ).toBe(true);
            }
          }
        }
      } else if (moodId === "inferno") {
        const flesh = group.getObjectByName("Flesh Inferno")!;
        const globes = flesh.getObjectByName("Eyeball") as THREE.InstancedMesh;
        const folds = flesh.getObjectByName("Orbital folds") as THREE.InstancedMesh;
        const mounts = instanceMatrices(folds);
        expect(globes.count).toBe(mounts.length);
        expect(mounts.some((m) => m[9]! < -0.5)).toBe(true);
        const i = mounts.findIndex((m) => Math.abs(m[9]!) < 0.01 && m[13]! < 2.5);
        expect(i).toBeGreaterThanOrEqual(0);
        const origin = new THREE.Matrix4().fromArray(mounts[i]!);
        const local = origin.clone().invert();
        const ball = new THREE.Matrix4();
        for (const side of [-1, 1]) {
          const head = new THREE.Vector3(side, 0, 2).applyMatrix4(origin);
          staticScene.updateEyes(1, head, false, false, 0);
          globes.getMatrixAt(i, ball);
          expect(side * ball.premultiply(local).elements[8]).toBeGreaterThan(0.1);
        }
        const crown = handles.gateRoot!.getObjectByName("Crown of dawn") as THREE.Mesh;
        const points = crown.geometry.getAttribute("position");
        let opening = Infinity;
        for (let j = 0; j < points.count; j++) {
          if (points.getY(j) < 3.14) opening = Math.min(opening, Math.abs(points.getX(j)));
        }
        expect(opening).toBeGreaterThan(1.14);
        expect(handles.ceilingBiomeSprites).toHaveLength(0);
        expect(biomeSpriteNodes).toHaveLength(0);
      } else {
        expect(handles.ceilingBiomeSprites.length).toBeGreaterThan(0);
        expect(biomeSpriteNodes.length).toBeGreaterThan(0);
        const distribution = handles.residentFloors[0]!.root.userData
          .biomeSpriteDecorDistribution as {
          copiesPerDefinition: { wall: number; ceiling: number };
          requestedTotal: number;
          placements: Array<{
            id: string;
            surface: string;
            corridor: boolean;
            placement?: string;
            nearWall?: boolean;
          }>;
        };
        const copies = { wall: 3, ceiling: 2 };
        expect(distribution.copiesPerDefinition).toEqual(copies);
        expect(distribution.requestedTotal).toBe(46);
        expect(distribution.placements).toHaveLength(46);
        const propUsage = new Map<string, number>();
        for (const placement of distribution.placements) {
          propUsage.set(placement.id, (propUsage.get(placement.id) ?? 0) + 1);
        }
        expect(propUsage.size).toBe(18);
        expect(
          new Set(
            distribution.placements
              .filter((placement) => placement.surface === "wall")
              .map((placement) => propUsage.get(placement.id)),
          ),
        ).toEqual(new Set([copies.wall]));
        expect(
          new Set(
            distribution.placements
              .filter((placement) => placement.surface === "ceiling")
              .map((placement) => propUsage.get(placement.id)),
          ),
        ).toEqual(new Set([copies.ceiling]));
        expect(distribution.placements.some((placement) => placement.corridor)).toBe(true);
        expect(
          distribution.placements
            .filter((placement) => placement.corridor)
            .every((placement) => placement.surface === "wall" || placement.surface === "ceiling"),
        ).toBe(true);
        expect(handles.ceilingBiomeSprites.every((sprite) => sprite.sharedMaterial)).toBe(true);
        expect(handles.ceilingBiomeSprites.every((sprite) => sprite.swayAmplitude > 0)).toBe(true);
        expect(
          new Set(handles.ceilingBiomeSprites.map((sprite) => sprite.material)).size,
        ).toBeLessThanOrEqual(4);
        expect(
          new Set(biomeSpriteNodes.map((object) => object.userData.biomeSpriteDecor.surface)),
        ).toEqual(new Set(["wall", "ceiling"]));
        for (const object of biomeSpriteNodes) {
          if (!(object instanceof THREE.Mesh)) continue;
          const uv = object.geometry.getAttribute("uv");
          const slot = object.userData.biomeSpriteDecor.slot as number;
          const column = slot % 7;
          const row = Math.floor(slot / 7);
          for (let vertex = 0; vertex < uv.count; vertex++) {
            expect(uv.getX(vertex)).toBeGreaterThan(column / 7);
            expect(uv.getX(vertex)).toBeLessThan((column + 1) / 7);
            expect(uv.getY(vertex)).toBeGreaterThan(1 - (row + 1) / 4);
            expect(uv.getY(vertex)).toBeLessThan(1 - row / 4);
          }
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            if (material instanceof THREE.MeshStandardMaterial) expect(material.opacity).toBe(1);
          }
        }
      }
    } finally {
      staticScene.dispose();
      restoreDocument();
    }
  });

  test("keeps Ancient's only shotgun in its offense chest when lids are scarce", () => {
    const restoreDocument = installCanvasDocument();
    const scene = createScene(new THREE.Group());
    try {
      const { dungeon } = generateDungeonBuild({
        seed: "JOIN-000",
        params: biomeCampaignParams("ancient"),
      });
      const { pickups, chests } = scene.build(dungeon, getDungeonMood("ancient"), 0.6);
      const guns = pickups.filter((pickup) => pickup.kind === "shotgun");
      expect(guns).toHaveLength(1);
      expect(chests.some((chest) => chest.reward === guns[0])).toBe(true);
    } finally {
      scene.dispose();
      restoreDocument();
    }
  });

  test("builds batched architecture and shared rewards for an independent map", async () => {
    const restoreDocument = installCanvasDocument();
    try {
      const group = new THREE.Group();
      const staticScene = createScene(group);
      const stack = generateDungeonFloorSet("resident-four-floor-scene", { roomTarget: 8 }, 4);
      let floorYields = 0;
      const handles = await staticScene.buildWithYield(
        stack.floors[0]!,
        getDungeonMood("ash"),
        0.35,
        async () => {
          floorYields += 1;
        },
      );

      expect(floorYields).toBeGreaterThan(4);
      expect(handles.chests.every((chest) => chest.runtimeBatch !== null)).toBe(true);
      const floor = stack.floors[0]!;
      const expectedDoorways = new Set(
        floor.topology?.doorways.map((doorway) => `${doorway.edgeIndex}:${doorway.roomId}`),
      );
      const actualDoors = new Set(
        handles.residentFloors[0]!.doors.map(
          (door) => `${String(door.root.userData.edgeIndex)}:${String(door.root.userData.roomId)}`,
        ),
      );
      expect(actualDoors).toEqual(expectedDoorways);
      const wallCores: THREE.InstancedMesh[] = [];
      group.traverse((object) => {
        if (object instanceof THREE.InstancedMesh && object.name.startsWith("Wall core fill")) {
          wallCores.push(object);
        }
      });
      // PERF-35: one or more spatial chunks per resident floor.
      expect(wallCores.length).toBeGreaterThanOrEqual(4);
      wallCores.forEach((core) => {
        expect(core.userData.spatialChunkKey).toEqual(expect.any(String));
        expect(core.frustumCulled).toBe(true);
        core.geometry.computeBoundingBox();
        const size = core.geometry.boundingBox!.getSize(new THREE.Vector3());
        // Structural fill must stay behind the visible masonry face plane.
        expect(size.x).toBeGreaterThan(2.36);
        expect(size.x).toBeLessThan(2.4);
        expect(size.z).toBeGreaterThan(2.36);
        expect(size.z).toBeLessThan(2.4);
      });
      // The permanent heart and the flasks share a heal action, not a model.
      const resolveRewards = handles.pickups.filter(
        (pickup) => pickup.kind === "resolve" && !pickup.abandonedHeart,
      );
      expect(resolveRewards.length).toBeGreaterThan(1);
      const chestRewards = new Set(handles.chests.map((chest) => chest.reward));
      for (const chest of handles.chests) {
        if (chest.ammunition) chestRewards.add(chest.ammunition);
      }
      const loosePickups = handles.pickups.filter((pickup) => !chestRewards.has(pickup));
      expect(loosePickups.length).toBeGreaterThan(0);
      expect(loosePickups.every((pickup) => pickup.autoCollect === false)).toBe(true);
      const rewardMeshes = resolveRewards.slice(0, 2).map((pickup) => {
        let found: THREE.Mesh | null = null;
        pickup.object.traverse((object) => {
          if (!found && object instanceof THREE.Mesh) found = object;
        });
        return found!;
      });
      expect(rewardMeshes[0]!.geometry).toBe(rewardMeshes[1]!.geometry);
      expect(rewardMeshes[0]!.material).toBe(rewardMeshes[1]!.material);
      setPickupOpacity(resolveRewards[0]!.object, 0.25);
      expect(rewardMeshes[0]!.material).not.toBe(rewardMeshes[1]!.material);
      expect((rewardMeshes[0]!.material as THREE.Material).opacity).toBe(0.25);
      expect((rewardMeshes[1]!.material as THREE.Material).opacity).not.toBe(0.25);
      expect(
        handles.doors.every(
          (door) => door.root.getObjectByName("Joined stone door frame") === undefined,
        ),
      ).toBe(true);
      const sceneInternals = staticScene as unknown as {
        runtimeRewardTemplates: Map<string, THREE.Object3D>;
      };
      const templateMaterials = new Set<THREE.Material>();
      for (const template of sceneInternals.runtimeRewardTemplates.values()) {
        template.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => templateMaterials.add(material));
        });
      }
      expect(templateMaterials.size).toBeLessThanOrEqual(150);
      const luminousRewards = handles.pickups.filter((pickup) => pickup.kind === "luminous-ward");
      expect(luminousRewards.length).toBeGreaterThan(1);
      const luminousGlow = (pickup: (typeof luminousRewards)[number]) =>
        pickup.object.getObjectByName("Sun glint") as THREE.Mesh;
      const firstGlow = luminousGlow(luminousRewards[0]!);
      const secondGlow = luminousGlow(luminousRewards[1]!);
      expect(firstGlow.material).toBe(secondGlow.material);
      updateIdlePickupMotion(luminousRewards[0]!, {
        player: { x: 0, y: 1.5, z: 0 },
        elapsed: 1,
        delta: 0.016,
      });
      expect(firstGlow.material).not.toBe(secondGlow.material);

      staticScene.dispose();
    } finally {
      restoreDocument();
    }
  });

  test("keeps a metadata-bearing isolated build at local Y zero", () => {
    const restoreDocument = installCanvasDocument();
    const group = new THREE.Group();
    const staticScene = createScene(group);
    try {
      const floor = generateDungeonFloorSet("RDL12-isolated-floor-parity", { roomTarget: 8 }, 4)
        .floors[2]!;
      const handles = staticScene.build(floor, getDungeonMood("ash"), 0.55);

      expect(handles.residentFloors).toHaveLength(1);
      expect(handles.residentFloors[0]!.floorIndex).toBe(2);
      expect(handles.residentFloors[0]!.root.position.y).toBe(0);
      expect(handles.residentFloors[0]!.root.getWorldPosition(new THREE.Vector3()).y).toBe(0);
    } finally {
      staticScene.dispose();
      restoreDocument();
    }
  });

  test("owns fixed classic and Backrooms builds, then expires borrowed handles", () => {
    const restoreDocument = installCanvasDocument();
    try {
      const group = new THREE.Group();
      const sentinel = new THREE.Group();
      sentinel.name = "Facade-owned dynamic sentinel";
      group.add(sentinel);
      const staticScene = createScene(group);

      const classic = staticScene.build(
        generateDungeon("a5-static-classic", { roomTarget: 8 }),
        getDungeonMood("ash"),
        0.6,
      );
      const sceneryEyes = () => {
        const lids = group.getObjectByName("Watching stone")?.getObjectByName("Eyelids");
        return lids instanceof THREE.InstancedMesh ? lids.count : undefined;
      };
      expect(sceneryEyes()).toBe(2);
      const biomeSpriteNodes: THREE.Object3D[] = [];
      group.traverse((object) => {
        if (object.userData.biomeSpriteProp) biomeSpriteNodes.push(object);
      });
      expect(biomeSpriteNodes.length).toBeGreaterThan(0);
      expect(biomeSpriteNodes.some((object) => object.name.includes("wall-mounted batch"))).toBe(
        true,
      );
      expect(
        biomeSpriteNodes
          .filter((object) => object.name.includes("wall-mounted batch"))
          .every((object) => object.frustumCulled === false),
      ).toBe(true);
      expect(staticScene.stats).toMatchObject({
        floorTiles: 721,
        wallTiles: 575,
        ceilingTiles: 721,
        hazardTiles: 4,
        pickups: 26,
        beams: 8,
        lights: 12,
        props: 161,
      });
      // Ash is second in campaign order. Its smaller loot budget precedes fire supplies.
      expect(classic.pickups.filter((p) => p.kind === "resolve")).toHaveLength(5);
      expect(classic.pickups.filter((p) => p.kind === "luminous-ward")).toHaveLength(2);
      expect(classic.pickups.filter((p) => p.kind === "fire-shell")).toHaveLength(2);
      expect(
        classic.fireEffects.filter((fire) => fire.root.name === "brazier fire prop"),
      ).toHaveLength(1);
      expect(classic.ambientBeams).toHaveLength(3);
      expect(classic.ambientBeams.filter((beam) => beam.userData.entry)).toHaveLength(1);
      expect(group.getObjectByName("Ambient godray 1")).toBeDefined();
      const anchor = classic.ambientBeams[0]!;
      expect(anchor).toBeInstanceOf(THREE.Group);
      expect(anchor.userData.sourceRadius).toBeGreaterThan(0);
      expect(anchor.getObjectByName("Ceiling light grate")).toBeDefined();
      expect(classic.gateBeam?.userData.profile).toBe("retro-crossed-strata");
      expect(classic.gateBeam?.geometry.userData.closedVolume).toBe(false);
      expect(classic.keyBeams.every((beam) => beam.userData.profile === "objective-strata")).toBe(
        true,
      );
      expect(classic.solidCells.size).toBe(26);
      expect(classic.solidColliders).toHaveLength(30);
      expect(group.getObjectByName("Descent gate")).toBeDefined();
      expect(group.getObjectByName("Portcullis")).toBeDefined();
      expect(group.getObjectByName("Entry hatch")).toBeDefined();
      expect(group.getObjectByName("Torch floor light pool")).toBeUndefined();
      expect(classic.fireEffects.every((fire) => fire.light === null)).toBe(true);
      expect(classic.keyPlacements.map((placement) => placement.keyId)).toEqual([...KEY_ORDER]);
      expect(new Set(classic.keyPlacements.map(({ cell }) => `${cell.x},${cell.y}`)).size).toBe(4);

      staticScene.clear();
      expect(classic.doors).toHaveLength(0);
      expect(classic.pickups).toHaveLength(0);
      expect(classic.solidCells.size).toBe(0);
      expect(classic.solidColliders).toHaveLength(0);
      expect(classic.hazardTiles).toBeNull();
      expect(classic.liquidKit).toBeNull();
      expect(classic.ambientBeams).toHaveLength(0);
      expect(group.children).toEqual([sentinel]);
      staticScene.clear();
      expect(group.children).toEqual([sentinel]);

      const backroomsMap = generateDungeon("a5-static-backrooms", { roomTarget: 9 });
      const backrooms = staticScene.build(backroomsMap, getDungeonMood("backrooms"), 0.6);
      expect(sceneryEyes()).toBe(12);
      expect(backrooms).not.toBe(classic);
      expect(staticScene.stats).toMatchObject({
        floorTiles: 672,
        wallTiles: 520,
        ceilingTiles: 672,
        hazardTiles: 4,
        pickups: 46,
        beams: 5,
        lights: 12,
        props: 182,
      });
      expect(backrooms.pickups.filter((p) => p.kind === "fire-shell")).toHaveLength(3);
      expect(backrooms.fireEffects.filter((fire) => fire.takeable)).toHaveLength(7);
      expect(backrooms.solidCells.size).toBe(29);
      expect(backrooms.solidColliders).toHaveLength(32);
      expect(backrooms.keyPlacements.map((placement) => placement.keyId)).toEqual([...KEY_ORDER]);
      expect(new Set(backrooms.keyPlacements.map(({ cell }) => `${cell.x},${cell.y}`)).size).toBe(
        4,
      );
      expect(group.getObjectByName("Backrooms fluorescent ceiling fixture")).toBeDefined();

      staticScene.dispose();
      staticScene.dispose();
      expect(group.children).toEqual([sentinel]);
      expect(() => staticScene.build(backroomsMap, getDungeonMood("backrooms"), 0.6)).toThrow(
        "StaticDungeonScene has been disposed.",
      );
    } finally {
      restoreDocument();
    }
  });

  test("disposes each owned shared resource once per clear lifecycle", () => {
    const restoreDocument = installCanvasDocument();
    try {
      const staticScene = createScene(new THREE.Group());
      const firstClear = createSharedDisposalProbe();
      firstClear.material.userData.sharedDungeonMaterial = true;
      addOwnedBuildRoots(staticScene, ...firstClear.roots);
      (
        staticScene as unknown as {
          biomeWallDecalMaterials: Map<string, THREE.Material>;
        }
      ).biomeWallDecalMaterials.set("cached-and-mounted", firstClear.material);
      staticScene.clear();
      staticScene.clear();
      expect(firstClear.geometryDisposals()).toBe(1);
      expect(firstClear.materialDisposals()).toBe(1);
      expect(firstClear.borrowedMaterialDisposals()).toBe(0);

      const rebuild = createSharedDisposalProbe();
      addOwnedBuildRoots(staticScene, ...rebuild.roots);
      staticScene.build(
        generateDungeon("a5-disposal-rebuild", { roomTarget: 4 }),
        getDungeonMood("ash"),
        0.6,
      );
      expect(rebuild.geometryDisposals()).toBe(1);
      expect(rebuild.materialDisposals()).toBe(1);
      expect(rebuild.borrowedMaterialDisposals()).toBe(0);

      const dispose = createSharedDisposalProbe();
      addOwnedBuildRoots(staticScene, ...dispose.roots);
      staticScene.dispose();
      staticScene.dispose();
      expect(dispose.geometryDisposals()).toBe(1);
      expect(dispose.materialDisposals()).toBe(1);
      expect(dispose.borrowedMaterialDisposals()).toBe(0);
    } finally {
      restoreDocument();
    }
  });

  test("leaves DungeonWorld as the public facade for a fixed build", () => {
    const restoreDocument = installCanvasDocument();
    const scene = new THREE.Scene();
    const world = new DungeonWorld(scene);
    try {
      const map = generateDungeon("a5-static-classic", { roomTarget: 8 });
      world.setDungeon(map, getDungeonMood("ash"));

      expect(world.stats).toMatchObject({
        floorTiles: 721,
        wallTiles: 575,
        ceilingTiles: 721,
        enemies: 10,
        difficultyLevel: 1,
        hazardTiles: 4,
        pickups: 26,
        beams: 8,
        lights: 12,
        props: 161,
        reserveEnemies: 41,
      });
      const floor = world.getActiveFloorRuntime()!;
      expect(
        floor.pickups
          .filter((p) => p.kind === "shell" || p.kind === "shell-box")
          .map((p) => p.kind),
      ).toEqual(["shell-box", "shell-box", "shell-box", "shell", "shell"]);
      expect(floor.chests.filter((c) => c.ammunition)).toHaveLength(3);
      expect(floor.chests.filter((c) => c.eye)).toHaveLength(1);
      expect(world.getSolidCells()).toHaveLength(26);
      expect(world.getSolidColliders()).toHaveLength(30);

      // Frost follows both Ash floors. It can seat a second eye after the safe first chest.
      world.setDungeon(map, getDungeonMood("frost"));
      const eyes = world.getActiveFloorRuntime()!.chests.filter((c) => c.eye);
      expect(eyes).toHaveLength(2);
      const [safe, trap] = eyes;
      const at = (chest: typeof safe) => chest!.root.position.clone().setY(1.54);
      world.update(0.016, at(safe), false, true);
      expect(safe!.opened).toBe(true);
      expect(safe!.eye!.eye.visible).toBe(false);
      world.update(0.016, at(trap), false);
      expect(trap!.eye!.eye.visible).toBe(true);
      world.update(0.016, at(trap), false, true);
      expect(world.update(0.34, at(trap), false).chestBite).toBe(true);
      const items = world.itemProgress;
      expect(items.bitten).toEqual([trap!.id]);
      expect(world.getSolidCells()).toHaveLength(26);
      expect(world.getSolidColliders()).toHaveLength(30);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("keeps mapped geometry resident across rebuilds and releases it with the world", () => {
    const restoreDocument = installCanvasDocument();
    const scene = new THREE.Scene();
    const world = new DungeonWorld(scene);
    const dungeon = generateDungeon("RDL05-CLASSIC-PARITY", { roomTarget: 10 });
    world.setDecorDensity(0.72);
    try {
      world.setDungeon(dungeon, getDungeonMood("ash"));
      const torches = world.getActiveFloorRuntime()!.fires.filter((fire) => fire.takeable);
      expect(torches).toHaveLength(8);
      const torch = torches[0]!;
      expect(world.handTorchRemaining).toBe(0);
      const player = torch.root.position
        .clone()
        .add(new THREE.Vector3(0, 0, 1.2).applyQuaternion(torch.root.quaternion));
      world.restoreRuntimeProgress({ difficultyElapsed: 0, handTorchRemaining: 0.025 }, player);
      expect(world.update(0.016, player, false).collectedPickup).toBeNull();
      expect(torch.taken).toBe(false);
      expect(torch.flame.visible).toBe(true);
      expect(world.update(0.016, player, false).collectedPickup?.kind).toBe("hand-torch");
      expect(world.handTorchRemaining).toBe(30);
      expect(world.handTorchDuration).toBe(30);
      expect(torch.taken).toBe(true);
      const items = world.itemProgress;
      const first = collectMapBatches(scene);
      expect(first.length).toBeGreaterThan(0);
      const firstColliders = world.getSolidColliders();
      const firstSnapshots = first.map((batch) => ({
        name: batch.name,
        geometry: batch.geometry,
        material: batch.material,
        count: batch.count,
        castShadow: batch.castShadow,
        receiveShadow: batch.receiveShadow,
        matrices: instanceMatrices(batch),
        bounds: batch.boundingBox?.clone(),
        sphere: batch.boundingSphere?.clone(),
      }));
      const geometryDisposals = new Map<THREE.BufferGeometry, number>();
      for (const { geometry } of firstSnapshots) {
        // Multiple spatial batches can share the same prop geometry.
        if (geometryDisposals.has(geometry)) continue;
        geometryDisposals.set(geometry, 0);
        geometry.addEventListener("dispose", () => {
          geometryDisposals.set(geometry, (geometryDisposals.get(geometry) ?? 0) + 1);
        });
      }
      const disposalCounts = () =>
        firstSnapshots.map(({ geometry }) => geometryDisposals.get(geometry));
      expect(firstSnapshots.every(({ bounds, sphere }) => bounds && sphere)).toBe(true);
      clearStaticPropTemplateBatchCache();
      expect(disposalCounts()).toEqual(first.map(() => 0));

      world.setDungeon(dungeon, getDungeonMood("ash"));
      const restored = world.getActiveFloorRuntime()!.fires.find((fire) => fire.takeable)!;
      expect(restored.taken).toBe(false);
      world.restoreRuntimeProgress({ difficultyElapsed: 0, items, handTorchRemaining: 0 }, player);
      expect(world.handTorchDuration).toBe(30);
      expect(restored.flame.visible).toBe(false);
      expect(restored.audio).toBe(false);
      world.update(0.016, player, false);
      expect(world.handTorchRemaining).toBe(0);
      const second = collectMapBatches(scene);
      expect(second.map((batch) => batch.name)).toEqual(firstSnapshots.map(({ name }) => name));
      expect(world.getSolidColliders()).toEqual(firstColliders);
      second.forEach((batch, index) => {
        const before = firstSnapshots[index]!;
        expect(batch.geometry).toBe(before.geometry);
        expect(batch.material).toBe(before.material);
        expect(batch.count).toBe(before.count);
        expect(batch.castShadow).toBe(before.castShadow);
        expect(batch.receiveShadow).toBe(before.receiveShadow);
        expect(instanceMatrices(batch)).toEqual(before.matrices);
        expect(batch.boundingBox?.min.toArray()).toEqual(before.bounds?.min.toArray());
        expect(batch.boundingBox?.max.toArray()).toEqual(before.bounds?.max.toArray());
        expect(batch.boundingSphere?.center.toArray()).toEqual(before.sphere?.center.toArray());
        expect(batch.boundingSphere?.radius).toBe(before.sphere?.radius);
      });
      expect(disposalCounts()).toEqual(first.map(() => 0));
      (world as unknown as { clear(): void }).clear();
      expect(disposalCounts()).toEqual(first.map(() => 0));

      world.dispose();
      world.dispose();
      expect(disposalCounts()).toEqual(first.map(() => 1));
    } finally {
      world.dispose();
      restoreDocument();
    }
  });
});
