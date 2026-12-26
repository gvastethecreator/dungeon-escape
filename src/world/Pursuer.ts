export interface PursuerPoint {
  x: number;
  z: number;
}

export const PURSUER_KINDS = ["ratling", "zombie-orc", "spider"] as const;
export const PURSUER_CAP = PURSUER_KINDS.length;
export const PURSUER_SPEED_MULTIPLIER = 1.2;
export const PURSUER_SPAWN_MIN_DISTANCE = 6;
export const PURSUER_SPAWN_MAX_DISTANCE = 15;
/** Matches the dash ram stagger in 2e996b1: 0.19 + 29 * 0.016. */
export const PURSUER_PUSH_DELAY_SECONDS = 0.654;

export const PURSUER_PRESENTATION = Object.freeze({
  scale: 1.15,
  albedo: 0.32,
  eyePower: 4,
  eyeRadius: 3.2,
  eyeHalo: 8,
  haloSize: 1.75,
  haloOpacity: 0.46,
});

export interface PursuerState {
  active: boolean;
  announced: boolean;
  pushDelay: number;
}

export function createPursuerState(): PursuerState {
  return { active: false, announced: false, pushDelay: 0 };
}

export function activatePursuer(state: PursuerState): void {
  state.active = true;
  state.announced = false;
  state.pushDelay = 0;
}

export function resetPursuerState(state: PursuerState): void {
  state.active = false;
  state.announced = false;
  state.pushDelay = 0;
}

/** Total pursuer seats a map may use after `keysHeld` keys are collected. */
export function pursuerLimitForKeys(keysHeld: number): number {
  if (!Number.isFinite(keysHeld)) return 0;
  return Math.min(PURSUER_CAP, Math.max(0, Math.floor(keysHeld)));
}

export interface PursuerSpawnQuery {
  player: PursuerPoint;
  candidates: readonly PursuerPoint[];
  canOccupy: (point: PursuerPoint) => boolean;
  hasLineOfSight: (point: PursuerPoint) => boolean;
  minDistance?: number;
  maxDistance?: number;
}

/** Pick the farthest hidden candidate inside the spawn ring. Spawn-time only. */
export function choosePursuerSpawn(query: PursuerSpawnQuery, out: PursuerPoint): boolean {
  const minDistance = Number.isFinite(query.minDistance)
    ? Math.max(0, query.minDistance as number)
    : PURSUER_SPAWN_MIN_DISTANCE;
  const maxDistance = Number.isFinite(query.maxDistance)
    ? Math.max(minDistance, query.maxDistance as number)
    : PURSUER_SPAWN_MAX_DISTANCE;
  let bestDistance = -1;
  let found = false;
  for (const candidate of query.candidates) {
    const distance = Math.hypot(candidate.x - query.player.x, candidate.z - query.player.z);
    if (!Number.isFinite(distance) || distance < minDistance || distance > maxDistance) continue;
    if (distance <= bestDistance || !query.canOccupy(candidate)) continue;
    if (query.hasLineOfSight(candidate)) continue;
    bestDistance = distance;
    out.x = candidate.x;
    out.z = candidate.z;
    found = true;
  }
  return found;
}

export interface PursuerPath {
  nextStepInto(position: PursuerPoint, out: PursuerPoint): boolean;
}

export interface PursuerStepInput {
  delta: number;
  position: PursuerPoint;
  player: PursuerPoint;
  /** Ordinary forward speed after biome, gait, and curse modifiers, before the elite multiplier. */
  baseSpeed: number;
  path?: PursuerPath;
  /** Time freeze: no movement, no attack, and no recovery from push delay. */
  frozen?: boolean;
  /** Luminous ward / close torch radius. Inside it the pursuer backs away. */
  repelRadius?: number;
  repelSpeedMultiplier?: number;
  /** Held torch's wider slow ring. */
  slowRadius?: number;
  slowSpeedMultiplier?: number;
}

export interface PursuerMove {
  active: boolean;
  /** True once when a new pursuer starts; play its distant warning here. */
  announce: boolean;
  goalX: number;
  goalZ: number;
  dirX: number;
  dirZ: number;
  speed: number;
  usesPath: boolean;
  fleeing: boolean;
  pushDelayed: boolean;
  /** False when freeze, push delay, or a protection field blocks the ordinary strike. */
  canStrike: boolean;
  distance: number;
}

const pathGoalScratch: PursuerPoint = { x: 0, z: 0 };

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function createPursuerMove(): PursuerMove {
  const move = {} as PursuerMove;
  writeIdleMove(move);
  return move;
}

function writeIdleMove(out: PursuerMove): void {
  out.active = false;
  out.announce = false;
  out.goalX = 0;
  out.goalZ = 0;
  out.dirX = 0;
  out.dirZ = 0;
  out.speed = 0;
  out.usesPath = false;
  out.fleeing = false;
  out.pushDelayed = false;
  out.canStrike = false;
  out.distance = Number.POSITIVE_INFINITY;
}

/** Mark the body as shoved by a dash. The fling owns motion while this runs. */
export function notePursuerPushed(state: PursuerState, seconds = PURSUER_PUSH_DELAY_SECONDS): void {
  state.pushDelay = Math.max(state.pushDelay, Math.max(0, seconds));
}

/**
 * Relentless movement decision. There is deliberately no sight or detection input:
 * once active, a pursuer never gives up. Reuse `out`; this writes no objects.
 */
export function stepPursuer(
  state: PursuerState,
  input: PursuerStepInput,
  out: PursuerMove,
): PursuerMove {
  writeIdleMove(out);
  if (!state.active) return out;

  const frozen = input.frozen === true;
  const delta = Number.isFinite(input.delta) ? Math.max(0, input.delta) : 0;
  if (!frozen) state.pushDelay = Math.max(0, state.pushDelay - delta);

  const playerDx = input.player.x - input.position.x;
  const playerDz = input.player.z - input.position.z;
  const distance = Math.hypot(playerDx, playerDz);
  const repelRadius = Math.max(0, finiteOrZero(input.repelRadius ?? 0));
  const slowRadius = Math.max(0, finiteOrZero(input.slowRadius ?? 0));
  const fleeing = repelRadius > 0 && distance < repelRadius;

  out.active = true;
  out.announce = !state.announced;
  out.distance = distance;
  out.fleeing = fleeing;
  state.announced = true;

  let goalX = input.player.x;
  let goalZ = input.player.z;
  let dirX = 0;
  let dirZ = 1;
  if (fleeing) {
    if (distance > 1e-4) {
      dirX = -playerDx / distance;
      dirZ = -playerDz / distance;
    }
    goalX = input.position.x + dirX;
    goalZ = input.position.z + dirZ;
  } else {
    if (input.path?.nextStepInto(input.position, pathGoalScratch)) {
      goalX = pathGoalScratch.x;
      goalZ = pathGoalScratch.z;
      out.usesPath = true;
    }
    const goalDx = goalX - input.position.x;
    const goalDz = goalZ - input.position.z;
    const goalDistance = Math.hypot(goalDx, goalDz);
    if (goalDistance > 1e-4) {
      dirX = goalDx / goalDistance;
      dirZ = goalDz / goalDistance;
    }
  }

  let speed = Math.max(0, finiteOrZero(input.baseSpeed)) * PURSUER_SPEED_MULTIPLIER;
  if (fleeing) {
    speed *= Math.max(1, finiteOrZero(input.repelSpeedMultiplier ?? 1));
  } else if (slowRadius > 0 && distance < slowRadius) {
    speed *= Math.min(1, Math.max(0, finiteOrZero(input.slowSpeedMultiplier ?? 1)));
  }
  out.pushDelayed = state.pushDelay > 0;
  if (frozen || out.pushDelayed) speed = 0;

  out.goalX = goalX;
  out.goalZ = goalZ;
  out.dirX = dirX;
  out.dirZ = dirZ;
  out.speed = speed;
  out.canStrike = !frozen && !out.pushDelayed && !fleeing;
  return out;
}
