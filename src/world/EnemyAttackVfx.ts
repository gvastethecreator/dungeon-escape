import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import { PACE } from "../game/PaceTuning";
import type { EnemyBolt } from "./EnemyBolts";
import { specialWindup } from "./EnemySpecialAttacks";
import { GlowSpriteBatch } from "./GlowSpriteVfx";
import type { ResidentEnemyActor } from "./ResidentEnemyRuntime";

const HOSTILE = 0xff5a2a;
const HOSTILE_CORE = 0xffe0b0;
const FRIENDLY = 0xbfe8ff;
const LANE = 0xff3a22;
const SUMMON = 0xb8402a;
const SPARKS_PER_BREAK = 7;

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  color: number;
}

/** Warnings and shots of the enemies: bolts, charge lanes, windup glow and summon rings. */
export class EnemyAttackVfx {
  readonly root = new THREE.Group();
  private readonly glow: GlowSpriteBatch;
  private readonly lanes: GlowSpriteBatch;
  private readonly rings: GlowSpriteBatch;
  private readonly sparks: Spark[] = [];
  private readonly at = new THREE.Vector3();

  constructor(textureSink?: SceneTextureSink) {
    this.root.name = "Enemy attack warnings";
    this.glow = new GlowSpriteBatch("Enemy bolts", "soft", 160, textureSink);
    this.lanes = new GlowSpriteBatch("Enemy charge lanes", "lane", 12, textureSink);
    this.rings = new GlowSpriteBatch("Enemy summon rings", "ring", 24, textureSink);
    this.root.add(this.glow.mesh, this.lanes.mesh, this.rings.mesh);
  }

  /** Sparks where a bolt broke or turned around. */
  burst(at: { x: number; y: number; z: number }, friendly: boolean): void {
    for (let index = 0; index < SPARKS_PER_BREAK && this.sparks.length < 70; index += 1) {
      const angle = (index / SPARKS_PER_BREAK) * Math.PI * 2 + at.x;
      this.sparks.push({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: Math.cos(angle) * 2.4,
        vy: 1.6 + (index % 3),
        vz: Math.sin(angle) * 2.4,
        age: 0,
        color: friendly ? FRIENDLY : HOSTILE,
      });
    }
  }

  /** `viewer` is in the same floor-local space as the actors. */
  update(
    actors: readonly ResidentEnemyActor[],
    bolts: readonly EnemyBolt[],
    elapsed: number,
    delta: number,
    viewer: THREE.Vector3Like,
  ): void {
    this.glow.begin();
    this.lanes.begin();
    this.rings.begin();
    for (const actor of actors) {
      if (actor.defeated) continue;
      if (actor.hunting && actor.spawnReveal < 1) this.drawSummon(actor, elapsed);
      if (actor.special) this.drawWindup(actor, elapsed, viewer);
    }
    for (const bolt of bolts) {
      const flicker = 1 + Math.sin(elapsed * 34 + bolt.x) * 0.12;
      const color = bolt.deflected ? FRIENDLY : HOSTILE;
      this.glow.billboard(bolt, PACE.bolt.radius * 4.2 * flicker, color, 0.8, viewer);
      this.glow.billboard(bolt, PACE.bolt.radius * 1.9, HOSTILE_CORE, 1.5, viewer);
      for (let index = 1; index <= 3; index += 1) {
        const back = index * 0.034;
        this.at.set(bolt.x - bolt.vx * back, bolt.y - bolt.vy * back, bolt.z - bolt.vz * back);
        this.glow.billboard(this.at, PACE.bolt.radius * (2.6 - index * 0.5), color, 0.5, viewer);
      }
    }
    for (let index = this.sparks.length - 1; index >= 0; index -= 1) {
      const spark = this.sparks[index]!;
      spark.age += delta;
      if (spark.age > 0.4) {
        this.sparks.splice(index, 1);
        continue;
      }
      spark.x += spark.vx * delta;
      spark.y += spark.vy * delta;
      spark.z += spark.vz * delta;
      spark.vy -= 9 * delta;
      this.glow.billboard(spark, 0.24, spark.color, 1.4 * (1 - spark.age / 0.4), viewer);
    }
    this.glow.end();
    this.lanes.end();
    this.rings.end();
  }

  reset(): void {
    this.sparks.length = 0;
  }

  setWarmupVisible(visible: boolean): void {
    for (const batch of [this.glow, this.lanes, this.rings]) batch.mesh.visible = visible;
  }

  dispose(): void {
    this.glow.dispose();
    this.lanes.dispose();
    this.rings.dispose();
  }

  private drawSummon(actor: ResidentEnemyActor, elapsed: number): void {
    const fade = Math.sin(actor.spawnReveal * Math.PI);
    this.at.set(actor.position.x, 0.05, actor.position.z);
    const size = 1 + actor.spawnReveal * 0.9;
    this.rings.ground(this.at, size, size, elapsed * 2 + actor.phase, SUMMON, 0.2 + fade * 0.9);
  }

  private drawWindup(actor: ResidentEnemyActor, elapsed: number, viewer: THREE.Vector3Like): void {
    const special = actor.special!;
    const windup = specialWindup(actor);
    if (special.kind === "bolt") {
      // The shot grows in front of the caster, on the line to the player.
      this.at.set(
        actor.position.x + special.dirX * 0.45,
        actor.position.y + 0.1,
        actor.position.z + special.dirZ * 0.45,
      );
      const pulse = 1 + Math.sin(elapsed * 30) * 0.14 * windup;
      const size = PACE.bolt.radius * (0.8 + windup * 3.6) * pulse;
      this.glow.billboard(this.at, size, HOSTILE, 0.35 + windup, viewer);
      this.glow.billboard(this.at, size * 0.45, HOSTILE_CORE, windup * 1.5, viewer);
      return;
    }
    if (special.phase === "stunned") return;
    const length = PACE.charge.speed * PACE.charge.seconds;
    const locked = special.phase === "charge" || windup > 0.6;
    this.at.set(
      actor.position.x + special.dirX * length * 0.5,
      0.06,
      actor.position.z + special.dirZ * length * 0.5,
    );
    this.lanes.ground(
      this.at,
      PACE.charge.hitRadius * 1.7,
      length,
      Math.atan2(-special.dirX, -special.dirZ),
      LANE,
      locked ? 0.75 + Math.sin(elapsed * 26) * 0.25 : 0.2 + windup * 0.5,
    );
  }
}
