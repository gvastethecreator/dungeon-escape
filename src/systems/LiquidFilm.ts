import { sat, smooth } from "./HurtState";

export const W = 384,
  H = 224;
const { abs, ceil, exp, floor, hypot, max, min, sin, sqrt } = Math;

export function noise(i: number) {
  let n = Math.imul(i ^ 0xa7ed, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise in patches of `size` pixels. */
export function cloud(x: number, y: number, size: number, seed: number) {
  const u = x / size,
    v = y / size;
  const i = floor(u),
    j = floor(v);
  const a = smooth(u - i, 0, 1),
    b = smooth(v - j, 0, 1);
  const at = (p: number, q: number) => noise(seed + (i + p) * 71 + (j + q) * 1931);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * a;
  return top + (at(0, 1) + (at(1, 1) - at(0, 1)) * a - top) * b;
}

/** Lay one translucent pixel over what the glass already shows. */
export function blend(data: Uint8Array, k: number, r: number, g: number, b: number, a: number) {
  const was = (data[k + 3]! / 255) * (1 - a);
  const sum = a + was;
  if (sum <= 0) return;
  const f = a / sum;
  data[k] = data[k]! + (r - data[k]!) * f;
  data[k + 1] = data[k + 1]! + (g - data[k + 1]!) * f;
  data[k + 2] = data[k + 2]! + (b - data[k + 2]!) * f;
  data[k + 3] = 255 * sum;
}

/** Pigment from the thin, lit film to the deepest pool. `pace` is how freely it runs. */
export interface Matter {
  tones: readonly [number, number, number, number, number];
  dry: number;
  pace: number;
}

interface Bead {
  x: number;
  y: number;
  /** Velocity of the splash. The glass stops it within a few hundredths. */
  sx: number;
  sy: number;
  /** Velocity of the run, gained slowly from the weight of the drop. */
  vx: number;
  vy: number;
  mass: number;
  ink: number;
  wait: number;
  age: number;
  rest: number;
  bend: number;
}

const STEP = 1 / 60;
const SLOTS = 5;
const STEPS_DRY = 6;
const TONES = 5;
const SPLASH = 0.036;
const HEAVIEST = 120;
/** No drop grows past this, whatever feeds it. */
const LARGEST = 600;
const MAX_BEADS = 150;
/** The glass cannot carry a thicker film. What does not fit is lost. */
const DEEPEST = 3.2;
/** Film below this height clings. Above it, it runs. */
const CLING = 1.05;
/** Seconds without new liquid after which the film sheds no more drops. */
const SPENT = 3;
/** Share of the glass that may stay wet. Beyond it the older film dries sooner. */
const FULL = 0.07;

/** From 0 on the aim to 1 where the glass is free to get dirty. */
function room(x: number, y: number) {
  const u = (x - W / 2) / (W * 0.15),
    v = (y - H / 2) / (H * 0.2);
  return smooth(u * u * u * u + v * v * v * v, 1, 2.1);
}
/** Cells around the aim and the enemy in front. Nothing is ever laid here. */
export const shut = new Uint8Array(W * H);
for (let i = 0; i < shut.length; i++) shut[i] = +(room(i % W, floor(i / W)) < 0.1);

/** Shading by height, sampled once: how dark, how thin at the lip and how opaque. */
const FINE = 256;
const looks = Array.from({ length: 7 * FINE + 1 }, (_, i) => {
  const h = i / FINE;
  const deep = 1 - exp(-1.45 * min(h, 0.78 + 0.1 * h));
  return {
    value: 1 - 0.6 * deep - 0.26 * (1 - smooth(h, 0.1, 0.85)),
    cover: smooth(h, 0.1, 0.34) * (0.74 + 0.25 * deep),
  };
});
const lookValue = Float32Array.from(looks, (l) => l.value);
const lookCover = Float32Array.from(looks, (l) => l.cover);

/**
 * Liquid on the glass in front of the eye. Drops carry mass: they fly in from
 * the blow, join the ones they touch, run once their weight beats the grip of
 * the glass and slow down as they leave part of themselves behind. What they
 * leave is a film with its own thickness, which drains and dries from the rim.
 */
export class LiquidFilm {
  /** Horizontal squeeze that keeps drops round on a wide view. */
  scaleX = 1;
  wet = false;
  private readonly film = new Float32Array(W * H);
  private readonly stale = new Float32Array(W * H);
  private readonly ink = new Uint8Array(W * H);
  private readonly cap = new Float32Array(W * H);
  private readonly shade = new Uint8Array(SLOTS * TONES * STEPS_DRY * 3);
  private readonly pace = new Float32Array(SLOTS);
  private readonly beads: Bead[] = [];
  private readonly grain = new Float32Array(W * H);
  private time = 0;
  private cover = 0;
  /** Time since liquid last came from outside. */
  private quiet = 0;
  private rested = false;
  // Bounds of the film, one cell wider than the matter it holds.
  private x0 = W;
  private x1 = -1;
  private y0 = H;
  private y1 = -1;

  constructor() {
    for (let i = 0; i < this.grain.length; i++) this.grain[i] = noise(i) - 0.5;
  }

  setMatter(slot: number, matter: Matter) {
    this.pace[slot] = matter.pace;
    for (let t = 0; t < TONES; t++)
      for (let d = 0; d < STEPS_DRY; d++) {
        const k = 3 * ((slot * TONES + t) * STEPS_DRY + d);
        const mix = (0.86 * d) / (STEPS_DRY - 1);
        // The stain keeps a trace of the relief it dried with.
        const relief = 0.72 + 0.14 * t;
        for (let c = 0; c < 3; c++) {
          const shift = 16 - 8 * c;
          const from = (matter.tones[t]! >> shift) & 255;
          const to = min(255, ((matter.dry >> shift) & 255) * relief);
          this.shade[k + c] = Math.round(from + (to - from) * mix);
        }
      }
  }

  clear() {
    this.film.fill(0);
    this.stale.fill(0);
    this.beads.length = 0;
    this.time = this.cover = this.quiet = 0;
    this.rested = false;
    this.x0 = W;
    this.y0 = H;
    this.x1 = this.y1 = -1;
    this.wet = false;
  }

  /** How much of the glass is already dirty, from none to the whole allowance. */
  get load() {
    return sat(this.cover / (W * H * FULL));
  }

  /** Throw one drop. It covers `reach` pixels before the glass holds it. */
  fling(x: number, y: number, dx: number, dy: number, r: number, ink: number, wait = 0, bend = 0) {
    if (this.beads.length >= MAX_BEADS || r < 0.4) return;
    this.wet = true;
    this.quiet = 0;
    this.shed(x, y, dx, dy, r, ink, wait, bend);
  }

  private shed(
    x: number,
    y: number,
    dx: number,
    dy: number,
    r: number,
    ink: number,
    wait: number,
    bend: number,
  ) {
    this.beads.push({
      x,
      y,
      sx: (dx * this.scaleX) / SPLASH,
      sy: dy / SPLASH,
      vx: 0,
      vy: 0,
      mass: min(LARGEST, r * r * r),
      ink,
      wait,
      age: 0,
      rest: 0,
      bend,
    });
  }

  /** Keep a cell fresh and at this depth while something feeds it. */
  hold(i: number, thick: number, ink: number) {
    this.wet = true;
    this.quiet = 0;
    this.film[i] = min(this.film[i]!, thick);
    this.lay(i % W, floor(i / W), thick, ink);
  }

  private lay(x: number, y: number, thick: number, ink: number) {
    x = floor(x);
    y = floor(y);
    if (x < 0 || x >= W || y < 0 || y >= H || thick <= 0) return;
    const i = y * W + x;
    if (shut[i]) return;
    if (this.film[i]! < thick) this.film[i] = thick;
    this.stale[i] = 0;
    this.ink[i] = ink;
    this.x0 = min(this.x0, x);
    this.x1 = max(this.x1, x);
    this.y0 = min(this.y0, y);
    this.y1 = max(this.y1, y);
  }

  private at(x: number, y: number) {
    x = floor(x);
    y = floor(y);
    return x < 0 || x >= W || y < 0 || y >= H ? 0 : this.film[y * W + x]!;
  }

  /** Move by whole steps so the flow does not depend on the frame rate. */
  advance(seconds: number, moving: boolean) {
    if (!this.wet) return;
    // Motion can be reduced in the middle of a splash. It lands at once.
    if (!moving && this.beads.length) this.freeze(0.42);
    // Blood that came to rest stays put when motion returns.
    if (moving && this.rested) this.level();
    this.rested = !moving;
    this.time += min(seconds, 0.1);
    while (this.time >= STEP) {
      this.time -= STEP;
      this.quiet += STEP;
      if (moving) {
        this.flow();
        this.join();
      }
      this.settle(moving);
    }
    if (!this.beads.length && this.x1 < this.x0) this.wet = false;
  }

  private level() {
    for (let y = this.y0; y <= this.y1; y++)
      for (let i = y * W + this.x0; i <= y * W + this.x1; i++)
        this.film[i] = min(CLING, this.film[i]!);
  }

  /**
   * Play the splash through at once and leave it at rest. Only the drops in
   * flight move, so the cost of a blow does not grow with the older film.
   */
  freeze(seconds: number) {
    for (let t = 0; t < seconds && this.beads.length; t += STEP) {
      this.flow();
      this.join();
    }
    for (const b of this.beads) this.bake(b);
    this.beads.length = 0;
  }

  private flow() {
    for (let k = this.beads.length - 1; k >= 0; k--) {
      const b = this.beads[k]!;
      if (b.wait > 0) {
        b.wait -= STEP;
        continue;
      }
      let r = Math.cbrt(b.mass);
      const speed = hypot(b.sx, b.sy);
      if (speed > 9) {
        const keep = exp(-STEP / SPLASH);
        const hold = room(b.x + b.sx * 0.02, b.y + b.sy * 0.02);
        const run = SPLASH * (1 - keep) * hold;
        const x = b.x + b.sx * run,
          y = b.y + b.sy * run;
        // A fast drop is drawn into a thread. It gathers again as it stops.
        const pull = min(1, speed * 0.0008);
        this.smear(b, b.x, b.y, x, y, r * (0.24 + 0.72 * pull), 0.3 + 0.16 * r);
        b.mass *= 1 - 0.05 * pull;
        b.x = x;
        b.y = y;
        b.sx *= keep;
        b.sy *= keep;
      }
      // Weight grows with the volume and grip with the contact line, so
      // only the heavy drops run. A wet path holds them less.
      const cell = noise((floor(b.y * 0.3) * 977 + floor(b.x * 0.4)) | 0);
      const ahead = this.at(b.x, b.y + r + 1.5) > 0.12;
      const grip = (1.72 + 1.15 * cell) * (ahead ? 0.72 : 1);
      const clear = b.y < H / 2 ? room(b.x, b.y + r + 5) : 1;
      // It also thickens in the air, so a long run ends by itself.
      const thin = 1 - 0.9 * smooth(b.age, 0.35, 1.7);
      const goal = max(0, r * r - grip * grip) * 4.1 * this.pace[b.ink]! * clear * thin;
      const lag = goal > b.vy ? 0.075 + 0.026 * r : 0.052;
      b.vy += (goal - b.vy) * (1 - exp(-STEP / lag));
      if (b.vy > 1.5) {
        // Follow the wetter side and drift a little on the uneven glass.
        const lean =
          min(1, this.at(b.x + r * 1.5, b.y + r)) - min(1, this.at(b.x - r * 1.5, b.y + r));
        const drift = 0.26 * lean + 0.15 * sin(b.y * 0.085 + b.bend) + 0.14 * (cell - 0.5);
        b.vx += (drift * b.vy - b.vx) * 0.13;
        const x = b.x + b.vx * STEP * this.scaleX,
          y = b.y + b.vy * STEP;
        const thick = 0.26 + 0.07 * r;
        this.smear(b, b.x, b.y - r * 0.3, x, y - r * 0.3, r * 0.68, thick);
        b.mass -= 0.72 * r * thick * b.vy * STEP;
        if (b.mass < HEAVIEST) b.mass = min(LARGEST, b.mass + this.gather(b, r));
        b.x = x;
        b.y = y;
        b.rest = 0;
      } else b.rest += STEP;
      b.age += STEP;
      r = Math.cbrt(max(0, b.mass));
      if (b.y - r * 2 > H || r < 0.4) this.beads.splice(k, 1);
      else if ((speed < 9 && b.rest > 0.24) || b.age > 2.1) {
        this.bake(b);
        this.beads.splice(k, 1);
      }
    }
  }

  /** Lift part of the loose film under a moving drop. */
  private gather(b: Bead, r: number) {
    let sum = 0;
    const n = floor(r);
    for (let j = 0; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const x = floor(b.x + i),
          y = floor(b.y + j);
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const k = y * W + x;
        const take = max(0, this.film[k]! - 0.5) * 0.16;
        this.film[k]! -= take;
        sum += take;
      }
    return sum;
  }

  private smear(
    b: Bead,
    x: number,
    y: number,
    tx: number,
    ty: number,
    half: number,
    thick: number,
  ) {
    const dx = tx - x,
      dy = ty - y;
    const n = max(1, ceil(hypot(dx, dy) / 0.8));
    for (let s = 1; s <= n; s++) {
      const px = x + (dx * s) / n,
        py = y + (dy * s) / n;
      // The edge of the track is never a ruled line.
      const ragged = sin(px * 0.31 + py * 0.27 + b.bend) + sin(py * 0.52 - px * 0.44);
      const w = half * (0.96 + 0.09 * ragged);
      const m = ceil(w);
      for (let j = -m; j <= m; j++)
        for (let i = -m; i <= m; i++) {
          const d = (i * i + j * j) / (w * w);
          if (d < 1) this.lay(px + i * this.scaleX, py + j, thick * sqrt(1 - d), b.ink);
        }
    }
  }

  /** Touching drops pull together. The heavier one drinks the other. */
  private join() {
    const { beads } = this;
    for (let i = beads.length - 1; i > 0; i--) {
      const a = beads[i]!;
      if (a.wait > 0) continue;
      const ra = Math.cbrt(a.mass);
      for (let j = i - 1; j >= 0; j--) {
        const b = beads[j]!;
        if (b.wait > 0 || a.ink !== b.ink) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const reach = ra + Math.cbrt(b.mass);
        if (abs(dx) > reach || abs(dy) > reach) continue;
        const d = hypot(dx, dy);
        if (d > reach * 0.86 || hypot(a.sx - b.sx, a.sy - b.sy) > 260) continue;
        const [big, small] = a.mass > b.mass ? [a, b] : [b, a];
        // Past this size the glass cannot hold one drop. They run side by side.
        if (big.mass > HEAVIEST) continue;
        const pour = min(small.mass, (0.3 + big.mass * 0.09) * 1.4);
        const share = pour / (big.mass + pour);
        big.x += (small.x - big.x) * share;
        big.y += (small.y - big.y) * share;
        big.vy += (small.vy - big.vy) * share;
        big.vx += (small.vx - big.vx) * share;
        big.rest = 0;
        big.age *= 1 - share;
        big.mass += pour;
        small.mass -= pour;
        small.x += (big.x - small.x) * 0.12;
        small.y += (big.y - small.y) * 0.12;
        if (small.mass < 0.1) {
          beads.splice(beads.indexOf(small), 1);
          if (small === a) break;
          i--;
        }
      }
    }
  }

  /** Drain what is too thick to hold, then dry the film from its rim inwards. */
  private settle(moving: boolean) {
    const { film, stale, ink, beads } = this;
    const x0 = max(1, this.x0),
      x1 = min(W - 2, this.x1);
    let left = W,
      right = -1,
      top = H,
      bottom = -1,
      cover = 0;
    const crowd = max(0, this.cover / (W * H * FULL) - 1);
    const rate = (STEP / 2) * (1 + 3.2 * crowd);
    for (let y = this.y1; y >= this.y0; y--) {
      for (let x = this.x0; x <= this.x1; x++) {
        const i = y * W + x;
        let h = film[i]!;
        if (h <= 0) continue;
        if (moving && h > CLING && y < H - 1 && !shut[i + W]) {
          const under = film[i + W]!;
          const loose = h - CLING;
          if (under > 0.1 || h > 1.7) {
            const q = min(loose * 0.5, loose * loose * 0.2 * this.pace[ink[i]!]!);
            h -= q;
            if (under <= 0) {
              stale[i + W] = stale[i]!;
              ink[i + W] = ink[i]!;
              if (y + 1 > bottom) bottom = y + 1;
            }
            film[i + W] = min(DEEPEST, under + q);
          }
          // A swollen lower lip lets go of a drop.
          if (
            h > 2.05 &&
            this.quiet < SPENT &&
            film[min(H - 1, y + 3) * W + x]! < 0.1 &&
            beads.length < MAX_BEADS
          ) {
            film[i] = h;
            this.drip(x, y, ink[i]!);
            h = film[i]!;
          }
        }
        const inside = x >= x0 && x <= x1 && y > 0 && y < H - 1;
        const rim =
          !inside ||
          film[i - 1]! < 0.08 ||
          film[i + 1]! < 0.08 ||
          film[i - W]! < 0.08 ||
          film[i + W]! < 0.08;
        const age = (stale[i]! += rate * (rim ? 1.3 : 0.84 + 0.45 * exp(-h * 1.4)));
        // Surface tension levels the film away from its rim.
        if (moving && !rim)
          h += 0.11 * (film[i - 1]! + film[i + 1]! + film[i - W]! + film[i + W]! - 4 * h) * 0.5;
        // Thin tracks also narrow while they dry.
        if (h < 0.75) h -= STEP * (rim ? 0.17 : 0.05);
        if (age >= 1 || h < 0.05) {
          film[i] = stale[i] = 0;
          continue;
        }
        film[i] = h;
        cover++;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    this.cover = cover;
    this.x0 = left;
    this.x1 = right;
    this.y0 = top;
    this.y1 = min(H - 1, bottom);
  }

  private drip(x: number, y: number, ink: number) {
    let mass = 0;
    for (let j = max(0, y - 6); j <= min(H - 1, y + 1); j++)
      for (let i = max(0, x - 4); i <= min(W - 1, x + 4); i++) {
        const k = j * W + i;
        const take = max(0, this.film[k]! - 0.75) * 0.7;
        this.film[k]! -= take;
        mass += take;
      }
    if (mass > 6) this.shed(x, y - 1, 0, 0, Math.cbrt(mass), ink, 0, x);
  }

  /** Height of a drop. The lower lobe is full and the shoulders slope into the track. */
  private dome(b: Bead, put: (i: number, h: number) => void) {
    const r = Math.cbrt(b.mass);
    const fast = min(1, b.vy * 0.011);
    const up = r * (1.3 + 1.1 * fast),
      down = r * (0.98 + 0.08 * fast);
    const tall = 0.8 * r ** 0.8;
    const flight = hypot(b.sx, b.sy);
    const thin = 1 / (1 + min(1.1, flight * 0.0011));
    const y1 = min(H - 1, ceil(b.y + down * 1.3));
    for (let y = max(0, floor(b.y - up * 1.3)); y <= y1; y++) {
      const dy = y + 0.5 - b.y;
      const v = dy / (dy < 0 ? up : down);
      const half = r * thin * this.scaleX * (dy < 0 ? 1 + 0.16 * v : 1);
      const reach = half * 1.27;
      const x1 = min(W - 1, ceil(b.x + reach));
      for (let x = max(0, floor(b.x - reach)); x <= x1; x++) {
        const u = (x + 0.5 - b.x) / half;
        const f = 1 - (u * u + v * v) / 1.6;
        if (f > 0) put(y * W + x, tall * f * f);
      }
    }
  }

  private bake(b: Bead) {
    if (b.wait > 0) return;
    this.dome(b, (i, h) => {
      const was = this.film[i]!;
      if (h < 0.05 || shut[i]) return;
      this.film[i] = min(DEEPEST, was + h);
      // Mix the ages by volume. A stopped drop is still the wettest part.
      this.stale[i] = (this.stale[i]! * was + min(0.6, 0.18 + 0.36 * b.age) * h) / (was + h);
      this.ink[i] = b.ink;
      const x = i % W,
        y = (i / W) | 0;
      this.x0 = min(this.x0, x);
      this.x1 = max(this.x1, x);
      this.y0 = min(this.y0, y);
      this.y1 = max(this.y1, y);
    });
  }

  /** Shade by depth and slope: matte, darkest where the liquid is deepest. */
  paint(data: Uint8Array) {
    if (!this.wet) return;
    const { film, stale, ink, cap, grain, shade } = this;
    let { x0, x1, y0, y1 } = this;
    for (const b of this.beads) {
      if (b.wait > 0) continue;
      this.dome(b, (i, h) => {
        if (shut[i]) return;
        // Neighbouring drops swell into each other instead of stacking up.
        const was = cap[i]!;
        cap[i] = max(was, h) + 0.3 * min(was, h);
        ink[i] = b.ink;
      });
      const r = Math.cbrt(b.mass);
      x0 = min(x0, floor(b.x - r * 1.5) - 1);
      x1 = max(x1, ceil(b.x + r * 1.5) + 1);
      y0 = min(y0, floor(b.y - r * 3) - 1);
      y1 = max(y1, ceil(b.y + r * 1.6) + 1);
    }
    x0 = max(0, x0 - 1);
    x1 = min(W - 1, x1 + 1);
    y0 = max(0, y0 - 1);
    y1 = min(H - 1, y1 + 1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const dome = cap[i]!;
        const h = film[i]! + dome;
        if (h < 0.1) continue;
        const above = y > 0 ? film[i - W]! + cap[i - W]! : h;
        const below = y < H - 1 ? film[i + W]! + cap[i + W]! : h;
        const before = x > 0 ? film[i - 1]! + cap[i - 1]! : h;
        const after = x < W - 1 ? film[i + 1]! + cap[i + 1]! : h;
        // Soft light from above. It models the drop without a glint.
        const slope = 0.17 * (below - above) + 0.07 * (after - before);
        const look = min(7 * FINE, h * FINE + 0.5) | 0;
        const value = lookValue[look]! + max(-0.3, min(0.16, slope)) + grain[i]! * 0.03;
        const tone = value > 0.74 ? 4 : value > 0.56 ? 3 : value > 0.39 ? 2 : value > 0.23 ? 1 : 0;
        const age = stale[i]! * (1 - min(1, dome * 1.4));
        const speck = grain[i]!;
        // Fresh film skips the drying curves.
        const dry =
          age < 0.1
            ? 0
            : max(0, min(STEPS_DRY - 1, floor(smooth(age, 0.1, 0.7) * STEPS_DRY + 0.4 * speck)));
        const k = 3 * ((ink[i]! * TONES + tone) * STEPS_DRY + dry);
        const fade = age + speck * 0.14;
        const a = lookCover[look]! * (fade < 0.66 ? 1 : 1 - smooth(fade, 0.66, 0.98));
        blend(data, i * 4, shade[k]!, shade[k + 1]!, shade[k + 2]!, a);
      }
    // Leave the scratch heights empty for the next frame.
    for (let y = y0; y <= y1; y++) cap.fill(0, y * W + x0, y * W + x1 + 1);
  }
}
