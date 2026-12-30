import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  activateLuminousWard,
  isLuminousWardActive,
  LUMINOUS_WARD_DURATION_SECONDS,
  tickLuminousWard,
} from "../src/game/LuminousWard";
import type { ResidentEnemyActor } from "../src/world/ResidentEnemyRuntime";
import type { ShotgunRoom } from "../src/world/ShotgunSurface";
import { createSunMedallion } from "../src/world/ItemFactory";
import { EnemyClearance } from "../src/world/EnemyClearance";
import { stairLanding } from "../src/world/FloorStair";
import { SunColumn } from "../src/world/SunColumn";
import { SunBlessing } from "../src/world/SunBlessing";

describe("sun blessing", () => {
  test("keeps the existing save timer for fifteen gameplay seconds", () => {
    expect(LUMINOUS_WARD_DURATION_SECONDS).toBe(15);
    expect(activateLuminousWard()).toBe(15);
    expect(tickLuminousWard(activateLuminousWard(), 4.5)).toBeCloseTo(10.5, 6);
    expect(tickLuminousWard(0.2, 1)).toBe(0);
    expect(isLuminousWardActive(0)).toBe(false);
    expect(isLuminousWardActive(0.001)).toBe(true);
  });

  test("builds the sun blessing with its trigger, glint and pickup light", () => {
    const sun = createSunMedallion();
    const runtime = sun.userData.sculptRuntime;
    expect(sun.getObjectByName("Sun pickup light")).toBeInstanceOf(THREE.PointLight);
    expect(runtime.sockets.glow).toBe(sun.getObjectByName("Sun glint"));
    expect(runtime.sockets.pickup.name).toBe("Sun pickup anchor");
    expect(runtime.colliders[0]).toMatchObject({ type: "sphere", isTrigger: true });
  });

  test("the seal and scorch sit on separate stair treads and return to the flat floor", () => {
    const landing = stairLanding({
      width: 7,
      height: 7,
      spawn: { x: 3, y: 3 },
      grid: Array.from({ length: 7 }, () => new Uint8Array(7).fill(1)),
    } as ShotgunRoom["dungeon"]);
    const sun = new SunColumn();
    const center = { x: landing.anchor.x, z: landing.anchor.z - 1.36 };
    sun.place(center, 1.5, landing);
    sun.update(100, 1.5, 4, 0, 1, false);
    expect(sun.shaft.position.y - sun.shaft.scale.y / 2).toBeCloseTo(0.105, 5);
    const ray = new THREE.Raycaster();
    for (const mesh of [sun.tile, sun.scorch]) {
      mesh.updateMatrixWorld();
      for (const [depth, stone] of [
        [1.19, 0.21],
        [1.201, 0.2145],
        [1.21, 0.105],
        [1.59, 0.105],
        [1.61, 0],
      ]) {
        ray.set(new THREE.Vector3(0, 1, 1.36 - depth), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(mesh)[0].point.y;
        expect(hit).toBeGreaterThan(stone);
        expect(hit).toBeLessThan(stone + 0.01);
        ray.ray.origin.y = -1;
        ray.ray.direction.y = 1;
        expect(ray.intersectObject(mesh)).toHaveLength(0);
      }
    }
    sun.place(center, 1.5);
    for (const mesh of [sun.tile, sun.scorch]) {
      mesh.updateMatrixWorld();
      ray.set(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(mesh)[0].point.y).toBeCloseTo(0.018, 5);
    }
  });

  test("only projects on the target side of walls while following open thresholds", () => {
    const dungeon = {
      width: 7,
      height: 7,
      spawn: { x: 3, y: 3 },
      grid: Array.from({ length: 7 }, () => new Uint8Array(7).fill(1)),
    } as ShotgunRoom["dungeon"];
    const landing = stairLanding(dungeon);
    const door = {
      root: new THREE.Group(),
      left: new THREE.Group(),
      right: new THREE.Group(),
      openness: 0,
      targetOpen: false,
      runtimeBatch: null,
    };
    door.root.position.z = -2;
    const clearance = new EnemyClearance(dungeon, 2.4, landing.colliders, [door]);
    const sun = new SunColumn();
    const check = (x: number, z: number, dx: number, dz: number, visible: boolean) => {
      sun.place({ x, z }, 1.85, landing, clearance);
      sun.update(100, 1.85, 4, 0, 1, false);
      const ray = new THREE.Raycaster(new THREE.Vector3(dx, 1, dz), new THREE.Vector3(0, -1, 0));
      for (const mesh of [sun.tile, sun.scorch]) {
        mesh.updateMatrixWorld();
        expect(ray.intersectObject(mesh).length > 0).toBe(visible);
      }
    };
    const z = landing.anchor.z - 1.32;
    check(-1.52, z, 0.6, 0, false);
    check(-0.92, z, -0.6, 0, false);
    check(0, landing.anchor.z - 1.98, 0, 0.53, true);
    check(0, -1.65, 0, -0.59, false);
    door.openness = 1;
    check(0, -1.65, 0, -0.59, true);
  });

  test("the first strike after warmup stays visible with reduced motion and clears at expiry", () => {
    const sun = new SunBlessing();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.5, 0);
    const room = {
      tile: 2,
      height: 4,
      dungeon: {
        width: 7,
        height: 7,
        grid: Array.from({ length: 7 }, () => new Uint8Array(7).fill(1)),
      },
    } as ShotgunRoom;
    const enemy = {
      position: new THREE.Vector3(0, 1, -3),
      baseScale: new THREE.Vector2(1, 2),
      scaleX: 1,
      scaleY: 1,
      spawnReveal: 1,
      phaseVisibility: 1,
    } as ResidentEnemyActor;
    sun.setWarmupVisible(true);
    sun.setWarmupVisible(false);
    const tick = (dt: number) => sun.tick(dt, 14, camera.position, room, [enemy]);
    expect(tick(0.016)).toBeUndefined();
    expect(tick(0.34)).toBe(enemy);
    sun.update(14, true, camera);
    expect(sun.root.visible).toBe(true);
    expect(sun.root.getObjectByName("Sun seal")?.visible).toBe(true);
    expect(sun.radiance).toBeGreaterThan(0);
    expect(tick(0.1)).toBeUndefined();
    sun.update(0.02, false, camera);
    expect(sun.radiance).toBeGreaterThan(0);
    expect(sun.radiance).toBeLessThan(0.04);
    sun.update(0, false, camera);
    expect(sun.root.visible).toBe(false);
    expect(sun.radiance).toBe(0);
    sun.dispose();
  });
});
