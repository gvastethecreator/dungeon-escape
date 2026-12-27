import { describe, expect, test } from "bun:test";
import { threatIntensityFromDistance } from "../src/audio/AudioThreatPolicy";

describe("AudioThreatPolicy", () => {
  test("maps distance to squared intensity", () => {
    expect(threatIntensityFromDistance(null)).toBe(0);
    expect(threatIntensityFromDistance(2.2)).toBe(1);
    expect(threatIntensityFromDistance(2.2 + 12.8)).toBe(0);
    const mid = threatIntensityFromDistance(2.2 + 12.8 * 0.5);
    expect(mid).toBeCloseTo(0.25, 5);
  });
});
