import { enemyKnockbackScale, enemyMaxHealth } from "../game/DifficultyDirector";
import type { EnemySimBody } from "./EnemySim";

export interface EnemyImpact {
  damage: number;
  /** Initial horizontal fling speed (m/s) for a standard-weight enemy. */
  knockback: number;
  lift: number;
  /** Horizontal push direction; any length. */
  awayX: number;
  awayZ: number;
}

/** Damage, fling and flash one enemy. Returns true when the hit is lethal. */
export function impactEnemy(enemy: EnemySimBody, impact: EnemyImpact): boolean {
  const health = (enemy.health ?? enemyMaxHealth(enemy.kind)) - impact.damage;
  const lethal = health <= 0;
  const length = Math.hypot(impact.awayX, impact.awayZ) || 1;
  // Lethal hits fling harder: the body is the payoff.
  const weight = enemyKnockbackScale(enemy.kind) * (lethal ? 1.35 : 1);
  enemy.health = Math.max(0, health);
  enemy.flingX = (impact.awayX / length) * impact.knockback * weight;
  enemy.flingZ = (impact.awayZ / length) * impact.knockback * weight;
  enemy.airVelocity = impact.lift * weight;
  enemy.air = Math.max(enemy.air ?? 0, 0.01);
  enemy.stagger = 0.28 + impact.knockback * 0.025;
  enemy.hitFlash = 1;
  enemy.attackPulse = 0;
  enemy.hitCooldown = Math.max(enemy.hitCooldown, 0.45);
  enemy.hunting = true;
  return lethal;
}
