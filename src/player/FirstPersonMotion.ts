import { BodycamWeaponInertia } from "./BodycamRig";

export interface FirstPersonMotionInput {
  readonly moving: boolean;
  readonly sprinting: boolean;
  readonly slideDepth?: number;
  readonly sliding?: boolean;
  readonly dashing?: boolean;
  readonly stridePhase: number;
  readonly grounded: boolean;
  readonly velocityX: number;
  readonly velocityZ: number;
  readonly cameraMotion: number;
  readonly lookYaw: number;
  readonly lookPitch: number;
  readonly landingSpeed: number;
}

export interface ViewmodelMotion {
  readonly lookDown?: number;
  readonly moving: boolean;
  readonly sprinting: boolean;
  readonly slideDepth?: number;
  readonly sliding?: boolean;
  readonly dashing?: boolean;
  readonly stridePhase: number;
  readonly grounded: boolean;
  readonly velocityX: number;
  readonly velocityZ: number;
  readonly motionScale: number;
  readonly swayYaw: number;
  readonly swayPitch: number;
  readonly landingDip: number;
  readonly bodycam?: boolean;
  readonly weaponYaw?: number;
  readonly weaponPitch?: number;
  readonly weaponRoll?: number;
  readonly weaponX?: number;
  readonly weaponY?: number;
  readonly weaponZ?: number;
}

/** One frame of cosmetic motion, sampled before either hand consumes it. */
export class FirstPersonMotion implements ViewmodelMotion {
  lookDown = 0;
  moving = false;
  sprinting = false;
  slideDepth = 0;
  sliding = false;
  dashing = false;
  stridePhase = 0;
  grounded = true;
  velocityX = 0;
  velocityZ = 0;
  motionScale = 0;
  swayYaw = 0;
  swayPitch = 0;
  landingDip = 0;
  bodycam = false;
  weaponYaw = 0;
  weaponPitch = 0;
  weaponRoll = 0;
  weaponX = 0;
  weaponY = 0;
  weaponZ = 0;
  private readonly bodycamInertia = new BodycamWeaponInertia();
  private momentum = 0;
  private lateralMomentum = 0;
  private yaw = 0;
  private pitch = 0;
  private active = false;

  update(
    input: FirstPersonMotionInput,
    delta: number,
    reducedMotion: boolean,
    active: boolean,
    bodycam = false,
  ): void {
    const dt = Math.max(0, Math.min(delta, 0.05));
    this.moving = input.moving;
    this.sprinting = input.sprinting;
    this.slideDepth = input.slideDepth ?? 0;
    this.sliding = !!input.sliding;
    this.dashing = !!input.dashing;
    this.stridePhase = input.stridePhase;
    this.grounded = input.grounded;
    this.velocityX = input.velocityX;
    this.velocityZ = input.velocityZ;
    this.motionScale = reducedMotion || !active ? 0 : Math.max(0, Math.min(1, input.cameraMotion));
    this.bodycam = bodycam;
    if (bodycam) {
      const inertia = this.bodycamInertia.update({
        delta,
        active,
        reducedMotion,
        motionScale: input.cameraMotion,
        moving: input.moving,
        grounded: input.grounded,
        sprinting: input.sprinting,
        sliding: !!input.sliding,
        dashing: !!input.dashing,
        slideDepth: input.slideDepth ?? 0,
        stridePhase: input.stridePhase,
        lookYaw: input.lookYaw,
        lookPitch: input.lookPitch,
        velocityX: input.velocityX,
        velocityZ: input.velocityZ,
        landingSpeed: input.landingSpeed,
      });
      this.weaponYaw = inertia.yaw;
      this.weaponPitch = inertia.pitch;
      this.weaponRoll = inertia.roll;
      this.weaponX = inertia.x;
      this.weaponY = inertia.y;
      this.weaponZ = inertia.z;
    } else {
      if (
        this.weaponYaw !== 0 ||
        this.weaponPitch !== 0 ||
        this.weaponRoll !== 0 ||
        this.weaponX !== 0 ||
        this.weaponY !== 0 ||
        this.weaponZ !== 0
      ) {
        this.bodycamInertia.reset();
        this.weaponYaw = 0;
        this.weaponPitch = 0;
        this.weaponRoll = 0;
        this.weaponX = 0;
        this.weaponY = 0;
        this.weaponZ = 0;
      }
    }
    if (active && this.active && this.motionScale > 0 && dt > 0) {
      const rawYawDelta = Math.atan2(
        Math.sin(input.lookYaw - this.yaw),
        Math.cos(input.lookYaw - this.yaw),
      );
      const yawDelta = Math.abs(rawYawDelta) > 0.7 ? 0 : rawYawDelta;
      const targetYaw = Math.max(-0.07, Math.min(0.07, (-yawDelta / dt) * 0.018));
      const targetPitch = Math.max(
        -0.055,
        Math.min(0.055, (-(input.lookPitch - this.pitch) / dt) * 0.015),
      );
      // The arm trails a change of direction, then swings past rest on braking.
      const forward = -(
        input.velocityX * Math.sin(input.lookYaw) +
        input.velocityZ * Math.cos(input.lookYaw)
      );
      const lateral =
        input.velocityX * Math.cos(input.lookYaw) - input.velocityZ * Math.sin(input.lookYaw);
      const lag = Math.max(-1, Math.min(1, (forward - this.momentum) / 5));
      const sideLag = lateral - this.lateralMomentum;
      const settle = 1 - Math.exp(-9 * dt);
      this.momentum += (forward - this.momentum) * settle;
      this.lateralMomentum += sideLag * settle;
      const follow = 1 - Math.exp(-22 * dt);
      this.swayYaw +=
        (Math.max(-0.07, Math.min(0.07, targetYaw - sideLag * 0.008)) - this.swayYaw) * follow;
      this.swayPitch += (targetPitch - lag * 0.085 - this.swayPitch) * follow;
      this.landingDip *= Math.exp(-12 * dt);
      if (input.landingSpeed > 0) this.landingDip = Math.min(0.055, input.landingSpeed * 0.006);
    } else {
      this.momentum = this.lateralMomentum = 0;
      this.swayYaw = 0;
      this.swayPitch = 0;
      this.landingDip = 0;
    }
    this.yaw = input.lookYaw;
    const down = Math.min(1, Math.max(0, (-input.lookPitch - 0.08) / 1.1));
    this.lookDown = down * down * (3 - 2 * down);
    this.pitch = input.lookPitch;
    this.active = active;
  }
}
