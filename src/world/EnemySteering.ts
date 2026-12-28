import { canOccupy, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { EnemySimBody, EnemySimContext } from "./EnemySim";
import { enemyFootRadius } from "./EnemyArchetypes";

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

export function canWalk(
  enemy: EnemySimBody,
  x: number,
  z: number,
  dungeon: DungeonData,
  ctx: EnemySimContext,
): boolean {
  const radius = enemyFootRadius(enemy.kind);
  if (ctx.path) return ctx.path.clearance.clear(enemy.position, x, z, radius);
  tempPos.x = x;
  tempPos.z = z;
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
