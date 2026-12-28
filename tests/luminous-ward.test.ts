import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  activateLuminousWard,
  isLuminousWardActive,
  LUMINOUS_WARD_DURATION_SECONDS,
  LUMINOUS_WARD_REPEL_RADIUS,
  tickLuminousWard,
} from "../src/game/LuminousWard";
import { createSicklePickup } from "../src/world/ItemFactory";
import { LuminousWardVfx } from "../src/world/LuminousWardVfx";

describe("luminous ward power", () => {
  test("holds the safety field for fifteen gameplay seconds", () => {
    expect(LUMINOUS_WARD_DURATION_SECONDS).toBe(15);
    expect(LUMINOUS_WARD_REPEL_RADIUS).toBeGreaterThan(7);
    expect(activateLuminousWard()).toBe(15);
    expect(tickLuminousWard(activateLuminousWard(), 4.5)).toBeCloseTo(10.5, 6);
    expect(tickLuminousWard(0.2, 1)).toBe(0);
    expect(isLuminousWardActive(0)).toBe(false);
    expect(isLuminousWardActive(0.001)).toBe(true);
  });

  test("builds the sickle with its trigger, glint and pickup light", () => {
    const sickle = createSicklePickup();
    const runtime = sickle.userData.sculptRuntime;
    expect(sickle.getObjectByName("Sickle pickup light")).toBeInstanceOf(THREE.PointLight);
    expect(runtime.sockets.glow).toBe(sickle.getObjectByName("Sickle glint"));
    expect(runtime.sockets.pickup.name).toBe("Sickle pickup anchor");
    expect(runtime.colliders[0]).toMatchObject({ type: "sphere", isTrigger: true });
  });

  test("the resting hands disappear at expiry and in reduced motion", () => {
    const vfx = new LuminousWardVfx();
    const viewer = { x: 2, y: 1.62, z: -1 };
    vfx.update(14, [], false, viewer, 0);
    expect(vfx.root.visible).toBe(true);
    vfx.update(14, [], true, viewer, 0);
    expect(vfx.root.visible).toBe(false);
    vfx.update(1, [], false, viewer, 0);
    expect(vfx.root.visible).toBe(true);
    vfx.update(0, [], false, viewer, 0);
    expect(vfx.root.visible).toBe(false);
    vfx.dispose();
  });
});
