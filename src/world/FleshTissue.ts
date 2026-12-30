import * as THREE from "three";
import { BREACH_DEPTH } from "../dungeon/Breach";
import { FLOOR } from "../dungeon/generateDungeon";
import type { HiddenRoom } from "../dungeon/HiddenRoom";
import type { DungeonData } from "../dungeon/types";

/** Something fixed to the shell. The tissue rises to it, grips it and stays still there. */
export interface FleshMount {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Tissue height over the wall plane at the centre. */
  lift?: number;
  /** Oriented box around the centre, for frames and plates. */
  box?: { x: number; y: number; z: number; yaw: number };
  /** Scorched and dry, above a flame. */
  burn?: boolean;
}

// Ribbons of about 15 cm. The floor uses half and meets the walls vertex to vertex.
const N = 16;
const ROWS = 30;
const CHUNK = 8;
/** Metres covered by a full signed byte of contraction and of breath. */
export const PULSE_REACH = 0.24;
export const BREATH_REACH = 0.07;
/** Shared with the player radius of 0.32 m: the peak of a beat stays short of the eye. */
export const TISSUE_REACH = 0.13;

const TABLE = 32;
const MASK = TABLE - 1;
// The 27 neighbours of a cell from the centre outwards, two bits an axis.
const order = Array.from({ length: 64 }, (_, i) => i)
  .filter((i) => (i & 3) < 3 && ((i >> 2) & 3) < 3 && i >> 4 < 3)
  .sort((a, b) => {
    const far = (i: number) => ((i & 3) - 1) ** 2 + (((i >> 2) & 3) - 1) ** 2 + ((i >> 4) - 1) ** 2;
    return far(a) - far(b);
  });

function smooth(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Lobes, creases, tension and motion as one continuous field in world metres. */
export class FleshField {
  private readonly table = new Float32Array(TABLE ** 3);
  private readonly pins = new Map<number, FleshMount[]>();
  private readonly dx: number;
  private readonly dz: number;
  private readonly others = new Int32Array(27);
  private readonly reach = new Float32Array(27);
  // Outputs of the last sample. A million vertices share this storage.
  lift = 0;
  crease = 0;
  tension = 0;
  tint = 0;
  burn = 0;
  held = 0;
  lag = 0;
  squeeze = 0;
  readonly pull = new THREE.Vector3();

  constructor(
    seed: number,
    private readonly tile: number,
    mounts: readonly FleshMount[],
  ) {
    let s = seed >>> 0 || 1;
    const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < this.table.length; i++) this.table[i] = next();
    this.dx = next() * 19;
    this.dz = next() * 19;
    for (const m of mounts) {
      const reach = m.radius + 0.75 + (m.box ? Math.hypot(m.box.x, m.box.z) : 0);
      for (let i = this.cell(m.x - reach); i <= this.cell(m.x + reach); i++)
        for (let j = this.cell(m.z - reach); j <= this.cell(m.z + reach); j++) {
          const key = i * 4096 + j;
          const list = this.pins.get(key);
          if (list) list.push(m);
          else this.pins.set(key, [m]);
        }
    }
  }

  private cell(v: number) {
    return Math.floor(v / this.tile) + 2048;
  }

  private noise(x: number, y: number, z: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const t = this.table;
    const i0 = i & MASK,
      i1 = (i + 1) & MASK;
    const a = ((j & MASK) << 5) | ((k & MASK) << 10),
      b = (((j + 1) & MASK) << 5) | ((k & MASK) << 10),
      c = ((j & MASK) << 5) | (((k + 1) & MASK) << 10),
      d = (((j + 1) & MASK) << 5) | (((k + 1) & MASK) << 10);
    const mix = (o: number) => t[o | i0]! + (t[o | i1]! - t[o | i0]!) * u;
    const near = mix(a) + (mix(b) - mix(a)) * v,
      far = mix(c) + (mix(d) - mix(c)) * v;
    return near + (far - near) * w;
  }

  /** `up` is the vertical part of the wall direction: 1 floor, 0 wall, -1 ceiling. */
  sample(x: number, y: number, z: number, up: number) {
    const wx = x + this.dx,
      wz = z + this.dz;
    // Bundles lean and turn over a few metres. Their long axis follows the
    // height, so the same lobe climbs a wall and closes over the ceiling.
    const drift = this.noise(wx * 0.21, 3.1, wz * 0.21) - 0.5;
    const sway = this.noise(wx * 0.23, 17.4, wz * 0.23) - 0.5;
    const bend = this.noise(wx * 0.62, y * 0.5, wz * 0.62) - 0.5;
    const curl = this.noise(wx * 0.57 + 9.3, y * 0.61 + 4, wz * 0.57) - 0.5;
    const qx = (wx + 1.5 * drift * y + 1.05 * bend) / 0.94,
      qy = (y + 0.9 * curl + 2.4 * sway) / 1.72,
      qz = (wz + 1.5 * sway * y + 1.05 * curl) / 0.94;
    const cx = Math.floor(qx),
      cy = Math.floor(qy),
      cz = Math.floor(qz);
    let f1 = 9,
      f2 = 9,
      id = 0,
      near = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    const t = this.table;
    // Start at the enclosing cell. Most neighbours are then out of reach.
    for (let c = 0; c < 27; c++) {
      const step = order[c]!;
      const i = cx + (step & 3) - 1,
        j = cy + ((step >> 2) & 3) - 1,
        k = cz + (step >> 4) - 1;
      const ox = i < cx ? qx - cx : i > cx ? cx + 1 - qx : 0,
        oy = j < cy ? qy - cy : j > cy ? cy + 1 - qy : 0,
        oz = k < cz ? qz - cz : k > cz ? cz + 1 - qz : 0;
      if (Math.sqrt(ox * ox + oy * oy + oz * oz) > Math.sqrt(f1) + 0.52) continue;
      const o = (i & MASK) | ((j & MASK) << 5) | ((k & MASK) << 10);
      const ax = i + 0.1 + 0.8 * t[o]! - qx,
        ay = j + 0.1 + 0.8 * t[(o + 7321) & 32767]! - qy,
        az = k + 0.1 + 0.8 * t[(o + 19531) & 32767]! - qz;
      const d = ax * ax + ay * ay + az * az;
      if (d < 5) {
        this.others[near] = o;
        this.reach[near++] = d;
      }
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = o;
        nx = ax;
        ny = ay;
        nz = az;
      } else if (d < f2) f2 = d;
    }
    const size = t[(id + 4099) & 32767]!;
    // Some neighbours grow together, others part deeply. The nearest border wins
    // after its bond is added, so depth stays continuous where three lobes meet.
    const nearest = Math.sqrt(f1);
    let crease = 1;
    for (let n = 0; n < near; n++) {
      const o = this.others[n]!;
      if (o === id) continue;
      const border = (Math.sqrt(this.reach[n]!) - nearest) / 0.52;
      if (border < crease)
        crease = Math.min(crease, border + 0.55 * smooth(0.45, 0.9, t[(id ^ o) & 32767]!));
    }
    const dome = 1 - (1 - crease) ** 2.1;
    const tension = smooth(
      0.3,
      0.72,
      0.55 * this.noise(wx * 0.33, y * 0.3, wz * 0.33) + 0.45 * size,
    );
    // Slack zones gather in secondary folds. Taut ones stay stretched.
    const fold = Math.abs(this.noise(wx * 2.3 + 3 * bend, y * 1.15, wz * 2.3 + 3 * curl) * 2 - 1);
    const swell = this.noise(wx * 0.4 + 5, y * 0.35 + 8, wz * 0.4) - 0.5;
    const bulk = 0.52 + 0.48 * size;
    let lift = -0.34 + 0.5 * dome * bulk + 0.16 * swell - 0.085 * (1 - tension) * (1 - fold) * dome;
    lift = Math.min(lift, TISSUE_REACH - 0.02 * (1 - dome));
    let move = 0.6 + 0.4 * (1 - tension);
    // Feet, plates and decals rest on the original plane. Only creases dip below it.
    const ground = smooth(0.35, 0.86, up);
    lift += (-0.105 * (1 - dome) - 0.02 * (1 - fold) - lift) * ground;
    move *= 1 - 0.88 * ground;
    if (up < -0.5) lift -= 0.05;

    let held = 0,
      burn = 0;
    for (const m of this.pins.get(this.cell(x) * 4096 + this.cell(z)) ?? []) {
      let d;
      const px = x - m.x,
        py = y - m.y,
        pz = z - m.z;
      if (m.box) {
        const c = Math.cos(m.box.yaw),
          s = Math.sin(m.box.yaw);
        d = Math.hypot(
          Math.max(0, Math.abs(px * c - pz * s) - m.box.x),
          Math.max(0, Math.abs(py) - m.box.y),
          Math.max(0, Math.abs(px * s + pz * c) - m.box.z),
        );
      } else d = Math.hypot(px, py, pz);
      if (m.burn && py > -0.1)
        burn = Math.max(burn, 1 - smooth(0.12, 0.42 + 0.16 * py, Math.hypot(px, pz) + 0.24 * fold));
      const grip = 1 - smooth(m.radius, m.radius + 0.42, d);
      if (grip <= 0) continue;
      // A taut lip bulges around the edge of whatever it holds.
      const lip = 0.24 * grip * (1 - grip);
      const target = (m.lift ?? 0) + (ground > 0.5 ? 0 : lip);
      lift += (Math.min(target, TISSUE_REACH) - lift) * Math.min(1, grip * 1.35);
      held = Math.max(held, grip);
    }
    this.lift = lift;
    this.crease = crease + (1 - crease) * held * 0.6;
    this.tension = tension;
    this.tint = t[(id + 911) & 32767]!;
    this.burn = burn;
    this.held = held;
    this.lag = 0.12 * (t[(id + 27011) & 32767]! - 0.5);
    move *= 1 - smooth(0.25, 0.85, held);
    // A shortening muscle thickens at the belly and pulls its border inward.
    this.squeeze = move * (0.15 * dome * bulk - 0.1 * (1 - dome));
    // The camera can stand 0.32 m from the wall plane, so the swell stops short of it.
    this.squeeze = Math.min(this.squeeze, Math.max(0, 0.17 - lift));
    if (ground > 0) this.squeeze = Math.min(this.squeeze, -lift * ground + 0.09 * (1 - ground));
    const draw = 0.21 * move * dome * (1 - ground);
    this.pull.set(nx * 0.94 * draw, ny * 1.72 * draw * 0.6, nz * 0.94 * draw);
  }
}

/** Smooth the open volume of the grid. Its half level rounds every edge and
 * corner of the shell, and its gradient turns gradually from wall to ceiling. */
function openVolume(
  d: DungeonData,
  tile: number,
  height: number,
  floor: (i: number, j: number) => boolean,
) {
  const round = 0.4,
    foot = 0.34,
    vault = 0.95;
  const ramp = (v: number, r: number) => {
    const t = Math.min(1, Math.max(0, 0.5 + v / (2 * r)));
    return t * t * (3 - 2 * t);
  };
  const slope = (v: number, r: number) => {
    const t = Math.min(1, Math.max(0, 0.5 + v / (2 * r)));
    return (3 * t * (1 - t)) / r;
  };
  const open = (i: number, j: number) => (floor(i, j) ? 1 : 0);
  const out = { value: 0, x: 0, y: 0, z: 0 };
  return (x: number, y: number, z: number) => {
    const u = x / tile + d.width / 2,
      v = z / tile + d.height / 2;
    const i = Math.round(u),
      j = Math.round(v);
    const a = (u - i) * tile,
      b = (v - j) * tile;
    const s = ramp(a, round),
      t = ramp(b, round);
    const p = open(i - 1, j - 1),
      q = open(i, j - 1),
      r = open(i - 1, j),
      w = open(i, j);
    const plan = (p + (q - p) * s) * (1 - t) + (r + (w - r) * s) * t;
    const low = ramp(y, foot),
      high = ramp(height - y, vault);
    out.value = plan * low * high;
    out.x = ((q - p) * (1 - t) + (w - r) * t) * slope(a, round) * low * high;
    out.z = (r + (w - r) * s - p - (q - p) * s) * slope(b, round) * low * high;
    out.y = plan * (slope(y, foot) * high - low * slope(height - y, vault));
    return out;
  };
}

/** Centre of the broken wall on the corridor side, or `depth` metres into it. */
function mouth(d: DungeonData, { approach, dx, dy }: HiddenRoom, tile: number, depth = 0) {
  return {
    x: (approach.x + 0.5 - d.width / 2 + dx / 2) * tile + dx * depth,
    z: (approach.y + 0.5 - d.height / 2 + dy / 2) * tile + dy * depth,
  };
}

/** The broken outline healed into soft lobes, outside the clear way through:
 * 0.71 m to each side and 1.23 m over the sill. */
function healed({ edge, sill }: HiddenRoom) {
  let ring: { x: number; y: number }[] = [];
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length]!;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.06);
    for (let n = 0; n < steps; n++)
      ring.push({ x: a.x + ((b.x - a.x) * n) / steps, y: a.y + ((b.y - a.y) * n) / steps });
  });
  for (let pass = 0; pass < 12; pass++)
    ring = ring.map((p, i) => {
      const a = ring.at(i - 1)!,
        b = ring[(i + 1) % ring.length]!;
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  for (const p of ring) {
    const side = 0.75 - Math.abs(p.x),
      top = sill + 1.27 - p.y;
    if (side <= 0 || top <= 0 || p.y <= sill) continue;
    if (p.y - sill < Math.min(side, top)) p.y = sill;
    else if (side < top) p.x += Math.sign(p.x) * side;
    else p.y += top;
  }
  return ring;
}

/** Pull tissue inside the broken outline back to its rim. True where the hole is. */
function breach(d: DungeonData, h: HiddenRoom, tile: number, inner: boolean) {
  const { dx, dy } = h;
  const edge = healed(h);
  const { x: cx, z: cz } = mouth(d, h, tile, inner ? BREACH_DEPTH : 0);
  const curl = inner ? -0.07 : 0.07;
  return (points: Float32Array, o: number) => {
    const px = points[o]! - cx,
      y = points[o + 1]!,
      pz = points[o + 2]! - cz;
    const x = pz * dx - px * dy;
    if (Math.abs(x) > 1.3 || Math.abs(px * dx + pz * dy) > 0.5) return false;
    let inside = false,
      best = Infinity,
      bx = 0,
      by = 0;
    for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
      const a = edge[i]!,
        b = edge[j]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
        inside = !inside;
      const ex = b.x - a.x,
        ey = b.y - a.y;
      const t = Math.min(
        1,
        Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)),
      );
      const qx = a.x + ex * t,
        qy = a.y + ey * t;
      const far = (qx - x) ** 2 + (qy - y) ** 2;
      if (far < best) {
        best = far;
        bx = qx;
        by = qy;
      }
    }
    if (!inside) return false;
    // The rim curls a little way into the opening.
    points[o] = cx + dx * curl - bx * dy;
    points[o + 1] = by;
    points[o + 2] = cz + dy * curl + bx * dx;
    return true;
  };
}

/** Grow the whole level as one skin. Adjoining panels share their vertices, so
 * there is no seam to line up at a tile, a corner, the ceiling or the floor.
 * `den` grows the secret room instead, behind the thickness of its broken wall. */
export function* growTissue(
  d: DungeonData,
  tile: number,
  height: number,
  mounts: readonly FleshMount[],
  material: THREE.Material,
  den = false,
): Generator<void, THREE.Group> {
  const field = new FleshField(d.seedHash, tile, mounts);
  const hole = d.hiddenRoom;
  const secret = new Set(hole?.cells.map((c) => c.y * d.width + c.x));
  const open = (i: number, j: number) =>
    d.grid[j]?.[i] === FLOOR && secret.has(j * d.width + i) === den;
  const volume = openVolume(d, tile, height, open);
  const tear = hole && breach(d, hole, tile, den);
  const front = hole && mouth(d, hole, tile);
  const torn = new Set<number>();
  const W = d.width * N + 1,
    H = d.height * N + 1;
  // Lattice addresses. Walls store one column per plan point.
  const ground = new Int32Array(W * H).fill(-1),
    roof = new Int32Array(W * H).fill(-1),
    column = new Int32Array(W * H).fill(-1);
  const plan: number[] = [],
    level: number[] = [];
  const at = (table: Int32Array, i: number, j: number, row: number) => {
    const k = j * W + i;
    let v = table[k]!;
    if (v < 0) {
      v = table[k] = plan.length;
      plan.push(k);
      level.push(row);
    }
    return v;
  };
  const wall = (i: number, j: number, row: number) => {
    if (row === 0) return at(ground, i, j, 0);
    if (row === ROWS) return at(roof, i, j, ROWS);
    const k = j * W + i;
    let v = column[k]!;
    if (v < 0) {
      v = column[k] = plan.length;
      for (let n = 1; n < ROWS; n++) {
        plan.push(k);
        level.push(n);
      }
    }
    return v + row - 1;
  };
  const chunks = new Map<number, { x: number; y: number; faces: number[] }>();
  for (let y = 0; y < d.height; y++) {
    if (y % 2) yield;
    for (let x = 0; x < d.width; x++) {
      if (!open(x, y)) continue;
      const key = Math.floor(y / CHUNK) * 1024 + Math.floor(x / CHUNK);
      let chunk = chunks.get(key);
      if (!chunk) chunks.set(key, (chunk = { x, y, faces: [] }));
      const f = chunk.faces;
      const i0 = x * N,
        j0 = y * N;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const a = at(roof, i0 + i, j0 + j, ROWS),
            b = at(roof, i0 + i + 1, j0 + j, ROWS),
            c = at(roof, i0 + i, j0 + j + 1, ROWS),
            e = at(roof, i0 + i + 1, j0 + j + 1, ROWS);
          if ((i + j) & 1) f.push(a, b, c, b, e, c);
          else f.push(a, b, e, a, e, c);
        }
      const west = !open(x - 1, y),
        east = !open(x + 1, y),
        north = !open(x, y - 1),
        south = !open(x, y + 1);
      for (let j = 0; j < N; j += 2)
        for (let i = 0; i < N; i += 2) {
          // Walk the border of the square and keep the middle points only
          // where a wall meets it. Fan from the corner facing both walls.
          const g = (u: number, v: number) => at(ground, i0 + i + u, j0 + j + v, 0);
          const ring = [g(0, 0)];
          if (north && j === 0) ring.push(g(1, 0));
          ring.push(g(2, 0));
          if (east && i === N - 2) ring.push(g(2, 1));
          ring.push(g(2, 2));
          if (south && j === N - 2) ring.push(g(1, 2));
          ring.push(g(0, 2));
          if (west && i === 0) ring.push(g(0, 1));
          const hub = ring.indexOf(g(west && i === 0 ? 2 : 0, north && j === 0 ? 2 : 0));
          for (let n = 1; n < ring.length - 1; n++)
            f.push(ring[hub]!, ring[(hub + n + 1) % ring.length]!, ring[(hub + n) % ring.length]!);
        }
      const panel = (px: number, py: number, dx: number, dy: number) => {
        for (let n = 0; n < N; n++)
          for (let r = 0; r < ROWS; r++) {
            const a = wall(px + dx * n, py + dy * n, r),
              b = wall(px + dx * (n + 1), py + dy * (n + 1), r),
              c = wall(px + dx * n, py + dy * n, r + 1),
              e = wall(px + dx * (n + 1), py + dy * (n + 1), r + 1);
            if ((n + r) & 1) f.push(a, b, c, b, e, c);
            else f.push(a, b, e, a, e, c);
          }
      };
      if (north) panel(i0, j0, 1, 0);
      if (south) panel(i0 + N, j0 + N, -1, 0);
      if (west) panel(i0, j0 + N, 0, -1);
      if (east) panel(i0 + N, j0, 0, 1);
    }
  }
  yield;

  const count = plan.length;
  const rest = new Float32Array(count * 3),
    taut = new Float32Array(count * 3),
    traits = new Uint8Array(count * 4),
    extra = new Int8Array(count * 2);
  for (let v = 0; v < count; v++) {
    if (v % 8000 === 7999) yield;
    const k = plan[v]!;
    let x = ((k % W) / N - d.width / 2) * tile,
      y = (level[v]! / ROWS) * height,
      z = (Math.floor(k / W) / N - d.height / 2) * tile;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let n = 0; n < 3; n++) {
      const g = volume(x, y, z);
      const size = Math.sqrt(g.x * g.x + g.y * g.y + g.z * g.z);
      if (size < 0.02) break;
      nx = g.x / size;
      ny = g.y / size;
      nz = g.z / size;
      const shift = Math.max(-0.3, Math.min(0.3, (0.5 - g.value) / size));
      if (Math.abs(shift) < 0.002) break;
      x += nx * shift;
      y += ny * shift;
      z += nz * shift;
    }
    field.sample(x, y, z, ny);
    const { lift, pull, squeeze } = field;
    const o = v * 3;
    rest[o] = x + nx * lift;
    rest[o + 1] = y + ny * lift;
    rest[o + 2] = z + nz * lift;
    // Slide along the surface only. The remainder is the change of thickness.
    const along = pull.x * nx + pull.y * ny + pull.z * nz;
    taut[o] = rest[o]! + pull.x + nx * (squeeze - along);
    taut[o + 1] = rest[o + 1]! + pull.y + ny * (squeeze - along);
    taut[o + 2] = rest[o + 2]! + pull.z + nz * (squeeze - along);
    if (den) {
      // The broken wall fills the start of the first cell. Slide that skin past it.
      const { dx, dy } = hole!;
      const depth = (x - front!.x) * dx + (z - front!.z) * dy;
      const slide = BREACH_DEPTH * (1 - smooth(0, tile, depth));
      for (const points of [rest, taut]) {
        points[o] = points[o]! + dx * slide;
        points[o + 2] = points[o + 2]! + dy * slide;
      }
    }
    if (tear?.(rest, o)) {
      torn.add(v);
      taut.set(rest.subarray(o, o + 3), o);
    }
    traits[v * 4] = 255 * field.crease;
    traits[v * 4 + 1] = 255 * field.tension;
    traits[v * 4 + 2] = 255 * field.tint;
    traits[v * 4 + 3] = 255 * field.burn;
    extra[v * 2] = (127 * field.lag) / 0.12;
    extra[v * 2 + 1] =
      127 * (1 - smooth(0.2, 0.8, field.held)) * (1 - smooth(0.2, 0.7, ny)) * (ny < -0.5 ? 1 : 0.7);
  }
  yield;

  if (torn.size)
    for (const chunk of chunks.values()) {
      const kept: number[] = [];
      for (let i = 0; i < chunk.faces.length; i += 3) {
        const face = chunk.faces.slice(i, i + 3);
        if (!face.every((v) => torn.has(v))) kept.push(...face);
      }
      chunk.faces = kept;
    }
  const lists = [...chunks.values()].map(({ faces }) => faces);
  const normals = yield* facing(rest, lists);
  const tautNormals = yield* facing(taut, lists);

  const group = new THREE.Group();
  group.name = "Living tissue";
  const local = new Int32Array(count).fill(-1);
  const pose = { rest, taut, normals, tautNormals, traits, extra };
  for (const [key, { faces }] of chunks) {
    const mesh = skin(faces, pose, local, material);
    mesh.name = `Living masonry chunk ${key >> 10}:${key & 1023}`;
    group.add(mesh);
    yield;
  }
  return group;
}

interface Pose {
  rest: Float32Array;
  taut: Float32Array;
  normals: Float32Array;
  tautNormals: Float32Array;
  traits: Uint8Array;
  extra: Int8Array;
}

/** Vertex normals of every listed face, summed so shared edges stay smooth. */
function* facing(points: Float32Array, lists: readonly number[][]): Generator<void, Float32Array> {
  const normals = new Float32Array(points.length);
  for (const faces of lists) {
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i]! * 3,
        b = faces[i + 1]! * 3,
        c = faces[i + 2]! * 3;
      const ux = points[b]! - points[a]!,
        uy = points[b + 1]! - points[a + 1]!,
        uz = points[b + 2]! - points[a + 2]!;
      const vx = points[c]! - points[a]!,
        vy = points[c + 1]! - points[a + 1]!,
        vz = points[c + 2]! - points[a + 2]!;
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const o of [a, b, c]) {
        normals[o] = normals[o]! + x;
        normals[o + 1] = normals[o + 1]! + y;
        normals[o + 2] = normals[o + 2]! + z;
      }
    }
    yield;
  }
  return normals;
}

/** Pack the vertices these faces use into one compact mesh. */
function skin(faces: number[], pose: Pose, local: Int32Array, material: THREE.Material) {
  const { rest, taut, normals, tautNormals, traits, extra } = pose;
  const used: number[] = [];
  const index = new Uint32Array(faces.length);
  for (let i = 0; i < faces.length; i++) {
    const v = faces[i]!;
    if (local[v]! < 0) {
      local[v] = used.length;
      used.push(v);
    }
    index[i] = local[v]!;
  }
  const position = new Float32Array(used.length * 3);
  const normal = new Int8Array(used.length * 4),
    pulse = new Int8Array(used.length * 4),
    strained = new Int8Array(used.length * 4),
    trait = new Uint8Array(used.length * 4);
  const pack = (target: Int8Array, o: number, source: Float32Array, i: number) => {
    const x = source[i]!,
      y = source[i + 1]!,
      z = source[i + 2]!;
    const size = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
    for (let n = 0; n < 3; n++) target[o + n] = Math.round(source[i + n]! * size);
  };
  used.forEach((v, i) => {
    local[v] = -1;
    for (let n = 0; n < 3; n++) {
      position[i * 3 + n] = rest[v * 3 + n]!;
      const move = (taut[v * 3 + n]! - rest[v * 3 + n]!) / PULSE_REACH;
      pulse[i * 4 + n] = Math.round(127 * Math.max(-1, Math.min(1, move)));
    }
    pack(normal, i * 4, normals, v * 3);
    pack(strained, i * 4, tautNormals, v * 3);
    pulse[i * 4 + 3] = extra[v * 2]!;
    strained[i * 4 + 3] = extra[v * 2 + 1]!;
    for (let n = 0; n < 4; n++) trait[i * 4 + n] = traits[v * 4 + n]!;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 4, true));
  g.setAttribute("aPulse", new THREE.BufferAttribute(pulse, 4, true));
  g.setAttribute("aTaut", new THREE.BufferAttribute(strained, 4, true));
  g.setAttribute("aFlesh", new THREE.BufferAttribute(trait, 4, true));
  g.setIndex(new THREE.BufferAttribute(used.length > 65535 ? index : Uint16Array.from(index), 1));
  g.computeBoundingBox();
  g.boundingBox!.expandByScalar(PULSE_REACH);
  g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  mesh.userData.roomBounds = [g.boundingBox!];
  return mesh;
}

/** Muscle through the thickness of the broken wall, from one face to the other. */
export function* growThroat(
  d: DungeonData,
  tile: number,
  material: THREE.Material,
): Generator<void, THREE.Mesh> {
  const h = d.hiddenRoom!;
  const { dx, dy, sill } = h;
  const at = mouth(d, h, tile);
  const field = new FleshField(d.seedHash, tile, []);
  // The skin curls 0.07 m into the hole. Start right behind that lip, and flare
  // the first and last rows out behind it to close the join.
  const DEEP = 16,
    stride = DEEP + 1;
  const round = healed(h);
  const count = round.length * stride;
  const rest = new Float32Array(count * 3),
    taut = new Float32Array(count * 3),
    traits = new Uint8Array(count * 4),
    extra = new Int8Array(count * 2),
    faces: number[] = [];
  round.forEach((p, u) => {
    // Swell towards the axis of the hole. The sill only thickens a little.
    const reach = Math.hypot(p.x, p.y - sill - 0.67);
    const ix = -p.x / reach,
      iy = (sill + 0.67 - p.y) / reach;
    const base = p.y < sill + 0.08;
    // Stop where the swell would enter the clear way, whichever side it leaves by.
    const room = base
      ? 0.026
      : Math.max(
          0.004,
          (Math.abs(p.x) - 0.72) / Math.max(1e-3, Math.abs(ix)),
          (p.y - sill - 1.24) / Math.max(1e-3, -iy),
        );
    for (let v = 0; v <= DEEP; v++) {
      const flare = v === 0 || v === DEEP;
      const q = Math.min(1, Math.max(0, (v - 1) / (DEEP - 2))),
        rim = flare ? 0.13 : 0.076,
        depth = rim + (BREACH_DEPTH - 2 * rim) * q;
      const wx = at.x + dx * depth - p.x * dy,
        wz = at.z + dy * depth + p.x * dx;
      field.sample(wx, p.y, wz, 0);
      const belly = Math.sqrt(Math.sin(Math.PI * q)) * (base ? 0.3 : 1);
      const swell = flare ? -0.1 : 0.012 + 0.085 * belly * smooth(-0.34, 0.1, field.lift);
      const beat = 0.3 * field.squeeze * belly;
      const o = u * stride + v;
      for (const [points, out] of [
        [rest, Math.min(room, swell)],
        [taut, Math.min(room, 0.11, swell + beat)],
      ] as const) {
        points[o * 3] = wx - ix * out * dy;
        points[o * 3 + 1] = p.y + iy * out;
        points[o * 3 + 2] = wz + ix * out * dx;
      }
      traits[o * 4] = 255 * field.crease;
      traits[o * 4 + 1] = 255 * field.tension;
      traits[o * 4 + 2] = 255 * field.tint;
      extra[o * 2] = (127 * field.lag) / 0.12;
      if (v < DEEP) {
        const e = ((u + 1) % round.length) * stride + v;
        faces.push(o, e, o + 1, e, e + 1, o + 1);
      }
    }
  });
  const pose = {
    rest,
    taut,
    traits,
    extra,
    normals: yield* facing(rest, [faces]),
    tautNormals: yield* facing(taut, [faces]),
  };
  const mesh = skin(faces, pose, new Int32Array(count).fill(-1), material);
  mesh.name = "Living throat";
  return mesh;
}

/** A ring of muscle over the masonry of each passage, on both faces. */
export function* growDoorways(
  d: DungeonData,
  tile: number,
  height: number,
  doors: readonly { x: number; z: number; yaw: number }[],
  material: THREE.Material,
): Generator<void, THREE.Mesh[]> {
  // Same seed, no pins: the lobes line up with the walls beside the door.
  const field = new FleshField(d.seedHash, tile, []);
  const ROUND = 72,
    ACROSS = 14,
    stride = ACROSS + 1;
  const half = 1.064,
    spring = 1.73,
    rise = 0.62,
    side = 1.78;
  const count = (ROUND + 1) * stride * 2;
  const meshes: THREE.Mesh[] = [];
  const local = new Int32Array(count).fill(-1);
  for (const door of doors) {
    const c = Math.cos(door.yaw),
      s = Math.sin(door.yaw);
    const rest = new Float32Array(count * 3),
      taut = new Float32Array(count * 3),
      traits = new Uint8Array(count * 4),
      extra = new Int8Array(count * 2),
      faces: number[] = [];
    for (let f = 0; f < 2; f++)
      for (let u = 0; u <= ROUND; u++) {
        // Up one jamb, over the arch and down the other.
        const t = u / ROUND;
        const leg = 0.27;
        let ix, iy, ox, oy, rx, ry;
        if (t < leg || t > 1 - leg) {
          const way = t < 0.5 ? 1 : -1,
            q = Math.min(t, 1 - t) / leg;
          rx = way;
          ry = 0;
          ix = way * half;
          iy = q * spring;
          ox = way * side;
          oy = q * spring;
        } else {
          const angle = (Math.PI * (t - leg)) / (1 - 2 * leg);
          rx = Math.cos(angle);
          ry = Math.sin(angle);
          ix = rx * half;
          iy = spring + ry * rise;
          const reach = Math.min(
            side / Math.max(1e-4, Math.abs(rx)),
            (height - spring) / Math.max(1e-4, ry),
          );
          ox = rx * reach;
          oy = spring + ry * reach;
        }
        for (let a = 0; a <= ACROSS; a++) {
          const v = (f * (ROUND + 1) + u) * stride + a;
          const q = a / ACROSS;
          const lx = ix + rx * 0.035 + (ox - ix - rx * 0.035) * q,
            ly = iy + ry * 0.035 + (oy - iy - ry * 0.035) * q;
          const front = f ? -1 : 1;
          const inner = Math.hypot(lx - ix, ly - iy),
            outer = side - Math.abs(lx);
          const wx = door.x + lx * c,
            wz = door.z - lx * s;
          field.sample(wx + s * front * 0.2, ly, wz + c * front * 0.2, 0);
          // The lips fold over the dressed stone, swell, and sink into the wall.
          const lip = smooth(0, 0.14, inner);
          const seat = 0.1 + 0.27 * lip - 0.2 * smooth(0.24, 0.02, outer) * smooth(0.1, 0.3, inner);
          const z = front * (seat + (field.lift + 0.1) * 0.42 * lip);
          const draw = lip * smooth(0, 0.2, outer);
          const close = -0.055 * draw,
            swell = front * 0.55 * field.squeeze * draw;
          const o = v * 3;
          rest[o] = wx + s * z;
          rest[o + 1] = ly;
          rest[o + 2] = wz + c * z;
          taut[o] = rest[o]! + rx * close * c + s * swell;
          taut[o + 1] = ly + ry * close;
          taut[o + 2] = rest[o + 2]! - rx * close * s + c * swell;
          traits[v * 4] = 255 * Math.max(field.crease, 0.7 * (1 - lip));
          traits[v * 4 + 1] = 255 * field.tension;
          traits[v * 4 + 2] = 255 * field.tint;
          extra[v * 2] = (127 * field.lag) / 0.12;
          if (u < ROUND && a < ACROSS) {
            const e = v + stride;
            if (!f) faces.push(v, v + 1, e, v + 1, e + 1, e);
            else faces.push(v, e, v + 1, v + 1, e, e + 1);
          }
        }
      }
    const pose = {
      rest,
      taut,
      traits,
      extra,
      normals: yield* facing(rest, [faces]),
      tautNormals: yield* facing(taut, [faces]),
    };
    const mesh = skin(faces, pose, local, material);
    mesh.name = "Living doorway";
    meshes.push(mesh);
    yield;
  }
  return meshes;
}
