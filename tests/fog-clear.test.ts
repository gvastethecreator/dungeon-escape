import { describe, expect, test } from "bun:test";

import { activateFogClear, FOG_CLEAR_DURATION_SECONDS } from "../src/game/FogClear";
import {
  EXPLORATION_FOG_CLARITY,
  EXPLORATION_FOG_CLEAR,
  EXPLORATION_FOG_HIDDEN_MAX,
  EXPLORATION_FOG_REVEALED,
  resolveExplorationFogMultiplier,
} from "../src/systems/ExplorationFog";

describe("fog clear (clarity phial)", () => {
  test("starts a 20 second clarity window without shortening it", () => {
    expect(FOG_CLEAR_DURATION_SECONDS).toBe(20);
    expect(activateFogClear()).toBe(20);
    expect(activateFogClear(25)).toBe(25);
  });

  test("temporarily drops exploration fog below map-reveal and stone-clear bands", () => {
    expect(EXPLORATION_FOG_CLARITY).toBeLessThan(EXPLORATION_FOG_CLEAR);
    expect(EXPLORATION_FOG_CLARITY).toBeLessThan(EXPLORATION_FOG_REVEALED);
    expect(EXPLORATION_FOG_CLARITY).toBeLessThan(EXPLORATION_FOG_HIDDEN_MAX);

    expect(
      resolveExplorationFogMultiplier({
        exploredCount: 0,
        totalWalkableCells: 400,
        mapRevealed: false,
        fogClearActive: true,
      }),
    ).toBe(EXPLORATION_FOG_CLARITY);

    // Clarity beats a permanent map reveal while the timer runs.
    expect(
      resolveExplorationFogMultiplier({
        exploredCount: 0,
        totalWalkableCells: 400,
        mapRevealed: true,
        fogClearActive: true,
      }),
    ).toBe(EXPLORATION_FOG_CLARITY);

    // Without the pickup, map reveal still uses the soft mid haze.
    expect(
      resolveExplorationFogMultiplier({
        exploredCount: 0,
        totalWalkableCells: 400,
        mapRevealed: true,
        fogClearActive: false,
      }),
    ).toBe(EXPLORATION_FOG_REVEALED);
  });
});
