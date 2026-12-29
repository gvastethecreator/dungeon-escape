import { ENEMY_ARCHETYPES, type EnemyKind } from "../world/EnemyArchetypes.ts";

export const DEFAULT_DIFFICULTY = 0.5;

/** Hard active-enemy ceiling so large maps stay inside the instancing budget. */
export const ENEMY_HARD_CAP = 280;

/**
 * Minimum horizontal distance between newly activated enemies (world units).
 * Keeps reinforcement pops from stacking on the same corner while allowing
 * multi-angle flanks across adjacent rooms and bends.
 */
export const ENEMY_ACTIVATION_SPREAD = 7.5;

/**
 * Pressure steps and danger-band unlocks climb every this many reinforcement
 * pulses. 1 = a new type band every pulse.
 */
export const LEVEL_EVERY_WAVES = 1;

export type DifficultyLabel = "MERCIFUL" | "CAUTIOUS" | "STANDARD" | "HARD" | "RELENTLESS";

export interface DifficultyTuning {
  value: number;
  label: DifficultyLabel;
  fastSeconds: number;
  initialOccupiedRooms: number;
  initialEnemies: number;
  maxEnemies: number;
  /** Enemies added to the active target each reinforcement pulse. */
  enemiesPerWave: number;
  waveSeconds: number;
  /** Danger tier (0-2) already unlocked at floor entry for mid/late campaigns. */
  startingTier: number;
  dangerUnlockScale: number;
  safeSpawnDistance: number;
  revealSeconds: number;
}

export interface DifficultySnapshot extends DifficultyTuning {
  elapsedSeconds: number;
  activeEnemies: number;
  reserveEnemies: number;
  targetEnemies: number;
  pressureLevel: number;
  unlockedKinds: number;
  /** Highest danger tier (0-4) currently unlocked. */
  unlockedMaxTier: number;
  /** Wave index from time + keys (each key counts as one wave of progress). */
  progressWaves: number;
  nextEscalationSeconds: number | null;
}

export const ENEMY_DANGER_TIER: Readonly<Record<EnemyKind, number>> = {
  ratling: 0,
  spider: 0,
  carrion: 0,
  goblin: 1,
  imp: 1,
  ghost: 1,
  "carrion-stalker": 2,
  "bone-slime": 2,
  "white-eyed-shadow": 3,
  husk: 3,
  "zombie-orc": 4,
};

/** Wave index (0-based) at which each kind's danger band unlocks. */
const KIND_PHASE: Readonly<Record<EnemyKind, number>> = {
  goblin: 1,
  ratling: 0,
  "bone-slime": 2,
  spider: 0,
  carrion: 0,
  "carrion-stalker": 2,
  husk: 3,
  imp: 1,
  ghost: 1,
  "white-eyed-shadow": 3,
  "zombie-orc": 4,
};

// One new danger band every wave or key.
const PHASE_WAVES = [0, 1, 2, 3, 4] as const;
const PHASE_KIND_COUNTS = [3, 6, 8, 10, 11] as const;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DIFFICULTY;
  return Math.min(1, Math.max(0, value));
}

function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function difficultyLabel(value: number): DifficultyLabel {
  const difficulty = clamp01(value);
  if (difficulty < 0.2) return "MERCIFUL";
  if (difficulty < 0.4) return "CAUTIOUS";
  if (difficulty < 0.65) return "STANDARD";
  if (difficulty < 0.85) return "HARD";
  return "RELENTLESS";
}

/** Comparable threat score built from hit strength, hit rate, speed, reach and awareness. */
export function enemyDangerScore(kind: EnemyKind): number {
  const enemy = ENEMY_ARCHETYPES[kind];
  const behaviorWeight =
    enemy.behavior === "phase" || enemy.behavior === "erratic"
      ? 2
      : enemy.behavior === "dash_halt" || enemy.behavior === "orbit"
        ? 1.4
        : enemy.behavior === "skitter"
          ? 0.8
          : 0;
  return Number(
    (
      enemy.damage * 0.5 +
      (enemy.damage / enemy.attackCooldown) * 0.2 +
      enemy.speed * 1.5 +
      enemy.attackRange +
      enemy.detectionRange * 0.08 +
      behaviorWeight
    ).toFixed(2),
  );
}

/**
 * Time waves plus one wave of progress per bound key so key finds also
 * unlock harder kinds and raise pressure.
 */
export function progressWaves(elapsedSeconds: number, waveSeconds: number, keysFound = 0): number {
  const wave = Math.max(1, waveSeconds);
  const elapsed = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  const keys = Math.max(0, Math.floor(keysFound));
  return Math.floor(elapsed / wave) + keys;
}

/** Initial danger tier unlocked at floor entry so mid/late biomes open with varied threats. */
export function startingDangerTier(difficulty: number): number {
  const d = clamp01(difficulty);
  if (d >= 0.82) return 2;
  if (d >= 0.55) return 1;
  return 0;
}

export function resolveDifficultyTuning(
  value: number,
  roomCount: number,
  availableEnemies: number,
  fastSeconds: number,
  firstMap = false,
): DifficultyTuning {
  const difficulty = clamp01(value);
  const rooms = Math.max(1, Math.floor(roomCount));
  const available = Math.min(ENEMY_HARD_CAP, Math.max(0, Math.floor(availableEnemies)));
  // On the first map send a patrol before a fast runner clears the gallery.
  const waveSeconds = firstMap
    ? Math.max(4, Math.min(8, Math.round(fastSeconds / 7)))
    : Math.max(5, Math.min(12, Math.round(fastSeconds / 5)));
  const startingTier = firstMap ? 0 : startingDangerTier(difficulty);
  const densityPerRoom = mix(1.0, 2.75, Math.pow(difficulty, 1.35));
  const compactBoost = firstMap
    ? 0
    : Math.min(0.6, Math.max(0, (48 - Math.max(12, fastSeconds)) * 0.025));
  const rawInitial = Math.round(rooms * (densityPerRoom + compactBoost)) + (firstMap ? 3 : 0);
  // Keep reserve depth for waves and living replenishment, preserve full room
  // occupancy on large low-difficulty maps, and cap huge crowds for frame pacing.
  const openingCap = Math.min(
    available,
    Math.max(rooms, 88),
    Math.max(rooms, Math.floor(available * mix(0.45, 0.56, difficulty))),
  );
  const initialEnemies = Math.min(available, rawInitial, openingCap);
  const pulses = 4 + Math.floor(fastSeconds / waveSeconds);
  const share = Math.max(firstMap ? 2 : 1, Math.round(rooms * mix(0.24, 0.5, difficulty)));
  const reserveBudget = Math.max(0, available - initialEnemies);
  const enemiesPerWave = Math.max(
    1,
    Math.min(share, Math.max(1, Math.floor(reserveBudget / Math.max(3, Math.min(pulses, 8))))),
  );
  // Concurrent living target scales smoothly across live campaign order while
  // keeping huge floors inside the simulation budget as reserves replenish kills.
  const livingCeiling = Math.min(
    ENEMY_HARD_CAP,
    Math.round(mix(28, 112, Math.pow(difficulty, 1.15))) + Math.max(0, rooms - 34) * 4,
  );
  const waveHeadroom = Math.round(mix(10, 16, difficulty));
  const mapCap = initialEnemies + enemiesPerWave * waveHeadroom;
  const maxEnemies = Math.min(available, Math.max(initialEnemies, Math.min(livingCeiling, mapCap)));
  return {
    value: difficulty,
    label: difficultyLabel(difficulty),
    fastSeconds,
    initialOccupiedRooms: Math.min(rooms, initialEnemies),
    initialEnemies,
    maxEnemies,
    enemiesPerWave,
    waveSeconds,
    startingTier,
    dangerUnlockScale: 1,
    safeSpawnDistance: firstMap ? mix(10, 8, difficulty) : mix(14, 11, difficulty),
    revealSeconds: mix(1.4, 1.0, difficulty),
  };
}

export function enemyUnlockWave(kind: EnemyKind): number {
  return PHASE_WAVES[KIND_PHASE[kind]] ?? 0;
}

export function enemyUnlockSeconds(kind: EnemyKind, tuning: DifficultyTuning): number {
  const needed = Math.max(0, enemyUnlockWave(kind) - tuning.startingTier);
  return needed * tuning.waveSeconds * tuning.dangerUnlockScale;
}

export function isEnemyKindUnlocked(
  kind: EnemyKind,
  elapsedSeconds: number,
  tuning: DifficultyTuning,
  keysFound = 0,
): boolean {
  const waves = progressWaves(elapsedSeconds, tuning.waveSeconds, keysFound) + tuning.startingTier;
  return waves + 1e-6 >= enemyUnlockWave(kind);
}

/** Highest danger tier unlocked for the current progress wave index. */
export function unlockedMaxTierForWaves(progressWaveCount: number): number {
  const waves = Math.max(0, Math.floor(progressWaveCount));
  let tier = 0;
  for (let index = 1; index < PHASE_WAVES.length; index += 1) {
    if (waves < PHASE_WAVES[index]!) break;
    tier = index;
  }
  return tier;
}

/**
 * Each collected key permanently raises the active-enemy target by one
 * full reinforcement pulse, so progress toward the gate also escalates threat.
 */
export function keyEnemyPressureBonus(keysFound: number, enemiesPerWave: number): number {
  const keys = Math.max(0, Math.floor(keysFound));
  const wave = Math.max(1, Math.floor(enemiesPerWave));
  return keys * wave;
}

export function resolveDifficultySnapshot(
  value: number,
  elapsedSeconds: number,
  roomCount: number,
  activeEnemies: number,
  reserveEnemies: number,
  fastSeconds: number,
  keysFound = 0,
  firstMap = false,
): DifficultySnapshot {
  const active = Math.max(0, Math.floor(activeEnemies));
  const reserve = Math.max(0, Math.floor(reserveEnemies));
  const available = active + reserve;
  const elapsed = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  const tuning = resolveDifficultyTuning(value, roomCount, available, fastSeconds, firstMap);
  const waves = progressWaves(elapsed, tuning.waveSeconds, keysFound);
  const timeWaves = Math.floor(elapsed / tuning.waveSeconds);
  // Time and objectives use the same bounded reinforcement size.
  const cumulativeWaveEnemies = timeWaves * tuning.enemiesPerWave;
  const keyBonus = keyEnemyPressureBonus(keysFound, tuning.enemiesPerWave);
  const targetEnemies = Math.min(
    tuning.maxEnemies,
    tuning.initialEnemies + cumulativeWaveEnemies + keyBonus,
  );
  const pressureLevel = Math.min(5, 1 + Math.floor(waves / LEVEL_EVERY_WAVES));
  const unlockedMaxTier = unlockedMaxTierForWaves(waves + tuning.startingTier);
  const unlockedKinds = PHASE_KIND_COUNTS[unlockedMaxTier] ?? PHASE_KIND_COUNTS[0]!;
  const nextWave = (timeWaves + 1) * tuning.waveSeconds;
  return {
    ...tuning,
    elapsedSeconds: elapsed,
    activeEnemies: active,
    reserveEnemies: reserve,
    targetEnemies,
    pressureLevel,
    unlockedKinds,
    unlockedMaxTier,
    progressWaves: waves,
    nextEscalationSeconds: targetEnemies >= tuning.maxEnemies ? null : nextWave,
  };
}

export function formatRunClock(elapsedSeconds: number): string {
  const safe = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
