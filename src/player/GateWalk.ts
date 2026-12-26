import * as THREE from "three";

export class GateWalk {
  private readonly start = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly initial = new THREE.Quaternion();
  private readonly target = new THREE.Quaternion();
  private elapsed = 0;
  private seen = false;
  active = false;
  final = false;

  begin(camera: THREE.Camera, gate: THREE.Vector3Like, yaw: number, final: boolean) {
    this.active = true;
    this.final = final;
    this.elapsed = 0;
    this.start.copy(camera.position);
    this.initial.copy(camera.quaternion);
    this.end.set(gate.x - 0.59 * Math.sin(yaw), 1.56, gate.z - 0.59 * Math.cos(yaw));
    this.target.setFromEuler(new THREE.Euler(final ? 0.04 : 0, yaw, 0, "YXZ"));
    try {
      this.seen = localStorage.getItem(this.key) === "1";
    } catch {
      this.seen = false;
    }
  }
  private get key() {
    return this.final ? "dungeon.escape.seen" : "dungeon.gate.seen";
  }
  step(camera: THREE.Camera, dt: number, reduced: boolean, skip: boolean) {
    const before = this.elapsed;
    const duration = this.final ? 2.92 : 2.48;
    const t = (this.elapsed = skip && this.seen ? duration : Math.min(duration, before + dt));
    const smooth = THREE.MathUtils.smoothstep;
    const travel = smooth(t, 0, reduced ? 1.7 : 1.91);
    camera.position.lerpVectors(this.start, this.end, travel);
    camera.quaternion.slerpQuaternions(this.initial, this.target, smooth(t, 0, 0.79));
    if (!reduced)
      camera.position.y -=
        0.034 * Math.sin(7.1 * t) ** 2 * (1 - travel) +
        0.024 * Math.max(0, 1 - 12 * Math.abs(t - 1.86));
    this.active = t < duration;
    if (!this.active)
      try {
        localStorage.setItem(this.key, "1");
      } catch {
        /* Storage is optional. */
      }
    return {
      t,
      step: (before < 0.34 && t >= 0.34) || (before < 0.91 && t >= 0.91),
      shut: before < 1.67 && t >= 1.67,
    };
  }
}
