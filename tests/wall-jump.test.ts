import { describe, expect, test } from "bun:test";

import {
  createWallJumpState,
  DEFAULT_WALL_JUMP_CONFIG,
  stepWallJump,
  type WallJumpContact,
  type WallJumpFrame,
  type WallJumpResult,
} from "../src/player/WallJump.ts";

function resultOut(): WallJumpResult {
  return {
    jumped: false,
    velocityX: 0,
    velocityZ: 0,
    verticalSpeed: 0,
    normalX: 0,
    normalZ: 0,
  };
}

function frame(contact: WallJumpContact, patch: Partial<WallJumpFrame> = {}): WallJumpFrame {
  return {
    delta: 1 / 60,
    jumpRequested: false,
    grounded: false,
    velocityX: 0,
    velocityZ: 0,
    eyeY: 1.68,
    ceilingEyeY: 4.22,
    contact,
    ...patch,
  };
}

const eastWall = { touching: true, normalX: 1, normalZ: 0, climbable: true };
const westWall = { touching: true, normalX: -1, normalZ: 0, climbable: true };
const noWall = { touching: false, normalX: 0, normalZ: 0, climbable: true };

describe("WallJump", () => {
  test("refuses the same wall, accepts the facing wall, and keeps momentum along it", () => {
    const state = createWallJumpState();
    const out = resultOut();

    stepWallJump(state, frame(eastWall, { jumpRequested: true, velocityX: -2, velocityZ: 4 }), out);
    expect(out.jumped).toBe(true);
    expect(out.verticalSpeed).toBeCloseTo(DEFAULT_WALL_JUMP_CONFIG.upSpeed, 5);
    expect(out.velocityX).toBeCloseTo(DEFAULT_WALL_JUMP_CONFIG.awaySpeed, 5);
    expect(out.velocityZ).toBeCloseTo(4, 5);
    expect(out.normalX).toBe(1);

    stepWallJump(state, frame(eastWall, { jumpRequested: true }), out);
    expect(out.jumped).toBe(false);

    stepWallJump(state, frame(westWall, { jumpRequested: true, velocityX: 2, velocityZ: -3 }), out);
    expect(out.jumped).toBe(true);
    expect(out.velocityX).toBeCloseTo(-DEFAULT_WALL_JUMP_CONFIG.awaySpeed, 5);
    expect(out.velocityZ).toBeCloseTo(-3, 5);
    expect(out.normalX).toBe(-1);
  });

  test("keeps a short leaving grace and landing resets the used wall", () => {
    const state = createWallJumpState();
    const out = resultOut();

    stepWallJump(state, frame(eastWall), out);
    stepWallJump(state, frame(noWall, { jumpRequested: true, delta: 0.05 }), out);
    expect(out.jumped).toBe(true);

    stepWallJump(state, frame(eastWall, { jumpRequested: true }), out);
    expect(out.jumped).toBe(false);

    stepWallJump(state, frame(noWall, { grounded: true }), out);
    expect(out.jumped).toBe(false);

    stepWallJump(state, frame(eastWall, { jumpRequested: true }), out);
    expect(out.jumped).toBe(true);

    const expired = createWallJumpState();
    stepWallJump(expired, frame(eastWall), out);
    for (let frameIndex = 0; frameIndex < 3; frameIndex += 1) {
      stepWallJump(expired, frame(noWall, { delta: 0.05 }), out);
    }
    stepWallJump(expired, frame(noWall, { jumpRequested: true }), out);
    expect(out.jumped).toBe(false);
  });

  test("refuses a ceiling press and an unclimbable sealed blocker", () => {
    const state = createWallJumpState();
    const out = resultOut();

    stepWallJump(
      state,
      frame(eastWall, {
        jumpRequested: true,
        eyeY: 4.2,
        ceilingEyeY: 4.22,
      }),
      out,
    );
    expect(out.jumped).toBe(false);

    const sealed = createWallJumpState();
    stepWallJump(
      sealed,
      frame({ touching: true, normalX: 1, normalZ: 0, climbable: false }, { jumpRequested: true }),
      out,
    );
    expect(out.jumped).toBe(false);
  });
});
