import type { DungeonData } from "./types";
import type { HiddenRoom } from "./HiddenRoom";
import type { WorldPoint } from "./gridCollision";

type MapExtent = Pick<DungeonData, "width" | "height">;
export const BREACH_DEPTH = 0.78;
// Profiles are measured across the wall, relative to the sill. Keep
// a clear core around the normal jump apex even at the widest stance.
export function brokenEdge(seed: number, sill: number, office: boolean) {
  const points = office
    ? [
        [-0.77, 0],
        [0.76, 0],
        [0.91, 0.21],
        [0.82, 0.56],
        [1, 0.72],
        [1.06, 0.91],
        [0.76, 1.06],
        [0.81, 1.29],
        [0.48, 1.28],
        [0.42, 1.48],
        [0.26, 1.58],
        [0.21, 1.39],
        [-0.33, 1.37],
        [-0.46, 1.54],
        [-0.78, 1.23],
        [-0.76, 1.05],
        [-1, 1.02],
        [-0.86, 0.88],
        [-0.97, 0.55],
        [-0.84, 0.51],
      ]
    : [
        [-0.77, 0],
        [0.75, 0],
        [0.88, 0.13],
        [0.84, 0.34],
        [1.03, 0.53],
        [0.96, 0.77],
        [1, 0.83],
        [0.91, 0.86],
        [0.79, 1.23],
        [0.68, 1.28],
        [0.51, 1.46],
        [0.22, 1.39],
        [0.06, 1.54],
        [-0.21, 1.48],
        [-0.34, 1.36],
        [-0.46, 1.43],
        [-0.76, 1.24],
        [-0.8, 1.04],
        [-1.07, 0.92],
        [-0.96, 0.66],
        [-1, 0.45],
        [-0.84, 0.33],
      ];
  return points.map(([x, y], i) => ({
    x: x! + (i > 1 ? 0.034 * Math.sin(seed + i * 5) : 0),
    y: sill + y! + (i > 1 ? 0.035 * Math.cos(seed - i * 4) : 0),
  }));
}

export function wallDepth(d: MapExtent, h: HiddenRoom, x: number, z: number, tile: number) {
  return (
    x * h.dx +
    z * h.dy -
    tile *
      ((h.approach.x - (d.width - 1) / 2) * h.dx + (h.approach.y - (d.height - 1) / 2) * h.dy + 0.5)
  );
}
export function wallSide(d: MapExtent, h: HiddenRoom, x: number, z: number, tile: number) {
  return (
    z * h.dx -
    x * h.dy -
    tile * ((h.approach.y - (d.height - 1) / 2) * h.dx - (h.approach.x - (d.width - 1) / 2) * h.dy)
  );
}

export function inBreach(d: MapExtent, h: HiddenRoom, p: WorldPoint, tile: number, r: number) {
  const depth = wallDepth(d, h, p.x, p.z, tile);
  return (
    depth > -r &&
    depth < BREACH_DEPTH + r &&
    Math.abs(wallSide(d, h, p.x, p.z, tile)) < tile / 2 + r
  );
}

function open(h: HiddenRoom, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = h.edge.length - 1; i < h.edge.length; j = i++) {
    const a = h.edge[i]!,
      b = h.edge[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Faces and every return of the *same* extruded boundary used by the
// mesh. A segment uses limit 1 and an unnormalised direction.
export function breachHit(
  d: MapExtent,
  h: HiddenRoom,
  tile: number,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  limit: number,
  n?: { set: (x: number, y: number, z: number) => unknown },
) {
  const depth = wallDepth(d, h, x, z, tile),
    v = vx * h.dx + vz * h.dy;
  if (
    (depth < 0 && (v <= 0 || -depth > v * limit)) ||
    (depth > BREACH_DEPTH && (v >= 0 || depth - BREACH_DEPTH > -v * limit))
  )
    return Infinity;
  const u = wallSide(d, h, x, z, tile),
    w = vz * h.dx - vx * h.dy;
  const near = v > 0 ? 0 : BREACH_DEPTH;
  const entry = v ? (near - depth) / v : 0;
  const start = Math.max(0, entry);
  const end = Math.min(limit, v ? (BREACH_DEPTH - near - depth) / v : limit);
  if (start > end) return Infinity;
  const side = u + w * start,
    half = tile / 2;
  if (
    (side > half && (w >= 0 || u + w * end > half)) ||
    (side < -half && (w <= 0 || u + w * end < -half))
  )
    return Infinity;
  if (entry >= 0 && Math.abs(side) <= half && !open(h, side, y + vy * start)) {
    n?.set(-Math.sign(v) * h.dx, 0, -Math.sign(v) * h.dy);
    return start;
  }
  let hit = Infinity;
  for (let i = 0, j = h.edge.length - 1; i < h.edge.length; j = i++) {
    const a = h.edge[j]!,
      b = h.edge[i]!,
      ex = b.x - a.x,
      ey = b.y - a.y;
    const det = w * ey - vy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((a.x - u) * ey - (a.y - y) * ex) / det;
    if (t < start || t > end || t >= hit) continue;
    const s = ((a.x - u) * vy - (a.y - y) * w) / det;
    if (s < 0 || s > 1) continue;
    hit = t;
    if (n) {
      const inv = 1 / Math.hypot(ex, ey);
      n.set(h.dy * ey * inv, ex * inv, -h.dx * ey * inv);
    }
  }
  return hit;
}

// A stain on either face must stop at the nearest broken edge. On a
// return, bound it to the length and thickness of that particular facet.
export function breachPrintRadius(
  d: MapExtent,
  h: HiddenRoom,
  tile: number,
  x: number,
  y: number,
  z: number,
  n: { x: number; y: number; z: number },
  radius: number,
) {
  const t = wallDepth(d, h, x, z, tile);
  if (t < -0.001 || t > BREACH_DEPTH + 0.001) return radius;
  const u = wallSide(d, h, x, z, tile);
  if (Math.abs(u) > tile / 2 + 0.001) return radius;
  const flat = Math.abs(n.x * h.dx + n.z * h.dy) > 0.999;
  for (let i = 0, j = h.edge.length - 1; i < h.edge.length; j = i++) {
    const a = h.edge[j]!,
      b = h.edge[i]!;
    const ex = b.x - a.x,
      ey = b.y - a.y;
    const s = Math.min(1, Math.max(0, ((u - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey)));
    const gap = Math.hypot(u - a.x - ex * s, y - a.y - ey * s);
    if (flat) radius = Math.min(radius, gap * 0.29);
    else if (gap < 0.002)
      return Math.min(
        radius,
        0.29 * Math.min(t, BREACH_DEPTH - t, Math.hypot(ex, ey) * Math.min(s, 1 - s)),
      );
  }
  return radius;
}
