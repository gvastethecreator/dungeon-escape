import { describe, expect, test } from "bun:test";

import {
  activateMobilityBoost,
  MOBILITY_BOOST_CAMERA_BOB_SCALE,
  MOBILITY_BOOST_DURATION_SECONDS,
  MOBILITY_BOOST_FOOTSTEP_GAIN,
  MOBILITY_BOOST_FOV_KICK,
  MOBILITY_BOOST_SPEED_MULTIPLIER,
  MOBILITY_BOOST_STRIDE_RATE,
} from "../src/game/MobilityBoost";

describe("mobility boost", () => {
  test("starts a bounded speed, stamina, and trap-immunity window", () => {
    expect(activateMobilityBoost()).toBe(MOBILITY_BOOST_DURATION_SECONDS);
    expect(MOBILITY_BOOST_SPEED_MULTIPLIER).toBeGreaterThan(1);
    expect(MOBILITY_BOOST_SPEED_MULTIPLIER).toBeLessThanOrEqual(1.35);
  });

  test("does not shorten an active pickup", () => {
    expect(activateMobilityBoost(20)).toBe(20);
  });

  test("owns the boosted feel tunables for camera, cadence, and footsteps", () => {
    expect(MOBILITY_BOOST_CAMERA_BOB_SCALE).toBeGreaterThan(1.5);
    expect(MOBILITY_BOOST_CAMERA_BOB_SCALE).toBeLessThanOrEqual(2.4);
    expect(MOBILITY_BOOST_FOV_KICK).toBeGreaterThan(2);
    expect(MOBILITY_BOOST_FOV_KICK).toBeLessThanOrEqual(5);
    expect(MOBILITY_BOOST_STRIDE_RATE).toBeGreaterThan(0.65);
    expect(MOBILITY_BOOST_STRIDE_RATE).toBeLessThan(0.9);
    expect(MOBILITY_BOOST_FOOTSTEP_GAIN).toBeGreaterThan(1.8);
    expect(MOBILITY_BOOST_FOOTSTEP_GAIN).toBeLessThanOrEqual(2.6);
    expect(MOBILITY_BOOST_SPEED_MULTIPLIER).toBeGreaterThan(1.2);
  });
});
