/**
 * Attacks that force a different answer than trading blows. Each one has a long,
 * visible windup:
 * - Imps throw a slow bolt: sidestep it, break the line of sight or strike it back.
 * - Zombie orcs charge along a locked line: step aside and they stun themselves on a wall.
 */
import { PACE } from "../game/PaceTuning";
import type { EnemyKind } from "./EnemyArchetypes";

export type EnemySpecialKind = "bolt" | "charge";

export interface EnemySpecialState {
  kind: EnemySpecialKind;
  phase: "windup" | "charge" | "stunned";
  /** Seconds spent in this phase. */
  age: number;
  /** Horizontal unit direction of the shot or the charge. */
  dirX: number;
  dirZ: number;
  /** One charge hits the player once. */
}

export interface EnemySpecialBody {
  kind: EnemyKind;
  position: { x: number; y: number; z: number };
  special?: EnemySpecialState | null;
  specialCooldown?: number;
  hitFlash?: number;
  attackPulse: number;
}

/** Share of the charge windup that still tracks the player. */
const CHARGE_TRACK_SHARE = 0.6;

export function enemySpecialKind(kind: EnemyKind): EnemySpecialKind | null {
  if (kind === "imp") return "bolt";
  return kind === "zombie-orc" ? "charge" : null;
}

/** Windup progress 0..1, or 0 when the body is not winding up. */
export function specialWindup(body: EnemySpecialBody): number {
  const special = body.special;
  if (!special || special.phase !== "windup") return 0;
  return Math.min(1, special.age / PACE[special.kind].windup);
}

/** Start a special when it is ready and the player is in its range band. */
export function tryStartSpecial(
  body: EnemySpecialBody,
  player: { x: number; z: number },
  distance: number,
): boolean {
  const kind = enemySpecialKind(body.kind);
  if (!kind || (body.specialCooldown ?? 0) > 0) return false;
  const tuning = PACE[kind];
  if (distance < tuning.minRange || distance > tuning.maxRange) return false;
  body.specialCooldown = tuning.windup + tuning.cooldown;
  body.special = {
    kind,
    phase: "windup",
    age: 0,
    dirX: (player.x - body.position.x) / distance,
    dirZ: (player.z - body.position.z) / distance,
  };
  return true;
}

/**
 * Advance the timers of a running special. Returns "launch" on the tick that
 * throws the bolt. The caller moves a charging body and reports wall hits.
 */
export function stepSpecial(
  body: EnemySpecialBody,
  player: { x: number; z: number },
  delta: number,
): "launch" | null {
  const special = body.special;
  if (!special) return null;
  special.age += delta;
  if (special.phase === "windup") {
    const { windup } = PACE[special.kind];
    const progress = Math.min(1, special.age / windup);
    if (special.kind === "bolt" || progress < CHARGE_TRACK_SHARE) aimSpecial(body, special, player);
    // The attack sprite holds its windup half, and the body glows brighter.
    body.attackPulse = 1 - progress * 0.5;
    body.hitFlash = Math.max(body.hitFlash ?? 0, progress * 0.55);
    if (progress < 1) return null;
    if (special.kind === "bolt") {
      body.special = null;
      return "launch";
    }
    special.phase = "charge";
    special.age = 0;
    return null;
  }
  const limit = special.phase === "charge" ? PACE.charge.seconds : PACE.charge.stunSeconds;
  if (special.age >= limit) body.special = null;
  return null;
}

/** A missed charge ends here: the wall leaves the enemy open. */
export function stunCharge(body: EnemySpecialBody): void {
  if (!body.special) return;
  body.special.phase = "stunned";
  body.special.age = 0;
  body.attackPulse = 0;
}

function aimSpecial(
  body: EnemySpecialBody,
  special: EnemySpecialState,
  player: { x: number; z: number },
): void {
  const dx = player.x - body.position.x;
  const dz = player.z - body.position.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-4) return;
  special.dirX = dx / length;
  special.dirZ = dz / length;
}
