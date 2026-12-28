import { SunRemains } from "./SunRemains";
import { SunFire } from "./SunFire";
import * as THREE from "three";
import { sunMedallion } from "./SunMedallion";
import { isLuminousWardActive, LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import type { ResidentEnemyActor } from "./ResidentEnemyRuntime";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

const radius = 6.4;
const interval = 2.5;
const contact = 0.33;
const retry = 0.12;
const fade = THREE.MathUtils.smoothstep;

export class SunBlessing {
  readonly root = new THREE.Group();
  readonly position = this.root.position;
  readonly light = new THREE.Vector3();
  radiance = 0;
  private readonly relic = sunMedallion();
  private readonly fire = new SunFire();
  private readonly remains: SunRemains;
  private readonly ray = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly parts;

  private victim?: ResidentEnemyActor;
  private age = interval;
  private interruptedAt = -1;
  private releaseTime = 0;
  private azimuth = 0;
  private height = 0;
  private body = 0;
  private crown = 0;
  private warm = false;

  constructor(atlas?: THREE.Texture) {
    this.remains = new SunRemains(atlas);
    this.parts = [this.relic, this.fire.rays, this.fire.ash, this.remains.mesh];
    this.root.add(...this.parts);
    this.setWarmupVisible(false);
    this.relic.material.transparent = true;
    this.relic.material.depthTest = false;
    this.relic.material.depthWrite = false;
    this.relic.renderOrder = 15;
    this.relic.frustumCulled = false;
  }

  setWarmupVisible(on: boolean) {
    this.warm = on;
    this.root.visible = on;
    for (const part of this.parts) part.visible = on || part === this.relic;
  }

  get sunPhase(): "idle" | "charge" | "fall" {
    return !this.victim || this.interruptedAt >= 0 ? "idle" : this.charging ? "fall" : "charge";
  }

  get charging() {
    return !!this.victim && this.interruptedAt < 0 && this.age >= contact - 0.135;
  }

  private clear(a: ResidentEnemyActor, eye: THREE.Vector3, room: ShotgunRoom) {
    if (
      a.defeated ||
      a.scaleX <= 0.001 ||
      a.scaleY <= 0.001 ||
      a.phaseVisibility < 0.5 ||
      a.spawnReveal < 0.35
    )
      return false;
    const ray = this.ray.copy(a.position);
    ray.y += room.floor ?? 0;
    ray.sub(eye);
    const d = ray.length();
    if (d < 0.001) return true;
    ray.multiplyScalar(1 / d);
    return (
      shotSurface(room, eye, ray, d, this.normal) >= d &&
      shotScenery(room, eye, ray, d, this.normal) >= d
    );
  }

  tick(
    dt: number,
    left: number,
    eye: THREE.Vector3,
    room: ShotgunRoom,
    actors: readonly ResidentEnemyActor[],
    aim?: THREE.Vector3Like,
  ) {
    if (!isLuminousWardActive(left)) {
      this.victim = undefined;
      this.age = interval;
      this.interruptedAt = -1;
      return;
    }
    this.age += dt;
    if (this.interruptedAt >= 0) this.releaseTime += dt;
    if (this.age >= interval && left > contact) {
      this.interruptedAt = -1;
      // Prefer a target the player can see. The blessing also protects the
      // flanks when the view ahead is clear.
      let best = Infinity;
      for (const a of actors) {
        const x = a.position.x - eye.x,
          z = a.position.z - eye.z;
        const distance = x * x + z * z;
        if (distance > radius * radius) continue;
        const dot = aim ? x * aim.x + z * aim.z : 0;
        const rank = dot > 0 && dot * dot > 0.42 * distance ? distance : distance + radius * radius;
        if (rank >= best || !this.clear(a, eye, room)) continue;
        best = rank;
        this.victim = a;
      }
      // Stay ready when the room is empty, without raycasting every frame.
      this.age = this.victim ? 0 : interval - retry;
    }
    const a = this.victim;
    if (!a) return;
    // Fade from the last pose without advancing the strike or the next target.
    if (
      this.interruptedAt >= 0 ||
      a.defeated ||
      (this.age >= contact && !this.clear(a, eye, room))
    ) {
      if (this.interruptedAt < 0) {
        this.interruptedAt = Math.max(0, this.age - dt);
        this.releaseTime = dt;
      }
      if (this.age >= contact) {
        this.victim = undefined;
        this.age = interval - retry;
      }
      return;
    }
    this.position.set(a.position.x, room.floor ?? 0, a.position.z);
    this.azimuth = Math.atan2(eye.x - this.position.x, eye.z - this.position.z);
    this.height = room.height;
    this.body = a.baseScale.y;
    this.crown = a.position.y + (0.4 - (a.topPaddingRatio ?? 0)) * a.scaleY;
    if (this.age < contact) return;
    this.victim = undefined;
    this.remains.capture(a);
    this.fire.contact(this.height, this.body, this.crown);
    // Simulation hides the actor after the effects pass. Fill that frame too.
    this.remains.update(0, fade(left, 0, 0.32), this.light, this.position);
    return a;
  }

  update(left: number, reduced: boolean, camera?: THREE.PerspectiveCamera) {
    if (this.warm) return;
    this.radiance = 0;
    this.root.visible = left > 0 && !!camera;
    if (!this.root.visible || !camera) return;
    const age = this.interruptedAt < 0 ? this.age : this.interruptedAt;
    const t = age - contact;
    const end = fade(left, 0, 0.32);
    const flash = fade(t, -0.047, 0.006) * (1 - fade(t, 0.016, 0.28));
    const charge = fade(age, 0, 0.28);
    const cancel = this.interruptedAt < 0 ? 1 : 1 - fade(this.releaseTime, 0, retry);
    const active = t < 1.79 && cancel > 0;
    if (!active) {
      this.fire.rays.visible = this.fire.ash.visible = this.remains.mesh.visible = false;
      return;
    }
    const distance = Math.hypot(
      camera.position.x - this.position.x,
      camera.position.z - this.position.z,
    );
    const strength = end * cancel * (0.3 + 0.7 * fade(distance, 0.35, 2));
    // The lower edge reaches the creature on the simulation hit. Only
    // the follow-through travels below the crown, into the stone.
    const plunge = reduced ? 0 : THREE.MathUtils.clamp(1 + t / 0.135, 0, 1);
    const summit = Math.max(
      this.crown,
      Math.min(this.height - 0.74, this.crown + 1.65, 2 + 0.22 * distance),
    );
    const through = reduced ? 0 : 1 - (1 - fade(t, 0, 0.095)) ** 2;
    const head = reduced
      ? this.crown + 0.24
      : THREE.MathUtils.lerp(summit, this.crown, plunge ** 2.4) * (1 - through);
    const after = fade(t, 0.09, 0.85);
    const offset = reduced ? 0.62 : 0.86 - 0.45 * plunge - 0.26 * after;
    this.light.copy(this.position);
    this.light.x += offset * Math.sin(this.azimuth + 0.83);
    this.light.z += offset * Math.cos(this.azimuth + 0.83);
    this.light.y += reduced ? 1.45 : Math.min(this.height - 0.12, head + 0.67 - after * 0.39);
    this.radiance =
      strength * charge * (reduced ? 0.38 : 0.32 + flash * 1.07) * (1 - fade(t, 0.15, 1.42));
    this.fire.update(t, this.height, this.body, head, plunge, strength, reduced);
    this.remains.update(t, end * cancel, this.light, this.position, reduced);
  }

  place(camera: THREE.PerspectiveCamera, left: number, reduced: boolean) {
    if (this.warm) return;
    // Pickup completion and camera motion both happen after updateEffects.
    this.root.visible = left > 0;
    if (!this.root.visible) return;
    const t = this.age - contact;
    const end = fade(left, 0, 0.32);
    const active = this.interruptedAt < 0;
    const charge = fade(this.age, 0, 0.28);
    const flash = fade(t, -0.047, 0.006) * (1 - fade(t, 0.016, 0.28));
    // The gem catches the light at eye level, then settles alongside the HUD.
    const birth = LUMINOUS_WARD_DURATION_SECONDS - left;
    const settle = reduced ? 1 : fade(birth, 0.06, 0.58);
    const size = 0.198 - 0.12 * settle;
    const motion = reduced ? 0 : Math.sin(birth * 3.3);
    const scale = 0.42 * Math.tan((camera.fov * Math.PI) / 360);
    const relic = this.relic;
    // Leave room below the relic for the second heart row as it grows during a strike.
    const across = THREE.MathUtils.lerp(
      camera.aspect * 0.24,
      Math.min(camera.aspect, 16 / 9) * 0.78,
      settle,
    );
    relic.position.set(-scale * across, -scale * (0.21 + 0.14 * settle + 0.021 * motion), -0.42);
    relic.position.applyQuaternion(camera.quaternion).add(camera.position).sub(this.position);
    relic.quaternion.copy(camera.quaternion);
    relic.rotateY(0.22 + 0.32 * settle + 0.11 * motion);
    relic.rotateX(-0.39 * settle);
    relic.rotateZ(0.1 * motion);
    relic.scale.setScalar(scale * size * (reduced ? 1 : 1 + flash * 0.34));
    relic.material.opacity = end;
    relic.material.color.setScalar(
      2.15 +
        0.36 * motion +
        (active ? charge * (1 - fade(t, 0, 0.3)) * 1.24 : 0) +
        0.46 * (1 - settle),
    );
  }
  dispose() {
    this.fire.rays.material.map?.dispose();
    for (const part of this.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.root.clear();
  }
}
