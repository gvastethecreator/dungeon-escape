import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { OFFENSE_POWER_KINDS, planOffensePowerKind } from "../src/game/OffensePowerPlan";
import {
  applyPickupToRunPowers,
  createRunPowerRuntime,
  isShotgunOn,
  resetRunPowerRuntime,
  restoreRunPowerRuntime,
} from "../src/game/RunPowerRuntime";
import {
  activateShotgun,
  canCollectFireShell,
  collectFireShell,
  createShotgunState,
  fillShotgunPelletDirections,
  FIRE_SHELL_CONE_COS,
  FIRE_SHELL_CONE_HALF_ANGLE,
  FIRE_SHELL_PELLET_COUNT,
  FIRE_SHELL_RANGE,
  fireShellTotal,
  isNextShotFireShell,
  isShotgunEquipped,
  restoreShotgun,
  reloadShotgun,
  SHOTGUN_CONE_COS,
  SHOTGUN_CONE_HALF_ANGLE,
  SHOTGUN_PELLET_COUNT,
  SHOTGUN_PELLET_TRAVEL_SECONDS,
  SHOTGUN_PUMP_SECONDS,
  SHOTGUN_RANGE,
  SHOTGUN_SHELLS,
  shotgunHitsEnemy,
  shotgunLookDirection,
  shotgunMuzzleWorldOrigin,
  shotgunPelletDirection,
  shotgunRackPose,
  tickShotgun,
  tryFireShotgun,
} from "../src/game/Shotgun";
import { ITEM_RULES, planFireShells } from "../src/game/ItemRules";
import { createFireShellModel } from "../src/world/Cartridge";
import {
  FIRE_BURN_LARGE_THRESHOLD,
  FIRE_BURN_THRESHOLD,
  FIRE_PATCH_ACTIVE_DAMAGE_CUTOFF,
  FIRE_PATCH_DURATION_SECONDS,
  FIRE_PATCH_MAX_ACTIVE,
  FirePatchPool,
  FireShellFlamesVfx,
  hasShotLineOfSight,
  planFirePatchSpots,
  type FireBurnEnemyPose,
} from "../src/world/FireShellFlames";
import { createFirstPersonShotgun } from "../src/player/FirstPersonShotgun";
import { createFirstPersonTorch } from "../src/player/FirstPersonTorch";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import {
  batchPumpShotgunForRuntime,
  createPumpShotgun,
  createShotgunPickup,
} from "../src/world/ShotgunFactory";
import { ShotgunBlastVfx, shotSurface } from "../src/world/ShotgunBlastVfx";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import { gridToWorld } from "../src/dungeon/gridCollision";
describe("shotgun", () => {
  test("hand models release owned resources once and preserve borrowed materials", () => {
    const materials = createDungeonMaterials({ compact: true });
    let borrowedDisposals = 0;
    for (const material of Object.values(materials))
      material.addEventListener("dispose", () => borrowedDisposals++);
    for (const create of [createFirstPersonShotgun, createFirstPersonTorch]) {
      const hand = create(materials);
      const resources = new Set<THREE.Material | THREE.BufferGeometry>();
      hand.root.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
        resources.add(object.geometry);
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          if (!material.userData.sharedDungeonMaterial) resources.add(material);
        }
      });
      const disposals = new Map<object, number>();
      for (const resource of resources)
        resource.addEventListener("dispose", () =>
          disposals.set(resource, (disposals.get(resource) ?? 0) + 1),
        );
      hand.dispose();
      hand.dispose();
      expect(disposals.size).toBe(resources.size);
      expect([...disposals.values()].every((count) => count === 1)).toBe(true);
    }
    expect(borrowedDisposals).toBe(0);
  });
  test("pickup fills six shells and fire spends one with a pump delay", () => {
    const state = createShotgunState();
    expect(isShotgunEquipped(state)).toBe(false);
    activateShotgun(state);
    expect(state.shells).toBe(SHOTGUN_SHELLS);
    expect(tryFireShotgun(state)).toBe(true);
    expect(state.shells).toBe(5);
    expect(state.pumpSeconds).toBe(SHOTGUN_PUMP_SECONDS);
    expect(tryFireShotgun(state)).toBe(false);
    tickShotgun(state, SHOTGUN_PUMP_SECONDS);
    expect(tryFireShotgun(state)).toBe(true);
    expect(state.shells).toBe(4);
  });

  test("empty tube cannot fire and restore clamps ammo", () => {
    const state = createShotgunState();
    activateShotgun(state);
    for (let shot = 0; shot < SHOTGUN_SHELLS; shot += 1) {
      expect(tryFireShotgun(state)).toBe(true);
      tickShotgun(state, SHOTGUN_PUMP_SECONDS);
    }
    expect(tryFireShotgun(state)).toBe(false);
    expect(isShotgunEquipped(state)).toBe(true);
    expect(state.spare).toBe(5);
    tickShotgun(state, 0.47);
    expect([state.shells, state.spare]).toEqual([1, 4]);
    expect(tryFireShotgun(state)).toBe(true);
    expect(state.load).toBe(0);
    restoreShotgun(state, 99, 12);
    expect(state.shells).toBe(SHOTGUN_SHELLS);
    expect(state.pumpSeconds).toBe(SHOTGUN_PUMP_SECONDS);
  });

  test("empty shotgun survives its pump, a save and a later box", () => {
    const state = createShotgunState();
    activateShotgun(state);
    for (let shot = 0; shot < SHOTGUN_SHELLS - 1; shot += 1) {
      expect(tryFireShotgun(state)).toBe(true);
      tickShotgun(state, SHOTGUN_PUMP_SECONDS);
    }
    expect(tryFireShotgun(state)).toBe(true);
    expect(state.shells).toBe(0);
    expect(state.pumpSeconds).toBe(SHOTGUN_PUMP_SECONDS);
    expect(isShotgunEquipped(state)).toBe(true);
    expect(tryFireShotgun(state)).toBe(false);
    tickShotgun(state, SHOTGUN_PUMP_SECONDS);
    expect(isShotgunEquipped(state)).toBe(true);
    const bag = createRunPowerRuntime();
    restoreRunPowerRuntime(bag, {
      items: { armed: true, spare: 0, load: 0, bitten: [], collected: [] },
    });
    expect(isShotgunOn(bag)).toBe(true);
    expect(tryFireShotgun(bag.shotgun)).toBe(false);
    applyPickupToRunPowers(bag, "shell-box");
    reloadShotgun(bag.shotgun);
    tickShotgun(bag.shotgun, 0.46);
    expect([bag.shotgun.shells, bag.shotgun.spare]).toEqual([1, 3]);

    resetRunPowerRuntime(bag, { unlimitedShotgun: true });
    expect(bag.shotgun.shells).toBe(SHOTGUN_SHELLS);
    restoreRunPowerRuntime(bag, {
      items: { armed: true, spare: 0, load: 0.3, bitten: [], collected: [] },
      shotgunShells: 0,
      shotgunPumpRemaining: 0.2,
    });
    const full = ITEM_RULES.spareLimit + ITEM_RULES.starterShells;
    tickShotgun(bag.shotgun, 0.2);
    expect([bag.shotgun.shells, bag.shotgun.load]).toEqual([0, 0.3]);
    tickShotgun(bag.shotgun, 0.3);
    expect([bag.shotgun.shells, bag.shotgun.spare]).toEqual([1, full]);
    resetRunPowerRuntime(bag);
    expect(bag.shotgun).toEqual(createShotgunState());
  });

  test("cone hitscan kills in front and misses behind or out of range", () => {
    const origin = { x: 0, y: 1.6, z: 0 };
    const forward = { x: 0, y: 0, z: -1 };
    const live = {
      defeated: false,
      scaleX: 1,
      scaleY: 1,
      phaseVisibility: 1,
      position: { x: 0, y: 1.6, z: -4 },
      baseScaleX: 1,
      baseScaleY: 1,
    };
    expect(shotgunHitsEnemy(origin, forward, live)).toBe(true);
    expect(shotgunHitsEnemy(origin, forward, { ...live, defeated: true })).toBe(false);
    expect(shotgunHitsEnemy(origin, forward, { ...live, phaseVisibility: 0.02 })).toBe(false);
    expect(shotgunHitsEnemy(origin, forward, { ...live, position: { x: 0, y: 1.6, z: 4 } })).toBe(
      false,
    );
    expect(
      shotgunHitsEnemy(origin, forward, {
        ...live,
        position: { x: 0, y: 1.6, z: -(SHOTGUN_RANGE + 2) },
      }),
    ).toBe(false);
    expect(SHOTGUN_CONE_HALF_ANGLE).toBeGreaterThan(0.2);
  });

  test("one blast can kill several enemies inside the cone", () => {
    const origin = { x: 0, y: 1.6, z: 0 };
    const forward = { x: 0, y: 0, z: -1 };
    const left = {
      defeated: false,
      scaleX: 1,
      scaleY: 1,
      phaseVisibility: 1,
      position: { x: -0.45, y: 1.6, z: -3.2 },
      baseScaleX: 1,
      baseScaleY: 1,
    };
    const right = { ...left, position: { x: 0.5, y: 1.55, z: -4.1 } };
    const far = { ...left, position: { x: 0, y: 1.6, z: -7.4 } };
    expect(shotgunHitsEnemy(origin, forward, left)).toBe(true);
    expect(shotgunHitsEnemy(origin, forward, right)).toBe(true);
    expect(shotgunHitsEnemy(origin, forward, far)).toBe(true);
  });

  test("look direction matches camera-forward YXZ", () => {
    const ahead = shotgunLookDirection(0, 0);
    expect(ahead.x).toBeCloseTo(0, 5);
    expect(ahead.y).toBeCloseTo(0, 5);
    expect(ahead.z).toBeCloseTo(-1, 5);
  });

  test("pump has distinct pull, hold, push and settle phases", () => {
    const rest = shotgunRackPose(0);
    expect(rest.dip).toBe(0);
    expect(rest.pumpSlide).toBe(0);
    const hold = shotgunRackPose(SHOTGUN_PUMP_SECONDS * 0.58);
    expect(hold.dip).toBeGreaterThan(0.85);
    expect(Math.abs(hold.pitch)).toBeLessThan(0.1);
    expect(shotgunRackPose(0.39).pumpSlide).toBe(1);
    expect(shotgunRackPose(0.27).pumpSlide).toBeLessThan(0.6);
    expect(hold.pumpSlide).toBeGreaterThan(0.85);
    const rising = shotgunRackPose(SHOTGUN_PUMP_SECONDS * 0.12);
    expect(rising.dip).toBeGreaterThan(0);
    expect(rising.dip).toBeLessThan(hold.dip);
  });

  test("pellet directions stay inside the combat cone", () => {
    const aim = { x: 0, y: 0, z: -1 };
    const center = shotgunPelletDirection(aim, 0, 4);
    expect(center.x).toBeCloseTo(0, 5);
    expect(center.y).toBeCloseTo(0, 5);
    expect(center.z).toBeCloseTo(-1, 5);
    const pellets = fillShotgunPelletDirections(aim, 11);
    expect(pellets).toHaveLength(SHOTGUN_PELLET_COUNT);
    for (const pellet of pellets) {
      const length = Math.hypot(pellet.x, pellet.y, pellet.z);
      expect(length).toBeCloseTo(1, 5);
      const dot = pellet.x * aim.x + pellet.y * aim.y + pellet.z * aim.z;
      expect(dot).toBeGreaterThanOrEqual(SHOTGUN_CONE_COS - 0.002);
    }
    const muzzle = shotgunMuzzleWorldOrigin({ x: 2, y: 1.62, z: -3 }, aim, {
      x: 0.043,
      y: -0.052,
      z: -0.48,
    });
    expect(muzzle.z).toBeLessThan(-3);
    expect(muzzle.x).toBeCloseTo(2.043, 5);
  });

  test("warmup primes all batches, then stone impacts outlive the blast and shell", () => {
    const vfx = new ShotgunBlastVfx();
    const map = generateDungeon("gun-impacts", { roomTarget: 8 });
    const room = { dungeon: map, tile: 2.4, height: 3 };
    const origin = { ...gridToWorld(map, map.spawn, room.tile), y: 1.4 };
    const direction = { x: 0, y: -1, z: 0 };
    const normal = new THREE.Vector3();
    expect(shotSurface(room, origin, direction, SHOTGUN_RANGE, normal)).toBeCloseTo(1.4);
    expect(normal.y).toBe(1);
    const batch = (name: string) => vfx.root.getObjectByName(name) as THREE.InstancedMesh;
    try {
      vfx.setWarmupVisible(true, origin);
      for (const m of vfx.root.children)
        if (m instanceof THREE.InstancedMesh) expect(m.count).toBeGreaterThan(0);
      const shell = vfx.root.getObjectByName("Spent shell")!;
      expect(shell.visible).toBe(true);
      vfx.setWarmupVisible(false, origin);
      expect(vfx.root.visible).toBe(false);
      expect(shell.visible).toBe(false);
      vfx.triggerBlast({
        origin,
        direction,
        room,
        impacts: [{ ...origin, z: origin.z - 3 }],
        seed: 3,
      });
      expect(vfx.flash).toBe(true);
      expect(batch("Shotgun fragments").count).toBeGreaterThan(0);
      expect(batch("Shotgun cast shadows").count).toBe(1);
      expect(batch("Shotgun stone scars").count).toBe(0);
      vfx.update(SHOTGUN_PELLET_TRAVEL_SECONDS);
      expect(vfx.flash).toBe(false);
      const scars = batch("Shotgun stone scars");
      expect(scars.count).toBe(SHOTGUN_PELLET_COUNT);
      const transform = new THREE.Matrix4();
      scars.getMatrixAt(0, transform);
      expect(transform.elements[13]).toBeCloseTo(0, 5);
      expect(new THREE.Vector3().setFromMatrixColumn(transform, 0).length()).toBeCloseTo(
        new THREE.Vector3().setFromMatrixColumn(transform, 1).length(),
        5,
      );
      expect(batch("Shotgun smoke").count).toBeGreaterThan(0);
      const port = new THREE.Group();
      port.position.set(origin.x + 0.7, origin.y, origin.z);
      vfx.update(0.25, origin, 0.25, 0, port);
      expect(shell.visible).toBe(true);
      expect(shell.position.x).toBeCloseTo(port.position.x, 1);
      const first = shell.position.clone();
      for (let i = 0; i < 100; i++) vfx.update(0.02);
      expect(shell.position.y).toBeLessThan(first.y);
      expect(shell.position.y).toBeGreaterThan(0);
      expect(batch("Shotgun smoke").count).toBe(0);
      const debris = batch("Shotgun debris");
      expect(debris.count).toBeGreaterThan(0);
      debris.getMatrixAt(0, transform);
      const settled = transform.clone();
      expect(settled.elements[13]).toBeGreaterThan(0);
      expect(settled.elements[13]).toBeLessThan(0.02);
      vfx.update(0.05);
      debris.getMatrixAt(0, transform);
      expect(transform.equals(settled)).toBe(true);
      expect(batch("Shotgun stone scars").count).toBe(SHOTGUN_PELLET_COUNT);
      vfx.triggerBlast({ origin, direction, room, seed: 9 });
      vfx.update(0.2);
      expect(batch("Shotgun stone scars").count).toBe(2 * SHOTGUN_PELLET_COUNT);
      vfx.update(9);
      expect(vfx.root.visible).toBe(false);

      // A power strike must wake the same batches without firing the gun.
      const stains = vfx.root.getObjectByName("Running stains")!;
      vfx.strike("carrion", origin, 1, 0, room, false);
      vfx.update(0.001);
      expect(vfx.flash).toBe(false);
      expect(batch("Thrown droplets").count).toBeGreaterThan(0);
      expect(stains.visible).toBe(false);
      vfx.update(1);
      expect(batch("Thrown droplets").count).toBe(0);
      expect(stains.visible).toBe(true);
      vfx.update(13);
      // Dried fluid stays for this map, even after the transients have gone.
      expect(vfx.root.visible).toBe(true);
      expect(stains.visible).toBe(true);
    } finally {
      vfx.dispose();
    }
  });

  test("both hands warm up with the flash, then the support hand travels with the pump", () => {
    const shotgun = createFirstPersonShotgun();
    try {
      shotgun.setWarmupVisible(true);
      const flash = shotgun.root.getObjectByName("Shotgun muzzle flash")!;
      expect(flash.visible).toBe(true);
      expect(shotgun.root.getObjectByName("Trigger hand")).toBeTruthy();
      const hand = shotgun.root.getObjectByName("Support hand")!;
      shotgun.setWarmupVisible(false);
      expect(flash.visible).toBe(false);
      const motion = {
        moving: false,
        sprinting: false,
        grounded: true,
        stridePhase: 0,
        velocityX: 0,
        velocityZ: 0,
        motionScale: 0,
        swayYaw: 0,
        swayPitch: 0,
        landingDip: 0,
      };
      shotgun.setVisible(true);
      shotgun.update(1 / 60, 0, motion, 0);
      for (const lookDown of [1, 0]) {
        shotgun.update(1 / 60, 0, { ...motion, lookDown }, 0);
        const muzzle = shotgun.root.getObjectByName("Shotgun muzzle socket")!;
        const origin = muzzle.getWorldPosition(new THREE.Vector3());
        expect(origin.distanceTo(shotgun.muzzleOffset)).toBeLessThan(1e-6);
        const bore = muzzle.getWorldDirection(new THREE.Vector3()).negate();
        origin.addScaledVector(bore, (-4.5 - origin.z) / bore.z);
        expect(Math.hypot(origin.x, origin.y)).toBeLessThan(1e-6);
      }
      const rest = hand.getWorldPosition(new THREE.Vector3());
      shotgun.kick();
      shotgun.update(1 / 60, 0, motion, SHOTGUN_PUMP_SECONDS);
      expect(flash.visible).toBe(true);
      for (let frame = 1; frame <= 23; frame++)
        shotgun.update(1 / 60, frame / 60, motion, SHOTGUN_PUMP_SECONDS - frame / 60);
      expect(flash.visible).toBe(false);
      expect(hand.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(rest.z);
      shotgun.update(1 / 60, 1, motion, 0);
      expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(rest)).toBeLessThan(0.001);

      // The next shell must start where the thumb seated the previous one.
      const load = ITEM_RULES.loadSeconds;
      for (let remaining = load - 0.005; remaining > 0; remaining -= 0.01)
        shotgun.update(0.01, 1 + load - remaining, motion, 0, remaining);
      const glove = shotgun.root.getObjectByName("Loading glove")!;
      expect(glove.visible).toBe(true);
      expect(hand.visible).toBe(false);
      const seated = glove.getWorldPosition(new THREE.Vector3());
      shotgun.update(0.01, 1 + load + 0.005, motion, 0, load - 0.005);
      expect(glove.getWorldPosition(new THREE.Vector3()).distanceTo(seated)).toBeLessThan(0.005);
      shotgun.update(0.25, 2, motion, 0);
      expect(glove.visible).toBe(false);
      expect(hand.visible).toBe(true);
      expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(rest)).toBeLessThan(0.001);
    } finally {
      shotgun.dispose();
    }
  });
  test("run powers activate and restore shotgun ammo", () => {
    const powers = createRunPowerRuntime();
    expect(applyPickupToRunPowers(powers, "shotgun")).toBe(true);
    expect(isShotgunOn(powers)).toBe(true);
    expect(powers.shotgun.shells).toBe(SHOTGUN_SHELLS);
    restoreRunPowerRuntime(powers, { shotgunShells: 2, shotgunPumpRemaining: 0.4 });
    expect(powers.shotgun.shells).toBe(2);
    expect(powers.shotgun.pumpSeconds).toBe(0.4);
    const gun = powers.shotgun;
    restoreShotgun(gun, 0);
    applyPickupToRunPowers(powers, "shell");
    applyPickupToRunPowers(powers, "shell-box");
    tickShotgun(gun, 5);
    expect(gun.spare).toBe(5);
    expect(isShotgunOn(powers)).toBe(false);
    activateShotgun(gun);
    expect(tryFireShotgun(gun)).toBe(true);
    tickShotgun(gun, SHOTGUN_PUMP_SECONDS + 0.34);
    expect(gun.shells).toBe(5);
    expect(tryFireShotgun(gun)).toBe(true);
    reloadShotgun(gun);
    tickShotgun(gun, SHOTGUN_PUMP_SECONDS + 0.35);
    expect(gun.shells).toBe(4);
    tickShotgun(gun, 0.12);
    expect([gun.shells, gun.spare]).toEqual([5, 9]);
    tickShotgun(gun, 3);
    expect([gun.shells, gun.spare]).toEqual([6, 8]);
    restoreShotgun(gun, 1, 0, 1);
    tryFireShotgun(gun);
    tickShotgun(gun, SHOTGUN_PUMP_SECONDS);
    expect(isShotgunEquipped(gun)).toBe(true);
    expect(tryFireShotgun(gun)).toBe(false);
    tickShotgun(gun, 0.47);
    expect([gun.shells, gun.spare]).toEqual([1, 0]);
    for (let i = 0; i < 5; i++) applyPickupToRunPowers(powers, "shell-box");
    expect(gun.spare).toBe(17);
  });

  test("offense pool includes the shotgun without adding a chest slot", () => {
    expect(OFFENSE_POWER_KINDS).toContain("shotgun");
    const kind = planOffensePowerKind("offense-seed-9");
    expect(OFFENSE_POWER_KINDS).toContain(kind);
  });

  test("procedural factory exposes named parts and pickup sockets", () => {
    const materials = createDungeonMaterials({ compact: true });
    const assembly = createPumpShotgun(materials);
    expect(assembly.root.name).toBe("Shotgun");
    expect(assembly.root.getObjectByName("Shotgun stock")).toBeTruthy();
    expect(assembly.root.getObjectByName("Shotgun muzzle socket")).toBe(assembly.muzzle);
    expect(assembly.pump.name.length).toBeGreaterThan(0);
    expect(assembly.root.getObjectByName("Shotgun shell port socket")).toBe(assembly.shellPort);
    expect(assembly.root.getObjectByName("Shotgun grip socket")).toBe(assembly.grip);
    expect(assembly.pump.getObjectByName("Shotgun pump socket")).toBe(assembly.pumpGrip);
    const bounds = new THREE.Box3().setFromObject(assembly.root);
    const pump = assembly.pump;
    const beforeMeshes: THREE.Mesh[] = [];
    assembly.root.traverse((object) => {
      if (object instanceof THREE.Mesh) beforeMeshes.push(object);
    });
    const triangles = (meshes: THREE.Mesh[]) =>
      meshes.reduce(
        (sum, item) =>
          sum + (item.geometry.index?.count ?? item.geometry.getAttribute("position").count) / 3,
        0,
      );
    const beforeTriangles = triangles(beforeMeshes);
    batchPumpShotgunForRuntime(assembly);
    const afterMeshes: THREE.Mesh[] = [];
    assembly.root.traverse((object) => {
      if (object instanceof THREE.Mesh) afterMeshes.push(object);
    });
    expect(afterMeshes.length).toBeLessThan(beforeMeshes.length);
    expect(triangles(afterMeshes)).toBe(beforeTriangles);
    const afterBounds = new THREE.Box3().setFromObject(assembly.root);
    expect(afterBounds.min.distanceTo(bounds.min)).toBeLessThan(0.00001);
    expect(afterBounds.max.distanceTo(bounds.max)).toBeLessThan(0.00001);
    expect(assembly.pump).toBe(pump);
    expect(pump.children.length).toBeGreaterThan(0);
    const muzzle = assembly.muzzle.getWorldPosition(new THREE.Vector3());
    pump.position.z -= 0.1;
    expect(assembly.muzzle.getWorldPosition(new THREE.Vector3()).equals(muzzle)).toBe(true);
    const pickup = createShotgunPickup(materials);
    expect(pickup.userData.pickupKind).toBe("shotgun");
    expect(pickup.getObjectByName("Shotgun pickup light")).toBeTruthy();
    expect(pickup.getObjectByName("Shotgun pickup halo")).toBeTruthy();
  });

  test("runtime shotgun audio files are dedicated opus takes", async () => {
    for (const file of [
      "shotgun-fire.opus",
      "shotgun-pump.opus",
      "shotgun-dry.opus",
      "pickup-shotgun-v2.opus",
    ]) {
      const blob = Bun.file(new URL(`../public/assets/audio/dungeon/${file}`, import.meta.url));
      expect(await blob.exists()).toBe(true);
      expect(blob.size).toBeGreaterThan(800);
    }
  });

  test("fire shells keep a finite distinct supply, preserve ordinary ammo, and stay bounded in Inferno", () => {
    const state = createShotgunState();
    // Unarmed collection stores fire shells in fireSpare up to cap.
    expect(collectFireShell(state, 2)).toBe(2);
    expect([state.armed, state.fireLoaded, state.fireSpare, state.spare]).toEqual([false, 0, 2, 0]);
    // Activating shotgun chambers carried fire shells while preserving all starter ordinary ammo.
    activateShotgun(state);
    expect([state.shells, state.fireLoaded, state.fireSpare]).toEqual([SHOTGUN_SHELLS, 2, 0]);
    expect(state.spare).toBe(ITEM_RULES.starterShells + 2);
    expect(isNextShotFireShell(state)).toBe(true);

    // Collecting into a full tube swaps into the front and returns ordinary shell to spare.
    expect(collectFireShell(state, 1)).toBe(1);
    expect([state.shells, state.fireLoaded, state.spare]).toEqual([
      SHOTGUN_SHELLS,
      3,
      ITEM_RULES.starterShells + 3,
    ]);
    expect(collectFireShell(state, 5)).toBe(ITEM_RULES.fireShellLimit - 3);
    expect(fireShellTotal(state)).toBe(ITEM_RULES.fireShellLimit);
    expect(canCollectFireShell(state)).toBe(false);

    // Firing spends fire shells first, then standard shells.
    for (let i = 0; i < ITEM_RULES.fireShellLimit; i++) {
      expect(tryFireShotgun(state)).toBe(true);
      expect(state.lastShotKind).toBe("fire");
      tickShotgun(state, SHOTGUN_PUMP_SECONDS);
    }
    expect(isNextShotFireShell(state)).toBe(false);
    expect(tryFireShotgun(state)).toBe(true);
    expect(state.lastShotKind).toBe("standard");

    // Inferno unlimited reserve NEVER grants free fire shells on reload or restore.
    const inferno = createRunPowerRuntime();
    resetRunPowerRuntime(inferno, { unlimitedShotgun: true });
    expect([inferno.shotgun.shells, inferno.shotgun.fireLoaded, inferno.shotgun.fireSpare]).toEqual(
      [SHOTGUN_SHELLS, 0, 0],
    );
    applyPickupToRunPowers(inferno, "fire-shell");
    expect(inferno.shotgun.fireLoaded).toBe(1);
    expect(tryFireShotgun(inferno.shotgun)).toBe(true);
    expect(inferno.shotgun.lastShotKind).toBe("fire");
    expect(inferno.shotgun.fireLoaded).toBe(0);
    tickShotgun(inferno.shotgun, SHOTGUN_PUMP_SECONDS);
    reloadShotgun(inferno.shotgun);
    tickShotgun(inferno.shotgun, 2);
    expect([inferno.shotgun.shells, inferno.shotgun.fireLoaded, inferno.shotgun.fireSpare]).toEqual(
      [SHOTGUN_SHELLS, 0, 0],
    );
    expect(planFireShells("inferno-seed", "inferno", 0).length).toBeGreaterThanOrEqual(2);
    expect(planFireShells("inferno-seed", "inferno", 0).length).toBeLessThanOrEqual(
      ITEM_RULES.fireShellLimit,
    );
  });

  test("fire shell cone hits wider flank targets and respects real walls, pillars, and closed doors", () => {
    const origin = { x: 0, y: 1.6, z: 0 };
    const forward = { x: 0, y: 0, z: -1 };
    const flank = {
      defeated: false,
      scaleX: 1,
      scaleY: 1,
      phaseVisibility: 1,
      position: { x: 2.3, y: 1.5, z: -5.2 },
      baseScaleX: 1,
      baseScaleY: 1,
    };
    expect(shotgunHitsEnemy(origin, forward, flank, SHOTGUN_RANGE, SHOTGUN_CONE_COS)).toBe(false);
    expect(shotgunHitsEnemy(origin, forward, flank, FIRE_SHELL_RANGE, FIRE_SHELL_CONE_COS)).toBe(
      true,
    );
    const firePellets = fillShotgunPelletDirections(
      forward,
      7,
      [],
      FIRE_SHELL_PELLET_COUNT,
      FIRE_SHELL_CONE_HALF_ANGLE,
    );
    expect(firePellets).toHaveLength(FIRE_SHELL_PELLET_COUNT);

    const map = generateDungeon("fire-los-check", { roomTarget: 8 });
    const tile = 2.4;
    const spawnWorld = gridToWorld(map, map.spawn, tile);
    const closedDoorRoot = new THREE.Group();
    closedDoorRoot.position.set(spawnWorld.x, 0, spawnWorld.z - 1.2);
    closedDoorRoot.rotation.y = 0;
    const door = {
      root: closedDoorRoot,
      left: new THREE.Group(),
      right: new THREE.Group(),
      openness: 0,
      targetOpen: false,
      runtimeBatch: null,
    };
    const pillar = {
      minX: spawnWorld.x + 0.8,
      maxX: spawnWorld.x + 1.4,
      minZ: spawnWorld.z - 2.2,
      maxZ: spawnWorld.z - 1.6,
      minY: 0,
      maxY: 3,
    };
    const room = {
      dungeon: map,
      tile,
      height: 3,
      props: { colliders: [pillar], doors: [door], chests: [] } as never,
    };
    const eye = { x: spawnWorld.x, y: 1.5, z: spawnWorld.z };
    const behindDoor = { x: spawnWorld.x, y: 1.4, z: spawnWorld.z - 2.4 };
    expect(hasShotLineOfSight(room, eye, behindDoor)).toBe(false);
    door.openness = 0.9;
    expect(hasShotLineOfSight(room, eye, behindDoor)).toBe(true);
    door.openness = 0;

    // Flame spots splashed toward a closed door must stay on the player's side.
    const spots = planFirePatchSpots(room, eye, { x: 0, y: -0.1, z: -1 });
    for (const spot of spots) {
      expect(spot.z).toBeGreaterThan(closedDoorRoot.position.z);
    }
  });

  test("floor flames stay bounded on rapid fire, burn crossing enemies once, and decay cleanly", () => {
    const pool = new FirePatchPool();
    // Rapid fire spawns many spots: active count must never exceed FIRE_PATCH_MAX_ACTIVE.
    for (let i = 0; i < 20; i++) {
      pool.ignite([{ x: i * 2.5, y: 0, z: 0 }]);
    }
    expect(pool.activeCount).toBe(FIRE_PATCH_MAX_ACTIVE);

    pool.clear();
    expect(pool.activeCount).toBe(0);
    pool.ignite([{ x: 0, y: 0, z: 0 }]);
    expect(pool.activeCount).toBe(1);

    const standardEnemy: FireBurnEnemyPose = {
      defeated: false,
      scaleX: 1,
      scaleY: 1,
      phaseVisibility: 1,
      position: { x: 0.3, y: 1, z: 0 },
      baseScale: { x: 1, y: 1.4 },
    };
    const largeEnemy: FireBurnEnemyPose = {
      defeated: false,
      scaleX: 1.5,
      scaleY: 1.8,
      phaseVisibility: 1,
      position: { x: -0.4, y: 1, z: 0 },
      baseScale: { x: 1.5, y: 1.8 },
      pursuer: {},
    };
    const enemies: FireBurnEnemyPose[] = [standardEnemy, largeEnemy];
    const kills: object[] = [];
    let ignites = 0;
    const stepOnce = (dt: number) =>
      pool.step(dt, undefined, enemies, (e) => Boolean(e.pursuer), {
        onIgnite: () => {
          ignites += 1;
        },
        onBurnKill: (enemy) => {
          enemy.defeated = true;
          kills.push(enemy);
        },
      });

    stepOnce(FIRE_BURN_THRESHOLD * 0.72);
    expect(ignites).toBe(2);
    expect(kills).toHaveLength(0);

    // Move standard enemy out after heavy scorching so afterburn finishes it once.
    standardEnemy.position.x = 4;
    stepOnce(0.55);
    expect(standardEnemy.defeated).toBe(true);
    expect(kills.filter((e) => e === standardEnemy)).toHaveLength(1);
    expect(largeEnemy.defeated).toBe(false);

    // Large enemy dies after exceeding FIRE_BURN_LARGE_THRESHOLD, and never twice.
    stepOnce(FIRE_BURN_LARGE_THRESHOLD);
    expect(largeEnemy.defeated).toBe(true);
    stepOnce(0.5);
    expect(kills).toHaveLength(2);

    // Dying embers below cutoff do not ignite fresh enemies, and patch extinguishes cleanly.
    pool.clear();
    pool.ignite([{ x: 0, y: 0, z: 0 }], FIRE_PATCH_DURATION_SECONDS);
    stepOnce(FIRE_PATCH_DURATION_SECONDS - FIRE_PATCH_ACTIVE_DAMAGE_CUTOFF + 0.05);
    const lateEnemy = {
      defeated: false,
      scaleX: 1,
      scaleY: 1,
      phaseVisibility: 1,
      position: { x: 0, y: 1, z: 0 },
      baseScale: { x: 1, y: 1.4 },
    };
    let lateIgnites = 0;
    pool.step(0.2, undefined, [lateEnemy], () => false, {
      onIgnite: () => {
        lateIgnites += 1;
      },
      onBurnKill: () => {
        lateEnemy.defeated = true;
      },
    });
    expect(lateIgnites).toBe(0);
    expect(lateEnemy.defeated).toBe(false);
    pool.step(1.0, undefined, [], () => false, { onBurnKill: () => {} });
    expect(pool.activeCount).toBe(0);

    // 3D Fire Shell pickup model & floor flame VFX warm up and dispose cleanly.
    const model = createFireShellModel();
    expect(model.userData.pickupKind).toBe("fire-shell");
    expect(model.userData.flatPickup).toBe(false);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(0.32, 1);

    const flameVfx = new FireShellFlamesVfx();
    const vfx = new ShotgunBlastVfx();
    try {
      flameVfx.setWarmupVisible(true, { x: 0, y: 0, z: 0 });
      expect(flameVfx.root.visible).toBe(true);
      flameVfx.setWarmupVisible(false, { x: 0, y: 0, z: 0 });
      expect(flameVfx.root.visible).toBe(false);
      pool.ignite([{ x: 1, y: 0, z: 2 }]);
      flameVfx.sync(pool, 0.5, false);
      expect(flameVfx.root.visible).toBe(true);
      vfx.triggerBlast({
        origin: { x: 0, y: 1.5, z: 0 },
        direction: { x: 0, y: 0, z: -1 },
        seed: 5,
        fireShell: true,
      });
      vfx.update(0.4, { x: 0, y: 1.5, z: 0 });
      const spentFire = vfx.root.getObjectByName("Spent fire shell")!;
      expect(spentFire.visible).toBe(true);
    } finally {
      flameVfx.dispose();
      vfx.dispose();
    }
  });
});
