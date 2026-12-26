import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as THREE from "three";

import { FLOOR, WALL } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { PACE } from "../src/game/PaceTuning";
import { FirstPersonController } from "../src/player/FirstPersonController";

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

function dashDungeon(): DungeonData {
  return {
    width: 5,
    height: 5,
    grid: Array.from({ length: 5 }, (_, y) =>
      Uint8Array.from({ length: 5 }, (_, x) =>
        x === 0 || y === 0 || x === 4 || y === 4 ? WALL : FLOOR,
      ),
    ),
    spawn: { x: 2, y: 2 },
    exit: { x: 3, y: 2 },
  } as DungeonData;
}

function makeController(): FirstPersonController {
  const controller = new FirstPersonController(
    new THREE.PerspectiveCamera(70, 1, 0.1, 100),
    new FakeElement() as never,
    { cameraMotion: 0 },
  );
  controller.setDungeon(dashDungeon());
  return controller;
}

function pulse(
  controller: FirstPersonController,
  action: "forward" | "right" | "sprint" | "jump",
): void {
  controller.setVirtualAction(action, false);
  controller.setVirtualAction(action, true);
}

describe("FirstPersonController snap turn", () => {
  test("ignores modified movement presses but still releases held keys", () => {
    const controller = new FirstPersonController(
      new THREE.PerspectiveCamera(70, 1, 0.1, 100),
      new FakeElement() as never,
    );
    controller.setDungeon(openDungeon());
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
      expect(modified.defaultPrevented).toBe(false);
      expect(controller.getState().intents).not.toContain("forward");
      document.dispatchEvent(key("keydown", false));
      expect(controller.getState().intents).toContain("forward");
      document.dispatchEvent(key("keyup", true));
      expect(controller.getState().intents).not.toContain("forward");
    } finally {
      controller.dispose();
    }
  });

  test("Q/E animate a 90° camera yaw instead of cutting instantly", () => {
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

    controller.setVirtualAction("snapTurnRight", true);
    controller.update(1 / 60);
    controller.setVirtualAction("snapTurnRight", false);

    const midYaw = controller.getState().lookYaw;
    expect(midYaw).toBeLessThan(-0.05);
    expect(midYaw).toBeGreaterThan(-Math.PI / 2 + 0.05);

    for (let frame = 0; frame < 45; frame += 1) {
      controller.update(1 / 60);
    }
    expect(controller.getState().lookYaw).toBeCloseTo(-Math.PI / 2, 3);

    controller.setVirtualAction("snapTurnLeft", true);
    for (let frame = 0; frame < 45; frame += 1) {
      controller.update(1 / 60);
      controller.setVirtualAction("snapTurnLeft", false);
    }
    expect(controller.getState().lookYaw).toBeCloseTo(0, 3);

    controller.dispose();
  });

  test("binds Q/E to snap turns and F to interact", () => {
    const source = readFileSync(
      new URL("../src/player/FirstPersonController.ts", import.meta.url),
      "utf8",
    );
    expect(source).toContain('KeyQ: "snapTurnLeft"');
    expect(source).toContain('KeyE: "snapTurnRight"');
    expect(source).toContain('KeyF: "interact"');
    expect(source).not.toContain('KeyE: "interact"');
    expect(source).toContain("SNAP_TURN_LOOK_RESPONSE");
  });
});

describe("FirstPersonController dash", () => {
  test("dashes forward at rest and in the held movement direction", () => {
    const controller = makeController();
    try {
      const startX = controller.position.x;
      const startZ = controller.position.z;
      pulse(controller, "sprint");
      const first = controller.update(1 / 60);
      controller.setVirtualAction("sprint", false);
      expect(first.dashStarted).toBe(true);
      for (let frame = 0; frame < 8; frame += 1) controller.update(1 / 60);

      const forwardDistance = controller.position.x - startX;
      expect(forwardDistance).toBeGreaterThan(1.7);
      expect(forwardDistance).toBeLessThan(PACE.dash.speed * PACE.dash.duration + 0.2);
      expect(Math.abs(controller.position.z - startZ)).toBeLessThan(0.2);

      for (let frame = 0; frame < 38; frame += 1) controller.update(1 / 60);
      const beforeX = controller.position.x;
      const beforeZ = controller.position.z;
      controller.setVirtualAction("right", true);
      pulse(controller, "sprint");
      const second = controller.update(1 / 60);
      controller.setVirtualAction("sprint", false);
      expect(second.dashStarted).toBe(true);
      for (let frame = 0; frame < 8; frame += 1) controller.update(1 / 60);
      controller.setVirtualAction("right", false);

      expect(controller.position.z - beforeZ).toBeGreaterThan(1.7);
      expect(Math.abs(controller.position.x - beforeX)).toBeLessThan(0.5);
    } finally {
      controller.dispose();
    }
  });

  test("dash charge blocks a second dash until the cooldown refills", () => {
    const controller = makeController();
    try {
      pulse(controller, "sprint");
      const first = controller.update(1 / 60);
      controller.setVirtualAction("sprint", false);
      expect(first.dashStarted).toBe(true);
      expect(first.stamina).toBe(0);

      for (let frame = 0; frame < 17; frame += 1) controller.update(1 / 60);
      pulse(controller, "sprint");
      const early = controller.update(1 / 60);
      controller.setVirtualAction("sprint", false);
      expect(early.dashStarted).toBe(false);
      expect(early.stamina).toBeGreaterThan(0.35);
      expect(early.stamina).toBeLessThan(0.55);

      for (let frame = 0; frame < 30; frame += 1) controller.update(1 / 60);
      pulse(controller, "sprint");
      const recharged = controller.update(1 / 60);
      controller.setVirtualAction("sprint", false);
      expect(recharged.dashStarted).toBe(true);
      expect(recharged.stamina).toBe(0);
    } finally {
      controller.dispose();
    }
  });

  test("a wall stops the dash", () => {
    const controller = makeController();
    try {
      expect(
        controller.restorePose({
          x: 1.9,
          y: 1.62,
          z: 0,
          yaw: -Math.PI / 2,
          pitch: 0,
          distanceTravelled: 0,
        }),
      ).toBe(true);
      pulse(controller, "sprint");
      expect(controller.update(1 / 60).dashStarted).toBe(true);
      controller.setVirtualAction("sprint", false);
      for (let frame = 0; frame < 10; frame += 1) controller.update(1 / 60);

      expect(controller.position.x).toBeGreaterThan(2.7);
      expect(controller.position.x).toBeLessThan(3.3);
    } finally {
      controller.dispose();
    }
  });
});

describe("FirstPersonController wall jump", () => {
  test("jumps away from a grid wall without spending the ordinary air jump", () => {
    const controller = makeController();
    try {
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
      controller.setVirtualAction("forward", true);
      pulse(controller, "jump");
      expect(controller.update(1 / 60).jumped).toBe(true);
      controller.setVirtualAction("jump", false);

      let touchedWall = false;
      for (let frame = 0; frame < 20; frame += 1) {
        if (controller.update(1 / 60).blockedX) touchedWall = true;
      }
      expect(touchedWall).toBe(true);
      expect(controller.getState().grounded).toBe(false);
      controller.setVirtualAction("forward", false);

      const beforeWallJumpX = controller.position.x;
      pulse(controller, "jump");
      const wallJump = controller.update(1 / 60);
      controller.setVirtualAction("jump", false);
      expect(wallJump.jumped).toBe(true);
      expect(controller.getState().verticalSpeed).toBeGreaterThan(5);
      for (let frame = 0; frame < 8; frame += 1) controller.update(1 / 60);
      expect(controller.position.x).toBeLessThan(beforeWallJumpX - 0.15);

      pulse(controller, "jump");
      const airJump = controller.update(1 / 60);
      controller.setVirtualAction("jump", false);
      expect(airJump.jumped).toBe(true);
      expect(controller.getState().verticalSpeed).toBeGreaterThan(5);
    } finally {
      controller.setVirtualAction("forward", false);
      controller.dispose();
    }
  });
});
