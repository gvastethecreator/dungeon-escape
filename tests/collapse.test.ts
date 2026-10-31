import { describe, expect, test } from "bun:test";
import {
  COLLAPSE_BASE_SECONDS,
  COLLAPSE_DAMAGE,
  COLLAPSE_SECONDS_PER_FLOOR,
  collapseUrgency,
  createCollapseState,
  restoreCollapse,
  startCollapse,
  tickCollapse,
} from "../src/game/Collapse";

describe("Collapse", () => {
  test("the clock starts once, with extra time per floor left to descend", () => {
    const state = createCollapseState();
    expect(collapseUrgency(state)).toBe(0);
    expect(startCollapse(state, 2)).toBe(true);
    expect(state.remaining).toBe(COLLAPSE_BASE_SECONDS + 2 * COLLAPSE_SECONDS_PER_FLOOR);
    expect(startCollapse(state, 0)).toBe(false);
    expect(collapseUrgency(state)).toBeGreaterThan(0);
  });

  test("the cave-in hits the moment the clock ends, then once per second", () => {
    const state = createCollapseState();
    startCollapse(state, 0);
    expect(tickCollapse(state, COLLAPSE_BASE_SECONDS - 0.5)).toBe(0);
    expect(collapseUrgency(state)).toBeGreaterThan(0.99);
    expect(tickCollapse(state, 0.5)).toBe(COLLAPSE_DAMAGE);
    expect(tickCollapse(state, 0.6)).toBe(0);
    expect(tickCollapse(state, 0.4)).toBe(COLLAPSE_DAMAGE);
    expect(tickCollapse(state, 2)).toBe(2 * COLLAPSE_DAMAGE);
  });

  test("a resume restores the saved clock, and no clock when none was saved", () => {
    const state = createCollapseState();
    restoreCollapse(state, 12);
    expect(state.active).toBe(true);
    expect(state.remaining).toBe(12);
    restoreCollapse(state, undefined);
    expect(state.active).toBe(false);
    expect(tickCollapse(state, 99)).toBe(0);
  });
});
