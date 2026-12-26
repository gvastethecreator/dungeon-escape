import { describe, expect, test } from "bun:test";

import { mirrorViewActive } from "../src/game/MirrorCurse";
import { SPIN_CURSE_SENSITIVITY_SCALE, SPIN_CURSE_YAW_BIAS } from "../src/game/SpinCurse";
import { projectLocomotionMods } from "../src/player/ControlModsProjection";

describe("ControlModsProjection", () => {
  test("clears all control mods when windows are inactive", () => {
    expect(
      projectLocomotionMods({
        spinCurseRemaining: 0,
        slowCurseRemaining: 0,
        mobilityBoostRemaining: 0,
      }),
    ).toEqual({
      yawBias: 0,
      sensitivityScale: 1,
      slowActive: false,
      mobilityActive: false,
    });
  });

  test("the mirror crosses once, leaving locomotion independent of the view", () => {
    expect(mirrorViewActive(12, false)).toBe(false);
    expect(mirrorViewActive(11.85, true)).toBe(true);
    expect(mirrorViewActive(11.85, false)).toBe(false);
    expect(mirrorViewActive(4, false)).toBe(true);
    expect(mirrorViewActive(0, false)).toBe(false);
  });

  test("projects spin yaw and sensitivity", () => {
    const mods = projectLocomotionMods({
      spinCurseRemaining: 3,
      slowCurseRemaining: 2,
      mobilityBoostRemaining: 1,
    });
    expect(mods.yawBias).toBe(SPIN_CURSE_YAW_BIAS);
    expect(mods.sensitivityScale).toBe(SPIN_CURSE_SENSITIVITY_SCALE);
    expect(mods.slowActive).toBe(true);
    expect(mods.mobilityActive).toBe(true);
  });
});
