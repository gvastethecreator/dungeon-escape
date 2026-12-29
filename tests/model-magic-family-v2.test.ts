import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { createRoomProp } from "../src/world/RoomPropFactory";
import {
  createSunMedallion,
  createResolveFlask,
  createTimeFreezeRelic,
} from "../src/world/ItemFactory";
import { createKey } from "../src/world/KeyKit";
import {
  KEY_BIOME_PROFILES,
  KEY_BIOME_SHADER_FACTORY_ID,
  keyBiomeFlightEmissive,
  keyBiomeHoldEmissive,
  keyBiomeIdleEmissive,
} from "../src/world/KeyBiomeFinish";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import { getShaderProgramModeRegistry } from "../src/systems/ShaderProgramMode";
import { KEY_ORDER } from "../src/ui/copy";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes.push(object);
  });
  return meshes;
}

function triangleCount(root: THREE.Object3D): number {
  return Math.round(
    meshesOf(root).reduce((total, part) => {
      const positions = part.geometry.getAttribute("position");
      return total + (part.geometry.index ? part.geometry.index.count / 3 : positions.count / 3);
    }, 0),
  );
}

function boundsSize(root: THREE.Object3D): THREE.Vector3 {
  return new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
}

function countNamed(root: THREE.Object3D, name: string): number {
  let count = 0;
  root.traverse((object) => {
    if (object.name === name) count += 1;
  });
  return count;
}

function materialCount(root: THREE.Object3D): number {
  const materials = new Set<THREE.Material>();
  for (const part of meshesOf(root)) {
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      materials.add(material);
    }
  }
  return materials.size;
}

function expectFiniteUv(part: THREE.Mesh): void {
  const uv = part.geometry.getAttribute("uv");
  expect(uv).toBeDefined();
  let minU = Number.POSITIVE_INFINITY;
  let maxU = Number.NEGATIVE_INFINITY;
  let minV = Number.POSITIVE_INFINITY;
  let maxV = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < uv.count; index += 1) {
    const u = uv.getX(index);
    const v = uv.getY(index);
    expect(Number.isFinite(u)).toBe(true);
    expect(Number.isFinite(v)).toBe(true);
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  expect(maxU - minU).toBeGreaterThan(0.01);
  expect(maxV - minV).toBeGreaterThan(0.01);
}

function expectUsefulUv(part: THREE.Mesh): void {
  const uv = part.geometry.getAttribute("uv");
  expect(uv).toBeDefined();
  let minU = Number.POSITIVE_INFINITY;
  let maxU = Number.NEGATIVE_INFINITY;
  let minV = Number.POSITIVE_INFINITY;
  let maxV = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < uv.count; index += 1) {
    const u = uv.getX(index);
    const v = uv.getY(index);
    expect(Number.isFinite(u)).toBe(true);
    expect(Number.isFinite(v)).toBe(true);
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  expect(minU).toBeGreaterThanOrEqual(0);
  expect(maxU).toBeLessThanOrEqual(1);
  expect(minV).toBeGreaterThanOrEqual(0);
  expect(maxV).toBeLessThanOrEqual(1);
  expect(maxU - minU).toBeGreaterThan(0.4);
  expect(maxV - minV).toBeGreaterThan(0.8);
  const index = part.geometry.index;
  const count = index?.count ?? uv.count;
  expect(count % 3).toBe(0);
  for (let triangle = 0; triangle < count; triangle += 3) {
    const a = index?.getX(triangle) ?? triangle;
    const b = index?.getX(triangle + 1) ?? triangle + 1;
    const c = index?.getX(triangle + 2) ?? triangle + 2;
    const u0 = uv.getX(a);
    const v0 = uv.getY(a);
    const u1 = uv.getX(b);
    const v1 = uv.getY(b);
    const u2 = uv.getX(c);
    const v2 = uv.getY(c);
    const doubledArea = Math.abs((u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0));
    expect(doubledArea).toBeGreaterThan(1e-8);
  }
}

describe("image-sculpted magic family v2", () => {
  test("resolve flask keeps a closed vessel inside an eight-rib cage", () => {
    const materials = createDungeonMaterials({ compact: true });
    const flask = createResolveFlask(materials);
    const size = boundsSize(flask);
    const bounds = new THREE.Box3().setFromObject(flask);
    const bottle = flask.getObjectByName("Faceted flask glass") as THREE.Mesh;
    const liquid = flask.getObjectByName("Resolve flask liquid") as THREE.Mesh;
    const lowerCollar = flask.getObjectByName(
      "Resolve flask lower iron bottle collar",
    ) as THREE.Mesh;
    const upperCollar = flask.getObjectByName(
      "Resolve flask bolted upper iron collar",
    ) as THREE.Mesh;
    const ribs = flask.getObjectByName("Resolve flask eight-rib iron cage") as THREE.Mesh;
    const bolts = flask.getObjectByName("Resolve flask upper collar bolts") as THREE.Mesh;
    const shield = flask.getObjectByName("Raised resolve quartered shield") as THREE.Mesh;
    const shieldLine = flask.getObjectByName("Resolve shield vertical quarter line") as THREE.Mesh;
    const shieldRivets = flask.getObjectByName("Resolve shield four iron rivets") as THREE.Mesh;
    const leftLoop = flask.getObjectByName("Left resolve flask open side loop") as THREE.Mesh;
    const stopper = flask.getObjectByName("Resolve flask broad ringed wood stopper") as THREE.Mesh;
    const halo = flask.getObjectByName("Resolve pickup halo") as THREE.Mesh;
    const solidMeshes = meshesOf(flask).filter((part) => !part.userData.vfxOnly);
    const solidMaterials = new Set<THREE.Material>();
    for (const part of solidMeshes) {
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
        solidMaterials.add(material);
      }
    }

    expect(flask.userData.reference).toContain("model-references-v2/magic/resolve-flask");
    expect(flask.userData.detailInventory).toContain("eight-rib radial iron cage");
    expect(bottle.geometry.userData).toMatchObject({
      closedProfile: true,
      radialSegments: 12,
      profileEndpointsOnAxis: true,
    });
    expect(liquid.userData.closedProfile).toBe(true);
    expect(ribs.userData).toMatchObject({
      instanceCount: 8,
      segmentsPerRib: 4,
      crossSection: "flat rectangular strap",
    });
    expect(bolts.userData.instanceCount).toBe(8);
    expect(lowerCollar).toBeDefined();
    expect(upperCollar).toBeDefined();
    expect(shield).toBeDefined();
    expect(shieldRivets.userData.instanceCount).toBe(4);
    expect(flask.getObjectByName("Left resolve flask open side loop")).toBeDefined();
    expect(flask.getObjectByName("Right resolve flask open side loop")).toBeDefined();
    expect(leftLoop.userData.opening).toBe("square through-hole");
    expect(leftLoop.rotation.y).toBe(0);
    expect(stopper.userData).toMatchObject({ ringCount: 3, closedProfile: true });
    expect(halo.userData.vfxOnly).toBe(true);
    expect(halo.castShadow).toBe(false);

    // Iron cage, collars, bolts, shield seams, and loops share one tailored
    // PBR material. The stopper and shield keep their shared wood/brass maps.
    expect(lowerCollar.material).toBe(ribs.material);
    expect(upperCollar.material).toBe(ribs.material);
    expect(bolts.material).toBe(ribs.material);
    expect(shieldLine.material).toBe(ribs.material);
    expect(shieldRivets.material).toBe(ribs.material);
    expect(leftLoop.material).toBe(ribs.material);
    expect((stopper.material as THREE.MeshStandardMaterial).map).toBe(materials.wood.map);
    expect((shield.material as THREE.MeshStandardMaterial).map).toBe(materials.brass.map);
    for (const material of solidMaterials) {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) continue;
      expect(material.roughnessMap).not.toBe(material.map);
      expect(material.normalMap).not.toBe(material.map);
      expect(material.aoMap).not.toBe(material.map);
    }
    for (const part of solidMeshes) expectFiniteUv(part);

    expect(size.y).toBeGreaterThan(0.8);
    expect(size.x).toBeGreaterThan(0.7);
    expect(size.x / size.y).toBeGreaterThan(0.85);
    expect(size.x / size.y).toBeLessThan(1.05);
    expect(size.z / size.x).toBeGreaterThan(0.75);
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(triangleCount(flask)).toBeLessThanOrEqual(3_000);
    expect(meshesOf(flask)).toHaveLength(14);
    expect(meshesOf(flask).length).toBeLessThanOrEqual(20);
    expect(solidMaterials.size).toBeLessThanOrEqual(6);
    expect(materialCount(flask)).toBeLessThanOrEqual(6);
    expect(flask.userData.sculptRuntime.sockets.pickup).toBeInstanceOf(THREE.Object3D);
    expect(flask.userData.sculptRuntime.sockets.glow).toBeInstanceOf(THREE.Object3D);
    expect(flask.userData.sculptRuntime.pivots.stopper).toBeInstanceOf(THREE.Object3D);
    expect(flask.userData.sculptRuntime.pivots.shield).toBeInstanceOf(THREE.Object3D);
    expect(flask.userData.sculptRuntime.colliders).toEqual([
      { type: "sphere", radius: 0.47, offset: [0, 0.48, 0], isTrigger: true },
    ]);
    expect(flask.userData.sculptRuntime.destructionGroups).toMatchObject({
      vessel: expect.any(THREE.Object3D),
      restraint: expect.any(THREE.Object3D),
      stopper: expect.any(THREE.Object3D),
      heraldry: expect.any(THREE.Object3D),
    });
  });

  test("time relic reads as a tall four-post iron frame with a faceted core", () => {
    const materials = createDungeonMaterials({ compact: true });
    const relic = createTimeFreezeRelic(materials);
    const size = boundsSize(relic);
    const core = relic.getObjectByName("Time freeze frozen core") as THREE.Mesh;
    const leftRail = relic.getObjectByName("Time freeze left rail") as THREE.Mesh;
    const topCap = relic.getObjectByName("Time freeze top cap") as THREE.Mesh;
    const topBezel = relic.getObjectByName("Time freeze raised brass top bezel") as THREE.Mesh;
    const iron = leftRail.material as THREE.MeshStandardMaterial;
    const brass = topBezel.material as THREE.MeshStandardMaterial;
    const postSockets = relic.getObjectByName(
      "Time freeze eight reinforced post socket blocks",
    ) as THREE.Mesh;

    expect(relic.userData.reference).toContain("model-references-v2/magic/time-freeze-relic");
    expect(relic.getObjectByName("Time freeze rear left rail")).toBeDefined();
    expect(relic.getObjectByName("Time freeze rear right rail")).toBeDefined();
    expect(relic.getObjectByName("Time freeze front rune bar")).toBeDefined();
    expect(relic.getObjectByName("Time freeze rear rune bar")).toBeDefined();
    expect(relic.getObjectByName("Time freeze eight cap bolts")).toBeDefined();
    expect(relic.getObjectByName("Time freeze recessed top socket inset")).toBeDefined();
    expect(relic.getObjectByName("Time freeze raised brass top bezel")).toBeDefined();
    const runes = relic.getObjectByName("Time freeze eight flush rune strokes") as THREE.Mesh;
    expect(runes).toBeDefined();
    expect(runes.userData.inlay).toMatchObject({
      strokeCount: 8,
      maximumRelief: 0.0065,
      flush: true,
    });
    expect(relic.getObjectByName("Time freeze minute hand")).toBeUndefined();
    expect(relic.getObjectByName("Time freeze four rune branch strokes")).toBeUndefined();
    expect(relic.getObjectByName("Time freeze front rune bar")?.userData.coreSightline).toEqual({
      openGap: [0.555, 0.935],
      clear: true,
    });
    expect(postSockets.userData).toMatchObject({
      instanceCount: 8,
      connection: "four rails joined to both cap assemblies",
    });
    expect(iron).not.toBe(materials.iron);
    expect(iron.map).toBe(materials.iron.map);
    expect(iron.normalMap).toBe(materials.iron.normalMap);
    expect(iron.roughnessMap).toBe(materials.iron.roughnessMap);
    expect(iron.emissiveMap).toBeNull();
    expect(iron.roughness).toBeGreaterThanOrEqual(0.68);
    expect(iron.roughness).toBeLessThanOrEqual(0.78);
    expect(iron.metalness).toBeGreaterThanOrEqual(0.7);
    expect(iron.envMapIntensity).toBeLessThanOrEqual(0.82);
    expect(iron.userData.finish).toBe("dominant dark rough iron with restrained cool edges");
    expect(topCap.material).toBe(iron);
    expect(postSockets.material).toBe(iron);
    expect(brass).not.toBe(materials.brass);
    expect(brass.map).toBe(materials.brass.map);
    expect(brass.normalMap).toBe(materials.brass.normalMap);
    expect(brass.roughnessMap).toBe(materials.brass.roughnessMap);
    expect(brass.emissiveMap).toBeNull();
    expect(brass.color.r).toBeGreaterThan(brass.color.b);
    expect(brass.roughness).toBeLessThanOrEqual(0.64);
    expect(brass.metalness).toBeGreaterThanOrEqual(0.64);
    expect(brass.envMapIntensity).toBeLessThanOrEqual(0.94);
    expect(brass.userData.finish).toBe("small aged brass accent hardware");
    expect(core.geometry.type).toBe("OctahedronGeometry");
    expect(boundsSize(core).x).toBeGreaterThanOrEqual(0.65);
    expect(size.y / size.x).toBeGreaterThan(1.6);
    expect(triangleCount(relic)).toBeLessThanOrEqual(1_800);
    expect(relic.userData.sculptRuntime.destructionGroups.frame).toBeDefined();
  });

  test("sun medallion presents its rays and stays inside the relic render budget", () => {
    const pickup = createSunMedallion();
    const disk = pickup.getObjectByName("Sun medallion") as THREE.Mesh;
    const size = boundsSize(disk);
    expect(size.y).toBeGreaterThan(1.4);
    expect(size.x).toBeGreaterThan(0.9);
    expect(size.z).toBeLessThan(0.3);
    expect(disk.geometry.getAttribute("color").count).toBe(
      disk.geometry.getAttribute("position").count,
    );
    expect(materialCount(pickup)).toBeLessThanOrEqual(2);
    expect(triangleCount(pickup)).toBeLessThanOrEqual(2_800);
  });

  test("four key silhouettes keep distinct geometry and bounded render cost", () => {
    const materials = createDungeonMaterials({ compact: true });
    const signatures = new Set<string>();
    const plinths = new Set<number>();
    for (const id of KEY_ORDER) {
      const { root, keyAssembly, glow, light, plinth, gaze } = createKey(id, materials);
      const body = meshesOf(keyAssembly)[0]!;
      const size = boundsSize(body);
      signatures.add(
        [body.geometry.getAttribute("position").count, size.x.toFixed(2), size.y.toFixed(2)].join(
          ":",
        ),
      );
      expect(meshesOf(keyAssembly)).toHaveLength(1);
      expect(meshesOf(root)).toHaveLength(5);
      expect(Boolean(gaze)).toBe(id === "eye");
      const base = boundsSize(plinth);
      expect(base.x).toBeCloseTo(0.76);
      expect(base.z).toBeCloseTo(0.76);
      plinths.add(plinth.geometry.getAttribute("position").count);
      expect(triangleCount(keyAssembly)).toBeLessThanOrEqual(8000);
      expect(triangleCount(root)).toBeLessThanOrEqual(10000);
      expect(materialCount(root)).toBeLessThanOrEqual(3);
      const finish = body.material as THREE.MeshStandardMaterial;
      for (const map of [finish.map, finish.normalMap, finish.emissiveMap, finish.roughnessMap]) {
        expect(map).toBeInstanceOf(THREE.Texture);
        expect(map!.magFilter).toBe(THREE.LinearFilter);
      }
      expect(finish.map).toBe(plinth.material.map);
      expect(finish.roughnessMap).toBe(finish.metalnessMap);
      expect(light.intensity).toBeLessThanOrEqual(10);
      expect(light.distance).toBeLessThanOrEqual(7);
      expect(glow.geometry).toBeInstanceOf(THREE.LatheGeometry);
      expect(boundsSize(glow).y).toBeGreaterThan(0.2);
      expect(glow.material.depthWrite).toBe(false);
      expect(plinth.material.blending).toBe(THREE.NormalBlending);
      expect(plinth.material.toneMapped).toBe(true);
      expectUsefulUv(body);
      expectUsefulUv(plinth);
    }
    expect(plinths.size).toBe(4);
    expect(signatures.size).toBe(4);
  });

  test("key and plinth biome finishes span all twelve biomes without extra draw cost or glare", () => {
    const materials = createDungeonMaterials({ compact: true });
    const biomes = listBiomeIds();
    expect(biomes).toHaveLength(12);
    expect(getShaderProgramModeRegistry().supports(KEY_BIOME_SHADER_FACTORY_ID, "glsl")).toBe(true);
    expect(getShaderProgramModeRegistry().supports(KEY_BIOME_SHADER_FACTORY_ID, "tsl")).toBe(true);
    const roughnessByBiome = new Map<string, number>();
    for (const biome of biomes) {
      expect(KEY_BIOME_PROFILES[biome]).toBeDefined();
      const key = createKey("bone", materials, biome);
      expect(meshesOf(key.root)).toHaveLength(5);
      expect(materialCount(key.root)).toBeLessThanOrEqual(3);
      expect(key.finish.userData.keyBiome).toBe(biome);
      expect(key.plinth.material.userData.keyBiome).toBe(biome);
      expect(keyBiomeIdleEmissive(biome, 1)).toBeLessThan(2.5);
      expect(keyBiomeHoldEmissive(biome, 1, 1, 1, 4, false)).toBeLessThan(3.2);
      expect(keyBiomeFlightEmissive(biome, 1, 1)).toBeLessThan(2.8);
      roughnessByBiome.set(biome, key.plinth.material.roughness);
    }
    expect(roughnessByBiome.get("ash")!).toBeGreaterThan(roughnessByBiome.get("frost")! + 0.15);
    expect(roughnessByBiome.get("ash")!).toBeGreaterThan(roughnessByBiome.get("sunken")! + 0.15);
    expect(KEY_BIOME_PROFILES.backrooms.pointLightScale).toBeLessThan(
      KEY_BIOME_PROFILES.ancient.pointLightScale,
    );
  });

  test("boss and shrine crystals use separate silhouettes and action anchors", () => {
    const materials = createDungeonMaterials({ compact: true });
    const boss = createRoomProp({ kind: "bossCrystal", x: 0, y: 0 }, materials)!;
    const shrine = createRoomProp({ kind: "shrineCrystal", x: 0, y: 0 }, materials)!;
    const bossCore = boss.getObjectByName(
      "Boss crystal single irregular large-plane blood mass",
    ) as THREE.Mesh;
    const shrineLeft = shrine.getObjectByName(
      "Shrine crystal left forked gold prong",
    ) as THREE.Mesh;
    const shrineRight = shrine.getObjectByName(
      "Shrine crystal right forked gold prong",
    ) as THREE.Mesh;

    expect(boss.userData.reference).toContain("model-references-v2/magic/boss-crystal");
    expect(shrine.userData.reference).toContain("model-references-v2/magic/shrine-crystal");
    expect(bossCore).toBeDefined();
    expect(boss.getObjectByName("Boss crystal compact inner ember")).toBeDefined();
    expect(boss.getObjectByName("Boss crystal complete closed restraint ring")).toBeDefined();
    expect(boss.getObjectByName("Boss crystal ten visible ring bolts")).toBeDefined();
    expect(boss.getObjectByName("Boss crystal complete lower cage collar")).toBeDefined();
    expect(boss.getObjectByName("Boss crystal front crown rune")).toBeDefined();
    expect(shrine.getObjectByName("Shrine crystal joined faceted gold body")).toBeDefined();
    expect(shrineLeft).toBeDefined();
    expect(shrineRight).toBeDefined();
    expect(shrine.getObjectByName("Shrine crystal left low gold satellite")).toBeDefined();
    expect(shrine.getObjectByName("Shrine crystal right low gold satellite")).toBeDefined();
    expect(shrine.getObjectByName("Shrine crystal carved front diamond rune")).toBeDefined();
    const bossFaceColors = bossCore.geometry.getAttribute("color");
    expect(bossFaceColors).toBeDefined();
    expect(bossFaceColors.getX(0)).toBeGreaterThan(bossFaceColors.getY(0) * 2);
    expect(bossCore.geometry.userData.crystalFacePalette).toHaveLength(5);
    expect(bossCore.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    const bossCrystalMaterial = bossCore.material as THREE.MeshPhysicalMaterial;
    expect(bossCrystalMaterial.transmission).toBe(0.16);
    expect(bossCrystalMaterial.thickness).toBe(0.9);
    expect(bossCrystalMaterial.clearcoat).toBe(0.22);
    expect(boss.userData.sculptRuntime.opticalDepth).toEqual({
      transmission: 0.16,
      thickness: 0.9,
      innerGlowOpacity: 0.46,
    });
    expect((shrineLeft.material as THREE.MeshStandardMaterial).color.r).toBeGreaterThan(
      (shrineLeft.material as THREE.MeshStandardMaterial).color.b * 2,
    );
    const bossUv = bossCore.geometry.getAttribute("uv");
    let bossMinU = Number.POSITIVE_INFINITY;
    let bossMaxU = Number.NEGATIVE_INFINITY;
    let bossMinV = Number.POSITIVE_INFINITY;
    let bossMaxV = Number.NEGATIVE_INFINITY;
    for (let index = 0; index < bossUv.count; index += 1) {
      bossMinU = Math.min(bossMinU, bossUv.getX(index));
      bossMaxU = Math.max(bossMaxU, bossUv.getX(index));
      bossMinV = Math.min(bossMinV, bossUv.getY(index));
      bossMaxV = Math.max(bossMaxV, bossUv.getY(index));
    }
    expect(bossMaxU - bossMinU).toBeGreaterThan(0.2);
    expect(bossMaxV - bossMinV).toBeGreaterThan(0.2);
    expect(bossMinU).toBeGreaterThanOrEqual(0);
    expect(bossMaxU).toBeLessThan(2);
    for (const name of [
      "Shrine crystal joined faceted gold body",
      "Shrine crystal left forked gold prong",
      "Shrine crystal right forked gold prong",
      "Shrine crystal left low gold satellite",
      "Shrine crystal right low gold satellite",
    ]) {
      expectUsefulUv(shrine.getObjectByName(name) as THREE.Mesh);
    }
    expect(countNamed(boss, "Boss crystal complete heavy cage post")).toBe(5);
    expect(
      (boss.getObjectByName("Boss crystal broad iron support feet") as THREE.InstancedMesh).count,
    ).toBe(5);
    expect(
      (boss.getObjectByName("Boss crystal restraint rivets") as THREE.InstancedMesh).count,
    ).toBe(5);
    expect(
      (boss.getObjectByName("Boss crystal five thick upper clamp jaws") as THREE.InstancedMesh)
        .count,
    ).toBe(5);
    const bossMiddlePlinth = boss.getObjectByName(
      "Boss crystal broken middle plinth",
    ) as THREE.Mesh;
    const bossMiddleMaterial = bossMiddlePlinth.material as THREE.MeshStandardMaterial;
    expect(bossMiddleMaterial.color.getHex()).toBe(0x9a9996);
    expect(bossMiddleMaterial.emissiveIntensity).toBe(0.028);
    const bossSeat = boss.getObjectByName("Boss crystal recessed iron seat") as THREE.Mesh;
    const bossSeatMaterial = bossSeat.material as THREE.MeshStandardMaterial;
    expect(bossSeatMaterial.metalness).toBeGreaterThan(0.65);
    expect(bossSeatMaterial.emissiveIntensity).toBe(0.035);
    expect(boss.userData.sculptRuntime.localIndirectFill).toEqual({
      loadBearingStone: 0.035,
      dressedStone: 0.028,
      blackenedIron: 0.035,
    });
    expect(countNamed(shrine, "Shrine crystal inclined ceremonial brace")).toBe(4);
    expect(
      (shrine.getObjectByName("Shrine crystal ceremonial support feet") as THREE.InstancedMesh)
        .count,
    ).toBe(4);
    expect(
      (shrine.getObjectByName("Shrine crystal ceremonial restraint rivets") as THREE.InstancedMesh)
        .count,
    ).toBe(4);
    expect(boss.getObjectByName("Boss crystal interaction socket")).toBeDefined();
    expect(shrine.getObjectByName("Shrine crystal vfx socket")).toBeDefined();
    expect(boundsSize(boss).y).toBeGreaterThan(boundsSize(shrine).y);
    expect(triangleCount(boss)).toBeGreaterThan(300);
    expect(triangleCount(shrine)).toBeGreaterThan(300);
    expect(triangleCount(boss)).toBeLessThanOrEqual(2_200);
    expect(triangleCount(shrine)).toBeLessThanOrEqual(2_200);
    expect(materialCount(boss)).toBeLessThanOrEqual(6);
    expect(materialCount(shrine)).toBeLessThanOrEqual(6);
    expect(meshesOf(boss).length).toBeLessThanOrEqual(20);
    expect(meshesOf(shrine).length).toBeLessThanOrEqual(20);
  });
});
