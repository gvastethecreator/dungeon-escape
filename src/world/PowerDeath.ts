import { ThrownPose } from "./BodyTurn";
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
export const FOREGROUND_RADIUS = 4.6;

// Capture the rendered instance before defeat zeroes its scale. A pyre takes
// the airborne pose, not the position at which the phoenix wave found it.
export class PowerDeath {
  readonly pose = new THREE.Matrix4();
  private readonly turn = new ThrownPose();
  width = 1;
  height = 1;
  readonly frame = new THREE.Vector4();
  readonly center = new THREE.Vector3();
  cause?: Cause;
  ice = false;
  ceiling = 0;
  reach = 0;
  force = 1;
  private volume = 1;
  crowd = false;
  foreground = false;
  age = -1;
  light = 0;

  capture(fx: CreatureReaction, cause: Cause, room: ShotgunRoom, rank: number) {
    const a = fx.actor,
      i = a.instanceIndex;
    a.batch.getMatrixAt(i, this.pose);
    const cell = a.batch.geometry.getAttribute("aEnemyAtlasFrame");
    this.frame.set(cell.getX(i), cell.getY(i), cell.getZ(i), cell.getW(i));
    this.cause = cause;
    this.width = this.height = 1;
    const cross = fx.dx * Math.cos(a.yaw) - fx.dz * Math.sin(a.yaw);
    const side = Math.abs(cross) > 0.08 ? Math.sign(cross) : fx.sign;
    this.turn.capture(
      a,
      cause === "fire" || fx.frozen
        ? 0
        : (side * fx.weight * (cause === "brand" ? 8 : 16)) / Math.max(1, a.baseScale.y * 0.62),
    );
    this.ice = fx.frozen;
    this.ceiling = room.height;
    this.age = -1;
    this.force = Math.min(1.65, 1 + rank * 0.09 + (a.pursuer || a.baseScale.y > 2 ? 0.24 : 0));
    // Keep a single victim drenched, but share the droplet pool in a chain reaction.
    this.crowd = rank >= crowdSize;
    this.foreground = false;
    this.volume = 1 / (1 + Math.max(0, rank - 2) * 0.32);
    this.center.setFromMatrixPosition(this.pose);
    axis.set(fx.dx, 0, fx.dz);
    point.copy(this.center);
    point.y += room.floor ?? 0;
    const limit = Math.min(3.6, shotSurface(room, point, axis, 3.6, normal));
    this.reach = Math.max(0, shotScenery(room, point, axis, limit, normal) - 0.16);
  }

  sharePulse(fx: CreatureReaction, hits: number, closeHits: number) {
    if (hits < crowdSize || this.cause !== "blast" || this.age !== -1) return;
    this.crowd = true;
    // Let the pressure front travel through the room in depth order. The
    // jitter separates neighbours at the same radius, regardless of spawn order.
    const r = fx.distance;
    const congestion = ease(closeHits, 24, 60);
    fx.age = -(r * (0.106 + 0.017 * r) + (0.115 + 0.46 * congestion) * fx.variation);
    this.foreground = r < FOREGROUND_RADIUS;
    if (this.foreground) fx.duration = 3.8;
    const near = 1 - ease(r, 2.6, FOREGROUND_RADIUS);
    this.force = 0.86 + 0.23 * near;
    // Preserve a main jet for every foreground victim even when packed together.
    this.volume = this.foreground ? 0.18 + (0.52 - 0.43 * congestion) * near : 0.06;
  }

  update(fx: CreatureReaction, world: DungeonWorld) {
    const cause = this.cause;
    if (!cause) return;
    const last = this.age;
    const t = (this.age = fx.age - (cause === "fire" ? 0.74 : 0));
    if (fx.event !== cause || (!this.foreground && t >= 1.33)) {
      this.cause = undefined;
      this.light = 0;
      return;
    }
    const cut = cause === "brand",
      fire = cause === "fire";
    if (!world.reducedMotion && !fire)
      this.turn.advance(Math.min(t, cut ? 0.217 : 0.105), this.frame, this);
    const hit = fire ? 0 : cut ? 0.097 : 0.124;
    this.light = ease(t, hit - 0.105, hit + 0.01) * (1 - ease(t, hit + 0.17, fire ? 1.28 : 1.13));
    const a = fx.actor;
    const impact = last < hit && t >= hit;
    // Give the diagonal time to open before the first spray crosses it.
    const spray = cut ? 0.414 : hit;
    if (last < spray && t >= spray) {
      const side = cut ? fx.sign * 2.8 : 0;
      axis.set(fx.dx + side * fx.dz, fire ? 1.75 : 0.33, fx.dz - side * fx.dx);
      world.fluidImpact(
        a.kind,
        this.center,
        axis,
        (cut ? 0.96 : 1.51) * this.force,
        (cut ? 1.06 : 1.56) * this.volume,
      );
    }
    const second = spray + 0.18 + 0.055 * fx.variation;
    if (last < second && t >= second) {
      if (this.crowd) {
        // Throw a low backwash onto the open floor between the player
        // and the falling pieces. The first jet continues towards the wall.
        if (this.foreground) {
          const side = fx.sign * 0.42;
          axis.set(-fx.dx + side * fx.dz, -2, -fx.dz - side * fx.dx);
          point.copy(this.center).y = Math.min(this.center.y, 0.48);
          const speed = THREE.MathUtils.clamp((fx.distance - 1.55) * 0.19, 0.15, 0.47);
          world.fluidImpact(a.kind, point, axis, speed, 0.24 + 0.32 * this.volume);
        }
        return impact;
      }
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
