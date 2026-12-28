/**
 * Enemy ↔ player contact volumes for combat ticks.
 * Horizontal range stays on the archetype; this module owns vertical vault rules.
 */

import { PLAYER_COMBAT_EYE_HEIGHT, playerFeetY } from "../player/CombatPose";
import { enemyFootRadius } from "./EnemyArchetypes";
import type { EnemySimBody } from "./EnemySim";

export { PLAYER_COMBAT_EYE_HEIGHT };

export interface EnemyContactBody {
  position: { x: number; y: number; z: number };
  scaleY: number;
  topPaddingRatio?: number;
  bottomPaddingRatio?: number;
}

/**
 * Soles must reach this far into the enemy top band (or above it) to vault.
 * A few centimeters of forgiveness keeps jump-overs readable.
 */
const VAULT_CLEARANCE_METERS = 0.05;

export interface VerticalRange {
  minY: number;
  maxY: number;
}

/** Player hurt volume from soles to just above the eyes. */
export function playerHurtVerticalRange(
  playerY: number,
  eyeHeight = PLAYER_COMBAT_EYE_HEIGHT,
): VerticalRange {
  const feetY = playerFeetY(playerY, eyeHeight);
  return {
    minY: feetY,
    maxY: playerY + 0.18,
  };
}

/** The billboard origin is its centre, including transparent padding. */
export function enemyContactVerticalRange(enemy: EnemyContactBody): VerticalRange {
  return {
    minY: enemy.position.y - enemy.scaleY * (0.5 - (enemy.bottomPaddingRatio ?? 0)),
    maxY: enemy.position.y + enemy.scaleY * (0.5 - (enemy.topPaddingRatio ?? 0)),
  };
}

export function clearsEnemy(playerY: number, enemy: EnemyContactBody, eyeHeight: number): boolean {
  return (
    playerFeetY(playerY, eyeHeight) >=
    enemyContactVerticalRange(enemy).maxY - VAULT_CLEARANCE_METERS
  );
}

export function enemyStrikesPlayerVertically(
  playerY: number,
  enemy: EnemyContactBody,
  eyeHeight = PLAYER_COMBAT_EYE_HEIGHT,
): boolean {
  return (
    !clearsEnemy(playerY, enemy, eyeHeight) &&
    playerY + 0.18 > enemyContactVerticalRange(enemy).minY
  );
}

/** Stop at first contact, even if both ends of a fast stride clear the other body. */
export function freeFlightFraction(
  body: EnemySimBody,
  actors: readonly EnemySimBody[],
  dx: number,
  dz: number,
): number {
  const lengthSq = dx * dx + dz * dz;
  const radius = enemyFootRadius(body.kind);
  let fraction = 1;
  for (const other of actors) {
    if (other === body || other.defeated || other.phaseVisibility < 0.2 || other.scaleX <= 0.001)
      continue;
    const x = other.position.x - body.position.x;
    const z = other.position.z - body.position.z;
    const along = dx * x + dz * z;
    if (along <= 0) continue;
    const r = radius + enemyFootRadius(other.kind);
    const cross = x * dz - z * dx;
    const discriminant = lengthSq * r * r - cross * cross;
    if (discriminant > 0)
      fraction = Math.min(fraction, Math.max(0, (along - Math.sqrt(discriminant)) / lengthSq));
  }
  return fraction;
}
