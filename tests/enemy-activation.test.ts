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
  test("raises safe spawn distance for active ward and pulse fields", () => {
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        wardActive: false,
        pulseActive: false,
        wardRadius: 8,
        pulseRadius: 11.5,
      }),
    ).toBe(6);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        wardActive: true,
        pulseActive: false,
        wardRadius: 8,
        pulseRadius: 11.5,
      }),
    ).toBe(9);
    expect(
      resolveSafeSpawnDistance({
        base: 6,
        wardActive: true,
        pulseActive: true,
        wardRadius: 8,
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
      seat("husk", 1, 14, 0, false),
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
      allowsRefill: (position) => position.x !== 14,
    });
    // goblin too close; ratling in sight; the second husk waits in a set-piece room
    expect(play).toEqual([2]);

    const opening = filterEnemyActivationCandidates(reserve, {
      mode: "opening",
      player: { x: 0, z: 0 },
      unlockedMaxTier: 0,
      safeSpawnDistance: 4,
      minSpread: 3,
      isKindUnlocked: () => true,
      isObjectOccupied: () => false,
      hasLineOfSight: () => false,
      allowsRefill: () => false,
    });
    // the beats chose these seats, so tier gates do not apply
    expect(opening).toEqual([0, 1]);

    const resume = filterEnemyActivationCandidates(reserve, {
      mode: "resume",
      player: { x: 0, z: 0 },
      unlockedMaxTier: 2,
      safeSpawnDistance: 4,
      minSpread: 3,
      isKindUnlocked: () => true,
      isObjectOccupied: () => false,
      hasLineOfSight: () => true,
      allowsRefill: () => true,
    });
    expect(resume).toEqual([0, 2, 3]);
  });

  test("prefers newest tier with spread", () => {
    const reserve = [seat("ratling", 0, 0, 0), seat("goblin", 2, 8, 0), seat("husk", 2, 8.5, 0)];
    const pool = preferEnemyActivationPool(reserve, [0, 1, 2], [], [{ x: 8, z: 0 }], 2, 3);
    // index 1 is too close to pulse; newest tier that remains is index 2?
    // 8.5 to 8 = 0.5 < 3 so both newest fail spread → fall back to candidates
    expect(pool.length).toBeGreaterThan(0);
    expect(pool).toContain(0);
  });
});
