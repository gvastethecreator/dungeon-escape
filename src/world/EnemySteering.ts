import { clearFloorPath } from "./LightOcclusion";
import { inBreach, wallSide, wallDepth, BREACH_DEPTH } from "../dungeon/Breach";
import { canOccupy, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { EnemySimBody, EnemySimContext } from "./EnemySim";
import { enemyFootRadius, ENEMY_ARCHETYPES } from "./EnemyArchetypes";

function physical(actor: EnemySimBody, other: EnemySimBody): boolean {
  return actor !== other && !other.defeated && other.phaseVisibility >= 0.2 && other.scaleX > 0.001;
}

// Steer early enough to overtake a slower body, choosing the side on which
// we already have room. Head-on pairs both keep right.
function passingBias(
  actor: EnemySimBody,
  neighbours: readonly EnemySimBody[],
  ux: number,
  uz: number,
): number {
  const p = actor.position;
  const radius = enemyFootRadius(actor.kind);
  let bias = 0;
  for (const other of neighbours) {
    if (!physical(actor, other)) continue;
    const dx = other.position.x - p.x,
      dz = other.position.z - p.z;
    const ahead = dx * ux + dz * uz;
    const space = radius + enemyFootRadius(other.kind) + 0.26;
    if (ahead < 0 || ahead > space + 0.65) continue;
    const side = dz * ux - dx * uz;
    if (Math.abs(side) >= space) continue;
    const weight = Math.min(1, (space + 0.65 - ahead) * 1.5) * (1 - Math.abs(side) / space);
    bias += (side > 0 ? -1 : 1) * weight;
  }
  return Math.max(-1.3, Math.min(1.3, bias * 1.4));
}

function strideFits(
  actor: EnemySimBody,
  neighbours: readonly EnemySimBody[],
  sx: number,
  sz: number,
): boolean {
  const p = actor.position;
  const radius = enemyFootRadius(actor.kind);
  const lengthSq = sx * sx + sz * sz;
  for (const other of neighbours) {
    if (!physical(actor, other)) continue;
    const dx = other.position.x - p.x,
      dz = other.position.z - p.z;
    const dot = dx * sx + dz * sz;
    if (dot <= 0) continue; // Also lets initially touching bodies walk apart.
    const separation = radius + enemyFootRadius(other.kind);
    const t = Math.min(1, dot / lengthSq);
    if ((dx - sx * t) ** 2 + (dz - sz * t) ** 2 < separation * separation) return false;
  }
  return true;
}

// Try progressively wider turns on each side. All have positive forward
// progress, so two trapped actors cannot shunt each other backwards.
const slideCos = [1, 0.8660254, 0.5, 0.1736482];
const slideSin = [0, 0.5, 0.8660254, 0.9848078];

const tempPos = { x: 0, z: 0 };
const tempSolidColliders: WorldCollider[] = [];

export function fitsBreach(kind: EnemySimBody["kind"]) {
  const { height, width, lowProfile } = ENEMY_ARCHETYPES[kind];
  return lowProfile && height <= 1.1 && width <= 1.4;
}

// Aim for the centre of the gap before resuming flanks and leaps. The
// ordinary route field only knows the cell, not the narrow opening in it.
export function followThrough(
  d: DungeonData,
  enemy: EnemySimBody,
  player: EnemySimContext["player"],
  tile: number,
  target: { x: number; z: number },
) {
  const h = d.hiddenRoom;
  if (!h || !fitsBreach(enemy.kind)) return false;
  const p = enemy.position;
  const t = wallDepth(d, h, p.x, p.z, tile);
  if (t < -tile * 2 || t > tile * 2.5 || Math.abs(wallSide(d, h, p.x, p.z, tile)) > tile * 0.64)
    return false;
  const end = wallDepth(d, h, player.x, player.z, tile);
  if (
    end < -tile * 2 ||
    end > tile * 3 ||
    Math.abs(wallSide(d, h, player.x, player.z, tile)) > tile * 1.5
  )
    return false;
  const dir = end > t ? 1 : -1;
  if (dir > 0 ? t > BREACH_DEPTH + 0.4 || end < 0.1 : t < -0.4 || end > BREACH_DEPTH - 0.1)
    return false;
  if (!clearFloorPath(d, p, player, tile)) return false;
  const side = wallSide(d, h, p.x, p.z, tile);
  // Approach the opening on axis, even if the player turns into a corner.
  const advance =
    dir > 0
      ? Math.min(end, Math.abs(side) > 0.47 ? -0.42 : BREACH_DEPTH + 0.6)
      : Math.max(end, Math.abs(side) > 0.47 ? BREACH_DEPTH + 0.42 : -0.6);
  target.x = p.x + (advance - t) * h.dx + side * h.dy;
  target.z = p.z + (advance - t) * h.dy - side * h.dx;
  return true;
}

export function canWalk(
  enemy: EnemySimBody,
  x: number,
  z: number,
  dungeon: DungeonData,
  ctx: EnemySimContext,
): boolean {
  const radius = enemyFootRadius(enemy.kind);
  tempPos.x = x;
  tempPos.z = z;
  const h = dungeon.hiddenRoom;
  if (h) {
    const small = fitsBreach(enemy.kind);
    if (
      inBreach(dungeon, h, tempPos, ctx.tileSize, small ? radius : 0.57) &&
      (!small || Math.abs(wallSide(dungeon, h, x, z, ctx.tileSize)) + radius > 0.7)
    )
      return false;
  }
  if (ctx.path) return ctx.path.clearance.clear(enemy.position, x, z, radius);
  const nearbyColliders = ctx.solidColliderIndex
    ? ctx.solidColliderIndex.queryAroundInto(tempPos, radius, tempSolidColliders)
    : ctx.solidColliders;
  return canOccupy(dungeon, tempPos, ctx.tileSize, radius, undefined, nearbyColliders);
}

export function walkEnemy(
  enemy: EnemySimBody,
  h: NonNullable<EnemySimBody["hunt"]>,
  ux: number,
  uz: number,
  step: number,
  peers: readonly EnemySimBody[] | undefined,
  dungeon: DungeonData,
  ctx: EnemySimContext,
): number {
  const pos = enemy.position;
  const bias = peers && !h.locked && !h.flank ? passingBias(enemy, peers, ux, uz) : 0;
  const stride = step / Math.sqrt(1 + bias * bias);
  const dx = (ux - uz * bias) * stride,
    dz = (uz + ux * bias) * stride;
  const sideSign = bias < 0 ? -1 : 1;
  const tries = h.locked ? 1 : 7;
  for (let i = 0; i < tries; i++) {
    const turn = (i + 1) >> 1;
    const cos = slideCos[turn]!,
      sin = slideSin[turn]! * sideSign * (i % 2 ? 1 : -1);
    const sx = dx * cos - dz * sin,
      sz = dz * cos + dx * sin;
    if (peers && !strideFits(enemy, peers, sx, sz)) continue;
    const x = pos.x + sx,
      z = pos.z + sz;
    const free = canWalk(enemy, x, z, dungeon, ctx);
    if (!free) {
      if (!h.flank && !h.routing) h.routeIn = 0;
      continue;
    }
    pos.x = x;
    pos.z = z;
    return step;
  }
  return 0;
}
