import { describe, expect, test } from "bun:test";
import {
  filterEnemyActivationCandidates,
  preferEnemyActivationPool,
  resolveSafeSpawnDistance,
  type EnemyActivationSeat,
} from "../src/world/EnemyActivation";

function seat(
  kind: string,
  tier: number,
  x: number,
  z: number,
  startsActive = true,
): EnemyActivationSeat {
  return { kind, tier, startsActive, position: { x, y: 0, z } };
}

describe("EnemyActivation", () => {
  test("raises safe spawn distance for active torch and pulse fields", () => {
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        torchActive: false,
        pulseActive: false,
        torchRadius: 8,
        pulseRadius: 11.5,
      }),
    ).toBe(6);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        torchActive: true,
        pulseActive: false,
        torchRadius: 8,
        pulseRadius: 11.5,
      }),
    ).toBe(9);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        torchActive: true,
        pulseActive: true,
        torchRadius: 8,
        pulseRadius: 11.5,
      }),
    ).toBe(12.5);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        torchActive: true,
        torchRadius: 7.4,
      }),
    ).toBe(8.4);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        torchActive: false,
        torchRadius: 7.4,
      }),
    ).toBe(6);
  });

  test("filters by mode, tier, distance, and LOS", () => {
    const reserve = [
      seat("ratling", 0, 10, 0, true),
      seat("goblin", 2, 1, 0, true),
      seat("husk", 1, 12, 0, false),
    ];
    const play = filterEnemyActivationCandidates(reserve, {
      mode: "play",
      player: { x: 0, z: 0 },
      unlockedMaxTier: 1,
      safeSpawnDistance: 4,
      minSpread: 3,
      isKindUnlocked: () => true,
      isObjectOccupied: () => false,
      hasLineOfSight: (position) => position.x === 10,
    });
    // goblin too close; ratling has LOS; husk is far enough and tier-ok but not startsActive-gated in play
    expect(play).toEqual([2]);

    const opening = filterEnemyActivationCandidates(reserve, {
      mode: "opening",
      player: { x: 0, z: 0 },
      unlockedMaxTier: 2,
      safeSpawnDistance: 4,
      minSpread: 3,
      isKindUnlocked: () => true,
      isObjectOccupied: () => false,
      hasLineOfSight: () => false,
    });
    // Even a preselected seat must respect the entrance radius.
    expect(opening).toEqual([0]);

    const resume = filterEnemyActivationCandidates(reserve, {
      mode: "resume",
      player: { x: 0, z: 0 },
      unlockedMaxTier: 2,
      safeSpawnDistance: 4,
      minSpread: 3,
      isKindUnlocked: () => true,
      isObjectOccupied: () => false,
      hasLineOfSight: () => true,
    });
    expect(resume).toEqual([]);
  });

  test("prefers newest tier with spread", () => {
    const reserve = [seat("ratling", 0, 0, 0), seat("goblin", 2, 8, 0), seat("husk", 2, 8.5, 0)];
    const pool = preferEnemyActivationPool(reserve, [0, 1, 2], [], [{ x: 8, z: 0 }], 2, 3);
    // index 1 is too close to pulse; newest tier that remains is index 2?
    // 8.5 to 8 = 0.5 < 3 so both newest fail spread → fall back to candidates
    expect(pool.length).toBeGreaterThan(0);
    expect(pool).toContain(0);
  });

  test("prefers nearby engagement bends in under-occupied flank sectors during play", () => {
    const reserve = [
      seat("goblin", 1, 18, 0), // East (already occupied by active threats)
      seat("imp", 1, 0, 18), // South (open flank within engagement range)
      seat("ghost", 1, 0, -60), // Far north (outside engagement band)
    ];
    const active = [
      { x: 10, z: 0 },
      { x: 14, z: 1 },
    ];
    const pool = preferEnemyActivationPool(reserve, [0, 1, 2], active, [], 1, 4, {
      player: { x: 0, z: 0 },
      maxEngageDistance: 34,
    });
    expect(pool).toEqual([1]);
  });
});
