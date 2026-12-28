import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  createFirstPersonTorch,
  FIRST_PERSON_TORCH_POSE,
  FIRST_PERSON_TORCH_SCALE,
} from "../src/player/FirstPersonTorch";
import { getDungeonMood } from "../src/systems/DungeonMood";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import {
  isNoiseFlameMaterial,
  setNoiseFlameLean,
  setNoiseFlameWind,
} from "../src/world/ProceduralFlameVfx";

const cosmeticMotion = { motionScale: 1, swayYaw: 0, swayPitch: 0, landingDip: 0 };

describe("first-person hand torch", () => {
  test("adapts the wall-torch sculpt without masonry mount or sconce light", () => {
    const torch = createFirstPersonTorch(createDungeonMaterials({ compact: true }));
    expect(torch.root.name).toBe("First-person hand torch");
    expect(torch.root.scale.x).toBeCloseTo(FIRST_PERSON_TORCH_SCALE, 5);
    expect(torch.root.position.x).toBeCloseTo(FIRST_PERSON_TORCH_POSE.position.x, 5);
    expect(FIRST_PERSON_TORCH_POSE.position.x).toBeGreaterThan(0.35);
    const body = torch.root.getObjectByName("Torch body") as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >;
    expect(body.material.map).toBeInstanceOf(THREE.Texture);
    expect(body.geometry.index?.count).toBe(2750 * 3);
    expect(torch.root.getObjectByName("Torch wall plate")).toBeUndefined();
    expect(torch.root.getObjectByName("Torch scroll bracket")).toBeUndefined();
    expect(torch.root.getObjectByName("Wall contact socket")).toBeUndefined();
    expect(torch.root.getObjectByName("Torch wall glow card")).toBeUndefined();
    expect(torch.root.getObjectByName("Wall torch radial point light")).toBeUndefined();
    expect(torch.flame.visible).toBe(true);
    torch.dispose();
  });

  test("mounts in the scene (not on the camera) and bobbles while moving", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    const torch = createFirstPersonTorch();
    torch.attach(camera, scene);
    expect(scene.children).toContain(torch.root);
    expect(camera.children).not.toContain(torch.root);

    const restY = torch.root.position.y;
    torch.update(1 / 30, 1.2, {
      ...cosmeticMotion,
      moving: true,
      sprinting: false,
      stridePhase: Math.PI / 2,
      grounded: true,
      velocityX: 0,
      velocityZ: 0,
    });
    expect(torch.root.position.y).not.toBeCloseTo(restY, 5);

    // Even with bob disabled, lower through the bottom edge, never off to the side.
    const grip = new THREE.Vector3();
    const hand = torch.root.getObjectByName("Torch hand")!;
    for (const [lookDown, visible] of [
      [1, false],
      [0.18, false],
      [0, true],
      [0.18, true],
    ] as const) {
      for (let i = 0; i < 8; i++) {
        torch.update(1 / 30, 2, {
          ...cosmeticMotion,
          motionScale: 0,
          lookDown,
          moving: false,
          sprinting: false,
          stridePhase: 0,
          grounded: true,
          velocityX: 0,
          velocityZ: 0,
        });
      }
      grip.copy(torch.root.position).project(camera);
      expect(grip.x).toBeGreaterThan(0);
      expect(grip.x).toBeLessThan(1);
      expect(grip.y < -1).toBe(!visible);
      expect(hand.visible).toBe(visible);
      expect(torch.lightOffset.x).toBeGreaterThan(0);
      expect(torch.lightOffset.z).toBeLessThan(0);
    }

    // Compare the total blue and red light on each part as the same
    // held torch moves from a warm map to an icy one.
    for (const mood of ["ancient", "frost"] as const) {
      torch.setMood(getDungeonMood(mood));
      const mesh = torch.root.getObjectByName("Torch body") as THREE.Mesh;
      const tones = mesh.geometry.getAttribute("color");
      const position = mesh.geometry.getAttribute("position");
      const warmth = [0, 0, 0];
      for (let i = 0; i < tones.count; i++) {
        const y = position.getY(i);
        const zone = y < 0.47 ? 0 : y < 0.74 ? 1 : 2;
        warmth[zone] = warmth[zone]! + tones.getX(i) - tones.getZ(i);
      }
      for (const value of warmth) {
        expect(value).toBeGreaterThan(0);
      }
    }
    torch.setMood(getDungeonMood("molten"));
    torch.setWarmupVisible(true);
    expect(torch.root.visible).toBe(true);
    expect(torch.flame.visible).toBe(true);
    torch.setWarmupVisible(false);
    torch.setVisible(false);
    expect(torch.root.visible).toBe(false);
    torch.dispose();
    expect(scene.children).not.toContain(torch.root);
  });

  test("flame tips opposite walk direction and drives ember wind", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.6, -1);
    const torch = createFirstPersonTorch(createDungeonMaterials({ compact: true }));
    torch.attach(camera, scene);

    const idle = {
      ...cosmeticMotion,
      moving: false,
      sprinting: false,
      stridePhase: 0,
      grounded: true,
      velocityX: 0,
      velocityZ: 0,
    };
    torch.setMood(getDungeonMood("frost"));
    torch.update(1 / 30, 0, idle);
    // Compare the range over a full second. Two endpoints can be at
    // the same height while the tip has moved several times in between.
    const heights: number[] = [];
    const offsets: number[] = [];
    for (let i = 1; i <= 30; i += 1) {
      torch.update(1 / 30, i / 30, idle);
      heights.push(torch.flame.scale.y);
      offsets.push(torch.lightOffset.y);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.08);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(0.004);
    const restPitch = torch.flame.rotation.x;
    const restRoll = torch.flame.rotation.z;
    const wick = torch.root.getObjectByName("Torch flame socket")!;
    const root = wick.position.clone();
    const rings = torch.flame.geometry.getAttribute("position");
    expect(torch.flame.position.equals(root)).toBe(true);
    expect(
      new THREE.Box3().setFromBufferAttribute(rings as THREE.BufferAttribute).max.z,
    ).toBeGreaterThan(0.1);
    const tip = rings.getX(0);

    for (let i = 0; i < 24; i += 1) {
      torch.update(1 / 30, i * 0.033, {
        ...cosmeticMotion,
        moving: true,
        sprinting: false,
        stridePhase: i * 0.4,
        grounded: true,
        velocityX: -4.2,
        velocityZ: 0,
      });
    }
    expect(torch.flame.rotation.z).toBeLessThan(restRoll);
    expect(torch.flame.position.equals(root)).toBe(true);
    expect(rings.getX(0)).toBeGreaterThan(tip);

    const flameMaterial = Array.isArray(torch.flame.material)
      ? torch.flame.material[0]
      : torch.flame.material;
    expect(isNoiseFlameMaterial(flameMaterial)).toBe(true);
    expect(flameMaterial.depthTest).toBe(true);
    const leanHandles = (flameMaterial as THREE.ShaderMaterial).userData?.noiseFlameHandles as
      | { uLean: { value: number } }
      | undefined;
    if (leanHandles?.uLean) {
      expect(leanHandles.uLean.value).toBeGreaterThan(0);
    }

    const emberHandles = flameMaterial.userData.emberHandles as
      | { uWind: { value: THREE.Vector2 } }
      | undefined;
    expect(emberHandles?.uWind).toBeDefined();
    expect(emberHandles!.uWind.value.x).toBeGreaterThan(0);

    for (let i = 0; i < 24; i += 1) {
      torch.update(1 / 30, 1 + i * 0.033, {
        ...cosmeticMotion,
        moving: true,
        sprinting: true,
        stridePhase: i * 0.4,
        grounded: true,
        velocityX: 0,
        velocityZ: -5.5,
      });
    }
    expect(torch.flame.rotation.x).toBeGreaterThan(restPitch);
    expect(emberHandles!.uWind.value.y).toBeGreaterThan(0);

    const runningPitch = torch.flame.rotation.x;
    const runningRoll = torch.flame.rotation.z;
    torch.update(1 / 60, 2, { ...idle, swayYaw: 0.07 });
    expect(torch.flame.rotation.x).toBeGreaterThan(0);
    expect(torch.flame.rotation.x).toBeLessThan(runningPitch);
    expect(torch.flame.rotation.z).toBeGreaterThan(runningRoll);
    torch.update(1 / 60, 2 + 1 / 60, { ...idle, swayYaw: 0.07 });
    expect(torch.flame.rotation.z).toBeGreaterThan(restRoll);
    for (let i = 0; i < 60; i++) torch.update(1 / 60, 2 + (i + 2) / 60, idle);
    expect(torch.flame.rotation.x).toBeCloseTo(0, 4);
    expect(torch.flame.rotation.z).toBeCloseTo(0, 4);
    torch.update(1 / 30, 3, { ...idle, motionScale: 0, velocityX: 5, swayYaw: 0.07 });
    expect(torch.flame.rotation.z).toBe(0);
    expect(rings.getX(0)).toBeCloseTo(0, 5);
    expect(torch.flame.position.equals(root)).toBe(true);

    expect(setNoiseFlameLean(flameMaterial, 0.2)).toBe(true);
    expect(setNoiseFlameWind(flameMaterial, 0.1, -0.05)).toBe(true);

    // Face a bare wall at the player's collision radius. The release loses
    // the wall probe as soon as the wick goes out.
    const body = torch.root.getObjectByName("Torch body")!;
    const glove = torch.root.getObjectByName("Torch hand")!;
    for (const age of [-1, 0.12]) {
      const lit = age < 0 ? 1 : 0;
      torch.update(1 / 30, 2, idle, lit, 1, 0, lit, lit * 5, age);
      torch.root.updateMatrixWorld();
      for (const mesh of [body, glove]) {
        expect(new THREE.Box3().setFromObject(mesh, true).min.z).toBeGreaterThan(-0.32);
      }
    }
    torch.dispose();
  });
});
