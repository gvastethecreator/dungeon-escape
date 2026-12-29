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
  /** Minimum separation from already-active seats and this-pulse picks. */
  minSpread: number;
  isKindUnlocked: (kind: string) => boolean;
  isObjectOccupied: (position: { x: number; z: number }) => boolean;
  hasLineOfSight: (position: { x: number; z: number }) => boolean;
}

export function enemyActivationDistance(
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Extra pad beyond torch/pulse repel radii for activation exclusion. */
export const ENEMY_ACTIVATION_FIELD_PAD = 1;

export interface SafeSpawnDistanceInput {
  base: number;
  pulseActive?: boolean;
  pulseRadius?: number;
  torchActive?: boolean;
  torchRadius?: number;
  pad?: number;
}

/**
 * Raise the play-mode safe spawn floor when a pulse or held-torch
 * field is active. Inactive fields leave the difficulty base distance unchanged.
 */
export function resolveSafeSpawnDistance(input: SafeSpawnDistanceInput): number {
  const base = Number.isFinite(input.base) ? input.base : 0;
  const pad = input.pad === undefined ? ENEMY_ACTIVATION_FIELD_PAD : Math.max(0, input.pad);
  let safe = base;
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
  const candidates: number[] = [];
  for (let index = 0; index < reserve.length; index += 1) {
    const enemy = reserve[index]!;
    if (input.mode === "opening" && !enemy.startsActive) continue;
    if (enemy.tier > input.unlockedMaxTier) continue;
    if (!input.isKindUnlocked(enemy.kind)) continue;
    if (input.isObjectOccupied(enemy.position)) continue;
    const distance = enemyActivationDistance(enemy.position, input.player);
    if (distance < input.safeSpawnDistance || input.hasLineOfSight(enemy.position)) continue;
    candidates.push(index);
  }
  return candidates;
}

export interface EnemyFlankContext {
  readonly player: { x: number; z: number };
  /** Preferred maximum distance for live reinforcements (world units). */
  readonly maxEngageDistance: number;
}

const FLANK_SECTORS = 6;

function flankSector(origin: { x: number; z: number }, point: { x: number; z: number }): number {
  const angle = Math.atan2(point.z - origin.z, point.x - origin.x);
  const normalized = (angle + Math.PI) / (Math.PI * 2);
  return Math.floor(normalized * FLANK_SECTORS) % FLANK_SECTORS;
}

/**
 * Prefer newest-tier seats that still honor spread, then spread-only, then raw candidates.
 * During live play, bias toward reachable approach bends within engagement range and
 * under-represented angular sectors so waves flank instead of stacking down one lane.
 */
export function preferEnemyActivationPool(
  reserve: readonly EnemyActivationSeat[],
  candidates: readonly number[],
  activePositions: readonly { x: number; z: number }[],
  pulsePositions: readonly { x: number; z: number }[],
  unlockedMaxTier: number,
  minSpread: number,
  flank?: EnemyFlankContext,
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
  let pool: number[];
  if (preferred.length > 0) pool = preferred;
  else if (spreadCandidates.length > 0) pool = spreadCandidates;
  else if (newest.length > 0) pool = newest;
  else pool = [...candidates];

  if (!flank || pool.length <= 1) return pool;

  const engaged = pool.filter(
    (index) =>
      enemyActivationDistance(reserve[index]!.position, flank.player) <= flank.maxEngageDistance,
  );
  const working = engaged.length > 0 ? engaged : pool;
  if (working.length <= 1) return working;

  const sectorLoad = new Int32Array(FLANK_SECTORS);
  for (const active of activePositions) {
    if (enemyActivationDistance(active, flank.player) <= flank.maxEngageDistance) {
      sectorLoad[flankSector(flank.player, active)]! += 1;
    }
  }
  for (const picked of pulsePositions) {
    sectorLoad[flankSector(flank.player, picked)]! += 2;
  }

  let minLoad = Infinity;
  for (const index of working) {
    const load = sectorLoad[flankSector(flank.player, reserve[index]!.position)]!;
    if (load < minLoad) minLoad = load;
  }
  const flanked = working.filter(
    (index) => sectorLoad[flankSector(flank.player, reserve[index]!.position)]! <= minLoad,
  );
  return flanked.length > 0 ? flanked : working;
}
