import * as THREE from "three";

export class GateWalk {
  private readonly start = new THREE.Vector3();
  readonly camera = new THREE.PerspectiveCamera();
  readonly gate = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private clock = 0;
  private readonly initial = new THREE.Quaternion();
  private readonly target = new THREE.Quaternion();
  private elapsed = 0;
  private seen = false;
  private skipping = false;
  active = false;
  final = false;

  begin(camera: THREE.PerspectiveCamera, gate: THREE.Vector3Like, yaw: number, final: boolean) {
    this.active = true;
    this.final = final;
    this.elapsed = 0;
    this.start.copy(camera.position);
    this.initial.copy(camera.quaternion);
    this.clock = 0;
    this.skipping = false;
    this.gate.copy(gate);
    this.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.camera.copy(camera, false);
    this.target.setFromEuler(new THREE.Euler(final ? 0.098 : 0.028, yaw, 0, "YXZ"));
    try {
      this.seen = localStorage.getItem(this.key) === "1";
    } catch {
      this.seen = false;
    }
  }
  private get key() {
    return this.final ? "dungeon.escape.seen" : "dungeon.gate.seen";
  }
  step(camera: THREE.Camera, dt: number, reduced: boolean, skip: boolean, ready = true) {
    const before = this.elapsed;
    const duration = this.final ? 2.92 : 2.38;
    this.clock += dt;
    // Leave the last steps for the handoff. If a cold floor needs longer,
    // shorten the stride gradually while air and particles keep moving.
    const remaining = duration - before;
    const pace = ready ? 1 : Math.min(1, remaining * 1.65);
    if (skip && this.seen) this.skipping = true;
    const t = (this.elapsed =
      this.skipping && ready && dt > 0 ? duration : Math.min(duration, before + dt * pace));
    const smooth = THREE.MathUtils.smoothstep;
    const enter = smooth(t, 0, 0.36);
    const depth = (6.8 * Math.max(0, t - 0.16)) / (duration - 0.16);
    camera.position.lerpVectors(this.start, this.gate, enter).addScaledVector(this.forward, depth);
    camera.position.y += 1.59 * enter + Math.max(0, depth - 1.58) * 0.23;
    camera.quaternion.slerpQuaternions(this.initial, this.target, smooth(t, 0, 0.43));
    if (!reduced)
      camera.position.y -=
        0.026 * Math.sin(7.1 * t) ** 2 + 0.024 * Math.max(0, 1 - 12 * Math.abs(t - 1.86));
    this.active = t < duration;
    if (!this.active)
      try {
        localStorage.setItem(this.key, "1");
      } catch {
        /* Storage is optional. */
      }
    return {
      t,
      clock: this.clock,
      cover: smooth(t, duration - (this.final ? 0.92 : 0.64), duration),
      step: Math.floor((before + 0.08) / 0.44) !== Math.floor((t + 0.08) / 0.44),
      shut: before < 1.67 && t >= 1.67,
    };
  }
}
