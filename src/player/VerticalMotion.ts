/** Offset between the standing camera reference and the collision floor. */
export const FOOT_CLEARANCE = 0.08;

export interface VerticalMotionConfig {
  /**
   * Standing eye height above the default ground when `floorEyeY` is omitted.
   * Also used as the default ground eye plane for single-floor rooms.
   */
  eyeHeight: number;
  /**
   * Absolute eye Y of the current walkable support surface.
   * Defaults to `eyeHeight` when omitted.
   */
  floorEyeY?: number;
  /** Absolute world ceiling plane (underside). Eye clamps to this minus head clearance. */
  ceilingHeight: number;
  headClearance: number;
  gravity: number;
  jumpSpeed: number;
  /**
   * Extra jumps allowed after leaving the ground (1 = classic double jump).
   * Grounded jumps do not consume this budget.
   */
  maxAirJumps: number;
}

export interface VerticalMotionState {
  y: number;
  velocity: number;
  grounded: boolean;
  landingSpeed: number;
  /** Remaining mid-air jumps until the next landing. */
  airJumpsRemaining: number;
  coyoteRemaining: number;
  jumpBufferRemaining: number;
}

export const VERTICAL_EVENT = Object.freeze({
  none: 0,
  jumped: 1 << 0,
  landed: 1 << 1,
  hitCeiling: 1 << 2,
});

export function createVerticalMotionState(eyeHeight: number, maxAirJumps = 1): VerticalMotionState {
  return {
    y: eyeHeight,
    velocity: 0,
    grounded: true,
    landingSpeed: 0,
    airJumpsRemaining: Math.max(0, Math.floor(maxAirJumps)),
    coyoteRemaining: 0,
    jumpBufferRemaining: 0,
  };
}

export function resetVerticalMotion(
  state: VerticalMotionState,
  eyeHeight: number,
  maxAirJumps = 1,
): void {
  state.y = eyeHeight;
  state.velocity = 0;
  state.grounded = true;
  state.landingSpeed = 0;
  state.airJumpsRemaining = Math.max(0, Math.floor(maxAirJumps));
  state.coyoteRemaining = 0;
  state.jumpBufferRemaining = 0;
}

export function resolveFloorEyeY(config: VerticalMotionConfig): number {
  return Number.isFinite(config.floorEyeY) ? (config.floorEyeY as number) : config.eyeHeight;
}

export function stepVerticalMotion(
  state: VerticalMotionState,
  delta: number,
  jumpRequested: boolean,
  config: VerticalMotionConfig,
): number {
  const dt = Math.min(Math.max(delta, 0), 0.05);
  const maxAirJumps = Math.max(0, Math.floor(config.maxAirJumps));
  const floorEyeY = resolveFloorEyeY(config);
  let events = VERTICAL_EVENT.none;
  state.landingSpeed = 0;
  state.coyoteRemaining = state.grounded ? 0.09 : Math.max(0, state.coyoteRemaining - dt);
  state.jumpBufferRemaining = jumpRequested ? 0.12 : Math.max(0, state.jumpBufferRemaining - dt);

  if (state.grounded) {
    if (state.y <= floorEyeY + FOOT_CLEARANCE + 0.001) state.y = floorEyeY;
    else {
      state.grounded = false;
      state.velocity = 0;
    }
  }

  if (state.jumpBufferRemaining > 0) {
    if (state.grounded || state.coyoteRemaining > 0) {
      state.grounded = false;
      state.velocity = config.jumpSpeed;
      state.airJumpsRemaining = maxAirJumps;
      events |= VERTICAL_EVENT.jumped;
    } else if (state.airJumpsRemaining > 0) {
      state.velocity = config.jumpSpeed;
      state.airJumpsRemaining -= 1;
      events |= VERTICAL_EVENT.jumped;
    }
    if (events & VERTICAL_EVENT.jumped) {
      state.coyoteRemaining = 0;
      state.jumpBufferRemaining = 0;
    }
  }

  if (!state.grounded) {
    state.velocity -= config.gravity * dt;
    state.y += state.velocity * dt;
    const ceilingY = Math.max(floorEyeY, config.ceilingHeight - config.headClearance);
    if (state.y >= ceilingY) {
      state.y = ceilingY;
      if (state.velocity > 0) state.velocity = 0;
      events |= VERTICAL_EVENT.hitCeiling;
    }
    if (state.y <= floorEyeY) {
      state.landingSpeed = Math.abs(state.velocity);
      state.y = floorEyeY;
      state.velocity = 0;
      state.grounded = true;
      state.airJumpsRemaining = maxAirJumps;
      events |= VERTICAL_EVENT.landed;
      if (state.jumpBufferRemaining > 0) {
        state.grounded = false;
        state.velocity = config.jumpSpeed;
        state.coyoteRemaining = 0;
        state.jumpBufferRemaining = 0;
        events |= VERTICAL_EVENT.jumped;
      }
    }
  }

  return events;
}
