import * as THREE from "three";
import type { EnemyClearance } from "./EnemyClearance";
import type { StairLanding } from "./FloorStair";
import { SunColumn } from "./SunColumn";
import { SunFragments } from "./SunFragments";
import { getEnemyVisualBodySize } from "./EnemyArchetypes";
import { isLuminousWardActive } from "../game/LuminousWard";
import type { ResidentEnemyActor } from "./ResidentEnemyRuntime";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

const radius = 6.4;
const interval = 2.5;
const contact = 0.33;
const retry = 0.12;
// Reference frames 23 (floor) to 43 (contact) fit the existing targeting window.
const frameRate = 20 / contact;
const fade = THREE.MathUtils.smoothstep;

export class SunBlessing {
  readonly root = new THREE.Group();
  readonly position = this.root.position;
  readonly light = new THREE.Vector3();
  radiance = 0;
  private readonly column = new SunColumn();
  private readonly fragments: SunFragments;
  private readonly ray = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly parts;
  private victim?: ResidentEnemyActor;
  private age = interval;
  private interruptedAt = -1;
  private releaseTime = 0;
  private height = 0;
  private width = 0;
  private crowded = false;
  private calm = false;
  private warm = false;

  constructor(atlas?: THREE.Texture) {
    this.fragments = new SunFragments(atlas);
    this.parts = [this.column.tile, this.column.shaft, this.column.scorch, this.fragments.mesh];
    this.root.add(...this.parts);
    this.setWarmupVisible(false);
  }

  setWarmupVisible(on: boolean) {
    this.warm = on;
    this.root.visible = on;
    for (const part of this.parts) part.visible = on;
  }

  leaveFloor() {
    this.victim = undefined;
    this.age = interval;
    this.interruptedAt = -1;
    this.radiance = 0;
    this.root.visible = false;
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
      if (this.victim) {
        this.calm = false;
        const body = room.mood
          ? getEnemyVisualBodySize(this.victim.kind, room.mood).width
          : this.victim.baseScale.x;
        this.width = THREE.MathUtils.clamp(body * 1.59, 0.82, 1.85);
        this.height = room.height;
      }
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
    this.crowded = actors.some(
      (other) =>
        other !== a && !other.defeated && other.position.distanceToSquared(a.position) < 2.8 ** 2,
    );
    if (this.age < contact) return;
    this.victim = undefined;
    this.fragments.capture(a);
    return a;
  }

  update(
    left: number,
    reduced: boolean,
    camera?: THREE.PerspectiveCamera,
    landing?: StairLanding,
    clearance?: EnemyClearance,
    grille?: THREE.Mesh,
  ) {
    if (this.warm) return;
    this.radiance = 0;
    const age = this.interruptedAt < 0 ? this.age : this.interruptedAt;
    const frame = 23 + age * frameRate;
    const cancel = this.interruptedAt < 0 ? 1 : 1 - fade(this.releaseTime, 0, retry);
    this.root.visible = left > 0 && frame < 166 && cancel > 0 && !!camera;
    if (!this.root.visible || !camera) return;

    const dx = camera.position.x - this.position.x;
    const dz = camera.position.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    const opacity = fade(left, 0, 0.32) * cancel;
    const nearby = fade(distance, 0.36, 2.6);
    const strength = opacity * (0.025 + 0.975 * nearby) * (this.crowded ? 0.62 : 1);
    this.light.copy(this.position);
    this.light.y += 0.18 + this.column.place(this.position, this.width, landing, clearance, grille);
    // Re-enabling motion must not flash or relaunch a strike already fading.
    this.calm ||= reduced;
    this.radiance = this.column.update(
      frame,
      this.width,
      this.height,
      Math.atan2(dx, dz),
      strength,
      this.calm,
    );
    this.fragments.update(frame, this.width, opacity * fade(distance, 0.38, 0.97), this.calm);
  }

  dispose() {
    for (const part of this.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.root.clear();
  }
}
