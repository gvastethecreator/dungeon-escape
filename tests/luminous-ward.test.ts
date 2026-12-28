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
