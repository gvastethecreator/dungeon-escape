export interface WallJumpContact {
  touching: boolean;
  /** Unit normal pointing away from the wall into playable space. */
  normalX: number;
  normalZ: number;
  /** False for the gate and other sealed blockers that must never be climbed. */
  climbable: boolean;
}

export interface WallJumpConfig {
  /** Upward speed assigned to the vertical controller on a wall jump. */
  upSpeed: number;
  /** Least horizontal speed away from the wall. */
  awaySpeed: number;
  /** Time after contact ends when the wall still accepts one jump. */
  graceSeconds: number;
  /** Early press window, matching the ordinary jump buffer. */
  bufferSeconds: number;
  /** Required free eye-space below the ceiling. */
  minHeadroom: number;
  /** Dot at or above this counts as the same wall direction. */
  sameNormalDot: number;
}

export const DEFAULT_WALL_JUMP_CONFIG: Readonly<WallJumpConfig> = Object.freeze({
  upSpeed: 6.3,
  awaySpeed: 6.8,
  graceSeconds: 0.12,
  bufferSeconds: 0.12,
  minHeadroom: 0.04,
  sameNormalDot: 0.98,
});

// Carry the normal impulse across one 2.4 m passage with the old key held.
const EXIT_SECONDS = 0.29;

export interface WallJumpState {
  exitRemaining: number;
  contactRemaining: number;
  contactNormalX: number;
  contactNormalZ: number;
  contactClimbable: boolean;
  used: boolean;
  usedNormalX: number;
  usedNormalZ: number;
  jumpBufferRemaining: number;
}

export interface WallJumpFrame {
  delta: number;
  jumpRequested: boolean;
  grounded: boolean;
  velocityX: number;
  velocityZ: number;
  /** Current eye Y, matching VerticalMotionState.y. */
  eyeY: number;
  /** Highest eye Y under the local ceiling. Use `Infinity` only for open-air rigs. */
  ceilingEyeY: number;
  contact: WallJumpContact;
}

export interface WallJumpResult {
  jumped: boolean;
  velocityX: number;
  velocityZ: number;
  verticalSpeed: number;
  normalX: number;
  normalZ: number;
}

export function createWallJumpState(): WallJumpState {
  return {
    exitRemaining: 0,
    contactRemaining: 0,
    contactNormalX: 0,
    contactNormalZ: 0,
    contactClimbable: false,
    used: false,
    usedNormalX: 0,
    usedNormalZ: 0,
    jumpBufferRemaining: 0,
  };
}

export function resetWallJumpState(state: WallJumpState): void {
  state.exitRemaining = 0;
  state.contactRemaining = 0;
  state.contactNormalX = 0;
  state.contactNormalZ = 0;
  state.contactClimbable = false;
  state.used = false;
  state.usedNormalX = 0;
  state.usedNormalZ = 0;
  state.jumpBufferRemaining = 0;
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function writeResult(input: WallJumpFrame, out: WallJumpResult): void {
  out.jumped = false;
  out.velocityX = finiteOrZero(input.velocityX);
  out.velocityZ = finiteOrZero(input.velocityZ);
  out.verticalSpeed = 0;
  out.normalX = 0;
  out.normalZ = 0;
}

/**
 * Advance contact memory and answer one jump press. The controller owns world
 * collision; this module only consumes its small per-frame contact report.
 */
export function stepWallJump(
  state: WallJumpState,
  input: WallJumpFrame,
  out: WallJumpResult,
  config: Readonly<WallJumpConfig> = DEFAULT_WALL_JUMP_CONFIG,
): WallJumpResult {
  writeResult(input, out);
  const delta = Number.isFinite(input.delta) ? Math.min(Math.max(input.delta, 0), 0.05) : 0;
  if (input.grounded) {
    resetWallJumpState(state);
    return out;
  }

  state.exitRemaining = Math.max(0, state.exitRemaining - delta);
  state.jumpBufferRemaining = input.jumpRequested
    ? Math.max(0, config.bufferSeconds)
    : Math.max(0, state.jumpBufferRemaining - delta);

  let contactValid = false;
  if (input.contact.touching) {
    const length = Math.hypot(input.contact.normalX, input.contact.normalZ);
    if (!input.contact.climbable) state.contactRemaining = 0;
    if (length > 1e-4) {
      contactValid = true;
      state.contactRemaining = Math.max(0, config.graceSeconds);
      state.contactNormalX = input.contact.normalX / length;
      state.contactNormalZ = input.contact.normalZ / length;
      state.contactClimbable = input.contact.climbable;
    }
  }
  if (!contactValid) {
    state.contactRemaining = Math.max(0, state.contactRemaining - delta);
  }

  if (
    state.jumpBufferRemaining <= 0 ||
    state.contactRemaining <= 0 ||
    !state.contactClimbable ||
    !Number.isFinite(input.eyeY)
  ) {
    return out;
  }

  const openCeiling = input.ceilingEyeY === Number.POSITIVE_INFINITY;
  if (
    !openCeiling &&
    (!Number.isFinite(input.ceilingEyeY) ||
      input.ceilingEyeY - input.eyeY < Math.max(0, config.minHeadroom))
  ) {
    return out;
  }

  const normalX = state.contactNormalX;
  const normalZ = state.contactNormalZ;
  if (state.used) {
    const dot = normalX * state.usedNormalX + normalZ * state.usedNormalZ;
    if (dot >= config.sameNormalDot) return out;
  }

  const velocityX = finiteOrZero(input.velocityX);
  const velocityZ = finiteOrZero(input.velocityZ);
  const normalVelocity = velocityX * normalX + velocityZ * normalZ;
  const tangentX = velocityX - normalVelocity * normalX;
  const tangentZ = velocityZ - normalVelocity * normalZ;
  const awaySpeed = Math.max(Math.max(0, config.awaySpeed), Math.max(0, normalVelocity));

  out.jumped = true;
  out.velocityX = tangentX + normalX * awaySpeed;
  out.velocityZ = tangentZ + normalZ * awaySpeed;
  out.verticalSpeed = Math.max(0, config.upSpeed);
  out.normalX = normalX;
  out.normalZ = normalZ;

  state.exitRemaining = EXIT_SECONDS;
  state.used = true;
  state.usedNormalX = normalX;
  state.usedNormalZ = normalZ;
  state.contactRemaining = 0;
  state.jumpBufferRemaining = 0;
  return out;
}
