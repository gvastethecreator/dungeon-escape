import * as THREE from "three";

// Keep the masonry, runner and final camera on the same descent.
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
  private initialFov = 0;
  private framed = false;
  private skipAt = Infinity;
  yaw = 0;
  private seen = false;
  active = false;
  final = false;
  t = 0;
  cover = 0;
  stepSound = false;
  shut = false;

  begin(camera: THREE.PerspectiveCamera, gate: THREE.Vector3Like, yaw: number, final: boolean) {
    this.active = true;
    this.final = final;
    this.framed = false;
    this.skipAt = Infinity;
    this.t = 0;
    this.gate.copy(gate);
    this.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.camera.copy(camera, false);
    this.start.copy(camera.position);
    this.initial.copy(camera.quaternion);
    this.initialFov = camera.fov;
    this.yaw = yaw;
    this.target.setFromEuler(this.angle.set(final ? -0.21 : -0.22, yaw, 0, "YXZ"));
    if (!final) return;
    try {
      this.seen = localStorage.getItem("dungeon.escape.seen") === "1";
    } catch {
      this.seen = false;
    }
  }

  get runnerVisible() {
    return this.framed || this.t >= 0.13;
  }

  step(dt: number, reduced: boolean, skip: boolean) {
    const before = this.t;
    const duration = this.final ? 2.92 : 3.55;
    // An early exit finishes in the light without fast-forwarding the camera.
    if (this.final && skip && this.seen && this.skipAt === Infinity) this.skipAt = before;
    const t = (this.t = Math.min(duration, before + dt));
    const smooth = THREE.MathUtils.smoothstep;
    const end = Math.min(duration, this.skipAt + 0.2);
    this.active = t < end;
    this.cover = smooth(t, this.final ? 2 : 2.05, duration);
    if (this.skipAt < duration) this.cover = Math.max(this.cover, smooth(t, this.skipAt, end));
    this.stepSound =
      t < (this.final ? duration : 2.5) &&
      Math.floor((before + 0.08) / 0.44) !== Math.floor((t + 0.08) / 0.44);
    const close = this.final ? Math.min(1.67, end) : 2.21;
    this.shut = before < close && t >= close;
    if (!this.final) {
      if (this.framed) return;
      // Lift clear of the hood before pulling back to the approach tile.
      const camera = this.camera;
      const pull = reduced ? 1 : smooth(t, 0.09, 0.62);
      const rise = reduced ? 1 : smooth(t, 0, 0.19);
      camera.position.copy(this.gate).addScaledVector(this.forward, -3.12);
      camera.position.lerp(this.start, 1 - pull);
      camera.position.y =
        THREE.MathUtils.lerp(this.start.y, this.gate.y + 2.28, rise) - 0.36 * pull;
      camera.quaternion.slerpQuaternions(this.initial, this.target, pull);
      camera.fov = THREE.MathUtils.lerp(this.initialFov, 62, pull);
      camera.updateProjectionMatrix();
      this.framed = pull === 1;
      return;
    }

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
