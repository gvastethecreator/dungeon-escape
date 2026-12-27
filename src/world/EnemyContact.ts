/**
 * Enemy ↔ player contact volumes for combat ticks.
 * Horizontal range stays on the archetype; this module owns vertical vault rules.
 */

import { PLAYER_COMBAT_EYE_HEIGHT, playerFeetY } from "../player/CombatPose";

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
