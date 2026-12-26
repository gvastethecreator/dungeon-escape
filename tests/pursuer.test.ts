import { describe, expect, test } from "bun:test";

import {
  activatePursuer,
  choosePursuerSpawn,
  createPursuerState,
  notePursuerPushed,
  pursuerLimitForKeys,
  PURSUER_PUSH_DELAY_SECONDS,
  PURSUER_SPEED_MULTIPLIER,
  stepPursuer,
  type PursuerMove,
} from "../src/world/Pursuer.ts";

function moveOut(): PursuerMove {
  return {
    active: false,
    announce: false,
    goalX: 0,
    goalZ: 0,
    dirX: 0,
    dirZ: 0,
    speed: 0,
    usesPath: false,
    fleeing: false,
    pushDelayed: false,
    canStrike: false,
    distance: 0,
  };
}

describe("Pursuer", () => {
  test("uses the path around a corner instead of walking into the wall", () => {
    const state = createPursuerState();
    activatePursuer(state);
    const out = moveOut();
    const path = {
      nextStepInto(_position: { x: number; z: number }, goal: { x: number; z: number }) {
        goal.x = 2;
        goal.z = 2;
        return true;
      },
    };

    stepPursuer(
      state,
      {
        delta: 1 / 60,
        position: { x: 0, z: 0 },
        player: { x: 8, z: 0 },
        baseSpeed: 2,
        path,
      },
      out,
    );

    expect(out.announce).toBe(true);
    expect(out.usesPath).toBe(true);
    expect(out.goalX).toBe(2);
    expect(out.goalZ).toBe(2);
    expect(out.dirX).toBeCloseTo(Math.SQRT1_2, 5);
    expect(out.dirZ).toBeCloseTo(Math.SQRT1_2, 5);
    expect(out.speed).toBeCloseTo(2 * PURSUER_SPEED_MULTIPLIER, 5);
    expect(out.speed).toBeLessThan(18);

    stepPursuer(
      state,
      {
        delta: 1 / 60,
        position: { x: 0, z: 0 },
        player: { x: 8, z: 0 },
        baseSpeed: 2,
        path,
      },
      out,
    );
    expect(out.announce).toBe(false);

    stepPursuer(
      state,
      {
        delta: 1 / 60,
        position: { x: 0, z: 0 },
        player: { x: 100, z: 0 },
        baseSpeed: 2,
      },
      out,
    );
    expect(out.usesPath).toBe(false);
    expect(out.goalX).toBe(100);
    expect(out.speed).toBeGreaterThan(0);
  });

  test("limits total seats by collected keys and picks a far hidden spawn", () => {
    expect(pursuerLimitForKeys(0)).toBe(0);
    expect(pursuerLimitForKeys(1)).toBe(1);
    expect(pursuerLimitForKeys(2)).toBe(2);
    expect(pursuerLimitForKeys(3)).toBe(3);
    expect(pursuerLimitForKeys(4)).toBe(3);
    expect(pursuerLimitForKeys(Number.NaN)).toBe(0);

    const out = { x: 0, z: 0 };
    const found = choosePursuerSpawn(
      {
        player: { x: 0, z: 0 },
        candidates: [
          { x: 5, z: 0 },
          { x: 12, z: 0 },
          { x: 13, z: 0 },
          { x: 7, z: 0 },
          { x: 14, z: 0 },
        ],
        canOccupy: (point) => point.x !== 13,
        hasLineOfSight: (point) => point.x === 12,
      },
      out,
    );

    expect(found).toBe(true);
    expect(out).toEqual({ x: 14, z: 0 });
  });

  test("a dash push costs pursuit time", () => {
    const state = createPursuerState();
    activatePursuer(state);
    const out = moveOut();
    const input = {
      delta: 0.2,
      position: { x: 0, z: 0 },
      player: { x: 6, z: 0 },
      baseSpeed: 2,
    };

    expect(PURSUER_PUSH_DELAY_SECONDS).toBeCloseTo(0.654, 5);
    notePursuerPushed(state, 0.5);
    stepPursuer(state, input, out);
    expect(out.speed).toBe(0);
    expect(out.pushDelayed).toBe(true);
    expect(out.canStrike).toBe(false);

    stepPursuer(state, input, out);
    expect(out.speed).toBe(0);

    stepPursuer(state, input, out);
    expect(out.speed).toBeGreaterThan(0);
    expect(out.pushDelayed).toBe(false);
  });

  test("freeze, torch, and ward use the ordinary enemy rules", () => {
    const state = createPursuerState();
    activatePursuer(state);
    const out = moveOut();
    const base = {
      delta: 1 / 60,
      position: { x: 0, z: 0 },
      player: { x: 3, z: 0 },
      baseSpeed: 2,
    };

    stepPursuer(state, { ...base, frozen: true }, out);
    expect(out.speed).toBe(0);
    expect(out.canStrike).toBe(false);

    stepPursuer(state, { ...base, repelRadius: 8.25 }, out);
    expect(out.fleeing).toBe(true);
    expect(out.dirX).toBeCloseTo(-1, 5);
    expect(out.speed).toBeCloseTo(2 * PURSUER_SPEED_MULTIPLIER, 5);
    expect(out.canStrike).toBe(false);

    stepPursuer(state, { ...base, slowRadius: 7.4, slowSpeedMultiplier: 0.45 }, out);
    expect(out.fleeing).toBe(false);
    expect(out.speed).toBeCloseTo(2 * PURSUER_SPEED_MULTIPLIER * 0.45, 5);
    expect(out.canStrike).toBe(true);

    stepPursuer(
      state,
      {
        ...base,
        player: { x: 2, z: 0 },
        repelRadius: 2.65,
        slowRadius: 7.4,
        slowSpeedMultiplier: 0.45,
      },
      out,
    );
    expect(out.fleeing).toBe(true);
    expect(out.speed).toBeCloseTo(2 * PURSUER_SPEED_MULTIPLIER, 5);
    expect(out.canStrike).toBe(false);
  });
});
