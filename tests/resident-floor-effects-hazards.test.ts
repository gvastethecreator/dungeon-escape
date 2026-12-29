import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import type { DungeonData } from "../src/dungeon/types";
import { getDungeonMood } from "../src/systems/DungeonMood";
import { SceneTextureRegistry, type SceneTextureSink } from "../src/systems/SceneTextureRegistry";
import type { MinimapFeatures } from "../src/ui/minimapFeatures";
import { DungeonWorld } from "../src/world/DungeonWorld";
import type { AssetLibrary } from "../src/world/AssetLibrary";
import { stairLanding } from "../src/world/FloorStair";
import type { HazardSurfaceEffect } from "../src/world/HazardTileSystem";
import type { ResidentFloorRuntime } from "../src/world/ResidentFloorRuntime";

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

function activeRuntime(world: DungeonWorld): ResidentFloorRuntime {
  const runtime = world.getActiveFloorRuntime();
  if (!runtime) throw new Error("Expected an active resident floor runtime.");
  return runtime;
}

function sunkenMaps(): DungeonData[] {
  return generateDungeonFloorSet(
    "RDL14-sunken-resident-stack",
    { roomTarget: 4, width: 41, height: 41 },
    4,
  ).floors;
}

function scriptedSurfaceEffect(label: string): HazardSurfaceEffect {
  return {
    kind: "fire",
    label,
    damage: 1,
    movementScale: 1,
    traction: 1,
  };
}

const MINIMAP_SINGLETONS = [
  "timeFreeze",
  "luminousWard",
  "annihilationPulse",
  "cullBrand",
  "phoenixEgg",
  "map",
  "mobility",
  "clarity",
  "swarmCurse",
  "slowCurse",
  "frenzyCurse",
  "gloomCurse",
  "mirrorCurse",
  "spinCurse",
] as const;

function rounded(value: number): number {
  const result = Math.round(value * 1_000_000) / 1_000_000;
  return Object.is(result, -0) ? 0 : result;
}

function vectorSignature(vector: THREE.Vector3Like): readonly number[] {
  return [rounded(vector.x), rounded(vector.y), rounded(vector.z)];
}

function quaternionSignature(quaternion: THREE.QuaternionLike): readonly number[] {
  return [
    rounded(quaternion.x),
    rounded(quaternion.y),
    rounded(quaternion.z),
    rounded(quaternion.w),
  ];
}

function objectTransformSignature(object: THREE.Object3D, slabY: number): object {
  object.updateWorldMatrix(true, false);
  const worldPosition = object.getWorldPosition(new THREE.Vector3());
  const worldQuaternion = object.getWorldQuaternion(new THREE.Quaternion());
  const worldScale = object.getWorldScale(new THREE.Vector3());
  return {
    local: {
      position: vectorSignature(object.position),
      quaternion: quaternionSignature(object.quaternion),
      scale: vectorSignature(object.scale),
    },
    world: {
      position: [
        rounded(worldPosition.x),
        rounded(worldPosition.y - slabY),
        rounded(worldPosition.z),
      ],
      quaternion: quaternionSignature(worldQuaternion),
      scale: vectorSignature(worldScale),
    },
  };
}

function materialSignature(material: THREE.Material): object {
  const textured = material as THREE.Material & {
    map?: THREE.Texture | null;
    emissiveMap?: THREE.Texture | null;
  };
  const textureSignature = (texture: THREE.Texture | null | undefined) =>
    texture
      ? {
          name: texture.name,
          repeat: vectorSignature({ x: texture.repeat.x, y: texture.repeat.y, z: 0 }),
          offset: vectorSignature({ x: texture.offset.x, y: texture.offset.y, z: 0 }),
        }
      : null;
  return {
    kind: material.type,
    name: material.name,
    map: textureSignature(textured.map),
    emissiveMap: textureSignature(textured.emissiveMap),
  };
}

function meshSignature(mesh: THREE.Mesh, slabY: number): object {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return {
    name: mesh.name,
    type: mesh.type,
    instances: mesh instanceof THREE.InstancedMesh ? mesh.count : null,
    positionAttributeCount: mesh.geometry.getAttribute("position")?.count ?? 0,
    sectionCount: mesh.geometry.groups.length,
    transform: objectTransformSignature(mesh, slabY),
    materials: materials.map(materialSignature),
  };
}

function cellSignature(cell: { x: number; y: number } | undefined): string | null {
  return cell ? `${cell.x},${cell.y}` : null;
}

function staticMinimapSignature(features: MinimapFeatures): object {
  // RDL-15 owns the dynamic enemy overlay. This RDL-14 floor contract checks
  // only the cached static projection and intentionally does not read enemies.
  return {
    doors: features.doors.map(cellSignature),
    fires: features.fires.map(cellSignature),
    hazards: (features.hazards ?? []).map(cellSignature),
    keys: features.keys.map((key) => ({
      cell: cellSignature(key.cell),
      collected: key.collected,
      id: key.id,
    })),
    pickups: features.pickups.map(cellSignature),
    spawn: cellSignature(features.spawn),
    singletons: Object.fromEntries(
      MINIMAP_SINGLETONS.map((key) => [key, cellSignature(features[key])]),
    ),
  };
}

function residentFloorContract(runtime: ResidentFloorRuntime): object {
  const hazards = runtime.hazardTileSystem;
  if (!hazards || !runtime.minimapProjection) {
    throw new Error("Sunken resident-floor contract requires hazards and a minimap projection.");
  }
  runtime.root.updateMatrixWorld(true);
  const slabY = runtime.root.getWorldPosition(new THREE.Vector3()).y;
  const hazardKinds = ["fire", "ice", "toxin", "spikes"] as const;
  return {
    hazards: {
      cells: [...runtime.hazardCells].sort(),
      placements: hazards.placements.map((placement) => ({
        kind: placement.kind,
        cell: cellSignature(placement.cell),
        phase: rounded(placement.phase),
      })),
      masks: Object.fromEntries(
        hazardKinds.map((kind) => [
          kind,
          hazards.placements
            .filter((placement) => placement.kind === kind)
            .map((placement) => cellSignature(placement.cell)),
        ]),
      ),
      systemStats: {
        rootChildren: hazards.root.children.length,
        batches: hazards.root.children.map((child) =>
          child instanceof THREE.Mesh
            ? meshSignature(child, slabY)
            : {
                name: child.name,
                type: child.type,
                childCount: child.children.length,
                transform: objectTransformSignature(child, slabY),
              },
        ),
      },
    },
    effects: {
      fires: runtime.fires.map((fire) => ({
        root: objectTransformSignature(fire.root, slabY),
        flame: meshSignature(fire.flame, slabY),
        flameDetails: fire.flameDetails.map((detail) => ({
          name: detail.name,
          transform: objectTransformSignature(detail, slabY),
        })),
        // The capped practical light owns its optional halo cards. Those vary
        // by stack allocation and are covered by the separate global cap test.
        base: {
          intensity: rounded(fire.baseIntensity),
          y: rounded(fire.baseY),
          scaleY: rounded(fire.baseFlameScaleY),
          cutoffDistance: rounded(fire.cutoffDistance),
          phase: rounded(fire.phase),
          audio: Boolean(fire.audio),
        },
      })),
      ambientBeams: runtime.ambientBeams.map((beam) => ({
        transform: objectTransformSignature(beam, slabY),
        radius: beam.userData.sourceRadius,
      })),
      keyBeams: runtime.keyBeams.map((beam) => meshSignature(beam, slabY)),
    },
    minimap: staticMinimapSignature(runtime.minimapProjection.features),
  };
}

function residentContractCounts(contract: ReturnType<typeof residentFloorContract>): object {
  const value = contract as {
    hazards: { cells: unknown[]; placements: unknown[]; systemStats: { rootChildren: number } };
    effects: {
      fires: unknown[];
      ambientBeams: unknown[];
      keyBeams: unknown[];
    };
    minimap: {
      doors: unknown[];
      fires: unknown[];
      hazards: unknown[];
      keys: unknown[];
      pickups: unknown[];
    };
  };
  return {
    hazards: {
      cells: value.hazards.cells.length,
      placements: value.hazards.placements.length,
      batches: value.hazards.systemStats.rootChildren,
    },
    effects: {
      fires: value.effects.fires.length,
      ambientBeams: value.effects.ambientBeams.length,
      keyBeams: value.effects.keyBeams.length,
    },
    minimap: {
      doors: value.minimap.doors.length,
      fires: value.minimap.fires.length,
      hazards: value.minimap.hazards.length,
      keys: value.minimap.keys.length,
      pickups: value.minimap.pickups.length,
    },
  };
}

function fingerprint(value: object): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function residentRuntimeTextures(runtime: ResidentFloorRuntime): Set<THREE.Texture> {
  const textures = new Set<THREE.Texture>();
  runtime.hazardTileSystem?.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  return textures;
}

interface TextureLifecycleRecord {
  register: number;
  unregister: number;
  dispose: number;
}

class TrackingTextureSink implements SceneTextureSink {
  readonly registry = new SceneTextureRegistry(true);
  private readonly records = new Map<THREE.Texture, TextureLifecycleRecord>();

  register<T extends THREE.Texture>(texture: T): T {
    this.record(texture).register += 1;
    this.registry.register(texture);
    return texture;
  }

  registerClone<T extends THREE.Texture>(source: THREE.Texture, texture: T): T {
    this.record(source).register += 1;
    this.record(texture).register += 1;
    this.registry.registerClone(source, texture);
    return texture;
  }

  markRenderable(texture: THREE.Texture): boolean {
    return this.registry.markRenderable(texture);
  }

  unregister(texture: THREE.Texture): boolean {
    this.record(texture).unregister += 1;
    return this.registry.unregister(texture);
  }

  lifecycle(texture: THREE.Texture): Readonly<TextureLifecycleRecord> {
    return this.record(texture);
  }

  private record(texture: THREE.Texture): TextureLifecycleRecord {
    const existing = this.records.get(texture);
    if (existing) return existing;
    const next = { register: 0, unregister: 0, dispose: 0 };
    texture.addEventListener("dispose", () => {
      next.dispose += 1;
    });
    this.records.set(texture, next);
    return next;
  }
}

interface DungeonWorldInternals {
  clear(): void;
  assets: AssetLibrary;
  staticScene: {
    cacheResidentMinimapProjection(dungeon: DungeonData, runtime: ResidentFloorRuntime): void;
  };
}

function internalsOf(world: DungeonWorld): DungeonWorldInternals {
  return world as unknown as DungeonWorldInternals;
}

const SUNKEN_ISOLATED_COUNTS: readonly object[] = [
  {
    hazards: { cells: 4, placements: 4, batches: 2 },
    effects: { fires: 13, ambientBeams: 3, keyBeams: 4 },
    minimap: { doors: 18, fires: 13, hazards: 4, keys: 4, pickups: 15 },
  },
  {
    hazards: { cells: 4, placements: 4, batches: 2 },
    effects: { fires: 13, ambientBeams: 3, keyBeams: 4 },
    minimap: { doors: 18, fires: 13, hazards: 4, keys: 4, pickups: 15 },
  },
  {
    hazards: { cells: 4, placements: 4, batches: 2 },
    effects: { fires: 14, ambientBeams: 3, keyBeams: 4 },
    minimap: { doors: 18, fires: 14, hazards: 4, keys: 4, pickups: 15 },
  },
  {
    hazards: { cells: 4, placements: 4, batches: 2 },
    effects: { fires: 13, ambientBeams: 3, keyBeams: 4 },
    minimap: { doors: 18, fires: 13, hazards: 4, keys: 4, pickups: 15 },
  },
];
// The routed sconces leave every door frame free. The signatures also
// include the lantern flames and their detail transforms on each floor.
const SUNKEN_ISOLATED_FINGERPRINTS: readonly string[] = [
  "68c34359",
  // On F2 the stair at (36,33) removes one wall seat before the seeded
  // shuffle, moving three torches, four lanterns and downstream loot.
  "0ad1ba05",
  "42ddf5b1",
  "4f03b8a4",
];

describe("resident floor effects, hazards, and minimap projections", () => {
  test("keeps all four Sunken isolated floor builds equal to the reference", () => {
    const restoreDocument = installCanvasDocument();
    const floors = sunkenMaps();
    const mood = getDungeonMood("sunken");
    try {
      const isolated = floors.map((floor) => {
        const isolatedWorld = new DungeonWorld(new THREE.Scene());
        try {
          isolatedWorld.setDungeon(floor, mood);
          const runtime = activeRuntime(isolatedWorld);
          const reserved = new Set(floor.topology?.doorways.map(({ cell }) => cellSignature(cell)));
          if (floor.floor?.index) reserved.add(cellSignature(stairLanding(floor).cell));
          const fires = runtime.minimapProjection!.features.fires;
          expect(fires.filter((cell) => reserved.has(cellSignature(cell)))).toEqual([]);
          return residentFloorContract(runtime);
        } finally {
          isolatedWorld.dispose();
        }
      });
      // Both runs must match the same frozen reference. Check the sequential
      // rebuilds during the texture lifecycle test to avoid four duplicate builds.
      expect(isolated.map(residentContractCounts)).toEqual([...SUNKEN_ISOLATED_COUNTS]);
      expect(isolated.map(fingerprint)).toEqual([...SUNKEN_ISOLATED_FINGERPRINTS]);
    } finally {
      restoreDocument();
    }
  });

  test("matches all four Sunken layers on rebuild and releases textures once across clear and double dispose", () => {
    const restoreDocument = installCanvasDocument();
    const textureSink = new TrackingTextureSink();
    const world = new DungeonWorld(new THREE.Scene(), { textureRegistry: textureSink });
    try {
      const floors = sunkenMaps();
      const internals = internalsOf(world);
      const surfaces = internals.assets.getBiomeSurfaces("sunken");
      const sharedTextures = [surfaces.wall.albedo, surfaces.floor.albedo, surfaces.ceiling.albedo];

      const residentTextures = new Set<THREE.Texture>();
      const rebuilt = [];
      for (const floor of floors) {
        world.setDungeon(floor, getDungeonMood("sunken"));
        const runtime = activeRuntime(world);
        expect(runtime.hazardTileSystem).not.toBeNull();
        rebuilt.push(residentFloorContract(runtime));
        const textures = residentRuntimeTextures(runtime);
        expect(textures.size).toBe(2);
        for (const texture of textures) residentTextures.add(texture);
      }
      expect(rebuilt.map(fingerprint)).toEqual([...SUNKEN_ISOLATED_FINGERPRINTS]);
      expect(rebuilt.map(residentContractCounts)).toEqual([...SUNKEN_ISOLATED_COUNTS]);
      expect(residentTextures.size).toBe(8);
      const sharedLifecyclesAfterBuild = sharedTextures.map((texture) => ({
        ...textureSink.lifecycle(texture),
      }));
      expect(textureSink.registry.diagnostics().registered).toBeGreaterThan(0);

      internals.clear();
      for (const texture of residentTextures) {
        expect(textureSink.lifecycle(texture)).toEqual({ register: 1, unregister: 1, dispose: 1 });
      }
      for (const [index, texture] of sharedTextures.entries()) {
        expect(textureSink.registry.has(texture)).toBe(true);
        expect(textureSink.lifecycle(texture)).toEqual(sharedLifecyclesAfterBuild[index]);
      }

      world.dispose();
      world.dispose();
      for (const texture of residentTextures) {
        expect(textureSink.lifecycle(texture)).toEqual({ register: 1, unregister: 1, dispose: 1 });
      }
      for (const [index, texture] of sharedTextures.entries()) {
        expect(textureSink.lifecycle(texture)).toEqual({
          ...sharedLifecyclesAfterBuild[index],
          unregister: 1,
          dispose: 1,
        });
      }
      expect(textureSink.registry.diagnostics().registered).toBe(0);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("preserves a floor-three build failure while fully releasing partial Sunken textures", () => {
    const restoreDocument = installCanvasDocument();
    const textureSink = new TrackingTextureSink();
    const world = new DungeonWorld(new THREE.Scene(), { textureRegistry: textureSink });
    try {
      const floors = sunkenMaps();
      const mood = getDungeonMood("sunken");
      const internals = internalsOf(world);
      // Warm the long-lived world-owned assets first. The partial build must
      // return exactly to this registry baseline, not merely to an empty scene.
      // The third map introduces four wall-art maps cached for the life of the world.
      for (const floor of floors.slice(0, 3)) world.setDungeon(floor, mood);
      internals.clear();
      const registryBaseline = textureSink.registry.diagnostics().registered;
      const staticScene = internals.staticScene;
      const originalCacheProjection = staticScene.cacheResidentMinimapProjection;
      const buildFailure = new Error("RDL14 synthetic floor-three build failure");
      const cleanupFailure = new Error("RDL14 synthetic hazard texture dispose failure");
      const partialTextures = new Set<THREE.Texture>();
      let injected = false;
      staticScene.cacheResidentMinimapProjection = (dungeon, runtime) => {
        originalCacheProjection.call(staticScene, dungeon, runtime);
        for (const texture of residentRuntimeTextures(runtime)) partialTextures.add(texture);
        if (runtime.floorIndex !== 2) return;
        const target = [...residentRuntimeTextures(runtime)][0];
        if (!target)
          throw new Error("Expected a floor-three runtime texture to inject cleanup failure.");
        let throwOnce = true;
        target.addEventListener("dispose", () => {
          if (!throwOnce) return;
          throwOnce = false;
          throw cleanupFailure;
        });
        injected = true;
        throw buildFailure;
      };

      let thrown: unknown;
      try {
        for (const floor of floors) world.setDungeon(floor, mood);
      } catch (error) {
        thrown = error;
      } finally {
        staticScene.cacheResidentMinimapProjection = originalCacheProjection;
      }

      expect(injected).toBe(true);
      expect(thrown).toBe(buildFailure);
      // The failure occurs while floor index 2 is resident; all three partial
      // runtime texture sets must be released, including the throwing map.
      expect(partialTextures.size).toBe(6);
      for (const texture of partialTextures) {
        expect(textureSink.lifecycle(texture)).toEqual({ register: 1, unregister: 1, dispose: 1 });
      }
      expect(textureSink.registry.diagnostics().registered).toBe(registryBaseline);

      const rebuilt = floors.map((floor) => {
        world.setDungeon(floor, mood);
        return activeRuntime(world);
      });
      expect(rebuilt).toHaveLength(4);
      expect(new Set(rebuilt).size).toBe(4);

      world.dispose();
      expect(textureSink.registry.diagnostics().registered).toBe(0);
    } finally {
      world.dispose();
      restoreDocument();
    }
  });

  test("refreshes hazards, effects and minimap keys on every map", () => {
    const restoreDocument = installCanvasDocument();
    const world = new DungeonWorld(new THREE.Scene());
    try {
      for (const floor of sunkenMaps()) {
        world.setDungeon(floor, getDungeonMood("sunken"));
        const runtime = activeRuntime(world);
        const hazards = runtime.hazardTileSystem!;
        const features = world.getMinimapFeatures();
        expect(features).toBe(runtime.minimapProjection!.features);
        expect(features.keys).toHaveLength(4);
        expect(
          hazards.root.parent === runtime.root || hazards.root.parent === runtime.detailRoot,
        ).toBe(true);
        const label = floor.seed;
        hazards.sample = () => scriptedSurfaceEffect(label);
        const position = new THREE.Vector3(0, 1.5, 0);
        expect(world.update(0.016, position, false).surfaceEffect.label).toBe(label);
        world.updateEffects(0.016, position);
        expect(runtime.fixedSceneEffects.diagnostics.gateBeamUpdates).toBe(1);
        expect(world.getMinimapFeatures()).toBe(features);
      }
    } finally {
      world.dispose();
      restoreDocument();
    }
  });
});
