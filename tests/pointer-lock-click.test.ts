import { describe, expect, test } from "bun:test";

import { InputMapper } from "../src/input";

describe("pointer-lock click actions", () => {
  test("a primary press picks one action even with an omitted button index", () => {
    const mapper = new InputMapper();
    expect(mapper.pointerDown(-1, 1)).toBe(true);
    expect(mapper.update(1 / 60).actions.fire.pressed).toBe(true);
    mapper.pointerUp(-1);
    mapper.setContext({ interactionInReach: true });
    mapper.pointerDown(-1, 1);
    const frame = mapper.update(1 / 60);
    expect(frame.actions.fire.pressed).toBe(false);
    expect(frame.actions.interact.pressed).toBe(true);
    expect(mapper.pointerDown(1)).toBe(false);
    expect(mapper.pointerDown(-1, 0)).toBe(false);
  });
  test("captures locked presses once on the document, even outside the canvas", async () => {
    const source = await Bun.file(new URL("../src/input/dom.ts", import.meta.url)).text();
    expect(source).toContain('document.addEventListener("pointerdown", pointerDown, true)');
    expect(source).not.toContain('addEventListener("mousedown"');
  });
});
