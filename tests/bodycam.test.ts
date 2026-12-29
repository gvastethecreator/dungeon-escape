import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";

import { FLOOR, WALL } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { InputMapper } from "../src/input";
import {
  BODYCAM_CHEST_DROP_STANDING,
  BODYCAM_MAX_HORIZONTAL_OFFSET,
  BODYCAM_WALL_HORIZONTAL_OFFSET,
  BodycamCameraRig,
  BodycamWeaponInertia,
  type BodycamCameraInput,
} from "../src/player/BodycamRig";
import { FirstPersonController } from "../src/player/FirstPersonController";
import { createFirstPersonTorch } from "../src/player/FirstPersonTorch";
import {
  applyPovLensNdc,
  BODYCAM_LENS_DEFAULT,
  computeBodycamLens,
  invertPovLensNdc,
} from "../src/systems/BodycamOptics";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalHTMLElement = globalThis.HTMLElement;

class FakeElement {
  addEventListener(): void {}
  removeEventListener(): void {}
  focus(): void {}
}

beforeAll(() => {
  const eventTarget = {
    addEventListener(): void {},
    removeEventListener(): void {},
  };
  Object.assign(globalThis, {
    HTMLElement: FakeElement,
    window: {
      ...eventTarget,
      matchMedia: () => ({ matches: false }),
    },
    document: {
      ...eventTarget,
      hidden: false,
      pointerLockElement: null,
      exitPointerLock: () => undefined,
    },
  });
});

afterAll(() => {
  Object.assign(globalThis, {
    window: originalWindow,
    document: originalDocument,
    HTMLElement: originalHTMLElement,
  });
});

function openRoom(): DungeonData {
  return {
    width: 15,
    height: 15,
    grid: Array.from({ length: 15 }, (_, y) =>
      Uint8Array.from({ length: 15 }, (_, x) =>
        x === 0 || y === 0 || x === 14 || y === 14 ? WALL : FLOOR,
      ),
    ),
    spawn: { x: 7, y: 7 },
    exit: { x: 8, y: 7 },
  } as DungeonData;
}

function baseCameraInput(overrides: Partial<BodycamCameraInput> = {}): BodycamCameraInput {
  return {
    delta: 1 / 60,
    moved: true,
    grounded: true,
    sprinting: false,
    sliding: false,
    dashing: false,
    slideDepth: 0,
    reducedMotion: false,
    motionScale: 0.72,
    stepWeight: 1,
    stridePhase: 0,
    limp: 0,
    lookYaw: 0,
    lookPitch: 0,
    turnRate: 0,
    velocityX: 0,
    velocityZ: -5,
    maxSpeed: 7.5,
    footstep: false,
    landed: false,
    landingSpeed: 0,
    jumped: false,
    wallJumped: false,
    wallJumpSide: 0,
    slideStarted: false,
    dashStarted: false,
    wallTight: false,
    mobilityBoost: false,
    ...overrides,
  };
}

describe("bodycam optics", () => {
  test("stays neutral when disabled or zero lens and caps barrel in reduced motion", () => {
    expect(computeBodycamLens(false, 0.8, 70, false)).toEqual({
      panini: 0,
      barrel: 0,
      renderFov: 70,
      curvatureScale: 1,
    });
    expect(computeBodycamLens(true, 0, 70, false)).toEqual({
      panini: 0,
      barrel: 0,
      renderFov: 70,
      curvatureScale: 1,
    });
    const normal = computeBodycamLens(true, BODYCAM_LENS_DEFAULT, 70, false);
    expect(normal.panini).toBeGreaterThan(0);
    expect(normal.barrel).toBeGreaterThan(0);
    expect(normal.renderFov).toBeGreaterThan(75);
    expect(normal.renderFov).toBeLessThan(90);

    // Central angular scale matches baseFov so aiming sensitivity stays 1:1.
    const centerScale = (1 - normal.panini) * (1 - normal.barrel);
    const effectiveCenterTan = centerScale * Math.tan((normal.renderFov * Math.PI) / 360);
    expect(effectiveCenterTan).toBeCloseTo(Math.tan((70 * Math.PI) / 360), 4);

    const reduced = computeBodycamLens(true, 1, 70, true);
    expect(reduced.barrel).toBe(0);
    expect(reduced.panini).toBeGreaterThan(0);
    expect(reduced.panini).toBeLessThan(computeBodycamLens(true, 1, 70, false).panini);
  });

  test("keeps every screen pixel inside [-1, 1]^2 (clean frame), straight Panini verticals, and exact inversion", () => {
    const lens = computeBodycamLens(true, 1, 70, false);
    const out = { x: 0, y: 0 };
    const inv = { x: 0, y: 0 };

    // Center stays pinned at (0, 0).
    applyPovLensNdc(0, 0, 0, lens.panini, lens.barrel, 16 / 9, out);
    expect(out.x).toBe(0);
    expect(out.y).toBe(0);

    // Every aspect ratio and screen pixel stays strictly inside the source frame.
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      for (let ix = -10; ix <= 10; ix += 1) {
        for (let iy = -10; iy <= 10; iy += 1) {
          const sx = ix / 10;
          const sy = iy / 10;
          applyPovLensNdc(sx, sy, 0, lens.panini, lens.barrel, aspect, out);
          expect(Math.abs(out.x)).toBeLessThanOrEqual(1 + 1e-6);
          expect(Math.abs(out.y)).toBeLessThanOrEqual(1 + 1e-6);
          invertPovLensNdc(out.x, out.y, 0, lens.panini, lens.barrel, aspect, inv);
          expect(inv.x).toBeCloseTo(sx, 3);
          expect(inv.y).toBeCloseTo(sy, 3);
        }
      }
    }

    // Pure Panini (barrel = 0) preserves strictly straight vertical lines.
    const xTop = applyPovLensNdc(0.6, 0.9, 0, lens.panini, 0, 16 / 9).x;
    const xMid = applyPovLensNdc(0.6, 0, 0, lens.panini, 0, 16 / 9).x;
    const xBot = applyPovLensNdc(0.6, -0.9, 0, lens.panini, 0, 16 / 9).x;
    expect(xTop).toBeCloseTo(xMid, 6);
    expect(xBot).toBeCloseTo(xMid, 6);
  });
});

describe("bodycam physical rig and weapon inertia", () => {
  test("produces matching spring trajectories across 30, 60, 120, and 240 FPS", () => {
    const simulate = (fps: number) => {
      const rig = new BodycamCameraRig();
      const weapon = new BodycamWeaponInertia();
      const dt = 1 / fps;
      let phase = 0;
      let yaw = 0;
      let kicked = false;
      const totalSteps = Math.round(0.5 * fps);
      for (let i = 0; i < totalSteps; i += 1) {
        const t = i * dt;
        const turnRate = t < 0.25 ? 2.4 : 0;
        yaw += turnRate * dt;
        const prevPhase = phase;
        phase += Math.PI * 2.2 * dt;
        const footstep = Math.floor(phase / Math.PI) > Math.floor(prevPhase / Math.PI);
        if (!kicked && t >= 0.15) {
          kicked = true;
          rig.kickRecoil(0.6, 0.8, false);
        }
        rig.step(
          baseCameraInput({
            delta: dt,
            sprinting: true,
            stepWeight: 1.15,
            stridePhase: phase,
            lookYaw: yaw,
            turnRate,
            velocityX: -Math.sin(yaw) * 6.5,
            velocityZ: -Math.cos(yaw) * 6.5,
            footstep,
          }),
        );
        weapon.update({
          delta: dt,
          active: true,
          reducedMotion: false,
          motionScale: 0.8,
          moving: true,
          grounded: true,
          sprinting: true,
          sliding: false,
          dashing: false,
          slideDepth: 0,
          stridePhase: phase,
          lookYaw: yaw,
          lookPitch: 0,
          velocityX: -Math.sin(yaw) * 6.5,
          velocityZ: -Math.cos(yaw) * 6.5,
          landingSpeed: 0,
        });
      }
      return {
        cam: { ...rig.pose },
        gun: { ...weapon.pose },
      };
    };

    const r30 = simulate(30);
    const r60 = simulate(60);
    const r120 = simulate(120);
    const r240 = simulate(240);

    for (const sample of [r30, r60, r240]) {
      expect(Math.abs(sample.cam.verticalOffset - r120.cam.verticalOffset)).toBeLessThan(0.008);
      expect(Math.abs(sample.cam.roll - r120.cam.roll)).toBeLessThan(0.008);
      expect(Math.abs(sample.cam.cosmeticPitch - r120.cam.cosmeticPitch)).toBeLessThan(0.01);
      expect(Math.abs(sample.gun.yaw - r120.gun.yaw)).toBeLessThan(0.008);
      expect(Math.abs(sample.gun.roll - r120.gun.roll)).toBeLessThan(0.008);
    }
  });

  test("settles cleanly to zero dynamic motion at rest and obeys wall-safe horizontal bounds", () => {
    const rig = new BodycamCameraRig();
    rig.kickRecoil(1, 1, false);
    const extreme = rig.step(
      baseCameraInput({
        sprinting: true,
        motionScale: 1,
        stepWeight: 1.38,
        turnRate: 9,
        velocityX: 8,
        velocityZ: -8,
        landed: true,
        landingSpeed: 10,
        wallTight: false,
      }),
    );
    expect(Math.hypot(extreme.rightOffset, extreme.forwardOffset)).toBeLessThanOrEqual(
      BODYCAM_MAX_HORIZONTAL_OFFSET + 1e-6,
    );

    const tight = rig.step(
      baseCameraInput({
        sprinting: true,
        motionScale: 1,
        turnRate: 9,
        velocityX: 8,
        wallTight: true,
      }),
    );
    expect(Math.hypot(tight.rightOffset, tight.forwardOffset)).toBeLessThanOrEqual(
      BODYCAM_WALL_HORIZONTAL_OFFSET + 1e-6,
    );

    // At rest there is zero slow 0.2-0.4 Hz idle sway; springs settle cleanly to zero.
    let settled = tight;
    for (let i = 0; i < 180; i += 1) {
      settled = rig.step(
        baseCameraInput({
          moved: false,
          stepWeight: 0,
          velocityX: 0,
          velocityZ: 0,
          turnRate: 0,
          lookPitch: 0,
          wallTight: false,
        }),
      );
    }
    expect(Math.abs(settled.roll)).toBeLessThan(0.0005);
    expect(Math.abs(settled.cosmeticPitch)).toBeLessThan(0.0005);
    expect(Math.abs(settled.cosmeticYaw)).toBeLessThan(0.0005);
    expect(settled.verticalOffset).toBeCloseTo(-BODYCAM_CHEST_DROP_STANDING, 3);
  });

  test("FirstPersonController keeps aim direction, movement, and footsteps exact while reversible", () => {
    const camStd = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 100);
    const camBc = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 100);
    const ctrlStd = new FirstPersonController(camStd, new FakeElement() as never, {
      cameraMotion: 0.72,
    });
    const ctrlBc = new FirstPersonController(camBc, new FakeElement() as never, {
      cameraMotion: 0.72,
    });
    const map = openRoom();
    ctrlStd.setDungeon(map, 0);
    ctrlBc.setDungeon(map, 0);
    ctrlBc.setBodycam(true, BODYCAM_LENS_DEFAULT);

    const inputStd = new InputMapper();
    const inputBc = new InputMapper();
    const dirStd = new THREE.Vector3();
    const dirBc = new THREE.Vector3();
    try {
      inputStd.keyDown("KeyW");
      inputStd.keyDown("KeyD");
      inputStd.keyDown("ShiftLeft");
      inputBc.keyDown("KeyW");
      inputBc.keyDown("KeyD");
      inputBc.keyDown("ShiftLeft");

      let stepsStd = 0;
      let stepsBc = 0;
      for (let i = 0; i < 45; i += 1) {
        inputStd.pointerDelta(12, -3);
        inputBc.pointerDelta(12, -3);
        const rStd = ctrlStd.update(1 / 60, inputStd.update(1 / 60));
        const rBc = ctrlBc.update(1 / 60, inputBc.update(1 / 60));
        if (rStd.footstep) stepsStd += 1;
        if (rBc.footstep) stepsBc += 1;

        // Exact aim direction invariance before PlayView cosmetic pitch/yaw.
        camStd.getWorldDirection(dirStd);
        camBc.getWorldDirection(dirBc);
        expect(dirBc.x).toBeCloseTo(dirStd.x, 5);
        expect(dirBc.y).toBeCloseTo(dirStd.y, 5);
        expect(dirBc.z).toBeCloseTo(dirStd.z, 5);
      }

      expect(stepsBc).toBe(stepsStd);
      expect(stepsBc).toBeGreaterThan(0);
      expect(ctrlBc.position.distanceTo(ctrlStd.position)).toBeLessThan(1e-6);
      expect(ctrlBc.getState().stridePhase).toBeCloseTo(ctrlStd.getState().stridePhase, 6);
      expect(camBc.position.y).toBeLessThan(camStd.position.y - 0.05);
      expect(camBc.fov).toBeGreaterThan(camStd.fov + 5);

      // Reversibility: turning bodycam off restores standard FOV, height, and zero rig state.
      ctrlBc.setBodycam(false);
      expect(camBc.fov).toBeCloseTo(70, 5);
      expect(camBc.position.y).toBeCloseTo(ctrlBc.position.y, 5);
      expect(ctrlBc.bodycamPose.roll).toBe(0);
      expect(ctrlBc.bodycamPose.cosmeticPitch).toBe(0);
    } finally {
      ctrlStd.dispose();
      ctrlBc.dispose();
    }
  });

  test("ignores crossing yaw reorientation spikes in weapon inertia and keeps torch flame anchored near walls", () => {
    const weapon = new BodycamWeaponInertia();
    const base = {
      delta: 1 / 60,
      active: true,
      reducedMotion: false,
      motionScale: 1,
      moving: false,
      grounded: true,
      sprinting: false,
      sliding: false,
      dashing: false,
      slideDepth: 0,
      stridePhase: 0,
      lookYaw: 0,
      lookPitch: 0,
      velocityX: 0,
      velocityZ: 0,
      landingSpeed: 0,
    };
    weapon.update(base);
    // Sudden 90-degree floor crossing reorientation must not whip the weapon.
    const afterCrossing = weapon.update({ ...base, lookYaw: Math.PI / 2 });
    expect(Math.abs(afterCrossing.yaw)).toBeLessThan(0.001);
    expect(Math.abs(afterCrossing.roll)).toBeLessThan(0.001);

    // Torch flame stays anchored at wick and clear of walls under bodycam inertia.
    const prevDoc = globalThis.document;
    Object.assign(globalThis, { document: originalDocument });
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(80, 16 / 9, 0.08, 100);
    const torch = createFirstPersonTorch(createDungeonMaterials({ compact: true }));
    torch.attach(camera, scene);
    try {
      const wick = torch.root.getObjectByName("Torch flame socket")!;
      const body = torch.root.getObjectByName("Torch body")!;
      const glove = torch.root.getObjectByName("Torch hand")!;
      torch.update(
        1 / 60,
        1,
        {
          moving: true,
          sprinting: true,
          stridePhase: 1.2,
          grounded: true,
          velocityX: 3,
          velocityZ: -5,
          motionScale: 1,
          swayYaw: 0.05,
          swayPitch: -0.03,
          landingDip: 0.02,
          bodycam: true,
          weaponYaw: 0.09,
          weaponPitch: -0.06,
          weaponRoll: 0.07,
          weaponX: 0.035,
          weaponY: 0.025,
          weaponZ: 0.03,
        },
        1,
        1,
        0,
        1,
        12,
        -1,
      );
      torch.root.updateMatrixWorld();
      expect(torch.flame.position.equals(wick.position)).toBe(true);
      expect(new THREE.Box3().setFromObject(body, true).min.z).toBeGreaterThan(-0.32);
      expect(new THREE.Box3().setFromObject(glove, true).min.z).toBeGreaterThan(-0.32);
    } finally {
      torch.dispose();
      Object.assign(globalThis, { document: prevDoc });
    }
  });
});
