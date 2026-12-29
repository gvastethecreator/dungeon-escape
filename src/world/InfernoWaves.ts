import { Matrix4 } from "three";
import type { WorldPoint } from "../dungeon/gridCollision";
import { PACE } from "../game/PaceTuning";
import { swarmTargetEnemies } from "../game/SwarmCurse";
import type { EnemyPathField } from "./EnemyPathField";
import { response } from "./PowerReactions";
import type { ResidentEnemyActivationInput, ResidentEnemyActor } from "./ResidentEnemyRuntime";

// Each pass pairs a runner with a guard, flanker or spectral threat.
// No unlock timer here. All eleven home biomes take part from the first lap.
const order = [
  "ratling",
  "husk",
  "goblin",
  "ghost",
  "spider",
  "zombie-orc",
  "imp",
  "carrion-stalker",
  "bone-slime",
  "carrion",
  "white-eyed-shadow",
] as const;

const hidden = new Matrix4().makeScale(0, 0, 0);
const distanceSq = (a: WorldPoint, b: WorldPoint) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export class InfernoWaves {
  retiredDefeats = 0;
  private next = 0;
  private surgeUntil = 0;
  private keys = 0;
  private step = 0;
  private previous?: WorldPoint;
  private readonly seats = new Map<number, ResidentEnemyActor>();
  private readonly since = new Map<number, number>();

  constructor(
    private readonly path: EnemyPathField,
    private readonly actors: ResidentEnemyActor[],
    private readonly reserve: ResidentEnemyActor[],
    readonly candidates: readonly WorldPoint[],
    private readonly visible: (point: WorldPoint) => boolean,
  ) {
    for (const seat of reserve) this.seats.set(seat.shadowInstanceIndex, seat);
  }

  due(elapsed: number, keys: number) {
    return elapsed >= this.next || keys > this.keys;
  }

  // Return the GPU instance once the last death pose has finished. Reuse
  // the original seat, keeping the last life’s AI, impulses and reactions out.
  private release(i: number) {
    const a = this.actors[i]!;
    if (a.defeated) this.retiredDefeats++;
    a.visibilityAttribute.setX(a.instanceIndex, 0);
    a.visibilityAttribute.needsUpdate = true;
    a.shadowBatch.setMatrixAt(a.shadowInstanceIndex, hidden);
    a.shadowBatch.instanceMatrix.needsUpdate = true;
    this.actors.splice(i, 1);
    this.reserve.push(this.seats.get(a.shadowInstanceIndex)!);
  }

  update(
    player: WorldPoint,
    input: ResidentEnemyActivationInput,
    elapsed: number,
    safe: number,
    reveal: number,
  ) {
    const start = input.mode !== "play";
    const key = !start && input.keysFound > this.keys;
    this.keys = input.keysFound;
    if (key) this.surgeUntil = elapsed + 7;
    if (!start && !key && elapsed < this.next) return;
    const rush = elapsed < this.surgeUntil || this.keys >= 4;
    this.next = elapsed + (rush ? 0.65 : 0.95);
    let living = 0,
      close = 0;
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i]!;
      if (a.pursuer) continue;
      const d = distanceSq(player, a.position);
      const stale = elapsed - (this.since.get(a.shadowInstanceIndex) ?? elapsed) > 12;
      // Never pull a visible enemy out of a fight or move a live threat
      // on top of a runner. Reclaim stragglers around the previous bend.
      if (
        start ||
        (!response(a).event &&
          !response(a).death.cause &&
          (a.defeated ||
            ((d > 32 ** 2 || (stale && d > 10 ** 2 && !a.moving)) && !this.visible(a.position))))
      ) {
        this.release(i);
      } else if (!a.defeated) {
        living++;
        if (d < 6 ** 2) close++;
      }
    }
    const cap = input.swarmCurseActive ? 52 : 42;
    const target = Math.min(
      cap,
      swarmTargetEnemies(
        16 + Math.round(input.difficulty * 6) + this.keys * 3 + (rush ? 5 : 0),
        input.swarmCurseActive,
      ),
    );
    const count = start
      ? 12 + this.keys * 2
      : close >= 7
        ? 0
        : key
          ? 5
          : rush || living < Math.floor(target * 0.55)
            ? 3
            : 2;
    this.path.aimAt(player);
    for (let i = 0; i < count && living < target; i++) {
      const spot = this.approach(player, safe);
      if (!spot) break;
      let index = -1;
      for (let j = 0; j < order.length && index < 0; j++) {
        const kind = order[this.step++ % order.length];
        index = this.reserve.findIndex((a) => a.kind === kind && a.tier !== 99);
      }
      if (index < 0) break;
      const seat = this.reserve.splice(index, 1)[0]!;
      seat.position.set(spot.x, seat.baseY, spot.z);
      this.since.set(seat.shadowInstanceIndex, elapsed);
      this.actors.push({
        ...seat,
        spawnReveal: start ? 1 : 0,
        hitCooldown: Math.max(PACE.entranceGrace - elapsed, reveal + 0.35),
      });
      living++;
    }
    this.previous = { x: player.x, z: player.z };
  }

  private approach(player: WorldPoint, safe: number) {
    // Prefer the next corner along the runner's route, then a side route.
    // Use actual path length to avoid spawning behind a long winding wall.
    const vx = player.x - (this.previous?.x ?? player.x);
    const vz = player.z - (this.previous?.z ?? player.z);
    const length = Math.max(1, Math.hypot(vx, vz));
    const mode = this.step % 4;
    const minDist = mode === 3 ? safe + 2 : safe;
    let best = Infinity;
    let choice: WorldPoint | undefined;
    for (const point of this.candidates) {
      const d = distanceSq(point, player);
      if (d < minDist * minDist || d > 36 ** 2) continue;
      const dot = ((point.x - player.x) * vx + (point.z - player.z) * vz) / (Math.sqrt(d) * length);
      const angle =
        mode === 0
          ? 1 - dot
          : mode === 1
            ? Math.abs(dot)
            : mode === 2
              ? Math.abs(dot - 0.5)
              : 1 + dot;
      let cost = Math.sqrt(d) + angle * 5;
      if (cost >= best) continue;
      for (const a of this.actors) {
        if (a.defeated) continue;
        const gap = distanceSq(a.position, point);
        if (gap < 3.6 ** 2) {
          cost = Infinity;
          break;
        }
        if (gap < 8 ** 2) cost += 4;
      }
      if (cost >= best || this.visible(point)) continue;
      const route = this.path.travelDistance(point);
      if (route > 36) continue;
      cost += route;
      if (cost < best) {
        best = cost;
        choice = point;
      }
    }
    return choice;
  }
}
