import { attachEye } from "../src/world/AncientScenery";
import { eyeSeats, planSupplies } from "../src/game/ItemRules";
import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  advanceBite,
  openChest,
  beginChestRewardReveal,
  CHEST_LID_OPEN_RADIANS,
  CHEST_REWARD_RISE,
  chestLidSwing,
  updateChestPresentation,
} from "../src/world/ChestPresentation";
import {
  PICKUP_COLLECT_DURATION,
  updateCollectedPickupMotion,
} from "../src/world/PickupMotionPresentation";
import type { StaticChestActor, StaticPickupActor } from "../src/world/StaticDungeonScene";

function fakeChest(opened: boolean): StaticChestActor {
  const root = new THREE.Group();
  const lid = new THREE.Group();
  const rewardObject = new THREE.Object3D();
  const reward: StaticPickupActor = {
    floorIndex: 0,
    kind: "resolve",
    object: rewardObject,
    collected: false,
    collectTime: 0,
    collectOriginX: 0,
    collectOriginY: 0,
    collectOriginZ: 0,
    available: false,
    revealTime: 0,
    baseY: 1,
    baseScale: new THREE.Vector3(1, 1, 1),
  };
  return {
    id: "chest-test",
    root,
    lid,
    reward,
    opened,
    openness: opened ? 0.1 : 0,
    runtimeBatch: null,
  };
}

describe("ChestPresentation", () => {
  test("seeded eyes avoid curses and bite once before yielding even the flask", () => {
    const pool = Array.from({ length: 7 }, (_, i) => ({
      id: String(i),
      reward: { kind: i < 2 ? "spin-curse" : "resolve" },
    }));
    const seats = eyeSeats("tomb", pool);
    expect(seats).toEqual(eyeSeats("tomb", pool));
    expect(seats.length).toBe(2);
    expect(seats.every((id) => Number(id) >= 2)).toBe(true);
    const chest = fakeChest(false);
    chest.eye = attachEye(chest);
    openChest(chest);
    expect(advanceBite(chest, 0.23, false)).toBe(false);
    expect(chest.openness).toBeGreaterThan(0.5);
    expect(advanceBite(chest, 0.1, false)).toBe(true);
    expect(chest.reward.available).toBe(false);
    expect(advanceBite(chest, 0.12, false)).toBe(false);
    expect(chest.eye.eye.visible).toBe(false);
    updateChestPresentation(chest, 0.55);
    expect(chest.reward.available).toBe(true);
    expect(chest.reward.autoCollect).toBe(true);
    for (let i = 0; i < 32; i++) {
      const first = planSupplies(String(i), true);
      expect(first.includes("shell-box")).toBe(false);
      expect(first.filter((k) => k === "shell").length).toBeLessThanOrEqual(1);
    }
  });
  test("damps lid open rotation when opened", () => {
    const chest = fakeChest(true);
    updateChestPresentation(chest, 0.5);
    expect(chest.openness).toBeGreaterThan(0.1);
    expect(chest.lid.rotation.x).toBeCloseTo(
      CHEST_LID_OPEN_RADIANS * chestLidSwing(chest.openness),
      5,
    );
  });

  test("beginChestRewardReveal tucks the reward for the rise", () => {
    const chest = fakeChest(true);
    beginChestRewardReveal(chest);
    expect(chest.reward.revealTime).toBe(0);
    expect(chest.reward.object.position.y).toBeCloseTo(chest.reward.baseY - CHEST_REWARD_RISE, 5);
  });

  test("keeps health over the chest while the map flies to the player in the parent-local frame", () => {
    const residentRoot = new THREE.Group();
    residentRoot.position.y = 8.8;
    const object = new THREE.Group();
    object.position.set(1, 0.5, 2);
    residentRoot.add(object);
    const pickup: StaticPickupActor = {
      floorIndex: 1,
      kind: "map",
      object,
      collected: true,
      collectTime: 0,
      collectOriginX: 1,
      collectOriginY: 0.5,
      collectOriginZ: 2,
      available: true,
      revealTime: 1,
      baseY: 0.5,
      baseScale: new THREE.Vector3(1, 1, 1),
    };

    const health = fakeChest(true).reward;
    residentRoot.add(health.object);
    const player = new THREE.Vector3(5, 10, 6);
    updateCollectedPickupMotion(health, { player, elapsed: 0, delta: 0.27 });
    expect(health.object.position.x).toBe(health.collectOriginX);
    expect(health.object.position.z).toBe(health.collectOriginZ);
    expect(health.object.scale.x).toBeGreaterThan(0);
    expect(health.object.scale.x).toBeLessThan(health.baseScale.x);
    expect(updateCollectedPickupMotion(health, { player, elapsed: 0.36, delta: 0.09 })).toBe(true);

    updateCollectedPickupMotion(pickup, {
      player,
      elapsed: 0,
      delta: PICKUP_COLLECT_DURATION,
    });

    expect(object.position.x).toBeCloseTo(5, 5);
    expect(object.position.y).toBeCloseTo(1.08, 5);
    expect(object.position.z).toBeCloseTo(6, 5);
    expect(object.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(9.88, 5);
  });
});
