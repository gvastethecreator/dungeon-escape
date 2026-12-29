import { describe, expect, test } from "bun:test";

import {
  DEFAULT_INPUT_SETTINGS,
  InputMapper,
  isTextEntryTarget,
  shouldIgnoreKeyboardEvent,
} from "../src/input";
import { installUiSurfaceGuard, isEditableTextTarget } from "../src/ui/UiSurfaceGuard";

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
    expect(input.update(1 / 60).actions.run.held).toBe(true);

    input.setContext({ menuOpen: true });
    let frame = input.update(1 / 60);
    expect(frame.moveY).toBe(0);
    expect(frame.actions.run.held).toBe(false);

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

  test("surface guard blocks selection and drag outside text inputs while keeping text editing", () => {
    const fakeEl = (tag: string, attrs: Record<string, string> = {}) => {
      const el = {
        tagName: tag.toUpperCase(),
        hasAttribute: (name: string) => name in attrs,
        getAttribute: (name: string) => attrs[name] ?? null,
        closest(selector: string) {
          if (
            (tag === "input" && selector.includes("input")) ||
            (tag === "textarea" && selector.includes("textarea")) ||
            (attrs.contenteditable !== undefined &&
              attrs.contenteditable !== "false" &&
              selector.includes("contenteditable"))
          ) {
            return el;
          }
          return null;
        },
      };
      return el;
    };

    const textInput = fakeEl("input", { type: "text" });
    const textNodeInInput = { parentElement: textInput };
    const rangeInput = fakeEl("input", { type: "range" });
    const disabledInput = fakeEl("input", { type: "text", disabled: "" });
    const textarea = fakeEl("textarea");
    const hudLabel = fakeEl("span");

    expect(isEditableTextTarget(textInput as unknown as EventTarget)).toBe(true);
    expect(isEditableTextTarget(textNodeInInput as unknown as EventTarget)).toBe(true);
    expect(isEditableTextTarget(textarea as unknown as EventTarget)).toBe(true);
    expect(isEditableTextTarget(rangeInput as unknown as EventTarget)).toBe(false);
    expect(isEditableTextTarget(disabledInput as unknown as EventTarget)).toBe(false);
    expect(isEditableTextTarget(hudLabel as unknown as EventTarget)).toBe(false);

    const listeners = new Map<string, (e: Record<string, unknown>) => void>();
    const fakeDoc = {
      activeElement: hudLabel,
      defaultView: null,
      addEventListener(type: string, fn: (e: Record<string, unknown>) => void) {
        listeners.set(type, fn);
      },
      removeEventListener(type: string) {
        listeners.delete(type);
      },
    } as unknown as Document;

    const cleanup = installUiSurfaceGuard(fakeDoc);
    const dispatch = (type: string, event: Record<string, unknown>) => {
      let prevented = false;
      listeners.get(type)?.({
        ...event,
        preventDefault() {
          prevented = true;
        },
      });
      return prevented;
    };

    expect(dispatch("selectstart", { target: hudLabel })).toBe(true);
    expect(dispatch("selectstart", { target: textNodeInInput })).toBe(false);
    expect(dispatch("dragstart", { target: hudLabel })).toBe(true);
    expect(dispatch("dragstart", { target: textInput })).toBe(false);
    expect(dispatch("keydown", { target: hudLabel, ctrlKey: true, key: "a", code: "KeyA" })).toBe(
      true,
    );
    expect(dispatch("keydown", { target: textInput, ctrlKey: true, key: "a", code: "KeyA" })).toBe(
      false,
    );
    cleanup();
  });
});
