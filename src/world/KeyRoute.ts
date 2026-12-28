import { Vector3, MathUtils, type Vector3Like } from "three";
import type { DungeonData } from "../dungeon/types";
import type { WorldCollider } from "../dungeon/gridCollision";
import type { StaticDoorActor } from "./StaticDungeonActorTypes";
import { EnemyPathField } from "./EnemyPathField";

const radius = 0.2;
const cruise = 1.34;
const smooth = MathUtils.smoothstep;

// One reverse flood per floor. Keep breakables in the field even after they
// break. Leave the middle of each doorway free, including the open leaf tips.
export function keyField(
  dungeon: DungeonData,
  tile: number,
  props: readonly WorldCollider[],
  doors: readonly StaticDoorActor[],
  front: Vector3,
) {
  const boxes = props.filter((b) => (b.maxY ?? Infinity) > 1 && (b.minY ?? 0) < 2.26);
  for (const { root } of doors) {
    const { x, z } = root.position,
      half = root.userData.clearance / 2;
    const s = Math.round(Math.sin(root.rotation.y)),
      c = Math.round(Math.cos(root.rotation.y));
    for (const side of [-1, 1]) {
      const a = side * (half * 0.75 - 0.08),
        b = (side * tile) / 2;
      const x1 = x + c * a - s * 0.17,
        x2 = x + c * b + s * (half + 0.22);
      const z1 = z - s * a - c * 0.17,
        z2 = z - s * b + c * (half + 0.22);
      boxes.push({
        minX: Math.min(x1, x2),
        maxX: Math.max(x1, x2),
        minZ: Math.min(z1, z2),
        maxZ: Math.max(z1, z2),
      });
    }
  }
  const field = new EnemyPathField(dungeon, tile, boxes, doors, radius);
  field.aimAt(front);
  // An unreachable border cell drains the lazy queue before play.
  field.reachable({ x: (-dungeon.width * tile) / 2, z: (-dungeon.height * tile) / 2 });
  return field;
}

const points = (n: number) => Array.from({ length: n }, () => new Vector3());
const lead = new Vector3(),
  lane = new Vector3(),
  next = new Vector3(),
  left = new Vector3(),
  right = new Vector3(),
  sample = new Vector3();

export class KeyRoute {
  private readonly bends = points(128);
  private readonly path = points(this.bends.length * 6);
  private readonly lengths = new Float32Array(this.path.length);
  private count = 0;
  length = 0;
  private add(p: Vector3) {
    if (this.count) {
      const distance = this.path[this.count - 1]!.distanceTo(p);
      if (distance < 0.0001) return;
      this.length += distance;
    }
    this.lengths[this.count] = this.length;
    this.path[this.count++]!.copy(p);
  }

  plan(field: EnemyPathField, start: Vector3, front: Vector3, lock: Vector3, aim: Vector3Like) {
    const clear = field.clearance;
    const bends = this.bends;
    this.length = this.count = 0;
    let n = 2;
    let anchor = bends[1]!.copy(start);
    lane.copy(start);
    if (!clear.clear(start, front.x, front.z, radius, true)) {
      if (!field.steerInto(start, front, radius, lane)) return false;
      lane.y = cruise;
      // Keep the farthest visible lane, with extra space around bends.
      while (field.nextStepInto(lane, next)) {
        next.y = cruise;
        if (!clear.clear(anchor, next.x, next.z, 0.34, true)) {
          if (clear.clear(anchor, front.x, front.z, 0.34, true)) break;
          if (n >= bends.length - 3) return false;
          anchor = bends[n++]!.copy(lane);
          if (!clear.clear(anchor, next.x, next.z, radius, true)) return false;
        }
        lane.copy(next);
      }
      if (!clear.clear(anchor, front.x, front.z, radius, true)) {
        if (!clear.clear(lane, front.x, front.z, radius, true)) return false;
        bends[n++]!.copy(lane);
      }
    }
    if (!clear.clear(front, lock.x, lock.z, radius, true)) return false;
    // Don't loop back to the approach marker on a short throw.
    if (start.distanceTo(lock) > 2 || !clear.clear(start, lock.x, lock.z, radius, true))
      bends[n++]!.copy(front);
    else n = 2;
    bends[n++]!.copy(lock);
    let first = 2;
    const target = bends[2]!;
    if (start.distanceTo(target) > 1.6) {
      // Carry the hand's momentum forward. If the first turn goes behind
      // the player, round the right shoulder instead of crossing the eye.
      lead.set(aim.x, 0, aim.z).normalize();
      const back = Math.max(0, -lead.dot(sample.subVectors(target, start).normalize()));
      sample.set(-lead.z, 0, lead.x);
      lead
        .multiplyScalar(1.08)
        .addScaledVector(sample, 1.32 * back)
        .add(start);
      if (
        clear.clear(start, lead.x, lead.z, 0.24, true) &&
        clear.clear(lead, target.x, target.z, 0.24, true)
      ) {
        bends[0]!.copy(start);
        bends[1]!.copy(lead);
        first = 1;
      }
    }
    this.add(start);
    for (let i = first; i < n - 1; i++) {
      const a = bends[i - 1]!,
        b = bends[i]!,
        c = bends[i + 1]!;
      const before = a.distanceTo(b),
        after = b.distanceTo(c);
      let cut = Math.min(before * 0.45, after * 0.45, 1.55);
      // Validate each chord of the quadratic, including thin scenery between samples.
      while (cut > 0.02) {
        left.lerpVectors(b, a, cut / before);
        right.lerpVectors(b, c, cut / after);
        const count = this.count,
          length = this.length;
        this.add(left);
        let safe = true;
        for (let j = 1; j <= 5; j++) {
          const u = j / 5;
          sample
            .copy(left)
            .multiplyScalar((1 - u) ** 2)
            .addScaledVector(b, 2 * u * (1 - u))
            .addScaledVector(right, u * u);
          if (!clear.clear(this.path[this.count - 1]!, sample.x, sample.z, radius, true)) {
            safe = false;
            break;
          }
          this.add(sample);
        }
        if (safe) break;
        this.count = count;
        this.length = length;
        cut *= 0.5;
      }
      if (cut <= 0.02) this.add(b);
    }
    this.add(lock);
    return true;
  }

  at(distance: number, out: Vector3) {
    let lo = 0,
      hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.lengths[mid]! < distance) lo = mid;
      else hi = mid;
    }
    const t = MathUtils.clamp(
      (distance - this.lengths[lo]!) / (this.lengths[hi]! - this.lengths[lo]!),
      0,
      1,
    );
    out.lerpVectors(this.path[lo]!, this.path[hi]!, t);
    const air = smooth(distance, 0, 1.8) * smooth(this.length - distance, 0, 2);
    out.y += air * (cruise - out.y);
    return out;
  }
}
