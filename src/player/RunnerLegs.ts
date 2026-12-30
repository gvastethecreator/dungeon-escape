import type { HeroAura } from "../world/HeroAura";
import * as THREE from "three";
import type { ControllerState } from "./FirstPersonController";
import { FOOT_CLEARANCE } from "./VerticalMotion";
import { PACE } from "../game/PaceTuning";

const ease = THREE.MathUtils.smoothstep;
const up = new THREE.Vector3(0, 1, 0);

// The shadow and the skinned body share the same pivot, even when the
// legs are outside the view. Breathing, shake and bob move the eye only.
export function runnerScale(p: ControllerState) {
  const height = p.position.y - p.jumpHeight - FOOT_CLEARANCE - PACE.slide.crouch * p.slideDepth;
  return THREE.MathUtils.clamp(height / 1.52, 0.44, 1);
}

export function runnerSetback(p: ControllerState, scale: number) {
  // The low slide drops the waist into the wider bottom of the frustum.
  return scale * (0.35 + 0.045 * ease(p.slideDepth, 0.38, 0.86));
}

// The figure is stocky and its legs are drawn short. Under the eye they need
// a little more length to reach a running stride without squatting.
const LENGTH = 1.2;
const ANKLE = -0.752;
// Both ends of the sole, measured from the ankle.
const SOLE = -0.199;
const TOE = 0.33;
const HEEL = -0.108;

/** Position and slope at both ends of a swing. The boot trails after it leaves the
 * floor and is already coming back when it lands, so it never hangs still in front. */
function swingPath(u: number, from: number, to: number, slope: number) {
  const a = u * u * (3 - 2 * u);
  return from + (to - from) * a + slope * u * (1 - u) * (1 - 2 * u);
}

// The rig faces +Z. Bone translations keep the slight outward splay
// between hip, knee and ankle.
class Leg {
  readonly thigh: THREE.Object3D;
  readonly knee: THREE.Object3D;
  readonly foot: THREE.Object3D;
  readonly side: number;
  readonly upper: number;
  readonly lower: number;
  readonly splay: number;
  readonly hip: THREE.Vector3;
  readonly plant = new THREE.Vector3();
  readonly target = new THREE.Vector3();
  // Where the ankle was drawn last, and what is left of a change of gait.
  readonly drawn = new THREE.Vector3();
  readonly shift = new THREE.Vector3();
  readonly joints: { bone: THREE.Object3D; last: THREE.Quaternion; ease: THREE.Quaternion }[];
  // Numbers identify successive heel strikes.
  step?: number | "idle" | "swing";
  yaw = 0;
  roll = 0;
  turn = 0;

  constructor(root: THREE.Object3D, suffix: string) {
    this.thigh = root.getObjectByName("Thigh" + suffix)!;
    this.knee = root.getObjectByName("Knee" + suffix)!;
    this.foot = root.getObjectByName("Foot" + suffix)!;
    this.hip = this.thigh.position.clone();
    this.side = Math.sign(this.hip.x);
    this.upper = -this.knee.position.y * LENGTH;
    this.lower = -this.foot.position.y * LENGTH;
    this.splay = this.knee.position.x + this.foot.position.x;
    this.joints = [this.thigh, this.knee, this.foot].map((bone) => ({
      bone,
      last: new THREE.Quaternion(),
      ease: new THREE.Quaternion(),
    }));
  }

  /** The drawn ankle, below the hips. */
  ankle(out: THREE.Vector3, x = 0, y = 0, z = 0) {
    return out
      .set(x, y, z)
      .applyQuaternion(this.foot.quaternion)
      .add(this.foot.position)
      .applyQuaternion(this.knee.quaternion)
      .add(this.knee.position)
      .applyQuaternion(this.thigh.quaternion)
      .add(this.thigh.position);
  }

  /** The lowest end of the sole, below the hips. */
  lowest() {
    const heel = this.ankle(this.target, 0, SOLE, HEEL).y;
    return Math.min(heel, this.ankle(this.target, 0, SOLE, TOE).y);
  }

  // Turn the knee with the pelvis, rotate the plane of the bend sideways, then
  // solve the two links in that plane. Cancel it all at the ankle to aim the sole.
  bend(hips: THREE.Object3D, turn: number, yaw: number) {
    const { thigh, knee, foot, target, upper, lower, splay } = this;
    const dx = target.x - thigh.position.x - hips.position.x;
    const dz = target.z - thigh.position.z - hips.position.z;
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    const x = dx * cos - dz * sin;
    const z = dx * sin + dz * cos;
    const down = hips.position.y + thigh.position.y - target.y;
    const vertical = Math.sqrt(Math.max(0, x * x + down * down - splay * splay));
    const bank = Math.atan2(x, down) - Math.atan2(splay, vertical);
    const cosine =
      (vertical * vertical + z * z - upper * upper - lower * lower) / (2 * upper * lower);
    const flex = Math.acos(THREE.MathUtils.clamp(cosine, -1, 1));
    const swing = Math.atan2(lower * Math.sin(flex), upper + lower * Math.cos(flex));
    thigh.rotation.set(-Math.atan2(z, vertical) - swing, 0, bank, "ZXY");
    knee.rotation.set(flex, 0, 0);
    foot.quaternion.multiplyQuaternions(thigh.quaternion, knee.quaternion).invert();
    thigh.quaternion.premultiply(spin.setFromAxisAngle(up, turn));
    foot.rotateY(this.yaw - yaw - turn);
    foot.rotateX(this.roll);
  }
}

const spin = new THREE.Quaternion();

/** One arm of the same skin, from the shoulder to the gauntlet. */
class Arm {
  readonly shoulder: THREE.Object3D;
  readonly elbow: THREE.Object3D;
  readonly wrist: THREE.Object3D;
  readonly side: number;
  private readonly pose = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();

  constructor(root: THREE.Object3D, suffix: string) {
    this.shoulder = root.getObjectByName("Arm" + suffix)!;
    this.elbow = root.getObjectByName("Elbow" + suffix)!;
    this.wrist = root.getObjectByName("Wrist" + suffix)!;
    this.side = Math.sign(this.shoulder.position.x);
  }

  /** Bent and driving while running. Loose at the side otherwise. */
  swing(forward: number, run: number, weight: number) {
    const { pose, euler, side } = this;
    const lift = 0.02 + 0.4 * run + (0.42 + 0.46 * run) * forward;
    pose.setFromEuler(euler.set(-lift, 0, -side * (0.24 - 0.1 * run), "ZXY"));
    this.shoulder.quaternion.slerp(pose, weight);
    const flex = 0.3 + 0.92 * run + (0.12 + 0.24 * run) * forward;
    pose.setFromEuler(euler.set(-flex, -side * 0.3, 0, "ZXY"));
    this.elbow.quaternion.slerp(pose, weight);
    // Knuckles up, as seen from above.
    pose.setFromEuler(euler.set(0.1 * run, -side * 1.35 * Math.min(1, run * 2.4), 0, "YXZ"));
    this.wrist.quaternion.slerp(pose, weight);
  }
}

export class RunnerLegs {
  private readonly hips: THREE.Object3D;
  private readonly legs: Leg[];
  private readonly arms: Arm[];
  private readonly belt = new THREE.Bone();
  private readonly chest: THREE.Bone;
  private readonly original: THREE.Bone[];
  private readonly firstPerson: THREE.Bone[];
  private readonly trim: { source: THREE.Bone; bone: THREE.Bone }[] = [];
  // Bones this class moves, with the sample the mixer left in them.
  private readonly held: {
    bone: THREE.Object3D;
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[];
  private readonly inverse = new THREE.Matrix4();
  private posed = false;
  private ground?: boolean;
  private hipY = 0;
  private drop = 0;
  private lastBeat = -1;
  private distance = 0;
  /** Walking at all, how hard, how much of it ahead, and the pelvis turned to the travel. */
  private gait = 0;
  private effort = 0;
  private drive = 0;
  private heading = 0;
  private readonly previous = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  constructor(
    private readonly root: THREE.Object3D,
    private readonly skin: THREE.SkinnedMesh,
  ) {
    this.hips = root.getObjectByName("Hips")!;
    this.legs = [new Leg(root, "R"), new Leg(root, "L")];
    this.arms = [new Arm(root, "R"), new Arm(root, "L")];
    this.held = [
      this.hips,
      root.getObjectByName("Spine")!,
      ...this.legs.flatMap((leg) => [leg.thigh, leg.knee, leg.foot]),
      ...this.arms.flatMap((arm) => [arm.shoulder, arm.elbow, arm.wrist]),
    ].map((bone) => ({
      bone,
      position: bone.position.clone(),
      rotation: bone.quaternion.clone(),
    }));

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
      if (source.name !== "Spine") this.trim.push({ source, bone });
      return bone;
    });
    this.chest = joints.get(root.getObjectByName("Spine")!)!;
  }

  reset() {
    this.lastBeat = -1;
    this.ground = undefined;
    this.drop = 0;
    this.gait = this.effort = this.drive = this.heading = 0;
    for (const leg of this.legs) {
      leg.step = undefined;
      leg.turn = 0;
      leg.shift.set(0, 0, 0);
      for (const joint of leg.joints) joint.ease.identity();
    }
  }

  // AnimationMixer skips unchanged tracks. Restore its last sample before
  // blending another clip or showing the complete runner on the stairs.
  restore() {
    if (!this.posed) return;
    this.skin.skeleton.bones = this.original;
    for (const { bone, position, rotation } of this.held) {
      bone.position.copy(position);
      bone.quaternion.copy(rotation);
    }
    this.posed = false;
  }

  private get reach() {
    return 0.26 + 0.055 * this.effort - 0.06 * Math.abs(this.direction.x);
  }

  pose(p: ControllerState, dt: number, reduced = false, aura?: HeroAura) {
    const { root, hips } = this;
    this.posed = true;
    for (const { bone, position, rotation } of this.held) {
      position.copy(bone.position);
      rotation.copy(bone.quaternion);
    }
    const grounded = p.grounded && !p.sliding && !p.dashing;
    const fresh = this.ground === undefined;
    const changed = !fresh && this.ground !== grounded;
    this.ground = grounded;
    const beat = p.stridePhase / Math.PI;
    const advance = beat - this.lastBeat;
    const stride =
      this.lastBeat >= 0 && advance > 0 ? (p.distanceTravelled - this.distance) / advance : 0;
    this.lastBeat = grounded ? beat : -1;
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
    }

    const { x: lateral, z: forward } = this.direction;
    const running = grounded && p.moving;
    const pace = running ? (p.sprinting ? 1 : 0.66) * (1 - 0.4 * p.slideDepth) : 0;
    const follow = fresh ? 1 : 1 - Math.exp(-11 * dt);
    this.gait += ((running ? 1 : 0) - this.gait) * follow;
    this.effort += (pace - this.effort) * follow;
    this.drive += (pace * Math.max(0, forward) - this.drive) * follow;
    this.heading += ((running ? 0.9 * lateral * forward : 0) - this.heading) * follow;
    const { effort, drive } = this;

    // The weight sinks into the planted leg and the pelvis swings with the leading
    // one, on the same beat as the eye above it. The chest answers the other way.
    const phase = p.stridePhase;
    const body = reduced ? 0 : 1;
    const twist = -0.17 * body * drive * Math.cos(phase - 0.25);
    const sway = 0.04 * body * effort * Math.sin(phase + 0.29);
    const tilt = -0.055 * body * effort * Math.sin(phase + 0.1);
    for (const leg of this.legs) {
      leg.knee.position.setY(-leg.upper);
      leg.foot.position.setY(-leg.lower);
    }

    if (grounded) {
      const turn = this.heading + twist;
      hips.position.set(-sway, hips.position.y, 0);
      // Sink just enough for both legs to reach the next step without locking.
      const length = this.legs[0]!.upper + this.legs[0]!.lower;
      const step = this.reach + 0.03 * drive + 0.1 * Math.abs(lateral);
      const sink = length - Math.sqrt(length * length - step * step);
      const bounce = 0.03 * body * effort * Math.cos(2 * phase - 0.58);
      hips.position.y = ANKLE + length - 0.012 - this.gait * (sink + 0.012) - bounce;
      this.settle(changed, dt);
      for (const leg of this.legs) {
        leg.thigh.position.copy(leg.hip).applyAxisAngle(up, turn);
        leg.thigh.position.y += leg.hip.x * tilt;
        const before = leg.step;
        this.place(leg, p, beat, stride, dt);
        // Carry the last drawn foot into a new gait and let the difference fade.
        const switched = (before === "idle") !== (leg.step === "idle");
        if (before !== undefined && (changed || switched))
          leg.shift.subVectors(leg.drawn, leg.target);
        else leg.shift.multiplyScalar(Math.exp(-13 * dt));
        leg.target.add(leg.shift);
        // Neither end of the sole goes through the floor as it rolls.
        const cos = SOLE * Math.cos(leg.roll);
        const sin = Math.sin(leg.roll);
        leg.target.y = Math.max(leg.target.y, -0.951 - cos + Math.max(TOE * sin, HEEL * sin));
        leg.drawn.copy(leg.target);
        if (leg.step === "swing") continue;
        // Lower the pelvis at full extension instead of stretching the shin.
        const dx = leg.target.x - leg.thigh.position.x - hips.position.x;
        const dz = leg.target.z - leg.thigh.position.z - hips.position.z;
        const reach = length ** 2 + leg.splay ** 2 - dx * dx - dz * dz;
        hips.position.y = Math.min(
          hips.position.y,
          leg.target.y - leg.thigh.position.y + Math.sqrt(Math.max(0, reach)),
        );
      }
      for (const leg of this.legs) {
        leg.bend(hips, turn, p.lookYaw);
        for (const { bone, last, ease } of leg.joints) {
          last.copy(bone.quaternion);
          ease.identity();
        }
      }
    } else {
      for (const leg of this.legs) {
        for (const { bone, last, ease } of leg.joints) {
          if (changed) ease.copy(bone.quaternion).invert().premultiply(last);
          else ease.slerp(identity, 1 - Math.exp(-14 * dt));
          bone.quaternion.premultiply(ease);
          last.copy(bone.quaternion);
        }
        leg.step = "swing";
        leg.turn = 0;
        leg.yaw = p.lookYaw;
      }
      // Blending into these clips can otherwise drive a boot through the floor.
      const sole = Math.min(this.legs[0]!.lowest(), this.legs[1]!.lowest());
      const floor = -0.951 - p.jumpHeight / root.scale.y - sole;
      if (p.sliding) hips.position.y = floor;
      this.settle(changed, dt);
      hips.position.y = Math.max(hips.position.y, floor);
      root.updateMatrix();
      for (const leg of this.legs) {
        leg.ankle(leg.drawn).add(hips.position);
        // Land where the boot is now, not where it left the floor.
        leg.plant.copy(leg.drawn).applyMatrix4(root.matrix);
      }
    }

    this.hipY = hips.position.y;
    this.skin.skeleton.bones = this.firstPerson;
    this.belt.rotation.set(p.sliding ? -0.46 : -0.36, this.heading + twist, tilt, "YXZ");
    this.chest.rotation.set(-0.24, -1.9 * twist, -tilt, "YXZ");
    for (const { source, bone } of this.trim) bone.quaternion.copy(source.quaternion);
    for (const arm of this.arms) {
      const swing = -arm.side * Math.cos(phase - 0.2);
      arm.swing(swing * Math.max(drive, 0.4 * effort), drive * drive, Math.min(1, effort * 2.4));
    }
    for (const leg of this.legs) {
      leg.foot.rotateY(leg.side * 0.14);
      aura?.atBoot(leg.foot, leg.side);
    }
  }

  /** Carry the height of the waist from one gait into the next. */
  private settle(changed: boolean, dt: number) {
    const { position } = this.hips;
    this.drop = changed ? this.hipY - position.y : this.drop * Math.exp(-13 * dt);
    position.y += this.drop;
  }

  private place(leg: Leg, p: ControllerState, beat: number, stride: number, dt: number) {
    const { root, hips, drive } = this;
    const { target, plant, side } = leg;
    const yaw = p.lookYaw;
    target.set(leg.hip.x + leg.splay, ANKLE, 0);
    leg.roll = 0;
    if (!p.moving) {
      // Pivot one boot at a time, leaving the supporting boot in world space.
      const other = this.legs[side < 0 ? 1 : 0]!;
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
      target.y = ANKLE + Math.sin(Math.PI * leg.turn) * 0.055;
      return;
    }
    leg.turn = 0;
    // One beat per controller footfall. Measure metres per beat after
    // collisions and speed modifiers, then release before overextension.
    const phase = beat + (side < 0 ? 1 : 0);
    const step = Math.floor(phase / 2);
    const t = phase - step * 2;
    const { x: lateral, z: forward } = this.direction;
    // The foot lands ahead of the hips and leaves the floor well behind them.
    const back = this.reach;
    const front = back + 0.03 * drive;
    const contact = stride > 0 ? Math.min(0.85, ((front + back) * root.scale.y) / stride) : 0.3;
    const u = THREE.MathUtils.clamp((t - contact) / (2 - contact), 0, 1);
    const planted = t < contact;
    const travel = planted
      ? THREE.MathUtils.lerp(front, -back, t / contact)
      : swingPath(u, -back, front, -0.45 - 0.65 * drive);
    target.x += lateral * travel + side * 0.095 * Math.abs(lateral) - side * 0.05 * drive;
    target.z = forward * travel + hips.position.z;
    if (planted) {
      if (leg.step !== step) {
        leg.step = step;
        leg.yaw = yaw + this.heading;
        plant.copy(target).applyMatrix4(root.matrix);
      }
      target.copy(plant).applyMatrix4(this.inverse).setY(ANKLE);
    } else {
      leg.yaw = yaw + this.heading;
      plant.copy(target).applyMatrix4(root.matrix);
      leg.step = "swing";
      // The heel folds up behind, the knee leads, then the shin opens to land.
      target.y += (0.075 + 0.25 * drive) * Math.sin(Math.PI * Math.pow(u, 0.8));
    }
    // Roll off the toe, let the boot hang, then raise the toe to land on the heel.
    const peel = planted ? ease(t / contact, 0.45, 1) : 1 - ease(u, 0, 0.4);
    const push = (0.1 + 0.3 * drive) * peel;
    target.y += SOLE * (1 - Math.cos(push)) + TOE * Math.sin(push);
    const slip = TOE * (1 - Math.cos(push)) - SOLE * Math.sin(push);
    target.x += slip * Math.sin(leg.yaw - yaw);
    target.z += slip * Math.cos(leg.yaw - yaw);
    const hang = ease(u, 0, 0.28) * (1 - ease(u, 0.36, 0.76));
    const land = ease(u, 0.6, 0.86) * (1 - ease(u, 0.9, 1));
    leg.roll = push + (0.1 + 0.85 * drive) * hang - 0.26 * Math.max(0, forward) * land;
  }
}

const identity = new THREE.Quaternion();
