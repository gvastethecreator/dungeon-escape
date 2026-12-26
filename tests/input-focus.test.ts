import { describe, expect, test } from "bun:test";

import {
  DEFAULT_INPUT_SETTINGS,
  InputMapper,
  isTextEntryTarget,
  shouldIgnoreKeyboardEvent,
} from "../src/input";

function mapper(): InputMapper {
  return new InputMapper({ settings: DEFAULT_INPUT_SETTINGS });
}

describe("input focus and menus", () => {
  test("losing focus releases held movement and actions until input resumes", () => {
    const input = mapper();
    input.keyDown("KeyW");
    input.keyDown("Space");
    let frame = input.update(1 / 60);
    expect(frame.moveY).toBe(1);
    expect(frame.actions.jump.held).toBe(true);

    input.setSuspended(true);
    frame = input.update(1 / 60);
    expect(frame.moveX).toBe(0);
    expect(frame.moveY).toBe(0);
    expect(frame.actions.jump.held).toBe(false);
    expect(input.keyDown("KeyD")).toBe(false);

    input.setSuspended(false);
    frame = input.update(1 / 60);
    expect(frame.moveY).toBe(0);
    expect(frame.actions.jump.held).toBe(false);
  });

  test("opening a menu releases game actions and arrows become menu input", () => {
    const input = mapper();
    input.keyDown("KeyW");
    input.keyDown("ShiftLeft");
    expect(input.update(1 / 60).actions.dash.held).toBe(true);

    input.setContext({ menuOpen: true });
    let frame = input.update(1 / 60);
    expect(frame.moveY).toBe(0);
    expect(frame.actions.dash.held).toBe(false);

    expect(input.keyDown("ArrowDown")).toBe(true);
    frame = input.update(1 / 60);
    expect(frame.menu.down.pressed).toBe(true);
    expect(frame.menu.down.held).toBe(true);
    expect(frame.actions.pause.pressed).toBe(false);

    input.setContext({ menuOpen: false });
    frame = input.update(1 / 60);
    expect(frame.moveY).toBe(0);
    expect(frame.menu.down.held).toBe(false);
  });

  test("modified keys and text entry are ignored at the DOM edge", () => {
    const base = {
      repeat: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: null,
    } as KeyboardEvent;
    expect(shouldIgnoreKeyboardEvent(base)).toBe(false);
    expect(shouldIgnoreKeyboardEvent({ ...base, repeat: true } as KeyboardEvent)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ ...base, ctrlKey: true } as KeyboardEvent)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ ...base, altKey: true } as KeyboardEvent)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ ...base, metaKey: true } as KeyboardEvent)).toBe(true);

    const field = {
      closest(selector: string): object | null {
        return selector.includes("input") ? {} : null;
      },
    };
    expect(isTextEntryTarget(field as unknown as EventTarget)).toBe(true);
    expect(
      shouldIgnoreKeyboardEvent({
        ...base,
        target: field as unknown as EventTarget,
      } as KeyboardEvent),
    ).toBe(true);
  });
});
