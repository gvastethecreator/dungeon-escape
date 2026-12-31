import { attachEye } from "../src/world/AncientScenery";
import { eyeSeats, planSupplies } from "../src/game/ItemRules";
import { applyPickupToRunPowers, createRunPowerRuntime } from "../src/game/RunPowerRuntime";
import { reloadShotgun, tickShotgun } from "../src/game/Shotgun";
import { PlayRuntime } from "../src/game/PlayRuntime";
import {
  applyPlayStepPresentation,
  collectPlayStepPresentation,
  type PlayStepPresentationHost,
} from "../src/game/PlayStepPresentation";
import { DungeonWorld } from "../src/world/DungeonWorld";
import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  advanceBite,
  openChest,
  beginChestRewardReveal,
  CHEST_LID_OPEN_RADIANS,
  CHEST_REVEAL_SECONDS,
  CHEST_REWARD_RISE,
  chestLidSwing,
  updateChestPresentation,
} from "../src/world/ChestPresentation";
import { stockChests } from "../src/world/ChestAmmunition";
import { ItemMotion } from "../src/world/ItemMotion";
import { updateIdlePickupMotion } from "../src/world/PickupMotionPresentation";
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
    expect([0, 1, 2, 3].map((i) => eyeSeats("tomb", pool, i).length)).toEqual([0, 1, 1, 2]);
    const seats = eyeSeats("tomb", pool, 3);
    expect(seats).toEqual(eyeSeats("tomb", pool, 3));
    expect(seats.length).toBe(2);
    expect(seats.every((id) => Number(id) >= 2)).toBe(true);
    const chest = fakeChest(false);
    stockChests(
      "tomb",
      [chest],
      ["box"],
      () => new THREE.Group(),
      (box) => expect(box.id).toBe("box"),
    );
    // Approach from the hinge. Both the warning and the opening must face us.
    chest.root.rotation.y = Math.PI;
    chest.root.add(chest.lid);
    chest.lid.position.set(0, 0.6, -0.37);
    chest.eye = attachEye(chest);
    chest.eye.watch({ x: 0, y: 1.62, z: 1.52 }, 0.016, false, false);
    expect(chest.eye.eye.getWorldDirection(new THREE.Vector3()).z).toBeGreaterThan(0.7);
    openChest(chest);
    expect(advanceBite(chest, 0.23, false)).toBe(false);
    expect(chest.openness).toBeGreaterThan(0.5);
    expect(chest.lid.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(1);
    expect(advanceBite(chest, 0.1, false)).toBe(true);
    expect(chest.reward.available).toBe(false);
    expect(advanceBite(chest, 0.12, false)).toBe(false);
    expect(chest.eye.eye.visible).toBe(true);
    expect(chest.eye.fangs.visible).toBe(true);
    updateChestPresentation(chest, CHEST_REVEAL_SECONDS);
    expect(chest.reward.available).toBe(true);
    expect(chest.reward.autoCollect).toBe(true);
    updateChestPresentation(chest, 0.016);
    expect(chest.openness).toBeCloseTo(1);
    expect(chest.ammunition?.available).toBe(false);
    chest.reward.collected = true;
    updateChestPresentation(chest, 0.3);
    expect(chest.ammunition?.available).toBe(true);
    for (let i = 0; i < 32; i++) {
      const first = planSupplies(String(i), true);
      expect(first.filter((k) => k === "shell-box")).toHaveLength(2);
      expect(
        planSupplies(String(i), false).filter((k) => k === "shell-box").length,
      ).toBeGreaterThanOrEqual(2);
      expect(first.filter((k) => k === "shell").length).toBeLessThanOrEqual(1);
    }
  });
  test("damps lid open rotation when opened", () => {
    const chest = fakeChest(true);
    updateChestPresentation(chest, 0.5, { x: 0, y: 1.54, z: -1.7 });
    // The raised reward clears the hinge but stays below eye level on approach.
    expect(chest.reward.object.position.y).toBeCloseTo(1.46, 5);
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

  test("reserves the chest before release and brings queued items to the camera across resident floors", () => {
    const residentRoot = new THREE.Group();
    residentRoot.position.y = 8.8;
    const object = new THREE.Group();
    object.position.set(1, 0.5, 2);
    residentRoot.add(object);
    const pickup: StaticPickupActor = {
      floorIndex: 1,
      kind: "map",
      object,
      collected: false,
      id: "map",
      collectTime: 0,
      collectOriginX: 1,
      collectOriginY: 0.5,
      collectOriginZ: 2,
      available: true,
      revealTime: 1,
      baseY: 0.5,
      baseScale: new THREE.Vector3(1, 1, 1),
    };

    const chest = fakeChest(false);
    chest.reward.id = "heart";
    residentRoot.add(chest.reward.object);
    const player = new THREE.Vector3(5, 10, 6);
    const flight = new ItemMotion();
    const tick = (delta: number, rush = false) =>
      flight.step(delta, player, undefined, undefined, false, rush).map((take) => take.pickup);
    object.add(new THREE.Mesh(new THREE.BoxGeometry()));
    const wait = (elapsed: number, reduced = false) =>
      updateIdlePickupMotion(pickup, { player, elapsed, delta: 0.01, reduced });
    wait(0);
    const angle = object.rotation.y;
    wait(0.08);
    expect(object.rotation.y).toBe(angle);
    wait(0.084);
    expect(object.rotation.y - angle).toBeCloseTo(Math.PI / 24);
    wait(0.12, true);
    expect(object.position.y).toBe(pickup.baseY);
    openChest(chest);
    flight.reserve(chest.reward, chest);
    flight.reserve(pickup);
    expect(flight.snapshot().reserved).toEqual(["heart", "map"]);
    expect(tick(0.2)).toHaveLength(0);
    updateChestPresentation(chest, 0.45);
    expect(tick(0.45)).toHaveLength(0);
    expect(chest.reward.object.position.y).toBe(chest.reward.baseY);
    expect(tick(0.23)).toHaveLength(0);
    expect(flight.hold?.pickup).toBe(chest.reward);
    expect(chest.reward.object.position.z).toBeCloseTo(5.2);
    // The map was ready first. Its effect is due while the chest is still in view.
    expect(tick(1)).toEqual([pickup]);
    const reward = chest.reward.object;
    const projected = () => reward.scale.x / (player.z - reward.position.z);
    const held = projected();
    expect(tick(0.14)).toHaveLength(0);
    expect(reward.position.z).toBeGreaterThan(5.2);
    expect(projected()).toBeGreaterThanOrEqual(held);
    expect(tick(0.16)).toEqual([chest.reward]);
    expect(tick(0.24, true)).toHaveLength(0);
    expect(object.position.x).toBeCloseTo(5);
    expect(object.position.y).toBeCloseTo(10 - 8.8 - 0.8 * 0.046 * Math.tan((Math.PI * 35) / 180));
    expect(object.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(5.2);
    expect(tick(0.5)).toHaveLength(0);
    expect(flight.waiting).toBe(false);

    const pair = [fakeChest(true), fakeChest(true)];
    stockChests(
      "pair",
      pair,
      ["a", "b"],
      () => new THREE.Group(),
      () => {},
    );
    for (const c of pair) {
      c.reward.collected = true;
      updateChestPresentation(c, 0.25);
      flight.reserve(c.ammunition!);
    }
    expect(flight.reservedShells).toBe(8);
    for (const [index, c] of pair.entries()) {
      const box = c.ammunition!;
      const firing = index === 1;
      tick(0.01);
      tick(0.22, firing);
      const held = box.object.position.clone();
      expect(tick(1, firing)).toHaveLength(0);
      expect(box.object.position.distanceTo(held)).toBeCloseTo(0);
      expect(tick(0.15)).toHaveLength(0);
      expect(box.object.position.x).toBeGreaterThan(held.x);
      // Both boxes became available together. Only their visuals take turns.
      expect(tick(0.16)).toEqual(index === 0 ? pair.map((item) => item.ammunition!) : []);
      expect(box.reserved).toBe(false);
      expect(flight.reservedShells).toBe(0);
    }
    expect(flight.waiting).toBe(false);

    // Reloading makes room for one round just before crossing to the next floor.
    const powers = createRunPowerRuntime();
    const gun = powers.shotgun;
    Object.assign(gun, { armed: true, shells: 5, spare: 17 });
    reloadShotgun(gun);
    tickShotgun(gun, 0.5);
    expect([gun.shells, gun.spare]).toEqual([6, 16]);
    flight.reserve(pair[1]!.ammunition!);
    tick(0.01);
    tick(0.22);
    flight.clear(powers);
    expect([gun.shells, gun.spare]).toEqual([6, 17]);
    expect(flight.reservedShells).toBe(0);

    // Combat keeps the original 0.42 + 0.30 s contact, even during the longer hold.
    for (const kind of ["resolve", "time-freeze"] as const) {
      const c = fakeChest(true);
      c.reward.kind = kind;
      c.reward.id = kind;
      updateChestPresentation(c, 0.5);
      flight.reserve(c.reward, c);
      tick(0.01, true);
      expect(tick(0.71, true)).toHaveLength(0);
      expect(tick(0.01, true)).toEqual([c.reward]);
      expect(flight.snapshot().reserved).toEqual([]);
      expect(flight.waiting).toBe(true);
      expect(tick(0.49, true)).toHaveLength(0);
      expect(tick(0.32, true)).toHaveLength(0);
      expect(flight.waiting).toBe(false);
    }

    // At 60 Hz the protection is due 72 frames after opening, even while another
    // reward occupies the hands. Reloading from a full pouch admits the next box.
    flight.restoreSeen(["shell-box"]);
    const grips: string[] = [];
    for (const kind of ["resolve", "time-freeze"] as const) {
      for (const boxFirst of [true, false]) {
        const frames: number[] = [];
        const ammoFrames: number[] = [];
        const c = fakeChest(false);
        c.reward.id = c.reward.kind = kind;
        const opened = boxFirst ? 36 : 0;
        const reload = boxFirst ? 0 : 36;
        const box = { ...pair[0]!.ammunition! };
        Object.assign(gun, { armed: true, shells: 5, spare: 17 });
        const dt = 1 / 60;
        for (let frame = 0; frame < 260; frame++) {
          if (frame === reload) reloadShotgun(gun);
          else tickShotgun(gun, dt);
          if (gun.spare < 17 && !box.reserved && !box.collected) flight.reserve(box);
          if (frame === opened) {
            openChest(c);
            flight.reserve(c.reward, c);
          } else if (c.opened) updateChestPresentation(c, dt);
          for (const award of tick(dt, true)) {
            award.collected = true;
            if (award === c.reward) frames.push(frame - opened);
            if (award === box) ammoFrames.push(frame - reload);
            applyPickupToRunPowers(powers, award.kind);
          }
          if (flight.hold) grips.push(flight.hold.pickup.kind);
        }
        expect(frames).toEqual([72]);
        expect(ammoFrames).toEqual([120]);
        expect([gun.shells, gun.spare]).toEqual([6, 17]);
        expect(flight.waiting).toBe(false);
      }
    }

    // Opening 12 frames later makes both awards due on frame 120.
    const world = new DungeonWorld(new THREE.Scene());
    const atChest = new THREE.Vector3(0, 1.54, 1);
    const old = fakeChest(true);
    const next = fakeChest(false);
    next.id = "next";
    next.reward.id = "flask";
    stockChests(
      "late",
      [old],
      ["extra"],
      () => new THREE.Group(),
      () => {},
    );
    Object.assign(world, {
      nearestThreatDistance: () => 3,
      activeFloorRuntime: {
        root: new THREE.Group(),
        chests: [old, next],
        pickups: [old.reward, old.ammunition, next.reward],
        fires: [],
        doors: [],
      },
    });
    const run = new PlayRuntime(world);
    run.restore({ ...run.snapshot(), resolve: 20 });
    old.reward.collected = true;
    world.itemMotion.restoreSeen(["shell-box"]);
    Object.assign(world.powers.shotgun, { armed: true, shells: 5, spare: 17 });
    reloadShotgun(world.powers.shotgun);
    const sounds: string[] = [];
    const breaks: string[] = [];
    const host: Partial<PlayStepPresentationHost> = {
      playPickup: ({ kind }) => sounds.push(kind),
      breakPickup: (kind) => breaks.push(kind),
      showPickupFeedback() {},
      flash() {},
      updateResolve() {},
    };
    for (let frame = 1; frame <= 220; frame++) {
      const { worldUpdate, effects } = run.step({
        delta: 1 / 60,
        player: atChest,
        atExit: false,
        openGateLeadsToEscape: false,
      });
      if (frame === 48) {
        openChest(next);
        world.itemMotion.reserve(next.reward, next);
      }
      if (worldUpdate?.collectedPickup) {
        expect(frame).toBe(120);
        applyPlayStepPresentation(
          collectPlayStepPresentation(worldUpdate, effects),
          host as PlayStepPresentationHost,
        );
      }
    }
    expect([world.shotgunShells, world.spareShells]).toEqual([6, 17]);
    expect({ sounds, breaks, grips }).toEqual({
      sounds: ["shell-box", "resolve"],
      breaks: ["shell-box", "resolve"],
      grips: ["resolve", "resolve", "time-freeze", "time-freeze"],
    });
  });
});
