import { moveWithCollision } from "../dungeon/gridCollision";
import { WORLD_TILE_SIZE } from "./WorldMetrics";
import * as THREE from "three";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import type { DungeonWorld } from "./DungeonWorld";
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import { LUMINOUS_WARD_REPEL_RADIUS } from "../game/LuminousWard";
import { TIME_FREEZE_DURATION_SECONDS } from "../game/TimeFreeze";

import { FRENZY_CURSE_DURATION_SECONDS } from "../game/FrenzyCurse";

const ease = THREE.MathUtils.smoothstep;
type Reaction = "ward" | "brand" | "blast" | "flinch" | "thaw" | "fire" | "wind";
// All movement here is relative to the simulated seat. Never write back to it.
export class CreatureReaction {
  event: Reaction | null = null;
  age = 0;
  duration = 0;
  distance = 0;
  dx = 0;
  dz = 0;
  contact = new THREE.Vector3();
  offset = new THREE.Vector3();
  coat = new THREE.Vector4(0, 0, 0, 0);
  lastFoot = -1;
  gait = 0;
  stride = 0;
  speed = 0;
  heading = 0;
  previous = new THREE.Vector3();
  ready = true;
  upwind = true;
  frozen = false;
  glint = 0;
  readonly eyeLight = new THREE.Vector3();
  eyePower = 0;
  gazeX = 0;
  gazeY = 0;
  roll = 0;
  squat = 0;
  yaw = 0;
  bite = 0;
  weight: number;
  sign: number;
  variation: number;
  constructor(readonly actor: Actor) {
    this.previous.copy(actor.position);
    this.sign = Math.sin(actor.phase * 13 + actor.instanceIndex) > 0 ? 1 : -1;
    this.variation = 0.5 + 0.5 * Math.sin(actor.phase * 7.2 + actor.instanceIndex * 31);
    this.weight = actor.pursuer ? 0.56 : 0.9 + this.variation * 0.2;
  }
  start(kind: Reaction, origin: THREE.Vector3Like, delay: number, duration: number) {
    if (this.actor.defeated || this.event === "brand" || this.event === "blast") return;
    this.contact.copy(this.actor.position);
    const x = this.contact.x - origin.x,
      z = this.contact.z - origin.z;
    const d = Math.max(0.001, Math.hypot(x, z));
    this.distance = d;
    this.dx = x / d;
    this.dz = z / d;
    this.age = -delay;
    this.duration = duration;
    this.event = kind;
  }
  update(
    player: THREE.Vector3Like,
    world: DungeonWorld,
    dt: number,
    wind: number,
    reduced: boolean,
  ) {
    const a = this.actor,
      p = a.position,
      dist = Math.hypot(p.x - player.x, p.z - player.z);
    const motion = reduced ? 0.15 : 1;
    const ds = Math.min(0.55, Math.hypot(p.x - this.previous.x, p.z - this.previous.z));
    if (ds > 0.002) this.heading = Math.atan2(p.x - this.previous.x, p.z - this.previous.z);
    this.previous.copy(p);
    this.speed = dt > 0 ? Math.min(10, ds / dt) : 0;
    this.stride += ds;
    this.offset.set(0, 0, 0);
    this.roll = this.squat = this.yaw = this.bite = 0;
    this.coat.set(0, 0, 0, 0);
    if (this.glint > 0) this.glint = Math.max(0, this.glint - dt);
    const ice = world.timeFreezeRemaining;
    if (ice > 0 && !a.defeated) {
      const elapsed = TIME_FREEZE_DURATION_SECONDS - ice;
      if (!this.frozen) {
        this.distance = dist;
        this.contact.copy(p);
      }
      this.frozen = true;
      this.coat.x = ease(elapsed - 0.037 * this.distance - 0.06 * this.variation, 0, 0.53);
      this.coat.y = ice < 2 ? Math.pow(Math.max(0, Math.cos(ice * 6.283)), 3) : 0;
      return;
    }
    if (this.frozen) {
      this.frozen = false;
      this.start("thaw", player, 0.008 * dist + 0.02 * this.variation, 0.61);
    }
    if (dist > LUMINOUS_WARD_REPEL_RADIUS + 0.18 || !world.luminousWardRemaining) this.ready = true;
    if (dist > 3.7 || !world.mobilityBoostRemaining) this.upwind = true;
    if (!a.defeated && !this.event) {
      if (world.luminousWardRemaining && this.ready && dist <= LUMINOUS_WARD_REPEL_RADIUS + 0.04) {
        this.ready = false;
        this.start("ward", player, 0.007 * dist + 0.046 * this.variation, 1.64);
      } else if (this.upwind && world.mobilityBoostRemaining && wind > 2.6 && dist < 3.25) {
        this.upwind = false;
        this.start("wind", player, dist * 0.022, 0.79);
      }
    }
    const fury = world.frenzyCurseRemaining;
    if (fury > 0 && !a.defeated) {
      this.gait += dt * (1.24 + 0.48 * this.variation);
      this.coat.w =
        ease(FRENZY_CURSE_DURATION_SECONDS - fury - dist * 0.028, 0, 0.21) *
        ease(fury, 0, 0.38) *
        (0.71 + 0.29 * Math.pow(0.5 + 0.5 * Math.cos(fury * 10.3), 4) * motion);
      this.squat = (0.23 + 0.054 * Math.sin(this.stride * 8) * motion) * this.coat.w;
      this.roll = 0.07 * Math.sin(this.stride * 6) * motion * this.coat.w;
    }
    if (world.slowCurseRemaining && dist < 3.2)
      this.offset.y = 0.105 * Math.abs(Math.sin(this.stride * 6)) * motion;
    if (!this.event) {
      // The reflection already faces the player as the body catches up.
      if (!reduced && world.mirrorCurseRemaining > 0) {
        const turn =
          MIRROR_CURSE_DURATION_SECONDS - world.mirrorCurseRemaining - 0.23 - this.variation * 0.16;
        this.yaw = this.sign * 0.94 * ease(turn, 0, 0.14) * (1 - ease(turn, 0.44, 0.81));
      }
      return;
    }
    const t = (this.age += dt);
    if (t > this.duration) {
      this.event = null;
      return;
    }
    if (t < 0) {
      if (this.event === "thaw") this.coat.x = 1;
      return;
    }
    const f = t / this.duration;
    const weight = this.weight * motion;
    const hit = Math.sin(Math.PI * ease(f, 0, 0.56));
    const stagger = ease(f, 0, 0.23) * (1 - ease(f, 0.43, 1));
    let push = 0,
      side = 0;
    switch (this.event) {
      case "ward": {
        const press = ease(t, 0.095, 0.166) * (1 - ease(t, 0.275, 0.355));
        const launch = ease(t, 0.28, 0.56) * (1 - ease(t, 1.04, 1.64));
        const bounce = Math.sin(Math.PI * ease(t, 0.278, 0.81));
        // Pin the artwork to the contact point for three frames before release.
        // Pursuit and the collision seat continue independently underneath it.
        const hold = ease(t, 0.02, 0.125) * (1 - ease(t, 0.32, 0.62));
        this.offset.x = (this.contact.x - p.x) * hold * motion;
        this.offset.z = (this.contact.z - p.z) * hold * motion;
        push = 1.33 * launch - Math.min(2.08, this.distance * 0.26) * press;
        side = this.sign * (0.46 * press + 2.74 * launch);
        this.offset.y = (0.72 * press + 1.15 * bounce) * weight;
        this.roll = this.sign * (0.16 * press + 0.51 * bounce);
        this.yaw = this.sign * 0.47 * launch;
        this.coat.z = (0.042 * press + 0.21 * launch) * motion;
        this.squat = (0.245 * press + 0.08 * bounce) * motion;
        break;
      }
      case "fire":
        // Positive values above the frost pulse range carry the local burn age.
        this.coat.y = 2 + t * motion;
        push = (this.distance < 2 ? 2.9 : 1.75) * ease(t, 0, 0.31) * (1 - ease(t, 0.53, 1.85));
        this.offset.y = Math.sin(Math.PI * ease(t, 0, 0.78)) * 0.71 * weight;
        this.roll = this.sign * 0.57 * hit;
        this.coat.z =
          0.67 * ease(t, 0, 0.06) * (1 - ease(t, 0.47, 1.28)) -
          0.8 * ease(t, 0.64, 1.2) * (1 - ease(f, 0.78, 1));
        this.squat = 0.28 * stagger * motion;
        break;
      case "blast": {
        const air = ease(t, 0.08, 0.69);
        push = air * 2.05;
        this.offset.y = (4.7 * air * (1 - air) - 0.28 * air) * weight;
        this.roll = air * this.sign * 1.96;
        this.squat = 0.63 * air * air * motion;
        this.coat.z = ease(t, 0, 0.1) * (1 - ease(t, 0.34, 0.6)) - ease(t, 0.36, 0.8);
        break;
      }
      case "brand":
        break;
      case "thaw":
        this.coat.x = 1 - ease(t, 0, 0.29);
        this.coat.y = 1 - ease(t, 0.06, 0.3);
        this.roll = 0.21 * Math.sin(39 * t) * (1 - f);
        this.squat = 0.13 * hit * motion;
        break;
      case "wind":
        this.bite = 1 - f;
        this.coat.y = -stagger * motion;
        this.yaw = 0.84 * this.sign * hit;
        this.roll = 0.68 * this.sign * hit;
        this.squat = 0.21 * stagger * motion;
        side = 0.56 * this.sign * stagger;
        push = 1.1 * stagger;
        this.offset.y += weight * 1.26 * Math.sin(Math.PI * ease(f, 0, 0.86));
        break;
      case "flinch":
        push = 0.67 * stagger;
        this.squat = 0.36 * hit * motion;
        this.roll = this.sign * 0.16 * stagger;
        break;
    }
    this.offset.x += (this.dx * push + this.dz * side) * weight;
    this.offset.z += (this.dz * push - this.dx * side) * weight;
    if (this.event === "wind") {
      const dungeon = world.getActiveEnemyRuntime()?.dungeon;
      if (dungeon) {
        // The seat is already collision constrained. Bound the lateral gust too.
        const hit = moveWithCollision(
          dungeon,
          p,
          this.offset,
          WORLD_TILE_SIZE,
          Math.min(0.72, a.baseScale.x * 0.43),
        );
        this.offset.x = hit.position.x - p.x;
        this.offset.z = hit.position.z - p.z;
      }
    }
    this.roll *= weight;
    this.yaw *= weight;
  }
}
const poses = new WeakMap<Actor, CreatureReaction>();
export function response(a: Actor) {
  let value = poses.get(a);
  if (!value) {
    value = new CreatureReaction(a);
    poses.set(a, value);
  }
  return value;
}
