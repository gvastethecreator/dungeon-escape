import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { InputMapper, bindDomInput, DEFAULT_INPUT_SETTINGS } from "../src/input";
import * as THREE from "three";

import { FLOOR, WALL } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { PACE } from "../src/game/PaceTuning";
import { FirstPersonController } from "../src/player/FirstPersonController";
import { RunnerLegs } from "../src/player/RunnerLegs";
import { EnemyPathField } from "../src/world/EnemyPathField";
import { loadModel } from "../src/world/LoadModel";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalHTMLElement = globalThis.HTMLElement;

class FakeElement {
  addEventListener(): void {}
  removeEventListener(): void {}
  closest(): null {
    return null;
  }
}

beforeAll(() => {
  const eventTarget = {
    addEventListener(): void {},
    removeEventListener(): void {},
  };
  const keyboardTarget = new EventTarget();
  Object.assign(globalThis, {
    HTMLElement: FakeElement,
    window: {
      ...eventTarget,
      matchMedia: () => ({ matches: false }),
    },
    document: {
      ...eventTarget,
      addEventListener: keyboardTarget.addEventListener.bind(keyboardTarget),
      removeEventListener: keyboardTarget.removeEventListener.bind(keyboardTarget),
      dispatchEvent: keyboardTarget.dispatchEvent.bind(keyboardTarget),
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

function openDungeon(): DungeonData {
  return {
    width: 5,
    height: 5,
    grid: Array.from({ length: 5 }, (_, y) =>
      Uint8Array.from({ length: 5 }, (_, x) =>
        x === 0 || y === 0 || x === 4 || y === 4 ? WALL : FLOOR,
      ),
    ),
    spawn: { x: 2, y: 2 },
    exit: { x: 2, y: 3 },
  } as DungeonData;
}

function runDungeon(): DungeonData {
  const m = openDungeon();
  m.width = m.height = 25;
  m.grid = Array.from({ length: 25 }, (_, y) =>
    Uint8Array.from({ length: 25 }, (_, x) =>
      x === 0 || y === 0 || x === 24 || y === 24 ? WALL : FLOOR,
    ),
  );
  m.spawn = { x: 12, y: 12 };
  m.exit = { x: 13, y: 12 };
  return m;
}

function makeController(): FirstPersonController {
  const controller = new FirstPersonController(
    new THREE.PerspectiveCamera(70, 1, 0.1, 100),
    new FakeElement() as never,
    { cameraMotion: 0 },
  );
  controller.setDungeon(runDungeon());
  return controller;
}

function run(mapper: InputMapper, controller: FirstPersonController) {
  mapper.keyDown("ShiftLeft");
  mapper.keyDown("KeyW");
  for (let i = 0; i < 10; i++) controller.update(1 / 60, mapper.update(1 / 60));
}
function pulse(mapper: InputMapper) {
  mapper.keyUp("KeyC");
  mapper.keyDown("KeyC");
}

test("the boot passes under the hip and stays planted through footfall", async () => {
  const { scene } = await loadModel("/assets/models/runner.glb");
  const legs = new RunnerLegs(scene, scene.getObjectByName("BootsAndBelt") as THREE.SkinnedMesh);
  const controller = makeController();
  const mapper = new InputMapper();
  const ankle = new THREE.Vector3();
  const hip = new THREE.Vector3();
  const tick = () => {
    const step = controller.update(1 / 60, mapper.update(1 / 60));
    const player = controller.getState();
    scene.position.copy(player.position);
    scene.rotation.y = player.lookYaw + Math.PI;
    legs.restore();
    legs.pose(player, 1 / 60);
    scene.getObjectByName("FootR")!.getWorldPosition(ankle);
    scene.getObjectByName("ThighR")!.getWorldPosition(hip);
    return step.footstep;
  };
  try {
    // The spawn faces +X. The right boot starts behind the hip.
    mapper.keyDown("KeyW");
    tick();
    expect(ankle.x).toBeLessThan(hip.x);
    let frames = 0;
    while (frames < 60 && !tick()) frames++;
    expect(frames).toBeLessThan(60);
    expect(ankle.x).toBeGreaterThan(hip.x);
    const planted = ankle.clone();
    tick();
    expect(ankle.distanceTo(planted)).toBeLessThan(0.001);
  } finally {
    controller.dispose();
  }
});

test("resuming beside a solid keeps the nearest free pose and a route for pursuers", () => {
  const controller = makeController();
  try {
    const side = { minX: -1.45, maxX: -0.34, minZ: -1.169, maxZ: -0.959 };
    controller.setSolidColliders([side]);
    const path = new EnemyPathField(runDungeon(), 2.4, [side]);
    for (const offset of [0.52, 0.71, 0.84, 1.02]) {
      const pose = { x: -1.16, y: 1.54, z: -offset, yaw: 0.3, pitch: -0.09, distanceTravelled: 85 };
      expect(controller.restorePose(pose)).toBe(offset === 0.52);
      expect(controller.restoreSavedPose(pose)).toBe(true);
      const player = controller.getState();
      expect(player.position.x).toBe(pose.x);
      expect(player.position.z).toBeCloseTo(-Math.min(offset, 0.639), 4);
      expect(player.lookYaw).toBeCloseTo(pose.yaw, 6);
      expect(player.lookPitch).toBe(pose.pitch);
      expect(player.distanceTravelled).toBe(85);
      path.aimAt(player.position);
      expect(path.reachable({ x: 2.4, z: 0 })).toBe(true);
    }
  } finally {
    controller.dispose();
  }
});

describe("FirstPersonController snap turn", () => {
  test("ignores modified movement presses but still releases held keys", () => {
    const controller = new FirstPersonController(
      new THREE.PerspectiveCamera(70, 1, 0.1, 100),
      new FakeElement() as never,
    );
    controller.setDungeon(openDungeon());
    const mapper = new InputMapper();
    const dispose = bindDomInput(controller.domElement, mapper);
    const key = (type: string, ctrlKey: boolean): Event =>
      Object.assign(new Event(type, { cancelable: true }), {
        code: "KeyW",
        ctrlKey,
        altKey: false,
        metaKey: false,
      });
    try {
      const modified = key("keydown", true);
      document.dispatchEvent(modified);
      controller.update(1 / 60, mapper.update(1 / 60));
      expect(modified.defaultPrevented).toBe(false);
      expect(controller.getState().intents).not.toContain("forward");
      document.dispatchEvent(key("keydown", false));
      controller.update(1 / 60, mapper.update(1 / 60));
      expect(controller.getState().intents).toContain("forward");
      document.dispatchEvent(key("keyup", true));
      controller.update(1 / 60, mapper.update(1 / 60));
      expect(controller.getState().intents).not.toContain("forward");
    } finally {
      dispose();
      controller.dispose();
    }
  });

  test("Q/E animate a 90° camera yaw instead of cutting instantly", () => {
    const mapper = new InputMapper({
      settings: { ...DEFAULT_INPUT_SETTINGS, profile: "keyboard-only" },
    });
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    const controller = new FirstPersonController(camera, new FakeElement() as never, {
      cameraMotion: 0,
    });
    controller.setDungeon(openDungeon());
    expect(
      controller.restorePose({
        x: 0,
        y: 1.62,
        z: 0,
        yaw: 0,
        pitch: 0,
        distanceTravelled: 0,
      }),
    ).toBe(true);

    mapper.keyDown("KeyE");
    controller.update(1 / 60, mapper.update(1 / 60));
    mapper.keyUp("KeyE");

    const midYaw = controller.getState().lookYaw;
    expect(midYaw).toBeLessThan(-0.05);
    expect(midYaw).toBeGreaterThan(-Math.PI / 2 + 0.05);

    for (let frame = 0; frame < 45; frame += 1) {
      controller.update(1 / 60, mapper.update(1 / 60));
    }
    expect(controller.getState().lookYaw).toBeCloseTo(-Math.PI / 2, 3);

    mapper.keyDown("KeyQ");
    for (let frame = 0; frame < 45; frame += 1) {
      controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("KeyQ");
    }
    expect(controller.getState().lookYaw).toBeCloseTo(0, 3);

    controller.dispose();
  });

  test("E interacts without turning and a held jump generates one impulse", () => {
    const mapper = new InputMapper();
    const controller = makeController();
    try {
      const yaw = controller.getState().lookYaw;
      mapper.keyDown("KeyE");
      mapper.keyDown("Space");
      const first = controller.update(1 / 60, mapper.update(1 / 60));
      expect(first.interactPressed).toBe(true);
      expect(first.jumped).toBe(true);
      for (let i = 0; i < 60; i++) {
        const result = controller.update(1 / 60, mapper.update(1 / 60));
        expect(result.jumped || result.interactPressed).toBe(false);
      }
      expect(controller.getState().lookYaw).toBeCloseTo(yaw);
      mapper.setSettings({ ...DEFAULT_INPUT_SETTINGS, profile: "keyboard-only" });
      mapper.keyDown("KeyF");
      expect(controller.update(1 / 60, mapper.update(1 / 60)).interactPressed).toBe(true);
    } finally {
      controller.dispose();
    }
  });
});

describe("FirstPersonController slide", () => {
  test("a lateral tap from crouch consumes the slide charge, then the slide cannot relaunch that dash", () => {
    const mapper = new InputMapper(),
      controller = makeController();
    try {
      mapper.keyDown("KeyD");
      mapper.keyDown("KeyC");
      controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("KeyC");
      const x = controller.position.x,
        z = controller.position.z;
      const tick = () => controller.update(1 / 60, mapper.update(1 / 60));
      expect(tick().dashStarted).toBe(true);
      for (let i = 0; i < 8; i++) tick();
      expect(controller.position.z - z).toBeGreaterThan(2);
      expect(controller.position.x - x).toBeLessThan(0.25);
      mapper.keyUp("KeyD");
      run(mapper, controller);
      pulse(mapper);
      expect(tick().slideStarted).toBe(false);
      mapper.keyUp("KeyC");
      for (let i = 0; i < 40; i++) tick();
      const startZ = controller.position.z;
      pulse(mapper);
      expect(tick().slideStarted).toBe(true);
      mapper.keyUp("KeyC");
      expect(tick().dashStarted).toBe(false);
      expect(Math.abs(controller.position.z - startZ)).toBeLessThan(0.15);
    } finally {
      controller.dispose();
    }
  });
  test("a held slide settles at walking pace and stays low until clear", () => {
    const mapper = new InputMapper(),
      controller = makeController();
    const tick = () => controller.update(1 / 60, mapper.update(1 / 60));
    try {
      mapper.keyDown("KeyW");
      for (let i = 0; i < 50; i++) tick();
      const walk = controller.getState().speed;
      run(mapper, controller);
      mapper.keyDown("KeyC");
      expect(tick().slideStarted).toBe(true);
      for (let i = 0; i < 100; i++) tick();
      expect(controller.getState().slideDepth).toBeCloseTo(1);
      expect(controller.getState().speed).toBeCloseTo(walk);
      const { x, z } = controller.position;
      controller.setSolidColliders([
        { minX: x - 1, maxX: x + 1, minZ: z - 1, maxZ: z + 1, minY: 1.3, maxY: 3 },
      ]);
      mapper.keyUp("KeyC");
      expect(tick().dashStarted).toBe(false);
      expect(controller.getState().slideDepth).toBeCloseTo(1);
      for (let i = 0; i < 44; i++) tick();
      expect(controller.getState().slideDepth).toBeCloseTo(0);
    } finally {
      controller.dispose();
    }
  });
  test("requires forward motion, takes the diagonal and carries launch speed into a jump", () => {
    const mapper = new InputMapper(),
      controller = makeController();
    try {
      mapper.keyDown("ShiftLeft");
      pulse(mapper);
      expect(controller.update(1 / 60, mapper.update(1 / 60)).slideStarted).toBe(false);
      expect(controller.getState().speed).toBe(0);
      mapper.keyUp("KeyC");
      controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyDown("KeyD");
      run(mapper, controller);
      const x = controller.position.x,
        z = controller.position.z;
      pulse(mapper);
      expect(controller.update(1 / 60, mapper.update(1 / 60)).slideStarted).toBe(true);
      mapper.keyUp("ShiftLeft");
      for (let i = 0; i < 7; i++) controller.update(1 / 60, mapper.update(1 / 60));
      expect(controller.position.x - x).toBeGreaterThan(1.1);
      expect(controller.position.z - z).toBeGreaterThan(1.1);
      const speed = controller.getState().speed;
      expect(speed).toBeGreaterThan(10);
      expect(speed).toBeLessThan(PACE.slide.speed);
      mapper.keyDown("Space");
      expect(controller.update(1 / 60, mapper.update(1 / 60)).jumped).toBe(true);
      expect(controller.getState().sliding).toBe(false);
      expect(controller.getState().speed).toBeCloseTo(speed, 0);
    } finally {
      controller.dispose();
    }
  });
  test("slide charge blocks a second slide until the cooldown refills", () => {
    const mapper = new InputMapper();
    const controller = makeController();
    try {
      run(mapper, controller);
      pulse(mapper);
      const first = controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("KeyC");
      expect(first.slideStarted).toBe(true);
      expect(first.stamina).toBe(0);

      for (let frame = 0; frame < 17; frame += 1) controller.update(1 / 60, mapper.update(1 / 60));
      pulse(mapper);
      const early = controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("KeyC");
      expect(early.slideStarted).toBe(false);
      expect(early.stamina).toBeGreaterThan(0.35);
      expect(early.stamina).toBeLessThan(0.55);

      for (let frame = 0; frame < 30; frame += 1) controller.update(1 / 60, mapper.update(1 / 60));
      pulse(mapper);
      const recharged = controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("KeyC");
      expect(recharged.slideStarted).toBe(true);
      expect(recharged.stamina).toBe(0);
    } finally {
      controller.dispose();
    }
  });

  test("a wall stops the slide and leaves no drift", () => {
    const mapper = new InputMapper(),
      controller = makeController();
    try {
      controller.setDungeon(openDungeon());
      run(mapper, controller);
      pulse(mapper);
      expect(controller.update(1 / 60, mapper.update(1 / 60)).slideStarted).toBe(true);
      for (let i = 0; i < 18; i++) controller.update(1 / 60, mapper.update(1 / 60));
      expect(controller.position.z).toBeGreaterThan(2.7);
      expect(controller.position.z).toBeLessThan(3.3);
      expect(controller.getState().sliding).toBe(false);
      expect(controller.getState().speed).toBe(0);
    } finally {
      controller.dispose();
    }
  });
});

describe("FirstPersonController wall jump", () => {
  test("jumps away from a grid wall without spending the ordinary air jump", () => {
    const mapper = new InputMapper();
    const controller = makeController();
    try {
      controller.setDungeon(openDungeon());
      mapper.keyDown("ShiftLeft");
      expect(
        controller.restorePose({
          x: 2.55,
          y: 1.62,
          z: 0,
          yaw: -Math.PI / 2,
          pitch: 0,
          distanceTravelled: 0,
        }),
      ).toBe(true);
      mapper.keyDown("KeyW");
      mapper.keyDown("Space");
      expect(controller.update(1 / 60, mapper.update(1 / 60)).jumped).toBe(true);
      mapper.keyUp("Space");

      let touchedWall = false;
      for (let frame = 0; frame < 20; frame += 1) {
        if (controller.update(1 / 60, mapper.update(1 / 60)).blockedX) touchedWall = true;
      }
      expect(touchedWall).toBe(true);
      expect(controller.getState().grounded).toBe(false);
      // A held key into the wall must not cancel the launch.
      const beforeWallJumpX = controller.position.x;
      mapper.keyDown("Space");
      const wallJump = controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("Space");
      expect(wallJump.jumped).toBe(true);
      expect(controller.getState().verticalSpeed).toBeGreaterThan(5);
      for (let frame = 0; frame < 8; frame += 1) controller.update(1 / 60, mapper.update(1 / 60));
      expect(controller.position.x).toBeLessThan(beforeWallJumpX - 0.8);

      mapper.keyDown("Space");
      const airJump = controller.update(1 / 60, mapper.update(1 / 60));
      mapper.keyUp("Space");
      expect(airJump.jumped).toBe(true);
      expect(controller.getState().verticalSpeed).toBeGreaterThan(5);
    } finally {
      mapper.keyUp("KeyW");
      controller.dispose();
    }
  });
});
