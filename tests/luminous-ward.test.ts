import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  activateLuminousWard,
  isLuminousWardActive,
  LUMINOUS_WARD_DURATION_SECONDS,
  LUMINOUS_WARD_REPEL_RADIUS,
  tickLuminousWard,
} from "../src/game/LuminousWard";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import { createLuminousWardStone } from "../src/world/ItemFactory";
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

  test("builds a faceted 3D stone with a trigger and broad pickup light", () => {
    const stone = createLuminousWardStone(createDungeonMaterials());
    const bounds = new THREE.Box3().setFromObject(stone).getSize(new THREE.Vector3());
    const runtime = stone.userData.sculptRuntime as {
      sockets: { pickup: THREE.Object3D; glow: THREE.Object3D };
      colliders: Array<{ type: string; isTrigger: boolean }>;
    };

    expect(bounds.x).toBeGreaterThan(0.8);
    expect(bounds.y).toBeGreaterThan(0.7);
    expect(stone.getObjectByName("Luminous ward faceted crystal")).toBeDefined();
    expect(stone.getObjectByName("Luminous ward iron foot ring")).toBeDefined();
    expect(stone.getObjectByName("Luminous ward bolted neck collar")?.userData.boltCount).toBe(6);
    expect(stone.getObjectByName("Luminous ward pickup light")).toBeInstanceOf(THREE.PointLight);
    expect(runtime.sockets.pickup.name).toBe("Luminous ward pickup anchor");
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
