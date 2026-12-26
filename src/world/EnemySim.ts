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
import { DEFAULT_DIFFICULTY, ENEMY_DANGER_TIER, ENEMY_HARD_CAP } from "../game/DifficultyDirector";
import {
  createPursuerMove,
  stepPursuer,
  notePursuerPushed,
  type PursuerState,
  type PursuerStepInput,
  type PursuerPath,
} from "./Pursuer";
import { PACE } from "../game/PaceTuning";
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
  pursuer?: PursuerState;
  /** Seconds of push stun. The body tumbles along its fling instead of pursuing. */
  stagger?: number;
  /** Chain transfers already taken by this flight. */
  bounces?: number;
  pushSource?: "run" | "slide" | "dash";
  /** Horizontal fling velocity (m/s) from the last push. */
  flingX?: number;
  flingZ?: number;
  /** Launch height above the gait pose, and its vertical speed. */
  air?: number;
  airVelocity?: number;
}

export interface EnemySimResult {
  damage: number;
  nearestThreat: number;
  knockX: number;
  knockZ: number;
  knockHits: number;
  attacker: EnemySimBody | null;
}

/** Idle combat receipt. Callers may mutate `nearestThreat` on a private copy. */
export const IDLE_ENEMY_SIM_RESULT: Readonly<EnemySimResult> = {
  damage: 0,
  nearestThreat: Number.POSITIVE_INFINITY,
  knockX: 0,
  knockZ: 0,
  knockHits: 0,
  attacker: null,
};

export interface EnemySimContext {
  path?: PursuerPath;
  announcePursuer?: (enemy: EnemySimBody) => void;
  onBodyImpact?: (enemy: EnemySimBody) => void;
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
}

// Enemy simulation runs every rendered frame. Reuse its temporary vectors so
// busy rooms do not turn ordinary pursuit into garbage-collector work.
const pursuitMove = createPursuerMove();
const pursuitInput: PursuerStepInput = {
  delta: 0,
  position: { x: 0, z: 0 },
  player: { x: 0, z: 0 },
  baseSpeed: 0,
};
const tempDir = { x: 0, z: 0 };
const tempSide = { x: 0, z: 0 };
const tempMove = { x: 0, z: 0 };
const tempPos = { x: 0, y: 0, z: 0 };
const tempSolidColliders: WorldCollider[] = [];

const PHASED_ENEMIES = new Set<EnemyKind>(["ghost", "white-eyed-shadow"]);
const ATTACK_PULSE_RATE = 2.5;
const ATTACK_STRIKE_PULSE = 0.5;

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

// Use the canonical body footprint, never the atlas padding or animated scale.
function bodySize(kind: EnemyKind) {
  const { width, height } = ENEMY_ARCHETYPES[kind];
  const area = width * height;
  return area <= 1.26 ? "small" : area < 1.7 ? "medium" : "large";
}
function enemyPushScale(kind: EnemyKind): number {
  return 1 / (1 + (ENEMY_DANGER_TIER[kind] ?? 0) * PACE.push.weightPerTier);
}

/** Fling one enemy without damage. The direction need not be normalized. */
function pushEnemy(
  enemy: EnemySimBody,
  knockback: number,
  lift: number,
  awayX: number,
  awayZ: number,
  source: "run" | "slide" | "dash",
): void {
  enemy.pushSource = source;
  const length = Math.hypot(awayX, awayZ) || 1;
  const weight = enemyPushScale(enemy.kind);
  enemy.bounces = 0;
  enemy.flingX = (awayX / length) * knockback * weight;
  enemy.flingZ = (awayZ / length) * knockback * weight;
  enemy.airVelocity = lift * weight;
  enemy.air = Math.max(enemy.air ?? 0, PACE.body.minAir);
  enemy.stagger = PACE.body.stagger + knockback * PACE.body.staggerPerSpeed;
  if (enemy.pursuer) notePursuerPushed(enemy.pursuer, enemy.stagger);
  enemy.attackPulse = 0;
  enemy.hitCooldown = Math.max(enemy.hitCooldown, PACE.body.hitDelay);
  enemy.moving = false;
}

/**
 * Integrate a pushed body: fling with drag, a ballistic arc, and wall stops.
 * Props and closed cells stay solid for the whole flight.
 */
export function stepEnemyFling(
  enemy: EnemySimBody,
  delta: number,
  dungeon: DungeonData | null,
  ctx: EnemySimContext,
): void {
  enemy.stagger = Math.max(0, (enemy.stagger ?? 0) - delta);
  let vx = enemy.flingX ?? 0;
  let vz = enemy.flingZ ?? 0;
  const previousAir = enemy.air ?? 0;
  let air = previousAir;
  let airVelocity = enemy.airVelocity ?? 0;
  if (air > 0 || airVelocity > 0) {
    airVelocity -= PACE.body.gravity * delta;
    air += airVelocity * delta;
    if (air <= 0) {
      air = 0;
      airVelocity = 0;
    }
  }
  const speed = Math.hypot(vx, vz);
  let hitWall = false;
  if (speed > 0.05) {
    const steps = Math.max(1, Math.ceil((speed * delta) / 0.2));
    for (let step = 0; step < steps; step += 1) {
      const sx = (vx * delta) / steps;
      const sz = (vz * delta) / steps;
      const { x, y, z } = enemy.position;
      if (!dungeon || canBodyOccupy(x + sx, y, z + sz, dungeon, ctx)) {
        enemy.position.x = x + sx;
        enemy.position.z = z + sz;
        continue;
      }
      if (canBodyOccupy(x + sx, y, z, dungeon, ctx)) {
        enemy.position.x = x + sx;
      } else {
        hitWall = true;
        vx *= -PACE.body.rebound;
      }
      if (canBodyOccupy(enemy.position.x, y, z + sz, dungeon, ctx)) {
        enemy.position.z = z + sz;
      } else {
        hitWall = true;
        vz *= -PACE.body.rebound;
      }
      break;
    }
    const decay = Math.exp(-(air > 0 ? PACE.body.airDrag : PACE.body.groundDrag) * delta);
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
  if ((hitWall && speed > 2) || (previousAir > 0 && air === 0)) ctx.onBodyImpact?.(enemy);
  if (hitWall) enemy.stagger = Math.max(enemy.stagger ?? 0, PACE.body.wallStagger);
  enemy.position.y = enemy.baseY + air;
  enemy.roll = clampScalar(Math.hypot(vx, vz) * 0.06 + air * 0.25, 0, 0.75) * (vx >= 0 ? -1 : 1);
  if (!speed && !air && enemy.pushSource === "slide" && bodySize(enemy.kind) === "large")
    enemy.roll = 0.16 * Math.sin(((enemy.stagger ?? 0) * Math.PI) / 0.34);
  enemy.scaleX = enemy.baseScale.x;
  enemy.scaleY = enemy.baseScale.y;
  enemy.attackPulse = 0;
  enemy.moving = false;
}

/** True while a pushed body is still tumbling and must skip pursuit and strikes. */
export function isEnemyStaggered(enemy: EnemySimBody): boolean {
  return (enemy.stagger ?? 0) > 0 || (enemy.air ?? 0) > 0;
}

type Point = { x: number; z: number };

/** Fixed spatial grid of active bodies. Each body occurs once. */
export class Neighbours {
  private readonly heads = new Int32Array(4096);
  private readonly next = new Int32Array(ENEMY_HARD_CAP);
  private readonly nearby: EnemySimBody[] = [];
  private bodies: readonly EnemySimBody[] = [];

  private key(x: number, z: number): number {
    return ((x & 63) << 6) | (z & 63);
  }

  build(bodies: readonly EnemySimBody[]): void {
    this.bodies = bodies;
    this.heads.fill(-1);
    for (let i = bodies.length - 1; i >= 0; i--) {
      const body = bodies[i]!;
      if (body.defeated) continue;
      const key = this.key(
        Math.floor(body.position.x / PACE.body.cell),
        Math.floor(body.position.z / PACE.body.cell),
      );
      this.next[i] = this.heads[key]!;
      this.heads[key] = i;
    }
  }

  /**
   * Shorten player movement around bodies. A dash instead transfers its force
   * to the first body in the way, without damage, and keeps moving.
   */
  constrain(start: Point, end: Point, push: false | "run" | "slide" | "dash"): void {
    const steps = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / PACE.body.step);
    if (!steps) return;
    const sx = (end.x - start.x) / steps;
    const sz = (end.z - start.z) / steps;
    end.x = start.x;
    end.z = start.z;
    for (let i = 0; i < steps; i++) {
      const bodies = this.around(end);
      let x = sx;
      let z = sz;
      for (const body of bodies) {
        if (body.defeated || isEnemyStaggered(body) || body.phaseVisibility <= 0) continue;
        const dx = body.position.x - end.x;
        const dz = body.position.z - end.z;
        const radius = PACE.body.playerDistance;
        if ((dx - x) ** 2 + (dz - z) ** 2 >= radius * radius) continue;
        const distance = Math.hypot(dx, dz);
        if (!distance) continue;
        const inward = (dx * x + dz * z) / distance - Math.max(0, distance - radius);
        if (inward <= 0) continue;
        if (push && (push !== "run" || bodySize(body.kind) === "small")) {
          if (push === "slide" && bodySize(body.kind) === "large") {
            pushEnemy(body, 0, 0, 0, 0, push);
            body.air = 0;
            body.stagger = 0.34;
            continue;
          }
          // Split a group around the dash line, including a head-on collision.
          const side = dx * z > dz * x ? 0.74 : -0.74;
          pushEnemy(
            body,
            push === "run" ? 13 : PACE.push.speed,
            push === "run" ? 3.2 : PACE.push.lift,
            dx - dz * side,
            dz + dx * side,
            push,
          );
          continue;
        }
        x -= (dx * inward) / distance;
        z -= (dz * inward) / distance;
      }
      for (const body of bodies) {
        if (body.defeated || isEnemyStaggered(body) || body.phaseVisibility <= 0) continue;
        const dx = body.position.x - end.x;
        const dz = body.position.z - end.z;
        if (
          (dx - x) ** 2 + (dz - z) ** 2 + 1e-8 <
          Math.min(PACE.body.playerDistance ** 2, dx * dx + dz * dz)
        ) {
          return;
        }
      }
      end.x += x;
      end.z += z;
    }
  }

  around(position: Point): readonly EnemySimBody[] {
    const x = Math.floor(position.x / PACE.body.cell);
    const z = Math.floor(position.z / PACE.body.cell);
    this.nearby.length = 0;
    for (let a = x - 1; a <= x + 1; a++) {
      for (let b = z - 1; b <= z + 1; b++) {
        for (let i = this.heads[this.key(a, b)]!; i >= 0; i = this.next[i]!) {
          this.nearby.push(this.bodies[i]!);
        }
      }
    }
    return this.nearby;
  }
}

const defaultGrid = new Neighbours();

/**
 * Pure-ish combat + motion tick. Mutates enemy bodies in place.
 * Presentation (instanced matrices) stays in DungeonWorld.
 */
export function tickEnemySim(
  enemies: readonly EnemySimBody[],
  ctx: EnemySimContext,
  grid: Neighbours = defaultGrid,
): EnemySimResult {
  let damage = 0;
  let nearestThreat = Number.POSITIVE_INFINITY;
  let knockX = 0;
  let knockZ = 0;
  let knockHits = 0;
  let attacker: EnemySimBody | null = null;
  let attackerDistance = Number.POSITIVE_INFINITY;
  const { delta, elapsed, player, dungeon, solidColliders, tileSize } = ctx;
  const repelRadius = Math.max(0, ctx.repelRadius ?? 0);
  const repelSpeedMultiplier = Math.max(1, ctx.repelSpeedMultiplier ?? 1);
  const slowRadius = Math.max(0, ctx.slowRadius ?? 0);
  const slowSpeedMultiplier = clampScalar(ctx.slowSpeedMultiplier ?? 1, 0, 1);
  const pursuitSpeedMultiplier = Math.max(0.1, ctx.pursuitSpeedMultiplier ?? 1);
  const attackRateMultiplier = Math.max(0.1, ctx.attackRateMultiplier ?? 1);
  const detectionRangeMultiplier = Math.max(0.1, ctx.detectionRangeMultiplier ?? 1);
  const eyeHeight = ctx.playerEyeHeight ?? PLAYER_COMBAT_EYE_HEIGHT;
  grid.build(enemies);
  let contacts = 0;
  for (const enemy of enemies) {
    if (enemy.defeated || enemy.scaleX <= 0.001 || enemy.scaleY <= 0.001) {
      enemy.moving = false;
      continue;
    }
    const pursuing = enemy.pursuer?.active;
    if (isEnemyStaggered(enemy)) {
      const startX = enemy.position.x;
      const startZ = enemy.position.z;
      stepEnemyFling(enemy, delta, dungeon, ctx);
      if (enemy.pursuer) enemy.pursuer.pushDelay = enemy.stagger ?? 0;
      const vx = enemy.flingX ?? 0;
      const vz = enemy.flingZ ?? 0;
      const speed = Math.hypot(vx, vz);
      if (
        contacts < PACE.body.maxContacts &&
        speed > PACE.body.contactSpeed &&
        (enemy.bounces ?? 0) < PACE.body.transfers
      ) {
        const travelX = enemy.position.x - startX;
        const travelZ = enemy.position.z - startZ;
        const travelSq = travelX * travelX + travelZ * travelZ;
        for (const other of grid.around(enemy.position)) {
          if (
            other === enemy ||
            (enemy.pushSource === "run" && bodySize(other.kind) !== "small") ||
            (enemy.pushSource === "slide" && bodySize(other.kind) === "large") ||
            other.defeated ||
            other.scaleX <= 0.001 ||
            other.scaleY <= 0.001 ||
            isEnemyStaggered(other)
          ) {
            continue;
          }
          // A fast fling can pass the next body in a single tick. Use the
          // closest point of the whole flight segment for contact and spread.
          const dx = other.position.x - startX;
          const dz = other.position.z - startZ;
          const along = dx * travelX + dz * travelZ;
          if (along < 0 || !travelSq) continue;
          const t = Math.min(1, along / travelSq);
          const sideX = dx - t * travelX;
          const sideZ = dz - t * travelZ;
          if (sideX * sideX + sideZ * sideZ > PACE.body.contactRadiusSq) continue;
          if (dungeon && !hasGridLineOfSight(dungeon, enemy.position, other.position, tileSize))
            continue;
          const transfer = Math.min(PACE.body.transferSpeed, speed * PACE.body.transferRatio);
          const forward = speed / Math.sqrt(travelSq);
          pushEnemy(
            other,
            transfer,
            PACE.body.transferLift,
            travelX * forward + sideX * PACE.body.spread,
            travelZ * forward + sideZ * PACE.body.spread,
            enemy.pushSource ?? "dash",
          );
          contacts += 1;
          enemy.bounces = (enemy.bounces ?? 0) + 1;
          other.bounces = enemy.bounces;
          enemy.flingX = vx * PACE.body.residual;
          enemy.flingZ = vz * PACE.body.residual;
          break;
        }
      }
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
      enemy.attackPulse - delta * ATTACK_PULSE_RATE * attackRateMultiplier,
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
    let travelled = 0;
    // Scale perceived distance so frenzy also widens pursuit engagement bands.
    const motionDistance =
      detectionRangeMultiplier > 1.001 ? distance / detectionRangeMultiplier : distance;
    if (pursuing && enemy.pursuer) {
      pursuitInput.delta = delta;
      pursuitInput.position = enemy.position;
      pursuitInput.player = player;
      pursuitInput.path = ctx.path;
      pursuitInput.baseSpeed = archetype.speed * pursuitSpeedMultiplier;
      pursuitInput.repelRadius = repelRadius;
      pursuitInput.repelSpeedMultiplier = repelSpeedMultiplier;
      pursuitInput.slowRadius = slowRadius;
      pursuitInput.slowSpeedMultiplier = slowSpeedMultiplier;
      const move = stepPursuer(enemy.pursuer, pursuitInput, pursuitMove);
      if (move.announce) ctx.announcePursuer?.(enemy);
      if (dungeon && (previousAttackPulse === 0 || move.fleeing)) {
        const step = Math.min(
          move.speed * delta,
          Math.hypot(move.goalX - enemy.position.x, move.goalZ - enemy.position.z),
        );
        const pos = enemy.position;
        const x = pos.x + move.dirX * step;
        const z = pos.z + move.dirZ * step;
        // Slide along the wall until the other axis clears the corner.
        if (canBodyOccupy(x, pos.y, z, dungeon, ctx)) {
          pos.x = x;
          pos.z = z;
          travelled = step;
        } else if (x !== pos.x && canBodyOccupy(x, pos.y, pos.z, dungeon, ctx)) {
          travelled = Math.abs(x - pos.x);
          pos.x = x;
        } else if (canBodyOccupy(pos.x, pos.y, z, dungeon, ctx)) {
          travelled = Math.abs(z - pos.z);
          pos.z = z;
        }
      }
    } else {
      const motion = getEnemyMotion(enemy.kind, motionDistance, elapsed, enemy.phase, archetype);
      if (motion.speedMultiplier > 0 && dungeon && (previousAttackPulse === 0 || repelActive)) {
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
          tempDir.x = flee ? enemy.position.x - player.x : player.x - enemy.position.x;
          tempDir.z = flee ? enemy.position.z - player.z : player.z - enemy.position.z;
        }
        const len = Math.hypot(tempDir.x, tempDir.z);
        if (len > 1e-4) {
          tempDir.x /= len;
          tempDir.z /= len;
        }
        tempSide.x = -tempDir.z;
        tempSide.z = tempDir.x;
        const forward = flee ? Math.max(0.84, Math.abs(motion.forward)) : motion.forward;
        const strafe = flee ? motion.strafe * 0.18 : motion.strafe;
        tempMove.x = tempDir.x * forward + tempSide.x * strafe;
        tempMove.z = tempDir.z * forward + tempSide.z * strafe;
        const mLen = Math.hypot(tempMove.x, tempMove.z);
        if (mLen > 1e-4) {
          tempMove.x /= mLen;
          tempMove.z /= mLen;
        }
        const step =
          archetype.speed *
          motion.speedMultiplier *
          delta *
          pursuitSpeedMultiplier *
          (flee ? repelSpeedMultiplier : slowActive ? slowSpeedMultiplier : 1);
        tempPos.x = enemy.position.x + tempMove.x * step;
        tempPos.y = enemy.position.y;
        tempPos.z = enemy.position.z + tempMove.z * step;
        const nearbyColliders = ctx.solidColliderIndex
          ? ctx.solidColliderIndex.queryAroundInto(tempPos, 0.2, tempSolidColliders)
          : solidColliders;
        if (canOccupy(dungeon, tempPos, tileSize, 0.2, undefined, nearbyColliders)) {
          enemy.position.x = tempPos.x;
          enemy.position.z = tempPos.z;
          travelled = step;
        }
      }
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
      (!pursuing || pursuitMove.canStrike) &&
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
      damage += archetype.damage;
      const push = knockbackAwayFrom(player.x, player.z, enemy.position.x, enemy.position.z);
      knockX += push.x;
      knockZ += push.z;
      knockHits += 1;
      if (distance < attackerDistance) {
        attacker = enemy;
        attackerDistance = distance;
      }
    }
    if (previousAttackPulse === 0 && enemy.hitCooldown === 0 && canStrike) {
      enemy.hitCooldown = archetype.attackCooldown;
      enemy.attackPulse = 1;
    }
  }

  return { damage, nearestThreat, knockX, knockZ, knockHits, attacker };
}
