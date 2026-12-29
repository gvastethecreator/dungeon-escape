import { wallDepth, wallSide, inBreach, BREACH_DEPTH } from "../dungeon/Breach";
import { HALF_HEART, HEART } from "../game/Hearts";
import {
  canOccupy,
  overlapsWorldCollider,
  WorldColliderSpatialIndex,
  type WorldCollider,
} from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import {
  ENEMY_ARCHETYPES,
  getEnemyMotion,
  enemyFootRadius,
  chargePeriod,
  spiderBeat,
  isHoverEnemy,
  isLowProfileEnemy,
  type EnemyArchetype,
  type EnemyKind,
} from "./EnemyArchetypes";
import { applyBiomeEnemyMods } from "./EnemyBiomeMods";
import {
  clearsEnemy,
  freeFlightFraction,
  type EnemyContactBody,
  enemyStrikesPlayerVertically,
  PLAYER_COMBAT_EYE_HEIGHT,
} from "./EnemyContact";
import { knockbackAwayFrom } from "./knockback";
import { DEFAULT_DIFFICULTY, ENEMY_DANGER_TIER, ENEMY_HARD_CAP } from "../game/DifficultyDirector";
import {
  createPursuerMove,
  stepPursuer,
  notePursuerPushed,
  type PursuerState,
  type PursuerStepInput,
} from "./Pursuer";
import { sandalImpulse } from "../game/MobilityBoost";
import { PACE } from "../game/PaceTuning";
import { canWalk, walkEnemy, followThrough, fitsBreach } from "./EnemySteering";
import type { EnemyPathField } from "./EnemyPathField";
import { hasGridLineOfSight } from "./LightOcclusion";

export {
  enemyContactVerticalRange,
  enemyStrikesPlayerVertically,
  playerHurtVerticalRange,
  PLAYER_COMBAT_EYE_HEIGHT,
  type VerticalRange,
} from "./EnemyContact";

/** Simulation-only enemy body (no Three mesh references). */
export interface EnemySimBody extends EnemyContactBody {
  kind: EnemyKind;
  hunt?: Hunt;
  /** Directional sheets carry their own weight transfer and breathing. */
  authoredPose?: boolean;
  hitCooldown: number;
  attackPulse: number;
  baseY: number;
  baseScale: { x: number; y: number };
  phase: number;
  scaleX: number;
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
  pushSource?: "run" | "slide" | "dash" | "sandals";
  sandalAge?: number;
  /** Horizontal fling velocity (m/s) from the last push. */
  flingX?: number;
  flingZ?: number;
  /** Launch height above the gait pose, and its vertical speed. */
  air?: number;
  airVelocity?: number;
  /** Signed body rotation in radians per second, separate from movement. */
  spinRate?: number;
}

export interface EnemySimResult {
  damage: number;
  nearestThreat: number;
  knockX: number;
  knockZ: number;
  knockHits: number;
  attacker: EnemySimBody | null;
  nearMiss?: EnemySimBody;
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
  ignorePlayer?: boolean;
  aim?: Point;
  onTell?: (enemy: EnemySimBody) => void;
  path?: EnemyPathField;
  lockedGate?: WorldCollider | null;
  announcePursuer?: (enemy: EnemySimBody) => void;
  onBodyImpact?: (enemy: EnemySimBody, nx: number, nz: number) => void;
  delta: number;
  elapsed: number;
  player: { x: number; y: number; z: number };
  dungeon: DungeonData | null;
  solidColliders: readonly WorldCollider[];
  solidColliderIndex?: WorldColliderSpatialIndex;
  tileSize: number;
  /** Horizontal safety radius enforced by a pulse or held torch. */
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
const destination = { x: 0, z: 0 };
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
  behavior = ENEMY_ARCHETYPES.spider.behavior,
  elite = false,
): number {
  if (distance <= attackRange * 0.9 || distance > 12) return 0;
  const t = (spiderBeat(elapsed, phase, behavior, elite) - 0.38) / 0.56;
  return t > 0 && t < 1 ? 1.2 * t * (1 - t) : 0;
}

// Keep heavy rushes (24+ resolve) distinct from slower one-heart strikes.
function strikeDamage(power: number) {
  return power >= 24 ? HEART + HALF_HEART : power >= 15 ? HEART : HALF_HEART;
}

function resolveSimArchetype(kind: EnemyKind, ctx: EnemySimContext): EnemyArchetype {
  const cached = ctx.archetypes?.[kind];
  if (cached) return cached;
  return applyBiomeEnemyMods(kind, ctx.moodId ?? "ash", ctx.difficulty ?? DEFAULT_DIFFICULTY);
}

export function impFlightOffset(distance: number, elapsed: number, phase: number): number {
  const proximity = 0.58 + clampScalar((12 - distance) / 12, 0, 1) * 0.42;
  const descent = (Math.sin(elapsed * 1.18 + phase) + 1) * 0.5;
  // From its orbit the imp must visibly dive into reach. At ceiling height
  // even the lowest bob leaves a standing player entirely below its claws.
  const dive = clampScalar((3.45 - distance) / (3.45 - ENEMY_ARCHETYPES.imp.attackRange), 0, 1);
  return -(0.12 + descent * 0.86 * proximity + 1.62 * dive * dive);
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
  archetype: EnemyArchetype,
  path?: EnemyPathField,
): void {
  if (distance <= archetype.attackRange + 0.9) return;
  // A phased step can skip the entire width of a return.
  if (dungeon.hiddenRoom && inBreach(dungeon, dungeon.hiddenRoom, enemy.position, tileSize, 2.4))
    return;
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
    const radius = enemyFootRadius(enemy.kind);
    const nearbyColliders = solidColliderIndex
      ? solidColliderIndex.queryAroundInto(tempPos, radius, tempSolidColliders)
      : solidColliders;
    if (!canOccupy(dungeon, tempPos, tileSize, radius, undefined, nearbyColliders)) continue;
    if (path && !path.clearance.clear(tempPos, tempPos.x, tempPos.z, radius)) continue;
    enemy.position.x = tempPos.x;
    enemy.position.z = tempPos.z;
    return;
  }
}

// Push resistance is gameplay mass. Redrawing a silhouette must not change it.
export function bodySize(kind: EnemyKind) {
  if (kind === "zombie-orc" || kind === "ghost") return "large";
  if (kind === "spider" || kind === "ratling" || kind === "bone-slime" || kind === "imp")
    return "small";
  return "medium";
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
  source: NonNullable<EnemySimBody["pushSource"]>,
  lever: number,
): void {
  enemy.pushSource = source;
  const length = Math.hypot(awayX, awayZ) || 1;
  const weight = source === "sandals" ? 1 : enemyPushScale(enemy.kind);
  enemy.sandalAge = source === "sandals" ? 0 : undefined;
  enemy.bounces = 0;
  enemy.flingX = (awayX / length) * knockback * weight;
  enemy.flingZ = (awayZ / length) * knockback * weight;
  enemy.airVelocity = lift * weight;
  // The lever is the signed distance from the line of impact. A hit through
  // the centre still rolls over one shoulder, but a glancing blow turns faster.
  const arm = Math.min(1, Math.abs(lever) / PACE.body.playerDistance);
  const sign = Math.abs(lever) < 0.01 ? (Math.sin(enemy.phase) < 0 ? -1 : 1) : Math.sign(lever);
  const size = bodySize(enemy.kind);
  const mobility = size === "large" ? 0.78 : size === "small" ? 1.08 : 1;
  // A large body bracing against a slide twists in place under ground drag.
  const impulse = knockback ? knockback * 0.57 + lift * 1.22 : 19;
  enemy.spinRate = sign * mobility * weight * impulse * (0.84 + 0.41 * arm);
  enemy.air = Math.max(enemy.air ?? 0, PACE.body.minAir);
  enemy.stagger = PACE.body.stagger + knockback * PACE.body.staggerPerSpeed;
  if (enemy.pursuer) notePursuerPushed(enemy.pursuer, enemy.stagger);
  if (enemy.hunt) {
    enemy.hunt.resetCharge();
    enemy.hunt.gather = 0;
  }
  enemy.attackPulse = 0;
  enemy.hitCooldown = Math.max(enemy.hitCooldown, PACE.body.hitDelay);
  enemy.moving = false;
}

function flightClear(
  enemy: EnemySimBody,
  x: number,
  z: number,
  dungeon: DungeonData,
  ctx: EnemySimContext,
) {
  if (!ctx.path && ctx.lockedGate) {
    tempPos.x = x;
    tempPos.z = z;
    if (overlapsWorldCollider(tempPos, enemyFootRadius(enemy.kind), ctx.lockedGate)) return false;
  }
  return canWalk(enemy, x, z, dungeon, ctx);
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
  peers?: readonly EnemySimBody[],
): void {
  enemy.stagger = Math.max(0, (enemy.stagger ?? 0) - delta);
  let vx = enemy.flingX ?? 0;
  let vz = enemy.flingZ ?? 0;
  const initialX = vx,
    initialZ = vz;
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
  let wallX = 0,
    wallZ = 0;
  if (speed > 0.05) {
    const sandals = enemy.pushSource === "sandals";
    const steps = Math.max(1, Math.ceil((speed * delta) / 0.2));
    for (let step = 0; step < steps; step += 1) {
      const sx = (vx * delta) / steps;
      const sz = (vz * delta) / steps;
      const { x, z } = enemy.position;
      let mx = sx;
      let mz = sz;
      if (dungeon && !flightClear(enemy, x + sx, z + sz, dungeon, ctx)) {
        // Shed the blocked component. A sandal shove slides along stone instead of
        // bouncing back through the player.
        const rebound = sandals ? 0 : PACE.body.rebound;
        if (!flightClear(enemy, x + sx, z, dungeon, ctx)) {
          mx = 0;
          wallX = -Math.sign(vx);
          vx *= -rebound;
        }
        if (mx || !flightClear(enemy, x, z + sz, dungeon, ctx)) {
          mz = 0;
          wallZ = -Math.sign(vz);
          vz *= -rebound;
        }
      }
      // The spatial buckets were built before this tick's flights. Check the
      // live positions, including other launched bodies, only on sandal impacts.
      const free = sandals && peers ? freeFlightFraction(enemy, peers, mx, mz) : 1;
      enemy.position.x = x + mx * free;
      enemy.position.z = z + mz * free;
      if (free < 1) {
        vx = vz = 0;
        break;
      }
      if (wallX || wallZ) break;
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
  const hitWall = wallX !== 0 || wallZ !== 0;
  if (enemy.spinRate) {
    // Stone takes angular momentum out of the normal component. A graze
    // keeps most of it. Ground friction settles the facing during the slide.
    if (hitWall)
      enemy.spinRate *= 1 - (0.56 * Math.hypot(wallX * initialX, wallZ * initialZ)) / speed;
    enemy.spinRate *= Math.exp(-(air > 0 ? 2.18 : 13) * delta);
    if (!air && !enemy.stagger) enemy.spinRate = 0;
  }
  if ((hitWall && speed > 2) || (previousAir > 0 && air === 0 && enemy.pushSource !== "sandals"))
    ctx.onBodyImpact?.(enemy, wallX, wallZ);
  if (hitWall) enemy.stagger = Math.max(enemy.stagger ?? 0, PACE.body.wallStagger);
  // An imp's base is at the ceiling. Keep its dive beneath the launch arc.
  const dive =
    enemy.kind === "imp"
      ? impFlightOffset(
          Math.hypot(enemy.position.x - ctx.player.x, enemy.position.z - ctx.player.z),
          ctx.elapsed,
          enemy.phase,
        )
      : 0;
  enemy.position.y = enemy.baseY + (enemy.kind === "imp" ? Math.min(0, dive + air) : air);
  enemy.roll = 0;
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
  pushImpact = 0;
  // Keep a crossing until the two footprints separate, even on the way down.
  private readonly crossed = new Set<EnemySimBody>();
  private exitX = 1;
  private exitZ = 0;
  private lastSlideX = NaN;
  private lastSlideZ = NaN;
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
  constrain(
    start: Point & { y: number },
    end: Point,
    push: false | "run" | "slide" | "dash",
    delta: number,
    eyeHeight = PLAYER_COMBAT_EYE_HEIGHT,
    sandals = false,
  ): boolean {
    this.pushImpact = 0;
    const radius = PACE.body.playerDistance;
    const travel = Math.hypot(end.x - start.x, end.z - start.z);
    if (travel > 0) {
      this.exitX = (end.x - start.x) / travel;
      this.exitZ = (end.z - start.z) / travel;
    }
    for (const body of this.crossed) {
      if (
        body.defeated ||
        body.phaseVisibility <= 0 ||
        isEnemyStaggered(body) ||
        (body.position.x - start.x) ** 2 + (body.position.z - start.z) ** 2 >= radius ** 2
      ) {
        this.crossed.delete(body);
      }
    }
    // Even a vertical drop with no input must leave the footprint. The
    // controller validates this small displacement against walls and props.
    let landing = false;
    if (start.y > eyeHeight || this.crossed.size)
      for (const body of this.around(start)) {
        if (body.defeated || body.phaseVisibility <= 0 || isEnemyStaggered(body)) continue;
        const dx = body.position.x - start.x,
          dz = body.position.z - start.z;
        if (dx * dx + dz * dz >= radius ** 2) continue;
        if (clearsEnemy(start.y, body, eyeHeight)) {
          this.crossed.add(body);
        } else if (this.crossed.has(body)) {
          if (
            bodySize(body.kind) === "small" &&
            !(sandals && (body.pursuer || body.sandalAge !== undefined))
          ) {
            pushEnemy(
              body,
              13,
              3.2,
              -this.exitZ,
              this.exitX,
              sandals ? "sandals" : "run",
              this.exitZ * dx - this.exitX * dz,
            );
            this.crossed.delete(body);
          } else {
            landing = true;
          }
        }
      }
    if (landing && !travel && start.x === this.lastSlideX && start.z === this.lastSlideZ) {
      // A wall rejected the previous exit. Try the next tangent.
      const x = this.exitX;
      this.exitX = -this.exitZ;
      this.exitZ = x;
    }
    this.lastSlideX = landing ? start.x : NaN;
    this.lastSlideZ = landing ? start.z : NaN;
    if (landing && travel < delta * 2.6) {
      end.x = start.x + this.exitX * delta * 2.6;
      end.z = start.z + this.exitZ * delta * 2.6;
    }
    const steps = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / PACE.body.step);
    if (!steps) return this.crossed.size > 0;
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
        if ((dx - x) ** 2 + (dz - z) ** 2 >= radius * radius) continue;
        if (this.crossed.has(body) || !enemyStrikesPlayerVertically(start.y, body, eyeHeight))
          continue;
        const distance = Math.hypot(dx, dz);
        if (!distance) continue;
        const inward = (dx * x + dz * z) / distance - Math.max(0, distance - radius);
        if (inward <= 0) continue;
        if (sandals) {
          const size = bodySize(body.kind);
          const speed = delta > 0 ? travel / delta : 0;
          if (speed > 0.5 && !body.pursuer && size !== "large" && body.sandalAge === undefined) {
            const small = size === "small";
            const force = sandalImpulse(speed, push === "slide", small);
            const side = this.exitX * dz - this.exitZ * dx;
            const sign =
              Math.abs(side) < 0.01 ? (Math.sin(body.phase) < 0 ? -1 : 1) : Math.sign(side);
            pushEnemy(
              body,
              force,
              small ? Math.min(5, force * 0.24) : 1.25,
              this.exitX * 1.35 - this.exitZ * sign,
              this.exitZ * 1.35 + this.exitX * sign,
              "sandals",
              -side,
            );
            this.pushImpact = Math.max(this.pushImpact, small ? 0.14 : 0.21);
            continue;
          }
        } else if (push && (push !== "run" || bodySize(body.kind) === "small")) {
          this.pushImpact = Math.max(this.pushImpact, push === "run" ? 0.15 : 0.32);
          const lever = this.exitZ * dx - this.exitX * dz;
          if (push === "slide" && bodySize(body.kind) === "large") {
            pushEnemy(body, 0, 0, 0, 0, push, lever);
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
            lever,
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
          (dx - x) ** 2 + (dz - z) ** 2 + 1e-8 < Math.min(radius ** 2, dx * dx + dz * dz) &&
          !this.crossed.has(body) &&
          enemyStrikesPlayerVertically(start.y, body, eyeHeight)
        ) {
          return this.crossed.size > 0;
        }
      }
      end.x += x;
      end.z += z;
      if (start.y > eyeHeight)
        for (const body of bodies) {
          if (
            !body.defeated &&
            body.phaseVisibility > 0 &&
            !isEnemyStaggered(body) &&
            (body.position.x - end.x) ** 2 + (body.position.z - end.z) ** 2 < radius ** 2 &&
            clearsEnemy(start.y, body, eyeHeight)
          )
            this.crossed.add(body);
        }
    }
    return this.crossed.size > 0;
  }

  around(position: Point, radius: number = PACE.body.cell): readonly EnemySimBody[] {
    const cell = PACE.body.cell;
    const right = Math.floor((position.x + radius) / cell);
    const bottom = Math.floor((position.z + radius) / cell);
    this.nearby.length = 0;
    for (let a = Math.floor((position.x - radius) / cell); a <= right; a++) {
      for (let b = Math.floor((position.z - radius) / cell); b <= bottom; b++) {
        for (let i = this.heads[this.key(a, b)]!; i >= 0; i = this.next[i]!) {
          this.nearby.push(this.bodies[i]!);
        }
      }
    }
    return this.nearby;
  }
}

class Hunt {
  homeX: number;
  homeZ: number;
  lastX: number;
  lastZ: number;
  px: number;
  pz: number;
  vx = 0;
  vz = 0;
  memory = 0;
  waypoint = { x: 0, z: 0 };
  routeIn = 0;
  flank = 0;
  progressTime = 0;
  progressX = 0;
  progressZ = 0;
  routing = false;
  sightIn = 0;
  visible = false;
  notice = 0;
  clock = 0;
  locked = false;
  x = 0;
  z = 0;
  gather = 0;
  pounce = 0;
  signalled = false;
  constructor(position: Point, player: Point) {
    this.homeX = position.x;
    this.homeZ = position.z;
    this.px = this.lastX = player.x;
    this.pz = this.lastZ = player.z;
  }
  resetCharge() {
    this.clock = 0;
    this.locked = false;
    this.signalled = false;
  }
  observe(player: Point, dt: number) {
    const dx = player.x - this.px,
      dz = player.z - this.pz;
    this.px = player.x;
    this.pz = player.z;
    const speed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    const scale = speed > 0 && speed < 24 ? Math.min(1, 7 / speed) / dt : 0;
    this.vx += (dx * scale - this.vx) * Math.min(1, dt * 9);
    this.vz += (dz * scale - this.vz) * Math.min(1, dt * 9);
    return speed;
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
  let nearMiss: EnemySimBody | undefined;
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
  ctx.path?.setGate(ctx.lockedGate ?? null);
  grid.build(enemies);
  // A packed doorway can stall the whole group on the same tick. Keep walking
  // the current routes while the remaining searches wait for the next tick.
  let flankSearchesLeft = 3;
  let contacts = 0;
  for (const enemy of enemies) {
    if (enemy.defeated || enemy.scaleX <= 0.001 || enemy.scaleY <= 0.001) {
      enemy.moving = false;
      continue;
    }
    if (enemy.sandalAge !== undefined) {
      if (enemy.sandalAge === 0 && delta > 0) ctx.onBodyImpact?.(enemy, 0, 0);
      enemy.sandalAge += delta;
      // Holding forward against stone cannot pin a victim in stun.
      if (
        !isEnemyStaggered(enemy) &&
        Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z) > 1.65
      )
        enemy.sandalAge = undefined;
    }
    const pursuing = !ctx.ignorePlayer && enemy.pursuer?.active;
    if (isEnemyStaggered(enemy)) {
      const startX = enemy.position.x;
      const startZ = enemy.position.z;
      stepEnemyFling(enemy, delta, dungeon, ctx, enemies);
      if (enemy.pursuer) enemy.pursuer.pushDelay = enemy.stagger ?? 0;
      const vx = enemy.flingX ?? 0;
      const vz = enemy.flingZ ?? 0;
      const speed = Math.hypot(vx, vz);
      if (
        enemy.pushSource !== "sandals" &&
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
            (travelZ * sideX - travelX * sideZ) / Math.sqrt(travelSq),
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
    let distance = Math.sqrt(dx * dx + dz * dz);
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
          ctx.path,
        );
        enemy.phaseEpoch = epoch;
        distance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
        nearestThreat = Math.min(nearestThreat, distance);
        repelActive = repelRadius > 0 && distance < repelRadius;
        slowActive = !repelActive && slowRadius > 0 && distance < slowRadius;
      }
    }
    let travelled = 0;
    const elite = !!pursuing;
    const perceived = distance / detectionRangeMultiplier;
    const inRange = !ctx.ignorePlayer && perceived <= archetype.detectionRange;
    const hunter = enemy.kind === "ratling" || enemy.kind === "carrion-stalker";
    const h = (enemy.hunt ??= new Hunt(enemy.position, player));
    h.gather = 0;
    h.pounce = 0;
    const speed = hunter || (elite && enemy.kind === "spider") ? h.observe(player, delta) : 0;
    const crossing = !!(
      dungeon?.hiddenRoom &&
      inRange &&
      !repelActive &&
      followThrough(dungeon, enemy, player, tileSize, destination)
    );
    // Reinforcements hear the runner around corners. They still have to
    // navigate the floor, face their target and finish the normal windup.
    const hears =
      crossing ||
      (ctx.moodId === "inferno" && !ctx.ignorePlayer && distance <= 32) ||
      (hunter && speed > 5.6 && perceived < archetype.detectionRange * 1.23);
    const charger = enemy.kind === "goblin" || enemy.kind === "zombie-orc";
    const home =
      enemy.kind === "bone-slime" &&
      (Math.hypot(player.x - h.homeX, player.z - h.homeZ) > 5 || !inRange);
    const watched =
      enemy.kind === "husk" &&
      ctx.aim &&
      distance > archetype.attackRange &&
      dx * ctx.aim.x + dz * ctx.aim.z > distance * 0.69;
    if (pursuing && enemy.pursuer) {
      pursuitInput.delta = delta;
      pursuitInput.position = enemy.position;
      pursuitInput.player = player;
      pursuitInput.baseSpeed = archetype.speed * pursuitSpeedMultiplier;
      pursuitInput.repelRadius = repelRadius;
      pursuitInput.repelSpeedMultiplier = repelSpeedMultiplier;
      pursuitInput.slowRadius = slowRadius;
      pursuitInput.slowSpeedMultiplier = slowSpeedMultiplier;
      const move = stepPursuer(enemy.pursuer, pursuitInput, pursuitMove);
      if (move.announce) ctx.announcePursuer?.(enemy);
    }
    h.sightIn -= delta;
    if (h.sightIn <= 0 && (inRange || elite)) {
      h.visible = !dungeon || hasGridLineOfSight(dungeon, enemy.position, player, tileSize);
      h.sightIn = 0.11 + 0.05 * Math.abs(Math.sin(enemy.phase));
    }
    const seen = inRange && h.visible;
    if ((seen || hears) && h.memory <= 0) h.notice = 0.16;
    if (seen || hears) {
      h.lastX = player.x;
      h.lastZ = player.z;
      h.memory = hunter ? 3.2 : 1.1;
    } else h.memory = Math.max(0, h.memory - delta);
    const active = !ctx.ignorePlayer && (elite || seen || hears || h.memory > 0);
    const returning =
      home && Math.hypot(h.homeX - enemy.position.x, h.homeZ - enemy.position.z) > 0.15;
    h.notice = repelActive || returning ? 0 : Math.max(0, h.notice - delta);
    const clock = charger ? h.clock : elapsed;

    if (charger && (!active || repelActive)) h.resetCharge();
    if (!active && !returning) {
      h.routeIn = h.flank = h.progressTime = 0;
    }
    const locked = charger && h.locked;
    if (
      dungeon &&
      (previousAttackPulse === 0 || repelActive) &&
      (repelActive || returning || (active && !home && !watched))
    ) {
      const motion = getEnemyMotion(
        enemy.kind,
        Math.min(distance, archetype.detectionRange),
        clock,
        enemy.phase,
        archetype,
        elite,
      );
      const pos = enemy.position;
      const radius = enemyFootRadius(enemy.kind);
      const tracking = seen || hears || elite;
      if (!crossing) {
        destination.x = returning ? h.homeX : tracking ? player.x : h.lastX;
        destination.z = returning ? h.homeZ : tracking ? player.z : h.lastZ;
      }
      h.routeIn -= delta;
      h.flank = Math.max(0, h.flank - delta);
      if (crossing || repelActive || locked || !ctx.path) {
        h.routing = false;
        h.flank = 0;
        h.routeIn = 0;
      } else if (
        (!h.flank || flankSearchesLeft > 0) &&
        (h.routeIn <= 0 ||
          (h.routing && Math.hypot(pos.x - h.waypoint.x, pos.z - h.waypoint.z) < 0.001))
      ) {
        if (h.flank) flankSearchesLeft--;
        if (
          h.flank &&
          ctx.path.clearance.detourInto(pos, destination, radius, h.waypoint, grid.around(pos, 2))
        ) {
          h.routing = true;
          h.routeIn = 0.4;
        } else {
          h.flank = 0;
          h.routing =
            !ctx.path.clearance.clear(pos, destination.x, destination.z, radius, true) &&
            ctx.path.steerInto(pos, destination, radius, h.waypoint);
          h.routeIn = 0.16;
        }
      }
      const routing = h.routing;
      const lead =
        !crossing && (hunter || (elite && enemy.kind === "spider")) && seen && distance > 1.6
          ? Math.min(elite ? 0.83 : 0.53, distance * 0.11)
          : 0;
      const targetX = routing ? h.waypoint.x : destination.x + h.vx * lead;
      const targetZ = routing ? h.waypoint.z : destination.z + h.vz * lead;
      tempDir.x = repelActive ? dx : targetX - pos.x;
      tempDir.z = repelActive ? dz : targetZ - pos.z;
      const length = Math.sqrt(tempDir.x * tempDir.x + tempDir.z * tempDir.z);
      if (length > 0.0001) {
        tempDir.x /= length;
        tempDir.z /= length;
      } else if (repelActive) {
        tempDir.x = Math.cos(enemy.phase);
        tempDir.z = Math.sin(enemy.phase);
      }
      const direct =
        crossing || repelActive || returning || (!locked && (routing || (!seen && !elite)));
      const factor = direct ? 1 : motion.speedMultiplier;
      if (!direct) {
        h.gather = motion.gather ?? 0;
        if (h.gather > 0 && !h.signalled && distance < 9 && enemy.phaseVisibility > 0.5) {
          ctx.onTell?.(enemy);
          h.signalled = true;
        }
        if (!h.gather) h.signalled = false;
        if (charger) {
          if (!locked && (h.gather > 0 || motion.charging)) {
            h.locked = true;
            h.x = tempDir.x;
            h.z = tempDir.z;
          }
          h.clock += delta;
          if (h.clock >= chargePeriod(enemy.kind, elite)) h.resetCharge();
        }
      } else if (charger) h.resetCharge();
      const forward = direct ? 1 : motion.forward;
      const side = direct ? 0 : motion.strafe;
      tempMove.x = tempDir.x * forward - tempDir.z * side;
      tempMove.z = tempDir.z * forward + tempDir.x * side;
      if (h.locked) {
        tempMove.x = h.x;
        tempMove.z = h.z;
      }
      const mag = Math.sqrt(tempMove.x * tempMove.x + tempMove.z * tempMove.z);
      if (mag > 0.0001 && factor > 0) {
        const rate = elite
          ? pursuitMove.speed
          : archetype.speed *
            pursuitSpeedMultiplier *
            (repelActive ? repelSpeedMultiplier : slowActive ? slowSpeedMultiplier : 1);
        // Do not overtake a sprint, even with both biome and frenzy bonuses.
        const speed = repelActive ? rate : Math.min(6.45, rate * factor);
        // Commit to the strike at arm's length instead of running through
        // the camera during cooldown. Orbiting and retreating still move.
        const approaching =
          !repelActive &&
          !returning &&
          !routing &&
          !h.locked &&
          forward > 0 &&
          Math.abs(side) < 0.5;
        const room = approaching ? Math.max(0, distance - archetype.attackRange * 0.8) : Infinity;
        const step = Math.min(speed * delta, room, direct && !repelActive ? length : Infinity);
        if (step > 0) {
          const ux = tempMove.x / mag,
            uz = tempMove.z / mag;
          const peers =
            enemies.length > 1 && enemy.phaseVisibility >= 0.2
              ? grid.around(pos, 1.55 + delta * 6.45)
              : undefined;
          travelled = walkEnemy(enemy, h, ux, uz, step, peers, dungeon, ctx);
          // Test net progress, not gait. A crowd can pin a walker against
          // a corner even if every individual stride cleared the scenery.
          if (!h.locked && !repelActive && ctx.path && peers && distance > archetype.attackRange) {
            if (!h.progressTime) {
              h.progressX = pos.x;
              h.progressZ = pos.z;
            }
            h.progressTime += delta;
            if (h.progressTime >= 0.32) {
              if (Math.hypot(h.progressX - pos.x, h.progressZ - pos.z) < 0.09 && peers.length > 1) {
                h.flank = 2;
                h.routeIn = 0;
              }
              h.progressTime = 0;
            }
          } else h.progressTime = 0;
          if (!travelled && h.locked) {
            // Hitting stone cancels the run. Never bend a committed charge.
            h.clock = Math.max(h.clock, enemy.kind === "goblin" ? 1.72 : 2.48);
          }
        }
      }
    }
    enemy.moving = travelled > 0.0001;
    const breath = Math.sin(elapsed * 2.15 + enemy.phase);
    const gait = enemy.moving ? Math.sin(elapsed * (6.5 + archetype.speed * 2.2) + enemy.phase) : 0;
    const attack = Math.sin(enemy.attackPulse * Math.PI);
    const crawl = isLowProfileEnemy(enemy.kind) ? Math.sin(elapsed * 10 + enemy.phase) : 0;
    const hover =
      isHoverEnemy(enemy.kind) && enemy.kind !== "imp"
        ? Math.sin(elapsed * 2.8 + enemy.phase) * (enemy.kind === "ghost" ? 0.12 : 0.08)
        : 0;
    const pounce =
      enemy.kind === "spider" && enemy.moving && !repelActive
        ? spiderPounceHeight(
            distance,
            elapsed,
            enemy.phase,
            archetype.attackRange,
            archetype.behavior,
            elite,
          )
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
    if (h.gather > 0) {
      const crouch = h.gather * h.gather * 0.18;
      enemy.position.y -= enemy.scaleY * crouch * 0.41;
      enemy.scaleY *= 1 - crouch;
      enemy.scaleX *= 1 + crouch * 0.6;
    }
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
    if (enemy.authoredPose) {
      // The leap is visual. Only the imp’s descent determines contact.
      h.pounce = pounce;
      enemy.position.y = enemy.baseY + flight;
      enemy.scaleX = enemy.baseScale.x;
      enemy.scaleY = enemy.baseScale.y;
      enemy.roll = 0;
    }

    // Small ground creatures clamber over the sill. Keep their feet
    // on the return, suppressing the pounce under the low stone.
    if (dungeon?.hiddenRoom && fitsBreach(enemy.kind)) {
      const hole = dungeon.hiddenRoom;
      const t = wallDepth(dungeon, hole, enemy.position.x, enemy.position.z, tileSize);
      const gap = Math.max(-t, t - BREACH_DEPTH, 0);
      if (
        gap < 0.77 &&
        Math.abs(wallSide(dungeon, hole, enemy.position.x, enemy.position.z, tileSize)) < 1.2
      ) {
        const lift = Math.min(1, (0.77 - gap) / 0.46);
        h.pounce *= 1 - lift;
        enemy.position.y += lift * (enemy.baseY + hole.sill - enemy.position.y);
      }
    }
    distance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
    const canStrike =
      !ctx.ignorePlayer &&
      (!pursuing || pursuitMove.canStrike) &&
      (!charger ||
        !h.locked ||
        (h.gather === 0 &&
          h.clock < (enemy.kind === "goblin" ? 1.72 : 2.48) &&
          (player.x - enemy.position.x) * h.x + (player.z - enemy.position.z) * h.z > 0)) &&
      !repelActive &&
      distance < archetype.attackRange &&
      enemy.phaseVisibility >= 0.82 &&
      enemyStrikesPlayerVertically(player.y, enemy, eyeHeight) &&
      (!dungeon || hasGridLineOfSight(dungeon, enemy.position, player, tileSize)) &&
      (!ctx.path || ctx.path.clearance.clear(enemy.position, player.x, player.z, 0));
    // The first half of the attack is a committed windup; the second is recovery.
    const strike =
      previousAttackPulse > ATTACK_STRIKE_PULSE && enemy.attackPulse <= ATTACK_STRIKE_PULSE;
    if (strike && canStrike) {
      damage += strikeDamage(archetype.damage);
      const push = knockbackAwayFrom(player.x, player.z, enemy.position.x, enemy.position.z);
      knockX += push.x;
      knockZ += push.z;
      knockHits += 1;
      if (distance < attackerDistance) {
        attacker = enemy;
        attackerDistance = distance;
      }
    } else if (
      strike &&
      !repelActive &&
      enemy.phaseVisibility >= 0.82 &&
      distance < archetype.attackRange + 0.88 &&
      (distance >= archetype.attackRange ||
        !enemyStrikesPlayerVertically(player.y, enemy, eyeHeight)) &&
      (!dungeon || hasGridLineOfSight(dungeon, enemy.position, player, tileSize)) &&
      (!ctx.path || ctx.path.clearance.clear(enemy.position, player.x, player.z, 0))
    ) {
      nearMiss = enemy;
    }
    if (previousAttackPulse === 0 && enemy.hitCooldown === 0 && canStrike) {
      // Compensate sustained damage without turning a heavy rush into a slow attack.
      const ratio = strikeDamage(archetype.damage) / archetype.damage;
      enemy.hitCooldown =
        archetype.attackCooldown * Math.min(archetype.damage >= 24 ? 1.12 : 1.5, ratio);
      enemy.attackPulse = 1;
      ctx.onTell?.(enemy);
      if (charger) h.resetCharge();
    }
  }

  return { damage, nearestThreat, knockX, knockZ, knockHits, attacker, nearMiss };
}
