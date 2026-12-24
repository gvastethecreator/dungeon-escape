/** Enemy projectiles in floor-local space. Pure simulation; EnemyAttackVfx draws them. */
import { canOccupy, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { PACE } from "../game/PaceTuning";
import type { EnemyKind } from "./EnemyArchetypes";

export interface EnemyBolt {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  damage: number;
  source: EnemyKind;
  /** The player struck it: it now hunts enemies. */
  deflected: boolean;
}

export interface BoltTarget {
  position: { x: number; y: number; z: number };
}

export interface EnemyBoltTick<T extends BoltTarget> {
  delta: number;
  dungeon: DungeonData;
  tileSize: number;
  collidersNear: (position: { x: number; z: number }) => readonly WorldCollider[];
  /** Eye position of the player. */
  player: { x: number; y: number; z: number };
  eyeHeight: number;
  /** Bolts that enter this radius burn out: ward, pulse. */
  shieldRadius: number;
  /** Living enemies that a deflected bolt can hit. */
  targets: Iterable<T>;
  onPlayerHit: (bolt: Readonly<EnemyBolt>) => void;
  onEnemyHit: (target: T, bolt: Readonly<EnemyBolt>) => void;
  /** The bolt broke on a wall or a shield. */
  onBreak: (bolt: Readonly<EnemyBolt>) => void;
}

const MAX_BOLTS = 24;
const PLAYER_RADIUS = 0.3;
const ENEMY_RADIUS = 0.6;
const HEAD_ROOM = 0.18;

export class EnemyBolts {
  private readonly live: EnemyBolt[] = [];

  get bolts(): readonly EnemyBolt[] {
    return this.live;
  }

  clear(): void {
    this.live.length = 0;
  }

  /** Throw at the chest of the player. The bolt does not steer. */
  launch(
    from: { x: number; y: number; z: number },
    player: { x: number; y: number; z: number },
    damage: number,
    source: EnemyKind,
  ): boolean {
    if (this.live.length >= MAX_BOLTS) return false;
    const dx = player.x - from.x;
    const dy = player.y - 0.35 - from.y;
    const dz = player.z - from.z;
    const length = Math.hypot(dx, dy, dz) || 1;
    const { speed } = PACE.bolt;
    this.live.push({
      x: from.x,
      y: from.y,
      z: from.z,
      vx: (dx / length) * speed,
      vy: (dy / length) * speed,
      vz: (dz / length) * speed,
      age: 0,
      damage,
      source,
      deflected: false,
    });
    return true;
  }

  /** Send every hostile bolt inside a strike cone along the aim. Returns the count. */
  deflect(
    origin: { x: number; y: number; z: number },
    aim: { x: number; y: number; z: number },
    reach: number,
    coneCos: number,
  ): number {
    let count = 0;
    for (const bolt of this.live) {
      if (bolt.deflected) continue;
      const dx = bolt.x - origin.x;
      const dy = bolt.y - origin.y;
      const dz = bolt.z - origin.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance > reach) continue;
      const facing = (dx * aim.x + dy * aim.y + dz * aim.z) / Math.max(distance, 1e-4);
      if (distance > 0.7 && facing < coneCos) continue;
      bolt.deflected = true;
      bolt.age = 0;
      bolt.vx = aim.x * PACE.bolt.deflectSpeed;
      bolt.vy = aim.y * PACE.bolt.deflectSpeed;
      bolt.vz = aim.z * PACE.bolt.deflectSpeed;
      count += 1;
    }
    return count;
  }

  tick<T extends BoltTarget>(input: EnemyBoltTick<T>): void {
    for (let index = this.live.length - 1; index >= 0; index -= 1) {
      if (this.advance(this.live[index]!, input)) this.live.splice(index, 1);
    }
  }

  /** True when the bolt is spent. Substeps keep a fast bolt from passing a body. */
  private advance<T extends BoltTarget>(bolt: EnemyBolt, input: EnemyBoltTick<T>): boolean {
    bolt.age += input.delta;
    if (bolt.age >= PACE.bolt.lifetime) return true;
    const travel = Math.hypot(bolt.vx, bolt.vy, bolt.vz) * input.delta;
    const steps = Math.max(1, Math.ceil(travel / 0.3));
    const dt = input.delta / steps;
    for (let step = 0; step < steps; step += 1) {
      bolt.x += bolt.vx * dt;
      bolt.y += bolt.vy * dt;
      bolt.z += bolt.vz * dt;
      const clear = canOccupy(
        input.dungeon,
        bolt,
        input.tileSize,
        0.08,
        undefined,
        input.collidersNear(bolt),
        { minY: bolt.y - 0.08, maxY: bolt.y + 0.08 },
      );
      if (!clear || bolt.y < 0.05) {
        input.onBreak(bolt);
        return true;
      }
      if (bolt.deflected) {
        for (const target of input.targets) {
          const { x, y, z } = target.position;
          if (Math.hypot(x - bolt.x, z - bolt.z) > ENEMY_RADIUS + PACE.bolt.radius) continue;
          if (Math.abs(y - bolt.y) > 1.4) continue;
          input.onEnemyHit(target, bolt);
          return true;
        }
        continue;
      }
      const distance = Math.hypot(input.player.x - bolt.x, input.player.z - bolt.z);
      if (input.shieldRadius > 0 && distance < input.shieldRadius) {
        input.onBreak(bolt);
        return true;
      }
      const feet = input.player.y - input.eyeHeight;
      if (
        distance < PLAYER_RADIUS + PACE.bolt.radius &&
        bolt.y > feet - PACE.bolt.radius &&
        bolt.y < input.player.y + HEAD_ROOM + PACE.bolt.radius
      ) {
        input.onPlayerHit(bolt);
        return true;
      }
    }
    return false;
  }
}
