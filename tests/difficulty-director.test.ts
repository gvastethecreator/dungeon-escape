import { describe, expect, test } from "bun:test";

import {
  DEFAULT_WAVE_SECONDS,
  ENEMY_DANGER_TIER,
  ENEMY_HARD_CAP,
  LEVEL_EVERY_WAVES,
  difficultyLabel,
  enemyDangerScore,
  enemyUnlockSeconds,
  enemyUnlockWave,
  formatRunClock,
  isEnemyKindUnlocked,
  progressWaves,
  resolveDifficultySnapshot,
  resolveDifficultyTuning,
  resolveEnemiesPerWave,
  unlockedMaxTierForWaves,
} from "../src/game/DifficultyDirector";

describe("progressive difficulty director", () => {
  test("the refill clock adds a small pulse to the opening until the cap", () => {
    const start = resolveDifficultySnapshot(0.5, 0, 42, 90, 0, 400);
    const perWave = resolveEnemiesPerWave(42, 0.5);
    const twoWaves = resolveDifficultySnapshot(0.5, DEFAULT_WAVE_SECONDS * 2, 42, 90, 90, 310);
    const late = resolveDifficultySnapshot(0.5, 9_000, 42, 90, 90, 310);

    expect(start.targetEnemies).toBe(90);
    expect(perWave).toBeLessThan(42 / 2);
    expect(twoWaves.targetEnemies).toBe(90 + perWave * 2);
    expect(late.targetEnemies).toBe(late.maxEnemies);
    expect(late.maxEnemies).toBeLessThanOrEqual(ENEMY_HARD_CAP);
  });

  test("difficulty raises the refill and the cap", () => {
    const merciful = resolveDifficultyTuning(0, 42, 60, 400);
    const relentless = resolveDifficultyTuning(1, 42, 60, 400);

    expect(merciful.enemiesPerWave).toBeLessThan(relentless.enemiesPerWave);
    expect(merciful.maxEnemies).toBeLessThan(relentless.maxEnemies);
    expect(relentless.safeSpawnDistance).toBeGreaterThanOrEqual(11);
    expect(difficultyLabel(0.5)).toBe("STANDARD");
  });

  test("unlocks a new danger band every 25-second wave", () => {
    const tuning = resolveDifficultyTuning(0.5, 42, 60, 200);
    const wave = tuning.waveSeconds;

    expect(LEVEL_EVERY_WAVES).toBe(1);
    expect(wave).toBe(25);
    expect(enemyUnlockWave("ratling")).toBe(0);
    expect(enemyUnlockWave("goblin")).toBe(1);
    expect(enemyUnlockWave("bone-slime")).toBe(2);
    expect(enemyUnlockWave("husk")).toBe(3);
    expect(enemyUnlockWave("zombie-orc")).toBe(4);
    expect(enemyUnlockSeconds("goblin", tuning)).toBe(wave);

    expect(isEnemyKindUnlocked("ratling", 0, tuning)).toBe(true);
    expect(isEnemyKindUnlocked("goblin", 0, tuning)).toBe(false);
    expect(isEnemyKindUnlocked("goblin", wave, tuning)).toBe(true);
    expect(isEnemyKindUnlocked("zombie-orc", wave * 3, tuning)).toBe(false);
    expect(isEnemyKindUnlocked("zombie-orc", wave * 4, tuning)).toBe(true);

    // Binding a stone counts as one wave of unlock progress immediately.
    expect(isEnemyKindUnlocked("goblin", 0, tuning, 1)).toBe(true);
    expect(isEnemyKindUnlocked("bone-slime", 0, tuning, 2)).toBe(true);

    expect(unlockedMaxTierForWaves(0)).toBe(0);
    expect(unlockedMaxTierForWaves(1)).toBe(1);
    expect(unlockedMaxTierForWaves(4)).toBe(4);
    expect(progressWaves(wave * 2, wave, 1)).toBe(3);

    const before = resolveDifficultySnapshot(0.5, wave - 0.01, 42, 60, 0, 200);
    const atWave = resolveDifficultySnapshot(0.5, wave, 42, 60, 0, 200);
    expect(before.pressureLevel).toBe(1);
    expect(atWave.pressureLevel).toBe(2);
    expect(atWave.unlockedMaxTier).toBe(1);
  });

  test("orders the roster by combat risk before unlocking heavy threats", () => {
    expect(ENEMY_DANGER_TIER.ratling).toBe(0);
    expect(ENEMY_DANGER_TIER["carrion-stalker"]).toBe(2);
    expect(ENEMY_DANGER_TIER.husk).toBe(3);
    expect(ENEMY_DANGER_TIER["zombie-orc"]).toBe(4);
    expect(enemyDangerScore("zombie-orc")).toBeGreaterThan(enemyDangerScore("ratling"));
  });

  test("clock is fixed-width and ignores invalid negative time", () => {
    expect(formatRunClock(-8)).toBe("00:00");
    expect(formatRunClock(65.9)).toBe("01:05");
    expect(formatRunClock(6_005)).toBe("100:05");
  });
});
