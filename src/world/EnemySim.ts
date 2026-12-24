import { canOccupy, WorldColliderSpatialIndex, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import {
  ENEMY_ARCHETYPES,
  getEnemyMotion,
  isHoverEnemy,
  isLowProfileEnemy,
  type EnemyArchetype,
  type EnemyKind,
} from "./EnemyArchetypes";
import { applyBiomeEnemyMods } from "./EnemyBiomeMods";
import { enemyStrikesPlayerVertically, PLAYER_COMBAT_EYE_HEIGHT } from "./EnemyContact";
import { knockbackAwayFrom } from "./knockback";
import { DEFAULT_DIFFICULTY, enemyMaxHealth } from "../game/DifficultyDirector";
import { PACE } from "../game/PaceTuning";
import type { EnemyPathField } from "./EnemyPathField";
import {
  stepSpecial,
  stunCharge,
  tryStartSpecial,
  type EnemySpecialState,
} from "./EnemySpecialAttacks";
import { hasGridLineOfSight } from "./LightOcclusion";

export {
  enemyContactVerticalRange,
  enemyStrikesPlayerVertically,
  playerHurtVerticalRange,
  PLAYER_COMBAT_EYE_HEIGHT,
  type VerticalRange,
} from "./EnemyContact";

/** Simulation-only enemy body (no Three mesh references). */
export interface EnemySimBody {
  kind: EnemyKind;
  position: { x: number; y: number; z: number };
  hitCooldown: number;
  attackPulse: number;
  baseY: number;
  baseScale: { x: number; y: number };
  phase: number;
  scaleX: number;
  scaleY: number;
  roll: number;
  /** Last hidden-cycle relocation applied to this body. */
  phaseEpoch: number;
  /** 0 while phased out, 1 while fully present. */
  phaseVisibility: number;
  /** Horizontal travel in the current tick; presentation selects idle from it. */
  moving: boolean;
  /** Permanent run-local death. The instanced seat stays allocated at zero scale. */
  defeated?: boolean;
  /** Hit points left; unset until the first hit. At 0 the body flies, then dies. */
  health?: number;
  /** Seconds of hit stun. The body tumbles along its fling instead of pursuing. */
  stagger?: number;
  /** Horizontal fling velocity (m/s) from the last hit. */
  flingX?: number;
  flingZ?: number;
  /** Launch height above the gait pose, and its vertical speed. */
  air?: number;
  airVelocity?: number;
  /** 0..1 white hit flash, decays every tick. */
  hitFlash?: number;
  /** Knows where the player is and comes around corners. Set by sight or by a summon. */
  hunting?: boolean;
  /** Summoned to chase: moves at PACE.hunterSpeed. */
  hunter?: boolean;
  /** Clear line to the player at the last sample. */
  sighted?: boolean;
  /** Seconds until the next line-of-sight sample. */
  sightTimer?: number;
  /** Seconds left on the path field although the player is in sight. */
  detour?: number;
  /** Running ranged attack or charge. */
  special?: EnemySpecialState | null;
  specialCooldown?: number;
}

export interface EnemySimResult {
  damage: number;
  nearestThreat: number;
  knockX: number;
  knockZ: number;
  knockHits: number;
  attacker: EnemySimBody | null;
  /** Bodies that hit a wall hard this tick: flung ones and missed charges. */
  wallSlams: number;
  /** An enemy that sees the player is close enough to count as a fight. */
  engaged: boolean;
}

/** Idle combat receipt. Callers may mutate `nearestThreat` on a private copy. */
export const IDLE_ENEMY_SIM_RESULT: Readonly<EnemySimResult> = {
  damage: 0,
  nearestThreat: Number.POSITIVE_INFINITY,
  knockX: 0,
  knockZ: 0,
  knockHits: 0,
  attacker: null,
  wallSlams: 0,
  engaged: false,
};

export interface EnemySimContext {
  delta: number;
  elapsed: number;
  player: { x: number; y: number; z: number };
  dungeon: DungeonData | null;
  solidColliders: readonly WorldCollider[];
  solidColliderIndex?: WorldColliderSpatialIndex;
  tileSize: number;
  /** Horizontal safety radius enforced by a luminous ward. */
  repelRadius?: number;
  /** Optional flee speed multiplier for stronger fields. */
  repelSpeedMultiplier?: number;
  /** Wider ring where enemies still pursue, but slower (held torch). */
  slowRadius?: number;
  /** Pursuit speed inside `slowRadius` when not already fleeing. 0–1. */
  slowSpeedMultiplier?: number;
  /** Active dungeon biome; drives EnemyBiomeMods. */
  moodId?: string | null;
  /** Run difficulty 0–1; scales biome mods. */
  difficulty?: number;
  /**
   * Camera/eye height used to recover feet Y from player.y.
   * Defaults to the play controller eye height.
   */
  playerEyeHeight?: number;
  /**
   * Optional pre-resolved archetypes for this tick. When omitted, each enemy
   * resolves through applyBiomeEnemyMods(kind, moodId, difficulty).
   */
  archetypes?: Readonly<Partial<Record<EnemyKind, EnemyArchetype>>>;
  /** Timed frenzy curse: multiplies pursuit step speed. */
  pursuitSpeedMultiplier?: number;
  /** Timed frenzy curse: multiplies hit-cooldown drain. */
  attackRateMultiplier?: number;
  /** Timed frenzy curse: multiplies detection range used by motion. */
  detectionRangeMultiplier?: number;
  /** Way to the player. With it, enemies wait until they see the player, then hunt. */
  path?: EnemyPathField;
  /** An enemy threw a bolt with this damage. */
  onBolt?: (enemy: EnemySimBody, damage: number) => void;
}

// Enemy simulation runs every rendered frame. Reuse its temporary vectors so
// busy rooms do not turn ordinary pursuit into garbage-collector work.
const tempDir = { x: 0, z: 0 };
const tempSide = { x: 0, z: 0 };
const tempMove = { x: 0, z: 0 };
const tempPos = { x: 0, y: 0, z: 0 };
const tempStep = { x: 0, z: 0 };
const tempSolidColliders: WorldCollider[] = [];

const PHASED_ENEMIES = new Set<EnemyKind>(["ghost", "white-eyed-shadow"]);
const FLING_GRAVITY = 21;
const FLING_GROUND_DRAG = 7.5;
const FLING_AIR_DRAG = 1.2;
/** Fling speed (m/s) above which a wall stop deals slam damage. */
export const WALL_SLAM_SPEED = 4.5;
const HIT_FLASH_DECAY = 7;
const ATTACK_STRIKE_PULSE = 0.5;
/** Time on the path field after an object stops a direct approach. */
const DETOUR_SECONDS = 0.8;

/** The pulse runs 1 -> 0.5 in the windup and 0.5 -> 0 in the recovery. */
function attackPulseRate(pulse: number): number {
  return 0.5 / (pulse > ATTACK_STRIKE_PULSE ? PACE.melee.windup : PACE.melee.recovery);
}
const SIGHT_SAMPLE_SECONDS = 0.2;
/** A seen enemy inside this distance counts as a running fight. */
const ENGAGED_DISTANCE = 9;

export function isPhasingEnemy(kind: EnemyKind): boolean {
  return PHASED_ENEMIES.has(kind);
}

function phaseDuration(kind: EnemyKind): number {
  return kind === "ghost" ? 4.6 : 3.75;
}

/**
 * Stable visibility envelope for spectral threats. Their phase offset keeps a
 * room of ghosts from vanishing on the same frame.
 */
export function enemyPhaseVisibility(kind: EnemyKind, elapsed: number, phase: number): number {
  if (!isPhasingEnemy(kind)) return 1;
  const duration = phaseDuration(kind);
  const local = (((elapsed + phase * 0.37) % duration) + duration) % duration;
  const progress = local / duration;
  if (progress < 0.46) return 1;
  if (progress < 0.58) {
    const fade = (progress - 0.46) / 0.12;
    return 1 - fade * fade * (3 - 2 * fade);
  }
  if (progress < 0.78) return 0;
  const fade = (progress - 0.78) / 0.22;
  return fade * fade * (3 - 2 * fade);
}

export function spiderPounceHeight(
  distance: number,
  elapsed: number,
  phase: number,
  attackRange = ENEMY_ARCHETYPES.spider.attackRange,
): number {
  if (distance <= attackRange * 0.9 || distance > 12) return 0;
  const pulse = Math.max(0, Math.sin(elapsed * 3.45 + phase));
  return Math.pow(pulse, 7) * 0.3;
}

function resolveSimArchetype(kind: EnemyKind, ctx: EnemySimContext): EnemyArchetype {
  const cached = ctx.archetypes?.[kind];
  if (cached) return cached;
  return applyBiomeEnemyMods(kind, ctx.moodId ?? "ash", ctx.difficulty ?? DEFAULT_DIFFICULTY);
}

export function impFlightOffset(distance: number, elapsed: number, phase: number): number {
  const proximity = 0.58 + clampScalar((12 - distance) / 12, 0, 1) * 0.42;
  const descent = (Math.sin(elapsed * 1.18 + phase) + 1) * 0.5;
  return -(0.12 + descent * 0.86 * proximity);
}

function clampScalar(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function enemyPhaseEpoch(kind: EnemyKind, elapsed: number, phase: number): number {
  const duration = phaseDuration(kind);
  return Math.floor((elapsed + phase * 0.37) / duration);
}

function relocatePhasedEnemy(
  enemy: EnemySimBody,
  player: EnemySimContext["player"],
  dungeon: DungeonData,
  solidColliders: readonly WorldCollider[],
  solidColliderIndex: WorldColliderSpatialIndex | undefined,
  tileSize: number,
  distance: number,
  epoch: number,
  archetype: EnemyArchetype = ENEMY_ARCHETYPES[enemy.kind],
): void {
  if (distance <= archetype.attackRange + 0.9) return;
  const towardX = (player.x - enemy.position.x) / Math.max(distance, 1e-4);
  const towardZ = (player.z - enemy.position.z) / Math.max(distance, 1e-4);
  const hash = Math.sin((enemy.phase + 1.7) * 12.9898 + epoch * 78.233);
  const sideSign = hash >= 0 ? 1 : -1;
  const lateral = (0.68 + Math.abs(hash) * 0.46) * sideSign;
  const advance = Math.min(1.25, Math.max(0.72, distance - archetype.attackRange - 0.45));
  const sideX = -towardZ;
  const sideZ = towardX;

  // Try the chosen flank, its mirror, then a shorter advance. This keeps the
  // relocation inside authored corridors without adding per-frame allocations.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const mirrored = attempt === 1 ? -1 : 1;
    const attemptAdvance = attempt === 2 ? advance * 0.55 : advance;
    const attemptLateral = attempt === 2 ? lateral * 0.35 : lateral * mirrored;
    tempPos.x = enemy.position.x + towardX * attemptAdvance + sideX * attemptLateral;
    tempPos.y = enemy.position.y;
    tempPos.z = enemy.position.z + towardZ * attemptAdvance + sideZ * attemptLateral;
    const nearbyColliders = solidColliderIndex
      ? solidColliderIndex.queryAroundInto(tempPos, 0.2, tempSolidColliders)
      : solidColliders;
    if (!canOccupy(dungeon, tempPos, tileSize, 0.2, undefined, nearbyColliders)) continue;
    enemy.position.x = tempPos.x;
    enemy.position.z = tempPos.z;
    return;
  }
}

function canBodyOccupy(
  x: number,
  y: number,
  z: number,
  dungeon: DungeonData,
  ctx: EnemySimContext,
): boolean {
  tempPos.x = x;
  tempPos.y = y;
  tempPos.z = z;
  const nearbyColliders = ctx.solidColliderIndex
    ? ctx.solidColliderIndex.queryAroundInto(tempPos, 0.2, tempSolidColliders)
    : ctx.solidColliders;
  return canOccupy(dungeon, tempPos, ctx.tileSize, 0.2, undefined, nearbyColliders);
}

/**
 * Integrate a hit body: fling with drag, a ballistic launch arc, and wall slams.
 * Returns true when the body hit a wall faster than WALL_SLAM_SPEED.
 */
export function stepEnemyFling(
  enemy: EnemySimBody,
  delta: number,
  dungeon: DungeonData | null,
  ctx: EnemySimContext,
): boolean {
  enemy.stagger = Math.max(0, (enemy.stagger ?? 0) - delta);
  let vx = enemy.flingX ?? 0;
  let vz = enemy.flingZ ?? 0;
  let air = enemy.air ?? 0;
  let airVelocity = enemy.airVelocity ?? 0;
  if (air > 0 || airVelocity > 0) {
    airVelocity -= FLING_GRAVITY * delta;
    air += airVelocity * delta;
    if (air <= 0) {
      air = 0;
      airVelocity = 0;
    }
  }
  const speed = Math.hypot(vx, vz);
  let slammed = false;
  if (speed > 0.05) {
    const steps = speed * delta > 0.12 ? 3 : 1;
    for (let step = 0; step < steps; step += 1) {
      const sx = (vx * delta) / steps;
      const sz = (vz * delta) / steps;
      const { x, y, z } = enemy.position;
      if (!dungeon || canBodyOccupy(x + sx, y, z + sz, dungeon, ctx)) {
        enemy.position.x = x + sx;
        enemy.position.z = z + sz;
        continue;
      }
      // Blocked: slide along the free axis, slam on the blocked one.
      if (canBodyOccupy(x + sx, y, z, dungeon, ctx)) {
        enemy.position.x = x + sx;
      } else {
        slammed ||= Math.abs(vx) > WALL_SLAM_SPEED;
        vx *= -0.15;
      }
      if (canBodyOccupy(enemy.position.x, y, z + sz, dungeon, ctx)) {
        enemy.position.z = z + sz;
      } else {
        slammed ||= Math.abs(vz) > WALL_SLAM_SPEED;
        vz *= -0.15;
      }
      break;
    }
    const decay = Math.exp(-(air > 0 ? FLING_AIR_DRAG : FLING_GROUND_DRAG) * delta);
    vx *= decay;
    vz *= decay;
  } else {
    vx = 0;
    vz = 0;
  }
  enemy.flingX = vx;
  enemy.flingZ = vz;
  enemy.air = air;
  enemy.airVelocity = airVelocity;
  if (slammed) {
    enemy.health = Math.max(0, (enemy.health ?? 1) - 1);
    enemy.hitFlash = 1;
    enemy.stagger = Math.max(enemy.stagger ?? 0, 0.3);
  }
  // Tumble: lean along the fling, squash with the flash, ride the launch arc.
  const flash = enemy.hitFlash ?? 0;
  enemy.position.y = enemy.baseY + air;
  enemy.roll = clampScalar(Math.hypot(vx, vz) * 0.06 + air * 0.25, 0, 0.75) * (vx >= 0 ? -1 : 1);
  enemy.scaleX = enemy.baseScale.x * (1 + flash * 0.14);
  enemy.scaleY = enemy.baseScale.y * (1 - flash * 0.12);
  enemy.attackPulse = 0;
  enemy.moving = false;
  return slammed;
}

/** Move by one step; a blocked body slides along the free axis. Returns the distance. */
function walkBody(
  enemy: EnemySimBody,
  stepX: number,
  stepZ: number,
  dungeon: DungeonData,
  ctx: EnemySimContext,
): number {
  const { x, y, z } = enemy.position;
  if (canBodyOccupy(x + stepX, y, z + stepZ, dungeon, ctx)) {
    enemy.position.x = x + stepX;
    enemy.position.z = z + stepZ;
    return Math.hypot(stepX, stepZ);
  }
  if (canBodyOccupy(x + stepX, y, z, dungeon, ctx)) {
    enemy.position.x = x + stepX;
    return Math.abs(stepX);
  }
  if (canBodyOccupy(x, y, z + stepZ, dungeon, ctx)) {
    enemy.position.z = z + stepZ;
    return Math.abs(stepZ);
  }
  return 0;
}

function sampleSight(
  enemy: EnemySimBody,
  distance: number,
  detectionRange: number,
  ctx: EnemySimContext,
): void {
  enemy.sightTimer = (enemy.sightTimer ?? 0) - ctx.delta;
  if (enemy.sightTimer > 0) return;
  enemy.sightTimer = SIGHT_SAMPLE_SECONDS;
  enemy.sighted =
    (enemy.hunting || distance < detectionRange) &&
    (!ctx.dungeon || hasGridLineOfSight(ctx.dungeon, enemy.position, ctx.player, ctx.tileSize));
  if (enemy.sighted) enemy.hunting = true;
}

type ChargeOutcome = "run" | "hit" | "wall";

/** Move a charging body along its locked line until a wall or the player stops it. */
function stepCharge(
  enemy: EnemySimBody,
  special: EnemySpecialState,
  archetype: EnemyArchetype,
  ctx: EnemySimContext,
): ChargeOutcome {
  const { player, dungeon } = ctx;
  const travel = PACE.charge.speed * ctx.delta;
  const steps = Math.max(1, Math.ceil(travel / 0.25));
  for (let step = 0; step < steps; step += 1) {
    const x = enemy.position.x + (special.dirX * travel) / steps;
    const z = enemy.position.z + (special.dirZ * travel) / steps;
    if (dungeon && !canBodyOccupy(x, enemy.position.y, z, dungeon, ctx)) return "wall";
    enemy.position.x = x;
    enemy.position.z = z;
    if (
      Math.hypot(player.x - x, player.z - z) < PACE.charge.hitRadius &&
      enemyStrikesPlayerVertically(
        player.y,
        enemy,
        archetype,
        ctx.playerEyeHeight ?? PLAYER_COMBAT_EYE_HEIGHT,
      )
    ) {
      return "hit";
    }
  }
  return "run";
}

/** True while a hit body is still tumbling and must skip pursuit and strikes. */
export function isEnemyStaggered(enemy: EnemySimBody): boolean {
  return (enemy.stagger ?? 0) > 0 || (enemy.air ?? 0) > 0 || (enemy.health ?? 1) <= 0;
}

/**
 * Pure-ish combat + motion tick. Mutates enemy bodies in place.
 * Presentation (instanced matrices) stays in DungeonWorld.
 */
export function tickEnemySim(
  enemies: readonly EnemySimBody[],
  ctx: EnemySimContext,
): EnemySimResult {
  let damage = 0;
  let nearestThreat = Number.POSITIVE_INFINITY;
  let knockX = 0;
  let knockZ = 0;
  let knockHits = 0;
  let attacker: EnemySimBody | null = null;
  let attackerDistance = Number.POSITIVE_INFINITY;
  let wallSlams = 0;
  let engaged = false;
  const { delta, elapsed, player, dungeon, solidColliders, tileSize, path } = ctx;
  const strikePlayer = (enemy: EnemySimBody, amount: number, distance: number): void => {
    damage += amount;
    const push = knockbackAwayFrom(player.x, player.z, enemy.position.x, enemy.position.z);
    knockX += push.x;
    knockZ += push.z;
    knockHits += 1;
    if (distance >= attackerDistance) return;
    attacker = enemy;
    attackerDistance = distance;
  };
  const repelRadius = Math.max(0, ctx.repelRadius ?? 0);
  const repelSpeedMultiplier = Math.max(1, ctx.repelSpeedMultiplier ?? 1);
  const slowRadius = Math.max(0, ctx.slowRadius ?? 0);
  const slowSpeedMultiplier = clampScalar(ctx.slowSpeedMultiplier ?? 1, 0, 1);
  const pursuitSpeedMultiplier = Math.max(0.1, ctx.pursuitSpeedMultiplier ?? 1);
  const attackRateMultiplier = Math.max(0.1, ctx.attackRateMultiplier ?? 1);
  const detectionRangeMultiplier = Math.max(0.1, ctx.detectionRangeMultiplier ?? 1);
  const eyeHeight = ctx.playerEyeHeight ?? PLAYER_COMBAT_EYE_HEIGHT;
  // A crowd takes turns, so that every swing can be read and answered.
  let swinging = 0;
  for (const enemy of enemies) {
    if (!enemy.defeated && !enemy.special && enemy.attackPulse > 0) swinging += 1;
  }
  for (const enemy of enemies) {
    if (enemy.defeated || enemy.scaleX <= 0.001 || enemy.scaleY <= 0.001) {
      enemy.moving = false;
      continue;
    }
    if (enemy.hitFlash) enemy.hitFlash = Math.max(0, enemy.hitFlash - delta * HIT_FLASH_DECAY);
    enemy.specialCooldown = Math.max(0, (enemy.specialCooldown ?? 0) - delta);
    if (isEnemyStaggered(enemy)) {
      // A solid hit interrupts a windup.
      enemy.special = null;
      if (stepEnemyFling(enemy, delta, dungeon, ctx)) wallSlams += 1;
      nearestThreat = Math.min(
        nearestThreat,
        Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z),
      );
      continue;
    }
    const archetype = resolveSimArchetype(enemy.kind, ctx);
    enemy.hitCooldown = Math.max(0, enemy.hitCooldown - delta * attackRateMultiplier);
    const previousAttackPulse = enemy.attackPulse;
    enemy.attackPulse = Math.max(
      0,
      enemy.attackPulse - delta * attackPulseRate(enemy.attackPulse) * attackRateMultiplier,
    );
    const dx = enemy.position.x - player.x;
    const dz = enemy.position.z - player.z;
    let distance = Math.hypot(dx, dz);
    let repelActive = repelRadius > 0 && distance < repelRadius;
    let slowActive = !repelActive && slowRadius > 0 && distance < slowRadius;
    nearestThreat = Math.min(nearestThreat, distance);
    enemy.phaseVisibility = enemyPhaseVisibility(enemy.kind, elapsed, enemy.phase);
    if (isPhasingEnemy(enemy.kind) && !repelActive && dungeon && enemy.phaseVisibility <= 0.001) {
      const epoch = enemyPhaseEpoch(enemy.kind, elapsed, enemy.phase);
      if (enemy.phaseEpoch !== epoch) {
        relocatePhasedEnemy(
          enemy,
          player,
          dungeon,
          solidColliders,
          ctx.solidColliderIndex,
          tileSize,
          distance,
          epoch,
          archetype,
        );
        enemy.phaseEpoch = epoch;
        distance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
        nearestThreat = Math.min(nearestThreat, distance);
        repelActive = repelRadius > 0 && distance < repelRadius;
        slowActive = !repelActive && slowRadius > 0 && distance < slowRadius;
      }
    }
    if (path) {
      sampleSight(enemy, distance, archetype.detectionRange * detectionRangeMultiplier, ctx);
      if (enemy.sighted && distance < ENGAGED_DISTANCE) engaged = true;
      if (repelActive) enemy.special = null;
      else if (enemy.sighted && !enemy.special && previousAttackPulse === 0) {
        if (enemy.hitCooldown === 0) tryStartSpecial(enemy, player, distance);
      }
      if (enemy.special) {
        if (stepSpecial(enemy, player, delta) === "launch") {
          ctx.onBolt?.(enemy, archetype.damage * PACE.bolt.damageScale);
        }
        const special = enemy.special;
        enemy.moving = special?.phase === "charge";
        if (special?.phase === "charge") {
          const outcome = stepCharge(enemy, special, archetype, ctx);
          if (outcome === "hit") {
            strikePlayer(enemy, archetype.damage, 0);
            enemy.special = null;
            enemy.hitCooldown = archetype.attackCooldown;
          } else if (outcome === "wall") {
            stunCharge(enemy);
            enemy.health = Math.max(0, (enemy.health ?? enemyMaxHealth(enemy.kind)) - 1);
            enemy.hitFlash = 1;
            wallSlams += 1;
          }
        }
        poseSpecial(enemy, elapsed);
        continue;
      }
    }
    const hunting = path !== undefined && enemy.hunting === true;
    let travelled = 0;
    // Scale perceived distance so frenzy also widens pursuit engagement bands.
    let motionDistance =
      detectionRangeMultiplier > 1.001 ? distance / detectionRangeMultiplier : distance;
    // A hunting enemy never loses the player to its detection range.
    if (hunting) motionDistance = Math.min(motionDistance, archetype.detectionRange * 0.9);
    const motion = getEnemyMotion(enemy.kind, motionDistance, elapsed, enemy.phase, archetype);
    const onPath =
      hunting &&
      (!enemy.sighted || (enemy.detour ?? 0) > 0) &&
      !repelActive &&
      path.nextStepInto(enemy.position, tempStep);
    enemy.detour = Math.max(0, (enemy.detour ?? 0) - delta);
    if (
      (motion.speedMultiplier > 0 || onPath) &&
      dungeon &&
      (!path || hunting || repelActive) &&
      (previousAttackPulse === 0 || repelActive)
    ) {
      // An active protection field reverses pursuit inside its safety radius.
      // Keep a small lateral component so several enemies do not stack on one line.
      const flee = repelActive;
      if (flee && distance <= 1e-4) {
        // A just-spawned enemy can share the player's cell. Give it a stable
        // escape heading so the ward still creates space on the first tick.
        const escapeAngle = enemy.phase + enemy.position.x * 0.7 + enemy.position.z * 0.31;
        tempDir.x = Math.cos(escapeAngle);
        tempDir.z = Math.sin(escapeAngle);
      } else {
        const goalX = onPath ? tempStep.x : player.x;
        const goalZ = onPath ? tempStep.z : player.z;
        tempDir.x = flee ? enemy.position.x - player.x : goalX - enemy.position.x;
        tempDir.z = flee ? enemy.position.z - player.z : goalZ - enemy.position.z;
      }
      const len = Math.hypot(tempDir.x, tempDir.z);
      if (len > 1e-4) {
        tempDir.x /= len;
        tempDir.z /= len;
      }
      tempSide.x = -tempDir.z;
      tempSide.z = tempDir.x;
      const forward = onPath ? 1 : flee ? Math.max(0.84, Math.abs(motion.forward)) : motion.forward;
      const strafe = onPath ? 0 : flee ? motion.strafe * 0.18 : motion.strafe;
      tempMove.x = tempDir.x * forward + tempSide.x * strafe;
      tempMove.z = tempDir.z * forward + tempSide.z * strafe;
      const mLen = Math.hypot(tempMove.x, tempMove.z);
      if (mLen > 1e-4) {
        tempMove.x /= mLen;
        tempMove.z /= mLen;
      }
      const step =
        archetype.speed *
        (onPath ? 1 : motion.speedMultiplier) *
        delta *
        pursuitSpeedMultiplier *
        (hunting ? (enemy.hunter ? PACE.hunterSpeed : PACE.pursuitSpeed) : 1) *
        (flee ? repelSpeedMultiplier : slowActive ? slowSpeedMultiplier : 1);
      travelled = walkBody(enemy, tempMove.x * step, tempMove.z * step, dungeon, ctx);
      // A table or a pillar on the straight line: walk around it for a moment.
      if (hunting && !onPath && travelled < step * 0.3) enemy.detour = DETOUR_SECONDS;
    }

    enemy.moving = travelled > 0.0001;
    const breath = Math.sin(elapsed * 2.15 + enemy.phase);
    const gait =
      travelled > 0 ? Math.sin(elapsed * (6.5 + archetype.speed * 2.2) + enemy.phase) : 0;
    const attack = Math.sin(enemy.attackPulse * Math.PI);
    const crawl = isLowProfileEnemy(enemy.kind) ? Math.sin(elapsed * 10 + enemy.phase) : 0;
    const hover =
      isHoverEnemy(enemy.kind) && enemy.kind !== "imp"
        ? Math.sin(elapsed * 2.8 + enemy.phase) * (enemy.kind === "ghost" ? 0.12 : 0.08)
        : 0;
    const pounce =
      enemy.kind === "spider"
        ? spiderPounceHeight(distance, elapsed, enemy.phase, archetype.attackRange)
        : 0;
    const flight = enemy.kind === "imp" ? impFlightOffset(distance, elapsed, enemy.phase) : 0;
    const heavy =
      enemy.kind === "zombie-orc" || enemy.kind === "husk" || enemy.kind === "bone-slime"
        ? 0.55
        : 1;
    enemy.position.y =
      enemy.baseY + Math.abs(gait) * 0.055 * heavy + attack * 0.08 + hover + pounce + flight;
    enemy.scaleX =
      enemy.baseScale.x *
      (1 - breath * 0.018 + Math.abs(gait) * 0.025 + attack * 0.07 + Math.abs(crawl) * 0.035);
    enemy.scaleY =
      enemy.baseScale.y *
      (1 + breath * 0.026 - Math.abs(gait) * 0.018 + attack * 0.04 - Math.abs(crawl) * 0.025);
    const sway =
      enemy.kind === "white-eyed-shadow"
        ? 0.052
        : enemy.kind === "ghost"
          ? 0.025
          : enemy.kind === "goblin" || enemy.kind === "spider"
            ? 0.03
            : 0.018;
    const lowCrawl = isLowProfileEnemy(enemy.kind);
    const shadowTwitch =
      enemy.kind === "white-eyed-shadow"
        ? Math.sin(elapsed * 9.4 + enemy.phase) * 0.022 +
          Math.sin(elapsed * 4.1 + enemy.phase * 2.3) * 0.014
        : 0;
    enemy.roll =
      Math.sin(elapsed * 2.2 + enemy.phase) * sway +
      gait * (lowCrawl ? 0.028 : 0.012) +
      shadowTwitch;

    distance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
    const canStrike =
      !repelActive &&
      distance < archetype.attackRange &&
      enemy.phaseVisibility >= 0.82 &&
      enemyStrikesPlayerVertically(player.y, enemy, archetype, eyeHeight) &&
      (!dungeon || hasGridLineOfSight(dungeon, enemy.position, player, tileSize));
    // The first half of the attack is a committed windup; the second is recovery.
    if (
      previousAttackPulse > ATTACK_STRIKE_PULSE &&
      enemy.attackPulse <= ATTACK_STRIKE_PULSE &&
      canStrike
    ) {
      strikePlayer(enemy, archetype.damage, distance);
    }
    if (
      previousAttackPulse === 0 &&
      enemy.hitCooldown === 0 &&
      canStrike &&
      swinging < PACE.melee.swingers
    ) {
      swinging += 1;
      enemy.hitCooldown = archetype.attackCooldown;
      enemy.attackPulse = 1;
    }
  }

  return { damage, nearestThreat, knockX, knockZ, knockHits, attacker, wallSlams, engaged };
}

/** Lean back in the windup, lean into the charge, sag while stunned. */
function poseSpecial(enemy: EnemySimBody, elapsed: number): void {
  const special = enemy.special;
  const swell = special?.phase === "windup" ? 1 - enemy.attackPulse : 0;
  const sag = special?.phase === "stunned" ? 0.12 : 0;
  enemy.scaleX = enemy.baseScale.x * (1 + swell * 0.24 + sag);
  enemy.scaleY = enemy.baseScale.y * (1 + swell * 0.16 - sag);
  enemy.roll =
    special?.phase === "stunned"
      ? Math.sin(elapsed * 9 + enemy.phase) * 0.09
      : Math.sin(elapsed * 40 + enemy.phase) * swell * 0.05;
}
