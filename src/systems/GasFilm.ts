import { sat, smooth } from "./HurtState";
import { blend, cloud, H, noise, W } from "./LiquidFilm";

const { abs, exp, floor, max, min } = Math;
// The gas lives on a coarser grid. Paint interpolates it before it picks tones.
const GW = W / 2,
  GH = H / 2;
const STEP = 1 / 60;
const TILE = 128;
const EMBERS = 34;
/** With motion reduced one shape settles out of sight, a few steps per frame. */
const SETTLE = 24;
/** A gust is widest earlier than a fire that has to climb. */
const SETTLE_GUST = 12;
const SETTLE_PER_FRAME = 3;
/** Rows a jet can cross in one step. */
const LEAP = 14;

export interface Gas {
  /** From the coldest wisp to the densest core, with the opacity of each tone. */
  tones: readonly (readonly [color: number, opacity: number])[];
  /** Density where each tone starts. */
  levels: readonly number[];
  /** Cells climbed per second. */
  rise: number;
  /** How much the eddies push sideways, in cells per second. */
  curl: number;
  /** Density lost per second, on average, and how unevenly. */
  cool: number;
  ragged: number;
  /** Speckle that breaks the edge between two tones. */
  grain: number;
  /** Fire leaves soot on the glass and throws embers. */
  burns: boolean;
}

/** One gust that enters from an edge of the glass. */
interface Gust {
  side: boolean;
  sign: number;
  at: number;
  power: number;
  age: number;
  seed: number;
}

// Eddies shared by every gas: the curl of a tiling potential, so nothing piles up.
const eddyX = new Float32Array(TILE * TILE);
const eddyY = new Float32Array(TILE * TILE);
const lumps = new Float32Array(TILE * TILE);
{
  const tiled = (x: number, y: number, size: number, seed: number) => {
    const n = TILE / size;
    const u = x / size,
      v = y / size;
    const i = floor(u),
      j = floor(v);
    const at = (p: number, q: number) => noise(seed + ((i + p) % n) * 71 + ((j + q) % n) * 1931);
    const a = smooth(u - i, 0, 1),
      b = smooth(v - j, 0, 1);
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * a;
    return top + (at(0, 1) + (at(1, 1) - at(0, 1)) * a - top) * b;
  };
  const swirl = new Float32Array(TILE * TILE);
  for (let i = 0; i < swirl.length; i++) {
    const x = i % TILE,
      y = floor(i / TILE);
    swirl[i] = 16 * tiled(x, y, 16, 11) + 6.5 * tiled(x, y, 8, 301) + 2 * tiled(x, y, 4, 77);
    lumps[i] = 0.5 * tiled(x, y, 8, 900) + 0.32 * tiled(x, y, 4, 40) + 0.18 * noise(i + 5);
  }
  for (let i = 0; i < swirl.length; i++) {
    const x = i % TILE,
      row = i - x;
    eddyX[i] = swirl[(i + TILE) % swirl.length]! - swirl[i]!;
    eddyY[i] = swirl[i]! - swirl[row + ((x + 1) % TILE)]!;
  }
}

/** From 0 at the rim to 1 where the view must stay clear. */
const inner = new Float32Array(GW * GH);
for (let i = 0; i < inner.length; i++) {
  const u = abs((i % GW) + 0.5 - GW / 2) / (GW / 2),
    v = abs(floor(i / GW) + 0.5 - GH / 2) / (GH / 2);
  inner[i] = 1 - smooth(Math.hypot(u ** 3, v ** 3) ** (1 / 3), 0.5, 1);
}

/** Cells per row, from each side, that the gas may reach. The middle is never visited. */
const span = new Uint8Array(GH);
for (let y = 0; y < GH; y++) {
  let n = 0;
  while (n < GW / 2 && inner[y * GW + n]! < 0.985) n++;
  span[y] = n;
}

/**
 * Hot or cold gas against the glass. It enters at the rim, climbs, folds in its
 * own eddies and thins out as it cools, so its tongues are never drawn: they
 * are what is left of the gas on its way up.
 */
export class GasFilm {
  scaleX = 1;
  alive = false;
  private heat = new Float32Array(GW * GH);
  private next = new Float32Array(GW * GH);
  /** What the glass shows with motion reduced, and when each cell was struck. */
  private readonly held = new Float32Array(GW * GH);
  private readonly since = new Float64Array(GW * GH);
  private readonly soot = new Float32Array(GW * GH);
  /** Rows that carry gas or soot. The rest cost nothing. */
  private rows = new Uint8Array(GH);
  private ahead = new Uint8Array(GH);
  private readonly bark = new Float32Array(GW * GH);
  private readonly gusts: Gust[] = [];
  private readonly embers = Array.from({ length: EMBERS }, () => ({ x: 0, y: 0, life: 0, z: 0 }));
  private time = 0;
  private clock = 0;
  private feed = 0;
  private still = false;
  private left = 0;
  /** Steps a moving fire still has to catch up. */
  private behind = 0;
  /** When the last still blow landed. */
  private last = 0;

  constructor(private readonly gas: Gas) {
    for (let i = 0; i < this.bark.length; i++) {
      const x = i % GW,
        y = floor(i / GW);
      const dx = min(x, GW - 1 - x),
        dy = min(y, GH - 1 - y);
      const corner = max(0, 20 - dx - dy) * 0.45;
      const edge = 1 + 13 * cloud(x, y, 17, 50) ** 2 + 5 * cloud(x, y, 5, 8) + corner;
      this.bark[i] = 1 - min(dx, dy) / edge;
    }
  }

  clear() {
    this.heat.fill(0);
    this.next.fill(0);
    this.held.fill(0);
    this.since.fill(0);
    this.soot.fill(0);
    this.rows.fill(0);
    this.ahead.fill(0);
    this.gusts.length = 0;
    for (const e of this.embers) e.life = 0;
    this.time = this.feed = this.left = this.behind = this.last = 0;
    this.alive = false;
  }

  /** Let gas in through one edge. `at` runs along that edge from 0 to 1. */
  blow(side: boolean, sign: number, at: number, power: number, seed: number) {
    if (this.still && !this.left) {
      // A still blow settles alone, over what the glass already shows.
      this.heat.fill(0);
      this.gusts.length = 0;
    }
    if (this.gusts.length > 3) this.gusts.shift();
    this.gusts.push({ side, sign, at, power, age: 0, seed });
    this.alive = true;
    this.left = SETTLE_GUST;
  }

  /** The fire of the floor has not taken its full shape yet. */
  get settling() {
    return this.feed > 0 && this.left + this.behind > 0;
  }

  /** `feed` keeps the whole rim lit while the cause lasts. `ready` hurries its first moments. */
  advance(seconds: number, feed: number, moving: boolean, ready = false) {
    const lit = feed > 0 && !this.feed;
    const out = !feed && this.feed > 0;
    this.feed = feed;
    this.still = !moving;
    if (feed > 0) this.alive = true;
    if (!this.alive) return;
    if (!moving) {
      // One settled shape. It holds and then fades, without travelling.
      // A still fire already faded with its cause.
      if (out) return this.clear();
      if (lit) this.left = SETTLE;
      if (this.left > 0) {
        for (let i = 0; i < SETTLE_PER_FRAME && this.left > 0; i++, this.left--)
          this.flow(feed > 0 ? 1 : 0);
        for (const e of this.embers) e.life = 0;
        if (!this.left) this.land();
      }
      this.time += seconds;
      if (!feed && !this.left && this.time - this.last > 0.9) this.clear();
      return;
    }
    if (lit && ready) this.behind = SETTLE;
    for (let i = 0; i < SETTLE_PER_FRAME && this.behind > 0; i++, this.behind--) this.flow(feed);
    this.left = 0;
    this.time += min(seconds, 0.1);
    while (this.time >= STEP) {
      this.time -= STEP;
      this.flow(feed);
    }
  }

  /** The new shape takes only the cells where it is stronger than what is left there. */
  private land() {
    const { heat, held, since, time } = this;
    if (!this.last) since.fill(time);
    for (let i = 0; i < heat.length; i++)
      if (heat[i]! > 0 && heat[i]! >= held[i]! * this.shown(i)) {
        held[i] = heat[i]!;
        since[i] = time;
      }
    this.last = time;
  }

  private flow(feed: number) {
    const { heat, next, soot, bark, gas, gusts, scaleX, rows, ahead } = this;
    ahead.fill(0);
    this.clock += STEP;
    for (const g of gusts) g.age += STEP;
    while (gusts.length && gusts[0]!.age > 0.5) gusts.shift();
    this.fuel(feed);
    // Only rows within reach of the gas can receive any.
    let reach = -1;
    for (let y = 0; y < LEAP; y++) if (rows[y]) reach = y + LEAP;
    const slow = floor(this.clock * gas.rise * 0.62),
      fast = floor(this.clock * gas.rise * 1.15);
    const loss = gas.cool * STEP;
    const push = gas.curl * STEP;
    let most = 0;
    for (let y = 0; y < GH; y++) {
      if (y + LEAP < GH && rows[y + LEAP]) reach = y + 2 * LEAP;
      if (y > reach) {
        next.fill(0, y * GW, (y + 1) * GW);
        continue;
      }
      let live = 0;
      const a = ((y + slow) & (TILE - 1)) * TILE,
        b = ((y + fast) & (TILE - 1)) * TILE;
      for (let x = 0; x < GW; x++) {
        if (x === span[y]) x = GW - x;
        const i = y * GW + x;
        const p = a + (x & (TILE - 1)),
          q = b + ((x * 2 + 37) & (TILE - 1));
        let u = (eddyX[p]! + 0.5 * eddyX[q]!) * push,
          v = (eddyY[p]! + 0.5 * eddyY[q]!) * push - gas.rise * STEP * (0.45 + 0.75 * heat[i]!);
        // The flames on the sides lean over the view instead of clinging to the frame.
        if (gas.burns) u += 0.32 * heat[i]! * (1 - (2 * x) / GW);
        for (const g of gusts) {
          const along = g.side ? y / GH : x / GW,
            deep = g.side ? (g.sign > 0 ? x : GW - 1 - x) : g.sign > 0 ? y : GH - 1 - y;
          const off = (along - g.at) * (g.side ? 2.6 : 3.4 / scaleX);
          if (off * off > 1) continue;
          const jet =
            7.4 *
            (1 - 0.6 * smooth(deep, 14, 46)) *
            g.power *
            // From above the jet fights its own rise, so it pushes for longer.
            exp(-g.age * (g.side || g.sign < 0 ? 14 : 7)) *
            (1 - off * off) *
            // Uneven pressure: the strong streaks run ahead and split the front.
            (0.25 +
              1.5 * lumps[(((g.side ? y : x) * 3 + g.seed) & (TILE - 1)) + TILE * (deep >> 3)]!);
          if (g.side) u += g.sign * jet * scaleX;
          else v += g.sign * jet;
        }
        const sx = x - u * scaleX,
          sy = y - v;
        const cx = min(GW - 1.001, max(0, sx)),
          cy = min(GH - 1.001, max(0, sy));
        const ix = floor(cx),
          iy = floor(cy);
        const k = iy * GW + ix,
          fx = cx - ix,
          fy = cy - iy;
        const top = heat[k]! + (heat[k + 1]! - heat[k]!) * fx;
        const low = heat[k + GW]! + (heat[k + GW + 1]! - heat[k + GW]!) * fx;
        let t = top + (low - top) * fy;
        if (t > 0) {
          const patch = max(0, 1 + gas.ragged * (lumps[q]! - 0.5) * 4);
          t -= loss * patch * (1 + 3.4 * inner[i]! ** 3);
        }
        next[i] = t > 0.02 ? t : 0;
        if (t > most) most = t;
        if (t > 0.02) live = 1;
        if (!gas.burns) continue;
        // Glass blackens slowly near the rim and clears once the heat is gone.
        const s = soot[i]!;
        const rim = min(1, max(0, bark[i]! + 0.12) * 1.25) * min(1, feed + t);
        const goal = max(feed > 0 || t > 0.25 ? rim : 0, 0.78 * smooth(t, 0.5, 0.95));
        if (goal > s) soot[i] = s + (goal - s) * 0.07;
        else if (s > 0) {
          soot[i] = max(0, s - STEP * 0.95);
          if (s > 0.1) most = max(most, 0.05);
        }
        if (s > 0) live = 1;
      }
      ahead[y] = live;
    }
    this.heat = next;
    this.next = heat;
    this.rows = ahead;
    this.ahead = rows;
    if (gas.burns) this.drift(feed);
    if (most === 0 && !feed && !gusts.length) this.clear();
  }

  /** Uneven gas at the rim. The gaps are what splits it into tongues. */
  private fuel(feed: number) {
    const { heat, gas, clock, rows } = this;
    if (feed > 0) {
      rows.fill(1);
      const beat = clock * 3.1;
      for (let x = 0; x < GW; x++) {
        // Taller towards the corners, lower under the hands.
        const wing = 0.7 + 0.42 * abs((2 * x) / GW - 1) ** 1.5;
        const low = cloud(x, beat * 8, 11, 210) * 0.75 + cloud(x, beat * 15, 4, 33) * 0.4;
        const lit = min(1.15, max(0, low - 0.34) * 3) * wing * feed;
        for (let d = 0; d < 3; d++) {
          const i = (GH - 1 - d) * GW + x;
          heat[i] = max(heat[i]!, lit);
        }
        const high = sat((cloud(x, beat * 6, 11, 400) - 0.5) * 2.4) * feed * 0.6;
        heat[x] = max(heat[x]!, high);
        heat[GW + x] = max(heat[GW + x]!, high);
      }
      for (let y = 0; y < GH; y++)
        for (const x of [0, GW - 1]) {
          const lit = sat((cloud(x + 7, y + beat * 11, 10, 90) - 0.32) * 2.3) * feed;
          const i = y * GW + x;
          const step = x ? -1 : 1;
          heat[i] = max(heat[i]!, lit);
          heat[i + step] = max(heat[i + step]!, lit);
        }
    }
    for (const g of this.gusts) {
      const lasts = gas.burns ? 0.46 : 0.3;
      if (g.age > lasts) continue;
      const long = g.side ? GH : GW;
      const half = (g.side ? 27 : 34 * this.scaleX) * (0.5 + 0.5 * g.power);
      const middle = g.at * long;
      for (let o = -floor(half); o <= half; o++) {
        const p = Math.round(middle + o);
        if (p < 0 || p >= long) continue;
        const taper = 1 - (o / half) ** 2;
        const strand = cloud(o + 64, g.age * 45, 5, g.seed);
        const lit =
          min(1.1, max(0, strand - 0.36) * 2.6) *
          taper ** 0.6 *
          (0.6 + 0.4 * g.power) *
          (1 - 0.5 * (g.age / lasts) ** 2);
        for (let d = 0; d < 6; d++) {
          const n = g.sign > 0 ? d : (g.side ? GW : GH) - 1 - d;
          const i = g.side ? p * GW + n : n * GW + p;
          rows[g.side ? p : n] = 1;
          heat[i] = max(heat[i]!, lit);
        }
      }
    }
  }

  /** Embers ride the same eddies as the flame and go out on the way. */
  private drift(feed: number) {
    const { heat, embers, clock } = this;
    const beat = floor(clock * 60);
    for (let j = 0; j < EMBERS; j++) {
      const e = embers[j]!;
      if (e.life <= 0) {
        if (noise(beat * 41 + j) > 0.05 + 0.03 * feed) continue;
        const i = floor(noise(beat * 17 + j * 5) * heat.length);
        if (heat[i]! < 0.34) continue;
        e.x = i % GW;
        e.y = floor(i / GW);
        e.z = noise(beat + j);
        e.life = 0.5 + 0.7 * e.z;
      }
      const p = ((floor(e.y) + beat) & (TILE - 1)) * TILE + ((floor(e.x) + j * 9) & (TILE - 1));
      e.x += (eddyX[p]! * 0.26 + 0.12 * (e.x < GW / 2 ? 1 : -1) * e.z) * this.scaleX;
      e.y -= 0.5 + 0.55 * e.z + eddyY[p]! * 0.12;
      e.life -= STEP;
      const at = floor(e.y) * GW + floor(e.x);
      if (e.x < 0 || e.x >= GW || e.y < 0 || inner[at]! > 0.93) e.life = 0;
    }
  }

  /** Opacity. A still shape does not travel, it only fades, each cell from its own blow. */
  private shown(i: number) {
    if (!this.still) return 1;
    if (this.feed > 0) return min(1, this.feed);
    return 1 - smooth(this.time - this.since[i]!, 0.35, 0.9);
  }

  paint(data: Uint8Array) {
    if (!this.alive) return;
    const { soot, gas, rows } = this;
    // Until the shape settles, the previous one stays.
    const heat = this.still ? this.held : this.heat;
    const { tones, levels } = gas;
    for (let y = 0; y < H; y++) {
      const gy = min(GH - 1.001, max(0, (y - 0.5) / 2));
      const iy = floor(gy),
        fy = gy - iy;
      if (!this.still && !rows[iy] && !rows[iy + 1]) continue;
      const reach = 2 * min(span[iy]!, span[iy + 1]!);
      for (let x = 0; x < W; x++) {
        if (x === reach) x = W - x;
        const gx = min(GW - 1.001, max(0, (x - 0.5) / 2));
        const ix = floor(gx),
          fx = gx - ix;
        const k = iy * GW + ix;
        const held = this.shown(k);
        const a = heat[k]!,
          b = heat[k + 1]!,
          c = heat[k + GW]!,
          d = heat[k + GW + 1]!;
        const i = (y * W + x) * 4;
        if (gas.burns) {
          const s0 = soot[k]! + (soot[k + 1]! - soot[k]!) * fx;
          const s1 = soot[k + GW]! + (soot[k + GW + 1]! - soot[k + GW]!) * fx;
          const s = s0 + (s1 - s0) * fy + (noise(y * W + x) - 0.5) * 0.16;
          if (s > 0.08) {
            const tar = s > 0.5;
            blend(data, i, tar ? 15 : 30, tar ? 11 : 17, tar ? 11 : 13, held * min(0.86, s * 1.15));
          }
        }
        if (a + b + c + d < 0.08) continue;
        const top = a + (b - a) * fx;
        const t = top + (c + (d - c) * fx - top) * fy + (noise(y * W + x + 9) - 0.5) * gas.grain;
        let tone = -1;
        while (tone < levels.length - 1 && t >= levels[tone + 1]!) tone++;
        if (tone < 0) continue;
        const [color, opacity] = tones[tone]!;
        blend(data, i, color >> 16, (color >> 8) & 255, color & 255, opacity * held);
      }
    }
    for (const e of this.embers) {
      if (e.life <= 0) continue;
      const x = floor(e.x * 2),
        y = floor(e.y * 2);
      const hot = min(1, e.life * 2.2);
      const c = e.life > 0.6 ? 0xd9742f : e.life > 0.3 ? 0xa8431a : 0x6b2412;
      const tail = e.z > 0.55 ? 3 : 2;
      for (let j = 0; j < tail; j++) {
        if (y + j >= H) break;
        const f = hot * (1 - (0.75 * j) / tail);
        blend(data, 4 * ((y + j) * W + x), c >> 16, (c >> 8) & 255, c & 255, f);
      }
    }
  }
}
