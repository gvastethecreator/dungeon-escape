import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { CreatureReaction } from "./PowerReactions";
import type { DungeonWorld } from "./DungeonWorld";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

type Cause = "blast" | "brand" | "fire";
const axis = new THREE.Vector3(),
  normal = new THREE.Vector3(),
  point = new THREE.Vector3();
const ease = THREE.MathUtils.smoothstep;
const crowdSize = 12;

// Capture the rendered instance before defeat zeroes its scale. A pyre takes
// the airborne pose, not the position at which the phoenix wave found it.
export class PowerDeath {
  readonly pose = new THREE.Matrix4();
  readonly frame = new THREE.Vector4();
  readonly center = new THREE.Vector3();
  cause?: Cause;
  ice = false;
  ceiling = 0;
  reach = 0;
  force = 1;
  private volume = 1;
  crowd = false;
  age = -1;
  light = 0;

  capture(fx: CreatureReaction, cause: Cause, room: ShotgunRoom, rank: number) {
    const a = fx.actor,
      i = a.instanceIndex;
    a.batch.getMatrixAt(i, this.pose);
    const cell = a.batch.geometry.getAttribute("aEnemyAtlasFrame");
    this.frame.set(cell.getX(i), cell.getY(i), cell.getZ(i), cell.getW(i));
    this.cause = cause;
    this.ice = fx.frozen;
    this.ceiling = room.height;
    this.age = -1;
    this.force = Math.min(1.65, 1 + rank * 0.09 + (a.pursuer || a.baseScale.y > 2 ? 0.24 : 0));
    // Keep a single victim drenched, but share the droplet pool in a chain reaction.
    this.crowd = rank >= crowdSize;
    this.volume = 1 / (1 + Math.max(0, rank - 2) * 0.32);
    this.center.setFromMatrixPosition(this.pose);
    axis.set(fx.dx, 0, fx.dz);
    point.copy(this.center);
    point.y += room.floor ?? 0;
    const limit = Math.min(3.6, shotSurface(room, point, axis, 3.6, normal));
    this.reach = Math.max(0, shotScenery(room, point, axis, limit, normal) - 0.16);
  }

  sharePulse(hits: number) {
    if (hits < crowdSize || this.cause !== "blast" || this.age !== -1) return;
    // A large pulse shares the same spray pool as the shotgun. Give every
    // victim a jet, including the last one to break in a packed room.
    this.crowd = true;
    this.volume = Math.min(this.volume, 4 / hits);
  }

  update(fx: CreatureReaction, world: DungeonWorld) {
    const cause = this.cause;
    if (!cause) return;
    const last = this.age;
    const t = (this.age = fx.age - (cause === "fire" ? 0.74 : 0));
    if (fx.event !== cause || t >= 1.33) {
      this.cause = undefined;
      this.light = 0;
      return;
    }
    const cut = cause === "brand",
      fire = cause === "fire";
    const hit = fire ? 0 : cut ? 0.097 : 0.124;
    this.light = ease(t, hit - 0.105, hit + 0.01) * (1 - ease(t, hit + 0.17, fire ? 1.28 : 1.13));
    const a = fx.actor;
    const impact = last < hit && t >= hit;
    if (impact) {
      const side = cut ? fx.sign * 1.28 : 0;
      axis.set(fx.dx + side * fx.dz, fire ? 1.75 : cut ? 0.67 : 0.33, fx.dz - side * fx.dx);
      world.fluidImpact(
        a.kind,
        this.center,
        axis,
        (cut ? 1.27 : 1.51) * this.force,
        1.56 * this.volume,
      );
    }
    const second = hit + (cut ? 0.11 : 0.18) + 0.055 * fx.variation;
    if (!this.crowd && last < second && t >= second) {
      const side = cut ? -fx.sign * 1.72 : fx.sign * 0.62;
      axis.set(fx.dx + side * fx.dz, fire ? 1.1 : -0.55, fx.dz - side * fx.dx);
      point
        .copy(this.center)
        .addScaledVector(normal.set(fx.dx, 0, fx.dz), Math.min(0.44, this.reach));
      point.y *= fire ? 1.1 : 0.71;
      world.fluidImpact(a.kind, point, axis, 1.12 * this.force, 0.91 * this.volume);
    }
    return impact;
  }
}

export function solarSpray(
  world: DungeonWorld,
  a: EnemyPresentationActor,
  viewer: THREE.Vector3Like,
) {
  axis.copy(a.position).sub(viewer).setY(0).normalize();
  axis.y = -0.57;
  world.fluidImpact(a.kind, a.position, axis, 1.43, 1.43);
  // Split the jets along the ground, away from the viewer.
  const x = axis.x,
    z = axis.z;
  for (let side = -1; side <= 1; side += 2) {
    axis.set(x + z * side * 1.72, 0.23, z - x * side * 1.72);
    world.fluidImpact(a.kind, a.position, axis, 0.98, 0.61);
  }
}
