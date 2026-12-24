/**
 * Pure enemy reserve → active seat selection filters.
 * DungeonWorld still mutates seats; this module owns candidacy and pool preference.
 */

export type EnemyActivationMode = "opening" | "play" | "resume";

export interface EnemyActivationSeat {
  kind: string;
  tier: number;
  startsActive: boolean;
  position: { x: number; y: number; z: number };
}

export interface EnemyActivationFilterInput {
  mode: EnemyActivationMode;
  player: { x: number; z: number };
  unlockedMaxTier: number;
  safeSpawnDistance: number;
  /** Resume mode soft exclusion radius. */
  resumeMinDistance?: number;
  /** Minimum separation from already-active seats and this-pulse picks. */
  minSpread: number;
  isKindUnlocked: (kind: string) => boolean;
  isObjectOccupied: (position: { x: number; z: number }) => boolean;
  hasLineOfSight: (position: { x: number; z: number }) => boolean;
  /** Rooms with a set piece or a rest stay as designed. */
  allowsRefill: (position: { x: number; z: number }) => boolean;
}

export function enemyActivationDistance(
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Extra pad beyond ward/pulse repel radii for activation exclusion. */
export const ENEMY_ACTIVATION_FIELD_PAD = 1;

export interface SafeSpawnDistanceInput {
  base: number;
  wardActive?: boolean;
  pulseActive?: boolean;
  wardRadius?: number;
  pulseRadius?: number;
  torchActive?: boolean;
  torchRadius?: number;
  pad?: number;
}

/**
 * Raise the play-mode safe spawn floor when a ward, pulse, or held-torch
 * field is active. Inactive fields leave the difficulty base distance unchanged.
 */
export function resolveSafeSpawnDistance(input: SafeSpawnDistanceInput): number {
  const base = Number.isFinite(input.base) ? input.base : 0;
  const pad = input.pad === undefined ? ENEMY_ACTIVATION_FIELD_PAD : Math.max(0, input.pad);
  let safe = base;
  if (input.wardActive && input.wardRadius !== undefined && Number.isFinite(input.wardRadius)) {
    safe = Math.max(safe, input.wardRadius + pad);
  }
  if (input.pulseActive && input.pulseRadius !== undefined && Number.isFinite(input.pulseRadius)) {
    safe = Math.max(safe, input.pulseRadius + pad);
  }
  if (input.torchActive && input.torchRadius !== undefined && Number.isFinite(input.torchRadius)) {
    safe = Math.max(safe, input.torchRadius + pad);
  }
  return safe;
}

/**
 * Indices into `reserve` that may activate under the current mode and pressure gates.
 */
export function filterEnemyActivationCandidates(
  reserve: readonly EnemyActivationSeat[],
  input: EnemyActivationFilterInput,
): number[] {
  const resumeMin = input.resumeMinDistance ?? 2.4;
  const candidates: number[] = [];
  for (let index = 0; index < reserve.length; index += 1) {
    const enemy = reserve[index]!;
    // The room beats already chose the opening packs; pressure gates do not apply.
    if (input.mode === "opening") {
      if (enemy.startsActive && !input.isObjectOccupied(enemy.position)) candidates.push(index);
      continue;
    }
    if (enemy.tier > input.unlockedMaxTier || !input.allowsRefill(enemy.position)) continue;
    if (!input.isKindUnlocked(enemy.kind)) continue;
    if (input.isObjectOccupied(enemy.position)) continue;
    const distance = enemyActivationDistance(enemy.position, input.player);
    if (input.mode === "play" && distance < input.safeSpawnDistance) continue;
    if (input.mode === "resume" && distance < resumeMin) continue;
    if (input.mode === "play" && input.hasLineOfSight(enemy.position)) continue;
    candidates.push(index);
  }
  return candidates;
}

/**
 * Prefer newest-tier seats that still honor spread, then spread-only, then raw candidates.
 */
export function preferEnemyActivationPool(
  reserve: readonly EnemyActivationSeat[],
  candidates: readonly number[],
  activePositions: readonly { x: number; z: number }[],
  pulsePositions: readonly { x: number; z: number }[],
  unlockedMaxTier: number,
  minSpread: number,
): number[] {
  const spreadCandidates: number[] = [];
  const newest: number[] = [];
  const preferred: number[] = [];
  for (const index of candidates) {
    const enemy = reserve[index]!;
    const isNewest = enemy.tier === unlockedMaxTier;
    if (isNewest) newest.push(index);
    const farFromPulse = pulsePositions.every(
      (active) => enemyActivationDistance(enemy.position, active) >= minSpread,
    );
    if (
      !farFromPulse ||
      !activePositions.every(
        (active) => enemyActivationDistance(enemy.position, active) >= minSpread,
      )
    )
      continue;
    spreadCandidates.push(index);
    if (isNewest) preferred.push(index);
  }
  if (preferred.length > 0) return preferred;
  if (spreadCandidates.length > 0) return spreadCandidates;
  if (newest.length > 0) return newest;
  return [...candidates];
}
