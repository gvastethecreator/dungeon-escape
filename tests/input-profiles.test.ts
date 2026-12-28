import { describe, expect, test } from "bun:test";

import { InputMapper, type InputProfile, type InputSettings } from "../src/input";
import { bindingConflict, keyboardSlots } from "../src/input/Remap";
import { DEFAULT_INPUT_SETTINGS } from "../src/input";

function settings(profile: InputProfile): InputSettings {
  return { ...DEFAULT_INPUT_SETTINGS, profile };
}

const PROFILE_CASES: readonly {
  profile: InputProfile;
  interactKey: string;
  fireKey: string | null;
  keyboardLook: "arrows" | "yaw-arrows" | "none";
  snapTurns: boolean;
  rightClickJump: boolean;
}[] = [
  {
    profile: "keyboard-mouse",
    interactKey: "KeyE",
    fireKey: null,
    keyboardLook: "none",
    snapTurns: false,
    rightClickJump: true,
  },
  {
    profile: "trackpad",
    interactKey: "KeyE",
    fireKey: "KeyG",
    keyboardLook: "yaw-arrows",
    snapTurns: false,
    rightClickJump: false,
  },
  {
    profile: "keyboard-only",
    interactKey: "KeyF",
    fireKey: "KeyG",
    keyboardLook: "arrows",
    snapTurns: true,
    rightClickJump: false,
  },
  {
    profile: "gamepad",
    interactKey: "KeyE",
    fireKey: null,
    keyboardLook: "none",
    snapTurns: false,
    rightClickJump: true,
  },
];

describe("input profiles", () => {
  test("E can become a different key for interaction and keyboard-only turning", () => {
    const pointer = keyboardSlots("keyboard-mouse");
    const keyboard = keyboardSlots("keyboard-only");
    const bindings = { [pointer.interact]: "KeyT", KeyR: "KeyY" };
    const mapper = new InputMapper({ settings: { ...settings("keyboard-only"), bindings } });
    expect(mapper.keyDown("KeyT")).toBe(false);
    mapper.keyDown("KeyE");
    expect(mapper.update(0).actions.snapTurnRight.pressed).toBe(true);
    mapper.keyUp("KeyE");
    expect(bindingConflict(keyboard, bindings, keyboard.snapTurnRight, "KeyY")).toBe("reload");
    expect(bindingConflict(keyboard, bindings, keyboard.snapTurnRight, "KeyT")).toBeUndefined();
    const separate = { ...bindings, [keyboard.snapTurnRight]: "KeyU" };
    expect(bindingConflict(pointer, separate, pointer.reload, "KeyU")).toBe("snapTurnRight");
    mapper.setSettings({ ...settings("keyboard-only"), bindings: separate });
    mapper.keyDown("KeyU");
    expect(mapper.update(0).actions.snapTurnRight.pressed).toBe(true);
    mapper.setSettings({ ...settings("keyboard-mouse"), bindings: separate });
    expect(mapper.keyDown("KeyU")).toBe(false);
    mapper.keyDown("KeyT");
    mapper.keyDown("KeyY");
    const { actions } = mapper.update(0);
    expect(actions.interact.pressed).toBe(true);
    expect(actions.reload.pressed).toBe(true);
  });

  for (const testCase of PROFILE_CASES) {
    test(`maps the ${testCase.profile} profile`, () => {
      const mapper = new InputMapper({ settings: settings(testCase.profile) });
      mapper.keyDown("ShiftRight");
      for (const key of ["ControlLeft", "ControlRight", "KeyC"]) {
        mapper.keyDown(key);
        const frame = mapper.update(1 / 60);
        expect(frame.actions.run.held).toBe(true);
        expect(frame.actions.slide.pressed).toBe(true);
        expect(mapper.update(1 / 60).actions.slide.pressed).toBe(false);
        mapper.keyUp(key);
      }
      mapper.keyUp("ShiftRight");
      mapper.update(1 / 60);
      expect(mapper.keyDown("KeyW")).toBe(true);
      mapper.keyDown("KeyC");
      const forward = mapper.update(1 / 60);
      expect(forward.moveY).toBe(1);
      expect(forward.actions.dash.pressed).toBe(false);
      mapper.keyUp("KeyC");
      expect(mapper.update(1 / 60).actions.dash.pressed).toBe(true);
      expect(mapper.update(1 / 60).actions.dash.pressed).toBe(false);
      mapper.keyUp("KeyW");

      expect(mapper.keyDown(testCase.interactKey)).toBe(true);
      expect(mapper.update(1 / 60).actions.interact.pressed).toBe(true);
      mapper.keyUp(testCase.interactKey);

      expect(mapper.keyDown("KeyR", () => false)).toBe(true);
      expect(mapper.update(1 / 60).actions.reload.pressed).toBe(true);
      mapper.keyUp("KeyR");
      if (testCase.fireKey) {
        expect(mapper.keyDown(testCase.fireKey)).toBe(true);
        const frame = mapper.update(1 / 60);
        expect(frame.actions.fire.pressed).toBe(true);
        expect(frame.actions.fire.held).toBe(true);
        mapper.keyUp(testCase.fireKey);
      } else {
        expect(mapper.pointerDown(0)).toBe(true);
        const frame = mapper.update(1 / 60);
        expect(frame.actions.fire.pressed).toBe(true);
        expect(frame.actions.fire.held).toBe(true);
        mapper.pointerUp(0);
      }

      if (testCase.snapTurns) {
        expect(mapper.keyDown("KeyQ")).toBe(true);
        expect(mapper.update(1 / 60).actions.snapTurnLeft.pressed).toBe(true);
        mapper.keyUp("KeyQ");
        expect(mapper.keyDown("KeyE")).toBe(true);
        const frame = mapper.update(1 / 60);
        expect(frame.actions.snapTurnRight.pressed).toBe(true);
        expect(frame.actions.interact.pressed).toBe(false);
        mapper.keyUp("KeyE");
      } else {
        expect(mapper.keyDown("KeyQ")).toBe(false);
        expect(mapper.keyDown("KeyE")).toBe(true);
        const frame = mapper.update(1 / 60);
        expect(frame.actions.interact.pressed).toBe(true);
        expect(frame.actions.snapTurnRight.pressed).toBe(false);
        mapper.keyUp("KeyE");
      }

      if (testCase.keyboardLook === "arrows") {
        mapper.pointerDelta(20, -20);
        expect(mapper.update(1 / 60).lookYaw).toBe(0);
        expect(mapper.keyDown("ArrowRight")).toBe(true);
        expect(mapper.keyDown("ArrowUp")).toBe(true);
        const frame = mapper.update(1 / 60);
        expect(frame.lookYaw).toBeGreaterThan(0);
        expect(frame.lookPitch).toBeGreaterThan(0);
        mapper.keyUp("ArrowRight");
        mapper.keyUp("ArrowUp");
      } else if (testCase.keyboardLook === "yaw-arrows") {
        expect(mapper.keyDown("ArrowRight")).toBe(true);
        const arrowFrame = mapper.update(1 / 60);
        expect(arrowFrame.lookYaw).toBeGreaterThan(0);
        expect(arrowFrame.lookPitch).toBe(0);
        mapper.keyUp("ArrowRight");
        mapper.pointerDelta(20, -20);
        const pointerFrame = mapper.update(1 / 60);
        expect(pointerFrame.lookYaw).toBeGreaterThan(0);
        expect(pointerFrame.lookPitch).toBeGreaterThan(0);
      } else {
        expect(mapper.keyDown("ArrowRight")).toBe(false);
        mapper.pointerDelta(20, -20);
        const frame = mapper.update(1 / 60);
        expect(frame.lookYaw).toBeGreaterThan(0);
        expect(frame.lookPitch).toBeGreaterThan(0);
      }

      expect(mapper.pointerDown(2)).toBe(testCase.rightClickJump);
      if (testCase.rightClickJump) {
        expect(mapper.update(1 / 60).actions.jump.pressed).toBe(true);
      }
      mapper.pointerUp(2);
    });
  }

  test("smooths trackpad look without losing the higher-gain input", () => {
    const mapper = new InputMapper({ settings: settings("trackpad") });
    mapper.pointerDelta(60, 0);
    let totalYaw = 0;
    let firstYaw = 0;
    for (let frameIndex = 0; frameIndex < 10; frameIndex += 1) {
      const yaw = mapper.update(1 / 60).lookYaw;
      if (frameIndex === 0) firstYaw = yaw;
      totalYaw += yaw;
    }
    expect(firstYaw).toBeGreaterThan(0);
    expect(firstYaw).toBeLessThan(totalYaw * 0.6);
    expect(totalYaw).toBeGreaterThan(0.14);
    expect(totalYaw).toBeLessThan(0.17);
  });

  test("invert Y flips look pitch", () => {
    const mapper = new InputMapper({
      settings: { ...settings("keyboard-only"), invertY: true },
    });
    mapper.keyDown("ArrowUp");
    expect(mapper.update(1 / 60).lookPitch).toBeLessThan(0);
  });

  for (const profile of ["keyboard-mouse", "trackpad"] as const) {
    test(`uses a primary click for ${profile} interact only when something is in reach`, () => {
      const mapper = new InputMapper({ settings: settings(profile) });
      mapper.setContext({ interactionInReach: true });
      expect(mapper.pointerDown(0)).toBe(true);
      const interactFrame = mapper.update(1 / 60);
      expect(interactFrame.actions.interact.pressed).toBe(true);
      expect(interactFrame.actions.fire.pressed).toBe(false);
      mapper.pointerUp(0);

      mapper.setContext({ interactionInReach: false });
      expect(mapper.pointerDown(0)).toBe(true);
      const fireFrame = mapper.update(1 / 60);
      expect(fireFrame.actions.interact.pressed).toBe(false);
      expect(fireFrame.actions.fire.pressed).toBe(true);
      expect(fireFrame.actions.fire.held).toBe(true);
      mapper.pointerUp(0);
    });
  }
});
