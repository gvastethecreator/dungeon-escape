/**
 * Physical chest-mounted bodycam rig and attenuated independent weapon inertia.
 *
 * Pure math (no Three.js) with unconditionally stable, substepped implicit-Euler
 * second-order spring dynamics so 30/60/90/120/240 FPS produce matching trajectories.
 *
 * Design invariants:
 * - Zero slow 0.2-0.4 Hz idle camera oscillation (VIMS mitigation).
 * - Position/roll offsets stay relative to the controller capsule and strictly
 *   wall-safe (`<= 0.095 m` open, `<= 0.04 m` near walls).
 * - Pitch/yaw visual impulses are read in PlayView AFTER stepRun so aim, hit
 *   projection, sensitivity, and selections remain tied to exact player look.
 * - Crossing/teleport reorientations preserve relative chest mount without
 *   derivative spikes.
 */

export const BODYCAM_CHEST_DROP_STANDING = 0.12;
export const BODYCAM_SPINE_PIVOT_HEIGHT = 0.24;
export const BODYCAM_CHEST_FORWARD_RADIUS = 0.055;
export const BODYCAM_MAX_HORIZONTAL_OFFSET = 0.095;
export const BODYCAM_WALL_HORIZONTAL_OFFSET = 0.04;

const MAX_FRAME_DELTA = 0.08;
const TWO_PI = Math.PI * 2;

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringSpec {
  /** Natural frequency in Hz (kept well above 0.4 Hz VIMS peak). */
  readonly frequency: number;
  /** Damping ratio (1 = critically damped, <1 = light organic settle). */
  readonly damping: number;
  /** Initial velocity response `r` (0 = smooth start, >0 = crisp anticipation). */
  readonly response: number;
  /** Safety clamp on magnitude. */
  readonly maxAbs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createSpring(initial = 0): SpringState {
  return { value: initial, velocity: 0 };
}

export function resetSpring(spring: SpringState, value = 0): void {
  spring.value = value;
  spring.velocity = 0;
}

export function impulseSpring(spring: SpringState, deltaVelocity: number, maxVelocity = 8): void {
  if (!Number.isFinite(deltaVelocity)) return;
  spring.velocity = clamp(spring.velocity + deltaVelocity, -maxVelocity, maxVelocity);
}

/**
 * Advance a second-order spring using the exact closed-form damped harmonic
 * oscillator solution. O(1), unconditionally stable for any `dt`, and zero
 * numerical frequency drift across 30-240 FPS.
 */
export function stepSpring(
  spring: SpringState,
  target: number,
  targetVelocity: number,
  dt: number,
  spec: SpringSpec,
): number {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, MAX_FRAME_DELTA) : 0;
  if (safeDt <= 0) return spring.value;
  const omega = TWO_PI * spec.frequency;
  const zeta = Math.max(0.05, spec.damping);
  const k3 = (spec.response * zeta) / omega;
  const drive = target + k3 * targetVelocity;
  const offset = spring.value - drive;
  let y: number;
  let v: number;
  if (zeta < 0.999) {
    const decay = omega * zeta;
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-decay * safeDt);
    const cos = Math.cos(omegaD * safeDt);
    const sin = Math.sin(omegaD * safeDt) / omegaD;
    y = drive + env * (offset * cos + (spring.velocity + decay * offset) * sin);
    v = env * (spring.velocity * cos - (decay * spring.velocity + omega * omega * offset) * sin);
  } else {
    const env = Math.exp(-omega * safeDt);
    const c2 = spring.velocity + omega * offset;
    y = drive + env * (offset + c2 * safeDt);
    v = env * (spring.velocity - omega * c2 * safeDt);
  }
  if (y > spec.maxAbs) {
    y = spec.maxAbs;
    if (v > 0) v = 0;
  } else if (y < -spec.maxAbs) {
    y = -spec.maxAbs;
    if (v < 0) v = 0;
  }
  spring.value = y;
  spring.velocity = v;
  return y;
}

/** Static sternum drop relative to eye height; compresses cleanly during crouch/slide. */
export function bodycamChestDrop(slideDepth: number): number {
  const depth = clamp(Number.isFinite(slideDepth) ? slideDepth : 0, 0, 1);
  return BODYCAM_CHEST_DROP_STANDING * (1 - 0.65 * depth);
}

const CAMERA_VERTICAL_SPRING: SpringSpec = {
  frequency: 4.9,
  damping: 0.72,
  response: 0.2,
  maxAbs: 0.14,
};
const CAMERA_LATERAL_SPRING: SpringSpec = {
  frequency: 4.2,
  damping: 0.78,
  response: 0.1,
  maxAbs: 0.085,
};
const CAMERA_ROLL_SPRING: SpringSpec = {
  frequency: 4.0,
  damping: 0.8,
  response: 0.15,
  maxAbs: 0.085,
};
const CAMERA_PITCH_SPRING: SpringSpec = {
  frequency: 5.4,
  damping: 0.68,
  response: 0.15,
  maxAbs: 0.11,
};
const CAMERA_YAW_SPRING: SpringSpec = {
  frequency: 5.8,
  damping: 0.76,
  response: 0,
  maxAbs: 0.045,
};

const WEAPON_YAW_SPRING: SpringSpec = {
  frequency: 5.3,
  damping: 0.76,
  response: 0.15,
  maxAbs: 0.11,
};
const WEAPON_PITCH_SPRING: SpringSpec = {
  frequency: 5.4,
  damping: 0.76,
  response: 0.15,
  maxAbs: 0.085,
};
const WEAPON_ROLL_SPRING: SpringSpec = {
  frequency: 4.7,
  damping: 0.78,
  response: 0.1,
  maxAbs: 0.095,
};
const WEAPON_X_SPRING: SpringSpec = {
  frequency: 5.0,
  damping: 0.78,
  response: 0.1,
  maxAbs: 0.042,
};
const WEAPON_Y_SPRING: SpringSpec = {
  frequency: 5.2,
  damping: 0.74,
  response: 0.1,
  maxAbs: 0.036,
};
const WEAPON_Z_SPRING: SpringSpec = {
  frequency: 5.6,
  damping: 0.78,
  response: 0.1,
  maxAbs: 0.04,
};

export interface BodycamCameraInput {
  delta: number;
  moved: boolean;
  grounded: boolean;
  sprinting: boolean;
  sliding: boolean;
  dashing: boolean;
  slideDepth: number;
  reducedMotion: boolean;
  motionScale: number;
  /** Grounded stride amplitude (0..1.38) driven by real ground travel. */
  stepWeight: number;
  stridePhase: number;
  limp: number;
  lookYaw: number;
  lookPitch: number;
  turnRate: number;
  velocityX: number;
  velocityZ: number;
  maxSpeed: number;
  footstep: boolean;
  landed: boolean;
  landingSpeed: number;
  jumped: boolean;
  wallJumped: boolean;
  wallJumpSide: number;
  slideStarted: boolean;
  dashStarted: boolean;
  wallTight: boolean;
  mobilityBoost: boolean;
}

export interface BodycamCameraPose {
  /** Camera-local right offset (metres), including spine-pivot lean arc. */
  rightOffset: number;
  /** Camera-local forward offset (metres), positive along camera forward (-Z local). */
  forwardOffset: number;
  /** Vertical offset relative to standard eye height (includes negative chest drop). */
  verticalOffset: number;
  /** Camera Z roll (radians); leaves camera look direction untouched for aim. */
  roll: number;
  /** Cosmetic chest pitch settle (radians); applied in PlayView AFTER aim read. */
  cosmeticPitch: number;
  /** Cosmetic chest yaw settle (radians); applied in PlayView AFTER aim read. */
  cosmeticYaw: number;
}

export interface BodycamWeaponInput {
  delta: number;
  active: boolean;
  reducedMotion: boolean;
  motionScale: number;
  moving: boolean;
  grounded: boolean;
  sprinting: boolean;
  sliding: boolean;
  dashing: boolean;
  slideDepth: number;
  stridePhase: number;
  lookYaw: number;
  lookPitch: number;
  velocityX: number;
  velocityZ: number;
  landingSpeed: number;
}

export interface BodycamWeaponPose {
  yaw: number;
  pitch: number;
  roll: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Stateful chest-mount camera spring rig owned by FirstPersonController and
 * read by PlayView for post-aim cosmetic chest pitch/yaw settling.
 */
export class BodycamCameraRig {
  private readonly vertical = createSpring();
  private readonly lateral = createSpring();
  private readonly roll = createSpring();
  private readonly pitch = createSpring();
  private readonly yaw = createSpring();
  private prevForwardSpeed = 0;
  private prevLateralSpeed = 0;
  private hasHistory = false;

  readonly pose: BodycamCameraPose = {
    rightOffset: 0,
    forwardOffset: 0,
    verticalOffset: 0,
    roll: 0,
    cosmeticPitch: 0,
    cosmeticYaw: 0,
  };

  /**
   * Clear derivative/spring velocity without snapping the static chest offset.
   * Safe for pose restores, floor crossings, and reorientations.
   */
  resetHistory(): void {
    resetSpring(this.vertical);
    resetSpring(this.lateral);
    resetSpring(this.roll);
    resetSpring(this.pitch);
    resetSpring(this.yaw);
    this.prevForwardSpeed = 0;
    this.prevLateralSpeed = 0;
    this.hasHistory = false;
    this.pose.rightOffset = 0;
    this.pose.forwardOffset = 0;
    this.pose.verticalOffset = 0;
    this.pose.roll = 0;
    this.pose.cosmeticPitch = 0;
    this.pose.cosmeticYaw = 0;
  }

  /** Inject physical shotgun recoil impulse into the chest harness springs. */
  kickRecoil(side: number, motionScale: number, reducedMotion: boolean): void {
    if (reducedMotion || motionScale <= 0) return;
    const scale = clamp(motionScale, 0, 1);
    const s = Number.isFinite(side) ? clamp(side, -1, 1) : 0;
    impulseSpring(this.pitch, 1.55 * scale, 5);
    impulseSpring(this.roll, (0.52 * s - 0.16) * scale, 4);
    impulseSpring(this.yaw, 0.22 * s * scale, 3);
    impulseSpring(this.vertical, -0.34 * scale, 4);
  }

  /** Subtle mechanical chest settle when seating a shell or working the action. */
  nudgeReload(motionScale: number, reducedMotion: boolean): void {
    if (reducedMotion || motionScale <= 0) return;
    const scale = clamp(motionScale, 0, 1);
    impulseSpring(this.pitch, -0.22 * scale, 3);
    impulseSpring(this.roll, -0.14 * scale, 3);
  }

  step(input: BodycamCameraInput): BodycamCameraPose {
    const chestDrop = bodycamChestDrop(input.slideDepth);
    const wallLimit = input.wallTight
      ? BODYCAM_WALL_HORIZONTAL_OFFSET
      : BODYCAM_MAX_HORIZONTAL_OFFSET;
    const wallScale = input.wallTight ? 0.35 : 1;

    // Static sternum pitch arc stays wall-safe even in reduced motion (zero oscillation).
    const pitchFactor = clamp(input.lookPitch, -1.18, 1.18);
    const staticForward =
      BODYCAM_CHEST_FORWARD_RADIUS * (Math.cos(pitchFactor * 0.65) - 0.2) * wallScale;
    const staticArcY = BODYCAM_CHEST_FORWARD_RADIUS * 0.3 * Math.sin(pitchFactor) * wallScale;

    if (input.reducedMotion || input.motionScale <= 0) {
      this.resetHistory();
      const clampedForward = clamp(staticForward, -wallLimit, wallLimit);
      this.pose.rightOffset = 0;
      this.pose.forwardOffset = clampedForward;
      this.pose.verticalOffset = -chestDrop + staticArcY;
      this.pose.roll = 0;
      this.pose.cosmeticPitch = 0;
      this.pose.cosmeticYaw = 0;
      return this.pose;
    }

    const scale = clamp(input.motionScale, 0, 1);
    const dt = clamp(Number.isFinite(input.delta) ? input.delta : 0, 0, MAX_FRAME_DELTA);
    const maxSpeed = Math.max(0.001, input.maxSpeed);

    // Camera-local velocities stay continuous across crossing yaw reorientations.
    const sinY = Math.sin(input.lookYaw);
    const cosY = Math.cos(input.lookYaw);
    const forwardSpeed = -(input.velocityX * sinY + input.velocityZ * cosY);
    const lateralSpeed = input.velocityX * cosY - input.velocityZ * sinY;
    const forwardRatio = clamp(forwardSpeed / maxSpeed, -1, 1);
    const lateralRatio = clamp(lateralSpeed / maxSpeed, -1, 1);

    let forwardAccel = 0;
    let lateralAccel = 0;
    if (this.hasHistory && dt > 0.0005) {
      forwardAccel = clamp((forwardSpeed - this.prevForwardSpeed) / dt, -26, 26);
      lateralAccel = clamp((lateralSpeed - this.prevLateralSpeed) / dt, -26, 26);
    }
    this.prevForwardSpeed = forwardSpeed;
    this.prevLateralSpeed = lateralSpeed;
    this.hasHistory = true;

    // Grounded gait locked strictly to real stridePhase & footstep contact.
    const gait =
      input.grounded && !input.sliding && !input.dashing
        ? clamp(input.stepWeight * (input.mobilityBoost ? 1.1 : 1), 0, 1.38) * scale
        : 0;
    const phase = input.stridePhase;
    const limp = clamp(input.limp, 0, 1);
    const weakSide = limp * (1 + Math.cos(phase)) * 0.5;
    const load = 2 * phase - 0.48;
    const stanceFoot = Math.sin(phase + 0.22);

    const gaitY = (-0.031 * Math.cos(load) - 0.007 * Math.cos(2 * load) - 0.035 * weakSide) * gait;
    const gaitX = (0.024 * stanceFoot - 0.015 * weakSide) * gait;
    const gaitRoll = (-0.018 * Math.sin(phase - 0.16) + 0.018 * weakSide) * gait;
    const gaitPitch = (-0.0085 * Math.cos(load) - 0.003 * weakSide) * gait;
    const gaitYaw = 0.0045 * Math.sin(phase) * gait;

    // Heel-strike, landing, jump, slide and dash impulses into springs.
    if (input.footstep && input.grounded && !input.landed) {
      const footSign = Math.floor(phase / Math.PI) % 2 === 1 ? 1 : -1;
      const stepMag = (input.sprinting ? 1.25 : 0.85) * (1 - 0.45 * input.slideDepth) * scale;
      impulseSpring(this.vertical, -0.34 * stepMag, 4.5);
      impulseSpring(this.pitch, -0.14 * stepMag, 3.5);
      impulseSpring(this.roll, -0.11 * footSign * stepMag, 3);
      impulseSpring(this.yaw, 0.06 * footSign * stepMag, 2);
    }
    if (input.landed && input.landingSpeed > 0.5) {
      const impact = clamp(input.landingSpeed / 9, 0.15, 1.25) * scale;
      impulseSpring(this.vertical, -1.65 * impact, 6);
      impulseSpring(this.pitch, -0.78 * impact, 4.5);
    } else if (input.jumped) {
      impulseSpring(this.vertical, (input.wallJumped ? 0.85 : 0.52) * scale, 4.5);
      impulseSpring(this.pitch, 0.24 * scale, 3);
      if (input.wallJumped && input.wallJumpSide !== 0) {
        impulseSpring(this.roll, input.wallJumpSide * 0.95 * scale, 4);
      }
    }
    if (input.slideStarted) {
      impulseSpring(this.vertical, -0.95 * scale, 5);
      impulseSpring(this.roll, 0.58 * scale, 4);
      impulseSpring(this.pitch, 0.32 * scale, 3.5);
    } else if (input.dashStarted) {
      impulseSpring(this.pitch, -0.35 * scale, 3.5);
      impulseSpring(this.roll, -lateralRatio * 0.55 * scale, 4);
    }

    // Strafe & cornering torso bank (centripetal lean when turning while moving).
    const safeTurnRate = clamp(Number.isFinite(input.turnRate) ? input.turnRate : 0, -9, 9);
    const strafeRoll = -lateralRatio * 0.036 * scale;
    const cornerWeight = 0.0065 + 0.0115 * Math.max(0, forwardRatio);
    const cornerRoll = clamp(-safeTurnRate * cornerWeight, -0.048, 0.048) * scale;
    const slideRoll = input.sliding ? 0.056 * input.slideDepth * scale : 0;
    const targetRoll = clamp(gaitRoll + strafeRoll + cornerRoll + slideRoll, -0.082, 0.082);

    // Braking/acceleration chest inertia pitch + vertical settle (zero 0.2-0.4 Hz idle bob!).
    const accelPitch = clamp(-forwardAccel * 0.0014, -0.024, 0.024) * scale;
    const sprintLeanPitch = input.sprinting && input.grounded ? -0.009 * scale : 0;
    const targetPitch = clamp(gaitPitch + accelPitch + sprintLeanPitch, -0.06, 0.06);
    const targetLateral = clamp(gaitX - lateralAccel * 0.0009 * scale, -0.06, 0.06);
    const targetYaw = clamp(gaitYaw, -0.02, 0.02);

    const springY = stepSpring(this.vertical, gaitY, 0, dt, CAMERA_VERTICAL_SPRING);
    const springX = stepSpring(this.lateral, targetLateral, 0, dt, CAMERA_LATERAL_SPRING);
    const springRoll = stepSpring(this.roll, targetRoll, 0, dt, CAMERA_ROLL_SPRING);
    const springPitch = stepSpring(this.pitch, targetPitch, 0, dt, CAMERA_PITCH_SPRING);
    const springYaw = stepSpring(this.yaw, targetYaw, 0, dt, CAMERA_YAW_SPRING);

    // Spine-pivot torso arc: rolling tilts the sternum laterally around the spine
    // below the mount instead of spinning around the eyeball.
    const spineShiftX = -BODYCAM_SPINE_PIVOT_HEIGHT * Math.sin(springRoll);
    const spineDropY = -BODYCAM_SPINE_PIVOT_HEIGHT * (1 - Math.cos(springRoll));

    let rightOffset = (springX + spineShiftX) * wallScale;
    let forwardOffset = staticForward;
    const horizLen = Math.hypot(rightOffset, forwardOffset);
    if (horizLen > wallLimit) {
      const k = wallLimit / horizLen;
      rightOffset *= k;
      forwardOffset *= k;
    }

    this.pose.rightOffset = rightOffset;
    this.pose.forwardOffset = forwardOffset;
    this.pose.verticalOffset = -chestDrop + staticArcY + spineDropY + springY;
    this.pose.roll = springRoll;
    this.pose.cosmeticPitch = springPitch;
    this.pose.cosmeticYaw = springYaw;
    return this.pose;
  }
}

/**
 * Attenuated independent weapon inertia for bodycam mode.
 * Runs separate second-order springs lagging shoulder/arm mass behind turns,
 * acceleration, braking, and grounded gait while settling back to center aim.
 */
export class BodycamWeaponInertia {
  private readonly yawSpring = createSpring();
  private readonly pitchSpring = createSpring();
  private readonly rollSpring = createSpring();
  private readonly xSpring = createSpring();
  private readonly ySpring = createSpring();
  private readonly zSpring = createSpring();
  private prevYaw = 0;
  private prevPitch = 0;
  private prevForward = 0;
  private prevLateral = 0;
  private active = false;

  readonly pose: BodycamWeaponPose = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };

  reset(): void {
    resetSpring(this.yawSpring);
    resetSpring(this.pitchSpring);
    resetSpring(this.rollSpring);
    resetSpring(this.xSpring);
    resetSpring(this.ySpring);
    resetSpring(this.zSpring);
    this.prevForward = 0;
    this.prevLateral = 0;
    this.active = false;
    this.pose.yaw = 0;
    this.pose.pitch = 0;
    this.pose.roll = 0;
    this.pose.x = 0;
    this.pose.y = 0;
    this.pose.z = 0;
  }

  update(input: BodycamWeaponInput): BodycamWeaponPose {
    const dt = clamp(Number.isFinite(input.delta) ? input.delta : 0, 0, MAX_FRAME_DELTA);
    const scale = input.reducedMotion || !input.active ? 0 : clamp(input.motionScale, 0, 1);

    if (scale <= 0) {
      this.reset();
      this.prevYaw = input.lookYaw;
      this.prevPitch = input.lookPitch;
      return this.pose;
    }

    const sinY = Math.sin(input.lookYaw);
    const cosY = Math.cos(input.lookYaw);
    const forward = -(input.velocityX * sinY + input.velocityZ * cosY);
    const lateral = input.velocityX * cosY - input.velocityZ * sinY;

    let yawRate = 0;
    let pitchRate = 0;
    let forwardAccel = 0;
    let lateralAccel = 0;

    if (this.active && dt > 0.0005) {
      const rawYawDelta = Math.atan2(
        Math.sin(input.lookYaw - this.prevYaw),
        Math.cos(input.lookYaw - this.prevYaw),
      );
      // Ignore sudden crossing/teleport reorientations (>0.7 rad in one frame).
      if (Math.abs(rawYawDelta) < 0.7) {
        yawRate = clamp(rawYawDelta / dt, -10, 10);
      }
      const rawPitchDelta = input.lookPitch - this.prevPitch;
      if (Math.abs(rawPitchDelta) < 0.7) {
        pitchRate = clamp(rawPitchDelta / dt, -8, 8);
      }
      forwardAccel = clamp((forward - this.prevForward) / dt, -26, 26);
      lateralAccel = clamp((lateral - this.prevLateral) / dt, -26, 26);
    }

    if (input.landingSpeed > 0.5) {
      const impact = clamp(input.landingSpeed / 9, 0.15, 1.2) * scale;
      impulseSpring(this.ySpring, -0.42 * impact, 3);
      impulseSpring(this.pitchSpring, -0.48 * impact, 3.5);
    }

    // Independent arm figure-8 lags the chest stride by ~0.38 rad.
    const stepping = input.moving && input.grounded && !input.sliding && !input.dashing;
    const pace = stepping
      ? (input.sprinting ? 1.28 : 0.92) * (1 - 0.48 * clamp(input.slideDepth, 0, 1)) * scale
      : 0;
    const armPhase = input.stridePhase - 0.38;
    const armX = Math.sin(armPhase) * 0.017 * pace;
    const armY = (-Math.cos(armPhase * 2) * 0.014 + Math.cos(armPhase) * 0.005) * pace;
    const armRoll = 0.026 * Math.sin(armPhase) * pace;

    // Attenuated independent weapon lag behind camera look and body momentum.
    const targetYaw = clamp(
      (-yawRate * 0.017 - lateral * 0.0045 - lateralAccel * 0.0012) * scale,
      -0.095,
      0.095,
    );
    const targetPitch = clamp((-pitchRate * 0.014 - forwardAccel * 0.0016) * scale, -0.072, 0.072);
    const targetRoll = clamp((yawRate * 0.015 - lateral * 0.0075 + armRoll) * scale, -0.085, 0.085);
    const targetX = clamp((-yawRate * 0.0048 - lateral * 0.0022 + armX) * scale, -0.038, 0.038);
    const targetY = clamp((-pitchRate * 0.0042 + armY) * scale, -0.03, 0.03);
    const targetZ = clamp((forward * 0.0022 + forwardAccel * 0.0011) * scale, -0.032, 0.032);

    this.pose.yaw = stepSpring(this.yawSpring, targetYaw, 0, dt, WEAPON_YAW_SPRING);
    this.pose.pitch = stepSpring(this.pitchSpring, targetPitch, 0, dt, WEAPON_PITCH_SPRING);
    this.pose.roll = stepSpring(this.rollSpring, targetRoll, 0, dt, WEAPON_ROLL_SPRING);
    this.pose.x = stepSpring(this.xSpring, targetX, 0, dt, WEAPON_X_SPRING);
    this.pose.y = stepSpring(this.ySpring, targetY, 0, dt, WEAPON_Y_SPRING);
    this.pose.z = stepSpring(this.zSpring, targetZ, 0, dt, WEAPON_Z_SPRING);

    this.prevYaw = input.lookYaw;
    this.prevPitch = input.lookPitch;
    this.prevForward = forward;
    this.prevLateral = lateral;
    this.active = true;
    return this.pose;
  }
}
