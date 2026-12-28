import { describe, expect, test } from "bun:test";

import {
  DEFAULT_INPUT_SETTINGS,
  GAMEPAD_TRIGGER_THRESHOLD,
  InputMapper,
  type GamepadButtonLike,
  type InputGamepad,
  type InputSettings,
} from "../src/input";

function settings(overrides: Partial<InputSettings> = {}): InputSettings {
  return { ...DEFAULT_INPUT_SETTINGS, ...overrides };
}

function createPad(id = "Xbox 360 Controller"): InputGamepad & {
  axes: number[];
  buttons: GamepadButtonLike[];
  effects: { duration: number; strongMagnitude: number; weakMagnitude: number }[];
} {
  const effects: { duration: number; strongMagnitude: number; weakMagnitude: number }[] = [];
  return {
    index: 0,
    id,
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    effects,
    vibrationActuator: {
      playEffect: (_type, params) => {
        effects.push(params);
        return Promise.resolve();
      },
    },
  };
}

function press(pad: InputGamepad, index: number, value = 1): void {
  const button = pad.buttons[index];
  if (!button) throw new Error(`missing button ${index}`);
  (button as { pressed: boolean; value: number }).pressed = value > 0;
  (button as { pressed: boolean; value: number }).value = value;
}

function setConnected(pad: InputGamepad, connected: boolean): void {
  (pad as { connected: boolean }).connected = connected;
}

describe("gamepad input", () => {
  test("turns standard buttons into press edges without repeating while held", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    press(pad, 0);
    let frame = mapper.update(1 / 60);
    expect(frame.gamepadConnected).toBe(true);
    expect(frame.activeDevice).toBe("gamepad");
    expect(frame.actions.jump.pressed).toBe(true);
    expect(frame.actions.jump.held).toBe(true);

    frame = mapper.update(1 / 60);
    expect(frame.actions.jump.pressed).toBe(false);
    expect(frame.actions.jump.held).toBe(true);
    press(pad, 0, 0);
    frame = mapper.update(1 / 60);
    expect(frame.actions.jump.held).toBe(false);

    press(pad, 3);
    expect(mapper.update(1 / 60).actions.reload.pressed).toBe(true);
    expect(mapper.update(1 / 60).actions.reload.pressed).toBe(false);
    press(pad, 3, 0);

    // Even a button without a menu action can dismiss the death screen once.
    mapper.setContext({ menuOpen: true });
    press(pad, 5);
    mapper.update(1 / 60);
    expect(mapper.padButtonPressed).toBe(true);
    mapper.update(1 / 60);
    expect(mapper.padButtonPressed).toBe(false);
  });

  test("applies a radial dead zone and a response curve to the sticks", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    pad.axes[0] = 0.1;
    pad.axes[2] = 0.1;
    let frame = mapper.update(1 / 60);
    expect(frame.moveX).toBe(0);
    expect(frame.lookYaw).toBe(0);

    pad.axes[0] = 0.5;
    pad.axes[2] = 0.5;
    frame = mapper.update(1 / 60);
    expect(frame.moveX).toBeGreaterThan(0);
    expect(frame.moveX).toBeLessThan(0.5);
    expect(frame.lookYaw).toBeGreaterThan(0);
    expect(frame.lookYaw).toBeLessThan((2.35 * 0.5) / 60);
  });

  test("uses the trigger threshold for fire edges", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    press(pad, 7, GAMEPAD_TRIGGER_THRESHOLD - 0.01);
    expect(mapper.update(1 / 60).actions.fire.held).toBe(false);
    press(pad, 7, GAMEPAD_TRIGGER_THRESHOLD + 0.01);
    let frame = mapper.update(1 / 60);
    expect(frame.actions.fire.pressed).toBe(true);
    expect(frame.actions.fire.held).toBe(true);
    frame = mapper.update(1 / 60);
    expect(frame.actions.fire.pressed).toBe(false);
  });

  test("B crouches on press and taps dash on release, including when run changes while held", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    pad.axes[0] = -1;
    press(pad, 1);
    const lateral = mapper.update(1 / 60);
    expect(lateral.actions.dash.pressed).toBe(false);
    expect(lateral.actions.slide.held).toBe(true);
    expect(lateral.moveX).toBe(-1);
    press(pad, 1, 0);
    expect(mapper.update(1 / 60).actions.dash.pressed).toBe(true);
    expect(mapper.update(1 / 60).actions.dash.pressed).toBe(false);
    pad.axes[0] = 0;
    pad.axes[1] = -1;
    mapper.update(1 / 60);
    for (const key of [4, 10]) {
      press(pad, key);
      expect(mapper.update(1 / 60).actions.run.held).toBe(true);
      press(pad, 1);
      expect(mapper.update(1 / 60).actions.slide.pressed).toBe(true);
      press(pad, key, 0);
      const held = mapper.update(1 / 60);
      expect(held.actions.dash.pressed).toBe(false);
      expect(held.actions.slide.held).toBe(true);
      press(pad, 1, 0);
      mapper.update(1 / 60);
    }
  });

  test("remaps reload on both devices and releases toggled actions on pause", () => {
    const pad = createPad();
    const mapper = new InputMapper({
      settings: settings({
        bindings: { KeyR: "KeyT", Pad3: "Pad5" },
        toggleRun: true,
        toggleCrouch: true,
      }),
      gamepad: () => pad,
    });
    mapper.keyDown("KeyR");
    press(pad, 3);
    expect(mapper.update(0).actions.reload.pressed).toBe(false);
    press(pad, 5);
    expect(mapper.update(0).actions.reload.pressed).toBe(true);
    expect(mapper.getActionLabel("reload")).toBe("RB");
    mapper.keyDown("KeyT");
    expect(mapper.update(0).actions.reload.pressed).toBe(true);
    expect(mapper.getActionLabel("reload")).toBe("T");
    mapper.keyDown("ShiftLeft");
    mapper.keyDown("KeyC");
    mapper.update(0.05);
    mapper.keyUp("ShiftLeft");
    mapper.keyUp("KeyC");
    const { actions } = mapper.update(0.05);
    expect(actions.slide.held).toBe(true);
    expect(actions.run.held).toBe(true);
    mapper.setContext({ menuOpen: true });
    mapper.setContext({ menuOpen: false });
    expect(mapper.update(0).actions.run.held).toBe(false);
    expect(actions.slide.held).toBe(false);
  });

  test("pauses and releases every gamepad action when the pad disconnects", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    pad.axes[0] = 1;
    press(pad, 0);
    expect(mapper.update(1 / 60).actions.jump.held).toBe(true);

    mapper.keyDown("KeyW");
    mapper.pointerDown(0);
    mapper.setTouch("dash", true);
    setConnected(pad, false);
    const frame = mapper.update(1 / 60);
    expect(frame.gamepadConnected).toBe(false);
    expect(frame.moveY).toBe(0);
    expect(frame.actions.fire.held).toBe(false);
    expect(frame.actions.dash.pressed).toBe(false);
    expect(frame.actions.pause.pressed).toBe(true);
    expect(frame.actions.jump.held).toBe(false);
    expect(frame.moveX).toBe(0);

    setConnected(pad, true);
    press(pad, 0, 0);
    mapper.update(1 / 60);
    press(pad, 2);
    expect(mapper.update(1 / 60).actions.interact.pressed).toBe(true);
  });

  test("returns to keyboard prompts on the next key input", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    pad.axes[0] = 1;
    expect(mapper.update(1 / 60).activeDevice).toBe("gamepad");
    expect(mapper.getActionLabel("interact")).toBe("X");
    mapper.keyDown("KeyW");
    expect(mapper.update(1 / 60).activeDevice).toBe("keyboard");
    expect(mapper.getActionLabel("interact")).toBe("E / Left click");
    mapper.keyUp("KeyW");
    mapper.pointerDelta(1, 0);
    expect(mapper.update(1 / 60).activeDevice).toBe("pointer");
    expect(mapper.getActionLabel("interact")).toBe("E / Left click");
  });

  test("works as soon as it is used in every keyboard profile", () => {
    for (const profile of ["keyboard-mouse", "trackpad", "keyboard-only", "gamepad"] as const) {
      const pad = createPad();
      const mapper = new InputMapper({ settings: settings({ profile }), gamepad: () => pad });
      press(pad, 0);
      const frame = mapper.update(1 / 60);
      expect(frame.activeDevice).toBe("gamepad");
      expect(frame.actions.jump.pressed).toBe(true);
    }
  });

  test("drives menu actions without leaking them into game actions", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    mapper.setContext({ menuOpen: true });
    press(pad, 0);
    let frame = mapper.update(1 / 60);
    expect(frame.menu.accept.pressed).toBe(true);
    expect(frame.actions.jump.pressed).toBe(false);
    press(pad, 0, 0);
    mapper.update(1 / 60);

    pad.axes[1] = -1;
    frame = mapper.update(1 / 60);
    expect(frame.menu.up.pressed).toBe(true);
    expect(frame.menu.up.held).toBe(true);
    frame = mapper.update(1 / 60);
    expect(frame.menu.up.pressed).toBe(false);
    expect(frame.menu.up.held).toBe(true);
  });

  test("keeps held pad input released through a menu until it is repressed", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    pad.axes[0] = 1;
    press(pad, 7);
    let frame = mapper.update(1 / 60);
    expect(frame.moveX).toBeGreaterThan(0);
    expect(frame.actions.fire.held).toBe(true);

    mapper.setContext({ menuOpen: true });
    mapper.update(1 / 60);
    mapper.setContext({ menuOpen: false });
    frame = mapper.update(1 / 60);
    expect(frame.moveX).toBe(0);
    expect(frame.actions.fire.held).toBe(false);
    expect(frame.actions.fire.pressed).toBe(false);

    pad.axes[0] = 0;
    press(pad, 7, 0);
    mapper.update(1 / 60);
    pad.axes[0] = 1;
    press(pad, 7);
    frame = mapper.update(1 / 60);
    expect(frame.moveX).toBeGreaterThan(0);
    expect(frame.actions.fire.pressed).toBe(true);
    expect(frame.actions.fire.held).toBe(true);
  });

  test("uses PlayStation names from the pad id", () => {
    const pad = createPad("Sony DualSense Wireless Controller");
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    press(pad, 0);
    mapper.update(1 / 60);
    expect(mapper.getActionLabel("jump")).toBe("Cross");
    expect(mapper.getActionLabel("interact")).toBe("Square");
    expect(mapper.getActionLabel("fire")).toBe("R2");
    expect(mapper.getActionLabel("map")).toBe("Create");
  });

  test("rumbles only when the setting and actuator allow it", () => {
    const pad = createPad();
    const mapper = new InputMapper({ settings: settings(), gamepad: () => pad });
    mapper.update(1 / 60);
    expect(mapper.rumble(0.8, 0.4, 90)).toBe(true);
    expect(pad.effects).toEqual([{ duration: 90, strongMagnitude: 0.8, weakMagnitude: 0.4 }]);

    const quiet = new InputMapper({
      settings: settings({ rumble: false }),
      gamepad: () => pad,
    });
    quiet.update(1 / 60);
    expect(quiet.rumble(1, 1, 90)).toBe(false);
    expect(pad.effects).toHaveLength(1);
  });
});
