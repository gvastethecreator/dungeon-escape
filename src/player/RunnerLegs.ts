import type { HeroAura } from "../world/HeroAura";
import * as THREE from "three";
import type { ControllerState } from "./FirstPersonController";
import { FOOT_CLEARANCE } from "./VerticalMotion";
import { PACE } from "../game/PaceTuning";

// The shadow and the skinned body share the same pivot, even when the
// legs are outside the view. Breathing, shake and bob move the eye only.
export function runnerScale(p: ControllerState) {
  const height = p.position.y - p.jumpHeight - FOOT_CLEARANCE - PACE.slide.crouch * p.slideDepth;
  return THREE.MathUtils.clamp(height / 1.52, 0.44, 1);
}

export function runnerSetback(p: ControllerState, scale: number) {
  // The low slide drops the waist into the wider bottom of the frustum.
  return scale * (0.316 + 0.079 * THREE.MathUtils.smoothstep(p.slideDepth, 0.38, 0.86));
}

// The rig faces +Z. Bone translations stay fixed, including the slight
// outward splay between hip, knee and ankle.
class Leg {
  readonly thigh: THREE.Object3D;
  readonly knee: THREE.Object3D;
  readonly foot: THREE.Object3D;
  readonly side: number;
  readonly upper: number;
  readonly lower: number;
  readonly splay: number;
  readonly restThigh = new THREE.Quaternion();
  readonly restKnee = new THREE.Quaternion();
  readonly restFoot = new THREE.Quaternion();
  readonly plant = new THREE.Vector3();
  readonly target = new THREE.Vector3();
  // Numbers identify successive heel strikes.
  step?: number | "idle" | "swing";
  yaw = 0;
  roll = 0;
  turn = 0;

  constructor(root: THREE.Object3D, suffix: string) {
    this.thigh = root.getObjectByName("Thigh" + suffix)!;
    this.knee = root.getObjectByName("Knee" + suffix)!;
    this.foot = root.getObjectByName("Foot" + suffix)!;
    this.side = Math.sign(this.thigh.position.x);
    this.upper = -this.knee.position.y;
    this.lower = -this.foot.position.y;
    this.splay = this.knee.position.x + this.foot.position.x;
  }

  // The slide clip rolls onto the heel. Blending into it can otherwise
  // drive the heel through the floor while the thigh swings forward.
  slideHeight() {
    return this.target
      .set(0, -0.199, -0.108)
      .applyQuaternion(this.foot.quaternion)
      .add(this.foot.position)
      .applyQuaternion(this.knee.quaternion)
      .add(this.knee.position)
      .applyQuaternion(this.thigh.quaternion).y;
  }

  // Rotate the plane of the bend sideways, then solve the two links in
  // that plane. Cancel both rotations at the ankle to keep the sole level.
  bend(hips: THREE.Object3D, yaw: number) {
    const { thigh, knee, foot, target, upper, lower, splay } = this;
    const x = target.x - thigh.position.x;
    const down = hips.position.y - target.y;
    const vertical = Math.sqrt(Math.max(0, x * x + down * down - splay * splay));
    const bank = Math.atan2(x, down) - Math.atan2(splay, vertical);
    const z = target.z;
    const cosine =
      (vertical * vertical + z * z - upper * upper - lower * lower) / (2 * upper * lower);
    const flex = Math.acos(THREE.MathUtils.clamp(cosine, -1, 1));
    const swing = Math.atan2(lower * Math.sin(flex), upper + lower * Math.cos(flex));
    thigh.rotation.set(-Math.atan2(z, vertical) - swing, 0, bank, "ZXY");
    knee.rotation.set(flex, 0, 0);
    foot.quaternion.multiplyQuaternions(thigh.quaternion, knee.quaternion).invert();
    foot.rotateY(this.yaw - yaw);
    foot.rotateX(this.roll);
  }
}

export class RunnerLegs {
  private readonly hips: THREE.Object3D;
  private readonly legs: Leg[];
  private readonly belt = new THREE.Bone();
  private readonly original: THREE.Bone[];
  private readonly firstPerson: THREE.Bone[];
  private readonly trim: { source: THREE.Bone; bone: THREE.Bone }[] = [];
  private readonly inverse = new THREE.Matrix4();
  private hipY = 0;
  private posed = false;
  private lastBeat = -1;
  private distance = 0;
  private readonly previous = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  constructor(
    private readonly root: THREE.Object3D,
    private readonly skin: THREE.SkinnedMesh,
  ) {
    this.hips = root.getObjectByName("Hips")!;
    this.legs = [new Leg(root, "R"), new Leg(root, "L")];

    // The belt mesh includes part of the coat. Fold only that open rim
    // away from the lens, leaving the real spine, hips and legs upright.
    this.hips.add(this.belt);
    this.original = skin.skeleton.bones;
    const joints = new Map<THREE.Object3D, THREE.Bone>([[this.hips, this.belt]]);
    this.firstPerson = this.original.map((source) => {
      if (source === this.hips) return this.belt;
      const parent = joints.get(source.parent!);
      if (!parent || source.name.startsWith("Thigh")) return source;
      const bone = new THREE.Bone();
      bone.position.copy(source.position);
      parent.add(bone);
      joints.set(source, bone);
      if (source.name === "Spine") bone.rotation.x = -0.24;
      else this.trim.push({ source, bone });
      return bone;
    });
  }

  reset() {
    this.lastBeat = -1;
    for (const leg of this.legs) {
      leg.step = undefined;
      leg.turn = 0;
    }
  }

  // AnimationMixer skips unchanged tracks. Restore its last sample before
  // blending another clip or showing the complete runner on the stairs.
  restore() {
    if (!this.posed) return;
    this.hips.position.y = this.hipY;
    this.skin.skeleton.bones = this.original;
    for (const leg of this.legs) {
      leg.thigh.quaternion.copy(leg.restThigh);
      leg.knee.quaternion.copy(leg.restKnee);
      leg.foot.quaternion.copy(leg.restFoot);
      leg.foot.scale.setScalar(1);
    }
    this.posed = false;
  }

  pose(p: ControllerState, dt: number, aura?: HeroAura) {
    const { root, hips } = this;
    this.posed = true;
    this.hipY = hips.position.y;
    const grounded = p.grounded && !p.sliding && !p.dashing;
    const beat = p.stridePhase / Math.PI;
    const advance = beat - this.lastBeat;
    const stride =
      this.lastBeat >= 0 && advance > 0 ? (p.distanceTravelled - this.distance) / advance : 0;
    this.lastBeat = beat;
    this.distance = p.distanceTravelled;
    if (grounded) {
      root.updateMatrix();
      this.inverse.copy(root.matrix).invert();
      if (p.moving) {
        if (stride > 0) this.direction.subVectors(p.position, this.previous).setY(0);
        else this.direction.set(p.velocityX, 0, p.velocityZ);
        this.direction.transformDirection(this.inverse);
      }
      this.previous.copy(p.position);
    } else this.reset();

    for (const leg of this.legs) {
      leg.restThigh.copy(leg.thigh.quaternion);
      leg.restKnee.copy(leg.knee.quaternion);
      leg.restFoot.copy(leg.foot.quaternion);
      if (!grounded) continue;
      this.place(leg, p, beat, stride, dt);
      // Lower the pelvis at full extension instead of stretching the shin.
      const dx = leg.target.x - leg.thigh.position.x;
      const reach = (leg.upper + leg.lower) ** 2 + leg.splay ** 2 - dx * dx - leg.target.z ** 2;
      hips.position.y = Math.min(hips.position.y, leg.target.y + Math.sqrt(Math.max(0, reach)));
    }
    if (grounded) {
      for (const leg of this.legs) leg.bend(hips, p.lookYaw);
    } else if (p.sliding) {
      hips.position.y = -0.951 - Math.min(this.legs[0].slideHeight(), this.legs[1].slideHeight());
    }

    this.skin.skeleton.bones = this.firstPerson;
    this.belt.rotation.x = p.sliding ? -0.46 : -0.36;
    for (const { source, bone } of this.trim) bone.quaternion.copy(source.quaternion);
    for (const leg of this.legs) {
      leg.foot.scale.set(1.14, 1, 1.18);
      leg.foot.rotateY(leg.side * 0.14);
      aura?.atBoot(leg.foot, leg.side);
    }
  }

  private place(leg: Leg, p: ControllerState, beat: number, stride: number, dt: number) {
    const { root } = this;
    const { target, plant, side } = leg;
    const yaw = p.lookYaw;
    target.set(leg.thigh.position.x + leg.splay, -0.752, 0);
    leg.roll = 0;
    if (!p.moving) {
      // Pivot one boot at a time, leaving the supporting boot in world space.
      const other = this.legs[side < 0 ? 1 : 0];
      target.applyMatrix4(root.matrix);
      if (leg.step === undefined) {
        plant.copy(target);
        leg.yaw = yaw;
      }
      if (leg.step === "swing") leg.turn = 0.3;
      const error = Math.atan2(Math.sin(yaw - leg.yaw), Math.cos(yaw - leg.yaw));
      const gap = Math.hypot(plant.x - target.x, plant.z - target.z) / root.scale.y;
      if (leg.turn || gap > 0.34 || (!other.turn && (Math.abs(error) > 0.22 || gap > 0.085))) {
        const follow = Math.min(1, (dt * 9) / (1 - leg.turn));
        leg.turn = Math.min(1, leg.turn + dt * 9);
        plant.lerp(target, follow);
        leg.yaw += error * follow;
        if (leg.turn === 1) leg.turn = 0;
      }
      leg.step = "idle";
      target.copy(plant).applyMatrix4(this.inverse);
      target.y = -0.752 + Math.sin(Math.PI * leg.turn) * 0.055;
      return;
    }
    leg.turn = 0;
    // One beat per controller footfall. Measure metres per beat after
    // collisions and speed modifiers, then release before overextension.
    const phase = beat + (side < 0 ? 1 : 0);
    const step = Math.floor(phase / 2);
    const t = phase - step * 2;
    const { x: lateral, z: forward } = this.direction;
    const reach = (p.sprinting ? 0.36 : 0.32) - 0.055 * Math.abs(lateral);
    const contact = stride > 0 ? Math.min(0.85, (2 * reach * root.scale.y) / stride) : 0.25;
    const u = THREE.MathUtils.clamp((t - contact) / (2 - contact), 0, 1);
    const travel = t < contact ? reach * (1 - (2 * t) / contact) : -reach * Math.cos(Math.PI * u);
    const lift = Math.sin(Math.PI * u);
    target.x += lateral * travel + side * 0.095 * Math.abs(lateral);
    target.z = forward * travel;
    target.y += (p.sprinting ? 0.116 : 0.064) * lift;
    leg.roll = 0.176 * forward * Math.sin(2 * Math.PI * u);
    if (t < contact) {
      if (leg.step !== step) {
        leg.step = step;
        leg.yaw = yaw;
        plant.copy(target).applyMatrix4(root.matrix);
      }
      target.copy(plant).applyMatrix4(this.inverse).setY(-0.752);
    } else {
      leg.yaw = yaw;
      plant.copy(target).applyMatrix4(root.matrix);
      leg.step = "swing";
    }
  }
}
