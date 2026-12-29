import * as THREE from "three";
import { advanceStride, footPlanted, sampleWalk } from "./WalkCycle";

// The stone treads and the eye follow the same descent.
export function stairElevation(depth: number) {
  return -THREE.MathUtils.clamp(depth - 0.75, 0, 7) * 0.23;
}

export class GateWalk {
  private readonly start = new THREE.Vector3();
  readonly camera = new THREE.PerspectiveCamera();
  readonly gate = new THREE.Vector3();
  readonly forward = new THREE.Vector3();
  private readonly initial = new THREE.Quaternion();
  private readonly target = new THREE.Quaternion();
  private readonly angle = new THREE.Euler();
  private readonly pose = { rightOffset: 0, verticalOffset: 0, roll: 0 };
  private phase = 0;
  private motion = 0;
  private offset = 0;
  private approach = 0;
  depth = 0;
  private departure?: () => void;
  private resting = 0;
  private leaveAt = 0;
  private skipAt = Infinity;
  yaw = 0;
  private seen = false;
  active = false;
  final = false;
  t = 0;
  cover = 0;
  stepSound = false;
  shut = false;

  begin(
    camera: THREE.PerspectiveCamera,
    gate: THREE.Vector3Like,
    yaw: number,
    final: boolean,
    phase: number,
    motion: number,
  ) {
    this.active = true;
    this.final = final;
    this.departure = undefined;
    this.resting = 0;
    this.phase = phase;
    this.motion = motion;
    this.skipAt = Infinity;
    this.cover = this.t = 0;
    this.gate.copy(gate);
    this.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.camera.copy(camera, false);
    this.start.copy(camera.position);
    this.initial.copy(camera.quaternion);
    const dx = this.start.x - gate.x,
      dz = this.start.z - gate.z;
    this.offset = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    this.approach = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    this.depth = -this.approach;
    this.yaw = yaw;
    this.target.setFromEuler(this.angle.set(-0.21, yaw, 0, "YXZ"));
    if (!final) return;
    try {
      this.seen = localStorage.getItem("dungeon.escape.seen") === "1";
    } catch {
      this.seen = false;
    }
  }

  private descend(dt: number, reduced: boolean) {
    const { t, camera, pose, yaw } = this;
    const smooth = THREE.MathUtils.smoothstep;
    // Carry the approach through the sill. Let the eyes find the first drop
    // before the shoulders line up with the stair, then look up at the landing.
    const speed = 1.53 + 1.04 * smooth(t, 0, 0.44);
    const travel =
      speed * dt * (1 - smooth(t, 1.96, 2.62)) * (1 - 0.058 * Math.cos(this.phase * 2));
    const prev = this.phase;
    this.phase = advanceStride(prev, travel, dt);
    this.stepSound = footPlanted(prev, this.phase);
    this.depth += travel;
    const amount = reduced ? 0 : this.motion * smooth(t, 0, 0.27) * (1 - smooth(t, 2.04, 2.62));
    sampleWalk(pose, this.phase, amount);
    const centre = smooth(t, 0, 0.85);
    const side = this.offset * (1 - centre) + pose.rightOffset;
    const eye = THREE.MathUtils.lerp(this.start.y, this.gate.y + 1.59, smooth(t, 0, 0.51));
    camera.position.copy(this.gate).addScaledVector(this.forward, this.depth);
    camera.position.x += Math.cos(yaw) * side;
    camera.position.z -= Math.sin(yaw) * side;
    camera.position.y = eye + stairElevation(this.depth) + pose.verticalOffset;
    const glance =
      this.offset * 0.26 * (1 - centre) +
      amount * (0.032 * Math.sin(t * 3.1) + 0.008 * Math.sin(this.phase));
    const pitch =
      -0.11 - amount * (0.205 * (1 - smooth(t, 0.86, 2.18)) + 0.009 * Math.cos(this.phase * 2));
    this.target.setFromEuler(this.angle.set(pitch, yaw + glance, pose.roll, "YXZ"));
    camera.quaternion.slerpQuaternions(this.initial, this.target, smooth(t, 0, 0.54));
  }

  rest(dt: number, reduced: boolean) {
    this.t += dt;
    const rise = reduced ? 0 : 0.011 * Math.sin((this.t - 2.62) * 1.85) * this.motion;
    this.camera.position.y += rise - this.resting;
    this.resting = rise;
  }

  leaveLanding(next: () => void) {
    this.departure = next;
    this.active = true;
    this.leaveAt = this.t;
    this.initial.copy(this.camera.quaternion);
  }

  continueRun() {
    if (!this.departure) return false;
    const next = this.departure;
    this.departure = undefined;
    next();
    return true;
  }

  // Continue the player's stride across the sill, then settle on the valley.
  private emerge(dt: number, reduced: boolean, skip: boolean) {
    const before = this.t;
    const duration = 2.5;
    if (skip) this.skipAt = Math.min(this.skipAt, Math.max(0.54, before));
    const t = (this.t = Math.min(before + dt, duration));
    this.active = t < Math.min(duration, this.skipAt + 0.16);
    const smooth = THREE.MathUtils.smoothstep;
    const stride = 1 - smooth(t, 1.54, 2.38);
    const travel = (t - before) * 2.84 * stride;
    const phase = advanceStride(this.phase, travel, t - before);
    this.stepSound = footPlanted(this.phase, phase);
    this.phase = phase;
    this.shut = before < 1.67 && (t >= 1.67 || !this.active);
    sampleWalk(this.pose, phase, reduced ? 0 : this.motion * stride * smooth(t, 0, 0.32));
    this.depth += travel;
    const side = this.offset * (1 - smooth(t, 0, 0.62)) + this.pose.rightOffset;
    this.camera.position.copy(this.gate).addScaledVector(this.forward, this.depth);
    this.camera.position.x += Math.cos(this.yaw) * side;
    this.camera.position.z -= Math.sin(this.yaw) * side;
    this.camera.position.y =
      THREE.MathUtils.lerp(this.start.y, this.gate.y + 1.59, smooth(t, 0, 0.48)) +
      this.pose.verticalOffset;
    this.target.setFromEuler(this.angle.set(-0.034, this.yaw, this.pose.roll, "YXZ"));
    this.camera.quaternion.slerpQuaternions(this.initial, this.target, smooth(t, 0, 0.46));
  }

  step(dt: number, reduced: boolean, skip: boolean, outside = false) {
    if (outside) return this.emerge(dt, reduced, skip);
    const before = this.t;
    if (this.departure) {
      this.t = Math.min(this.leaveAt + 0.94, before + dt);
      const t = this.t - this.leaveAt;
      const amount = THREE.MathUtils.smoothstep(t, 0, 0.35);
      const distance = amount * 2.72 * (this.t - before);
      const phase = advanceStride(this.phase, distance, this.t - before);
      this.stepSound = footPlanted(this.phase, phase);
      this.phase = phase;
      this.shut = false;
      this.depth += distance;
      sampleWalk(this.pose, phase, reduced ? 0 : amount * this.motion);
      this.camera.position.copy(this.gate).addScaledVector(this.forward, this.depth);
      this.camera.position.y +=
        1.59 + stairElevation(this.depth) + this.pose.verticalOffset + this.resting;
      this.camera.quaternion.copy(this.initial);
      this.camera.translateX(this.pose.rightOffset);
      this.camera.rotateZ(this.pose.roll);
      this.cover = THREE.MathUtils.smoothstep(t, 0.13, 0.91);
      this.active = this.t < this.leaveAt + 0.94;
      return;
    }
    const duration = this.final ? 2.92 : 2.62;
    // An early exit finishes in the light without fast-forwarding the camera.
    if (this.final && skip && this.seen && this.skipAt === Infinity) this.skipAt = before;
    const t = (this.t = Math.min(duration, before + dt));
    const smooth = THREE.MathUtils.smoothstep;
    const end = Math.min(duration, this.skipAt + 0.2);
    this.active = t < end;
    if (!this.final) {
      this.shut = before < 1.42 && t >= 1.42;
      this.descend(t - before, reduced);
      return;
    }
    this.cover = smooth(t, 2, duration);
    if (this.skipAt < duration) this.cover = Math.max(this.cover, smooth(t, this.skipAt, end));
    this.stepSound =
      t < duration && Math.floor((before + 0.08) / 0.44) !== Math.floor((t + 0.08) / 0.44);
    const close = Math.min(1.67, end);
    this.shut = before < close && t >= close;
    const enter = smooth(t, 0, 0.36);
    const depth = (6.8 * Math.max(0, t - 0.16)) / (duration - 0.16);
    this.camera.position
      .lerpVectors(this.start, this.gate, enter)
      .addScaledVector(this.forward, depth);
    this.camera.position.y +=
      1.59 * enter +
      stairElevation(depth) -
      (reduced
        ? 0
        : 0.026 * Math.sin(7.1 * t) ** 2 + 0.024 * Math.max(0, 1 - 12 * Math.abs(t - 1.86)));
    this.camera.quaternion.slerpQuaternions(this.initial, this.target, smooth(t, 0, 0.43));
    if (!this.active)
      try {
        localStorage.setItem("dungeon.escape.seen", "1");
      } catch {
        /* Storage is optional. */
      }
  }
}
