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
const WALL_SAMPLES = 16;
const MAX_WAVE_REACH = 3.2;
const CROWD_RADIUS_SQ = 2.8 * 2.8;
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
  private readonly sampleOrigin = new THREE.Vector3();
  private readonly wallReach = Float32Array.from({ length: WALL_SAMPLES }, () => MAX_WAVE_REACH);
  private readonly parts;

  private victim?: ResidentEnemyActor;
  private age = interval;
  private interruptedAt = -1;
  private releaseTime = 0;
  private azimuth = 0;
  private height = 0;
  private body = 0;
  private crown = 0;
  private crowd = 0;
  private sampledX = Number.NaN;
  private sampledZ = Number.NaN;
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

  // The medallion follows its owner. A strike and its target belong to
  // the floor being left, even while the blessing itself remains active.
  leaveFloor() {
    this.victim = undefined;
    this.age = interval;
    this.interruptedAt = -1;
    this.sampledX = Number.NaN;
    this.radiance = 0;
    this.fire.rays.visible = this.fire.ash.visible = this.remains.mesh.visible = false;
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

  private sampleFootprintBounds(room: ShotgunRoom, force: boolean) {
    const dx = this.position.x - this.sampledX;
    const dz = this.position.z - this.sampledZ;
    if (!force && dx * dx + dz * dz < 0.0625) return;
    this.sampledX = this.position.x;
    this.sampledZ = this.position.z;
    this.sampleOrigin.set(this.position.x, (room.floor ?? 0) + 0.34, this.position.z);
    for (let i = 0; i < WALL_SAMPLES; i++) {
      const a = (i / WALL_SAMPLES) * Math.PI * 2;
      this.ray.set(Math.sin(a), 0, Math.cos(a));
      const wall = shotSurface(room, this.sampleOrigin, this.ray, MAX_WAVE_REACH, this.normal);
      const scenery = shotScenery(
        room,
        this.sampleOrigin,
        this.ray,
        Math.min(MAX_WAVE_REACH, wall),
        this.normal,
      );
      this.wallReach[i] = Math.min(MAX_WAVE_REACH, wall, scenery);
    }
  }

  private measureCrowd(victim: ResidentEnemyActor, actors: readonly ResidentEnemyActor[]) {
    let nearby = 0;
    for (const other of actors) {
      if (other === victim || other.defeated || other.scaleX <= 0.001) continue;
      const dx = other.position.x - victim.position.x;
      const dz = other.position.z - victim.position.z;
      if (dx * dx + dz * dz <= CROWD_RADIUS_SQ) nearby++;
    }
    this.crowd = THREE.MathUtils.clamp(nearby / 12, 0, 1);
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
      if (this.victim) this.sampledX = Number.NaN;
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
    this.sampleFootprintBounds(room, false);
    this.measureCrowd(a, actors);
    if (this.age < contact) return;
    this.sampleFootprintBounds(room, true);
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
    const cancel = this.interruptedAt < 0 ? 1 : 1 - fade(this.releaseTime, 0, retry);
    const active = t >= -0.335 && t < 1.05 && cancel > 0;
    if (!active) {
      this.fire.rays.visible = this.fire.ash.visible = this.remains.mesh.visible = false;
      return;
    }
    const distance = Math.hypot(
      camera.position.x - this.position.x,
      camera.position.z - this.position.z,
    );
    // Attenuate nearby glare smoothly so close strikes illuminate the floor
    // without washing out the camera.
    const nearSafe = 0.34 + 0.66 * fade(distance, 0.45, 2.35);
    const strength = end * cancel * nearSafe;
    const plunge = reduced ? 0 : THREE.MathUtils.clamp(1 + t / 0.135, 0, 1);

    // Keep dynamic solar light grounded in the enemy footprint and luminous
    // ground wave rather than floating at eye height in front of the camera.
    const preGlow = fade(age, 0, 0.16) * 0.22;
    const descentGlow = fade(t, -0.135, 0.0) * 0.24;
    const waveSurge = fade(t, -0.025, 0.02) * (1 - fade(t, 0.14, 0.56)) * 0.54;
    const scorchTail = fade(t, 0.0, 0.08) * (1 - fade(t, 0.26, 0.95)) * 0.22;
    const crowdDamp = 1 - 0.26 * this.crowd;

    const offset = reduced ? 0.32 : 0.44 * (1 - 0.5 * plunge);
    this.light.copy(this.position);
    this.light.x += offset * Math.sin(this.azimuth + 0.52);
    this.light.z += offset * Math.cos(this.azimuth + 0.52);
    const sweepY = THREE.MathUtils.lerp(
      Math.min(this.height - 0.5, this.crown + 0.85),
      0.28,
      plunge,
    );
    this.light.y += reduced
      ? 0.55
      : t < 0
        ? sweepY
        : Math.max(0.18, 0.36 - fade(t, 0.04, 0.65) * 0.18);

    this.radiance =
      strength *
      crowdDamp *
      (reduced
        ? Math.min(0.36, preGlow + waveSurge * 0.45 + scorchTail * 0.6)
        : Math.min(0.78, preGlow + descentGlow + waveSurge + scorchTail)) *
      (1 - fade(t, 0.28, 0.95));

    this.fire.update({
      t,
      height: this.height,
      body: this.body,
      crown: this.crown,
      plunge,
      opacity: end * cancel,
      reduced,
      crowd: this.crowd,
      wallReach: this.wallReach,
    });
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
    this.fire.ash.material.map?.dispose();
    for (const part of this.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.root.clear();
  }
}
