import { DataTexture, LinearFilter, Vector4 } from "three";
import { type HurtState, type Contact, type HitMark, MARK_LIFE, sat, smooth } from "./HurtState";
import { cloud, H, LiquidFilm, type Matter, noise, W } from "./LiquidFilm";

const { sin, cos, abs, min, max, sqrt, floor } = Math;

// Paint the damage mask in logical pixels. The film sampler softens the rim.
export class Film {
  readonly data = new Uint8Array(W * H * 4);
  opacity = 1;
  pixel(x: number, y: number, c: number, a = 1) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const k = (y * W + x) * 4;
    this.data[k] = c >> 16;
    this.data[k + 1] = c >> 8;
    this.data[k + 2] = c;
    this.data[k + 3] = Math.round(255 * sat(a * this.opacity));
  }
  spot(x: number, y: number, r: number, c: number, a = 1, stretch = 1) {
    for (let dy = -floor(r * stretch); dy <= r * stretch; dy++) {
      const w = floor(sqrt(max(0, r * r - (dy * dy) / (stretch * stretch))));
      for (let dx = -w; dx <= w; dx++) this.pixel(x + dx, y + dy, c, a);
    }
  }
}

const BLOOD = 0,
  BRUISE = 1,
  SLIME = 2,
  TOXIN = 3,
  SPRAY = 4;
// Tones run from the deepest pool to the thinnest lit film. No tone is a highlight.
const matters: Matter[] = [
  { tones: [0x240a09, 0x370c0b, 0x4c100e, 0x641713, 0x782219], dry: 0x33120e, pace: 1 },
  { tones: [0x200a0b, 0x310b0f, 0x450f14, 0x5b1519, 0x70201d], dry: 0x2f1112, pace: 0.6 },
  { tones: [0x151b0a, 0x20290e, 0x2e3a13, 0x3e4b1a, 0x505c25], dry: 0x24270f, pace: 0.36 },
  { tones: [0x10150b, 0x191f0f, 0x242b13, 0x303819, 0x3e4622], dry: 0x1c1f12, pace: 0.3 },
];
const liquids: Partial<Record<Contact, number>> = {
  claw: BLOOD,
  bite: BLOOD,
  spikes: BLOOD,
  bruise: BRUISE,
  slime: SLIME,
  toxin: TOXIN,
};
const pigments = {
  fire: { body: 0x92330c, lip: 0xe6862d },
  ghost: { body: 0x423862, lip: 0xb8e9d8 },
  frost: { body: 0x4b5e85, lip: 0xdaf7ff },
};
type Mark = keyof typeof pigments;

/**
 * Height of the liquid that gathers at the rim. It swells behind the lip and
 * thins out in patches. It stays under the yield of the film, or it would pour
 * for as long as something feeds it.
 */
function pool(lip: (x: number, y: number) => number, seed: number) {
  const cells: { i: number; height: number }[] = [];
  for (let i = 0; i < W * H; i++) {
    const x = i % W,
      y = floor(i / W);
    const f = lip(x, y);
    if (f <= 0) continue;
    const body = 0.62 * cloud(x, y, 11, seed) + 0.38 * cloud(x, y, 4, seed + 9);
    const swell = smooth(f, 0, 0.16) * (1 - 0.55 * smooth(f, 0.22, 0.75));
    const height = 0.12 + 0.46 * swell + 0.62 * (body - 0.25) * smooth(f, 0, 0.3);
    cells.push({ i, height });
  }
  return cells;
}
/** Runs that hang from the top at both sides. The end of each one is full. */
function runs(x: number, y: number, seed: number, wide: number, least: number, most: number) {
  const side = x < W / 2 ? 0 : 1;
  const dx = side ? W - 1 - x : x;
  let depth = 0;
  for (let j = 0; j < 8; j++) {
    const n = (i: number) => noise(seed + side * 400 + j * 23 + i);
    const long = least + (most - least) * n(0) ** 2;
    if (y > long + 4) continue;
    const at = wide * n(1) ** 1.3 + 1.6 * sin(y * 0.07 + j * 2);
    const root = 1.5 * max(0, 1 - y / 9);
    const bulb = 0.75 * smooth(y, long - 9, long - 1);
    const half = (1.3 + 1.3 * n(2)) * (1 + root + bulb);
    const end = min(1, sqrt(max(0, (long + 2 - y) / 4)));
    depth = max(depth, end - abs(dx - at) / half);
  }
  return depth;
}
/** Low health hangs from both upper corners. */
function cornerLip(x: number, y: number) {
  const dx = min(x, W - 1 - x);
  if (dx > 104 || y > 80) return 0;
  const edge = (1 - dx / 104) ** 2 * (8 + 13 * cloud(x, 0, 15, 3));
  return max(1 - (y + 0.5) / max(0.1, edge), runs(x, y, 7, 88, 9, 52));
}
/** Bile seeps in along both sides and runs down them. */
function sideLip(x: number, y: number) {
  const dx = min(x, W - 1 - x);
  if (dx > 60) return 0;
  const corner = 15 * abs((2 * y) / H - 1) ** 4;
  const edge = 1 + corner + 9 * cloud(y, x < W / 2 ? 3 : 90, 23, 77) * cloud(y, 5, 9, 12);
  return max(1 - (dx + 0.5) / edge, runs(x, y, 900, 34, 26, 190));
}

/** A single reusable linear texture. Only repaint while the glass is marked. */
export class HurtFilm extends Film {
  readonly texture = new DataTexture(this.data, W, H);
  readonly params = new Vector4(0, 0, 0, 0);
  private readonly liquid = new LiquidFilm();
  private readonly wounds = pool(cornerLip, 40);
  private readonly bile = pool(sideLip, 640);
  private clock = 0;
  private next = 0;
  private lastHit = -1;
  private lastSpray = -1;
  private lastBeat = 0;
  private readonly trace = new Uint8Array(this.data.length);
  private traceSeed = -1;
  private traceScale = 0;
  constructor() {
    super();
    matters.forEach((matter, i) => this.liquid.setMatter(i, matter));
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }
  update(s: HurtState, active: boolean, aspect = W / H) {
    const { liquid } = this;
    // A new run starts its own clock on clean glass.
    if (s.clock < this.clock) {
      liquid.clear();
      this.next = 0;
      this.lastHit = this.lastSpray = -1;
    }
    const dt = max(0, s.clock - this.clock);
    this.clock = s.clock;
    this.scaleX = liquid.scaleX = min(1, W / (H * aspect));
    if (active) this.pour(s, dt);
    const enabled = active && (s.visible || liquid.wet);
    this.params.set(+enabled, s.reduced ? 0 : 1, active ? s.toxin : 0, active ? s.fire : 0);
    if (!enabled) {
      this.next = 0;
      this.traceSeed = -1;
      return;
    }
    if (s.clock < this.next && s.age > 0.06) return;
    // Liquid needs every frame. Embers and ice crystals keep their slower beat.
    this.next = s.clock + (liquid.wet && !s.fire && !s.ice ? 1 / 70 : 1 / 35);
    if (!(s.previous.contact in liquids) && s.previous.age < MARK_LIFE && s.age < 0.42)
      this.afterimage(s);
    else {
      this.traceSeed = -1;
      this.data.fill(0);
    }
    if (s.ice > 0) this.crystals(s.ice);
    if (s.fire > 0) this.burn(s);
    if (s.age < MARK_LIFE) {
      this.flush(s);
      if (!(s.contact in liquids)) this.wound(s, s.reduced, 1);
      else if (s.contact === "spikes") {
        this.aim(s);
        this.spikes(s.reduced ? 1 : smooth(s.age, 0, 0.05), s.reduced ? 0.4 : s.age);
      }
    }
    liquid.paint(this.data);
    this.texture.needsUpdate = true;
  }

  /** Turn new blows, shots and hazards into matter on the glass, then let it move. */
  private pour(s: HurtState, dt: number) {
    const { liquid } = this;
    if (s.vital > 0.02 && s.cleanse < 0.05) this.soak(this.wounds, s.vital, BLOOD);
    if (s.toxin > 0.02) this.soak(this.bile, s.toxin, TOXIN);
    if (!s.reduced) {
      // Low health bleeds once per heartbeat. A flask lets the pools go.
      const beat = s.pulse > 0.6;
      if (beat && !this.lastBeat) {
        const j = floor(s.clock * 60);
        if (s.vital > 0.5) this.weep(j, 2.7 + 0.9 * noise(j + 5), 16, BLOOD);
        if (s.toxin > 0.5) this.weep(j + 77, 3.2 + 1.3 * noise(j + 6), 62, TOXIN);
      }
      this.lastBeat = +beat;
      if (s.spray && s.sprayAge < 0.2 && s.spraySeed !== this.lastSpray) {
        this.lastSpray = s.spraySeed;
        this.recoil(s.spray, s.spraySeed);
      }
    }
    if (s.age < 0.3 && s.seed !== this.lastHit) {
      this.lastHit = s.seed;
      if (s.contact in liquids) {
        this.aim(s);
        this.strike(s, liquids[s.contact]!);
        if (s.reduced) liquid.freeze(0.42);
      }
    }
    liquid.advance(dt, !s.reduced);
  }

  /** Hold a pool at the rim while its cause lasts. */
  private soak(cells: ReturnType<typeof pool>, level: number, ink: number) {
    const lack = (1 - level) * 1.05;
    for (const { i, height } of cells)
      if (height - lack > 0.1) this.liquid.hold(i, height - lack, ink);
  }
  private weep(j: number, r: number, low: number, ink: number) {
    const side = noise(j) > 0.5 ? 1 : -1;
    const x = W / 2 + side * W * (0.5 - (ink === TOXIN ? 0.05 : 0.19) * noise(j + 1) - 0.012);
    this.liquid.fling(x, 3 + low * noise(j + 2), 0, 6, r, ink, 0, j);
  }

  /** Close kills spit on the outer glass and leave the aim clear. */
  private recoil(spray: NonNullable<HurtState["spray"]>, seed: number) {
    const dim = (c: number, f: number) =>
      (((c >> 16) * f) << 16) | ((((c >> 8) & 255) * f) << 8) | ((c & 255) * f);
    const { dark, mist } = spray;
    this.liquid.setMatter(SPRAY, {
      tones: [dim(dark, 0.52), dim(dark, 0.8), dim(mist, 0.46), dim(mist, 0.58), dim(mist, 0.68)],
      dry: dim(dark, 0.72),
      pace: 0.9,
    });
    const count = 26 * (1 - 0.7 * this.liquid.load);
    for (let i = 0; i < count; i++) {
      const j = seed + i * 7;
      const side = noise(j + 1) > 0.5 ? 1 : -1;
      const x = side * W * (0.27 + 0.2 * noise(j + 2)),
        y = H * (0.68 * noise(j + 3) - 0.4);
      const r = 0.7 + 3.5 * noise(j + 5) ** 3.4;
      this.liquid.fling(
        W / 2 + x * 0.98,
        H / 2 + y * 0.98,
        x * 0.02,
        y * 0.02 + 1,
        r,
        SPRAY,
        0.02 + 0.06 * noise(j),
        j,
      );
    }
  }

  // Only the newest impact keeps moving. Freeze the old mark without the
  // hazard and critical-health layers so those can recover independently.
  private afterimage(s: HurtState) {
    const last = s.previous;
    if (last.seed !== this.traceSeed || this.traceScale !== this.scaleX) {
      this.traceSeed = last.seed;
      this.traceScale = this.scaleX;
      this.data.fill(0);
      this.wound(last, s.reduced, 0.52);
      this.trace.set(this.data);
    } else this.data.set(this.trace);
    const fade = 1 - smooth(s.age, 0, min(0.42, MARK_LIFE - last.age + s.age));
    for (let i = 3; i < this.data.length; i += 4) this.data[i] = this.data[i]! * fade;
  }
  // The two local axes measure penetration from the rim and distance along it.
  // Keep the middle clear even with a second impact or an ultrawide viewport.
  private side = false;
  private origin = 0;
  private center = 0;
  private sign = 1;
  private scaleX = 1;
  private depth = 1;
  private seed = 0;

  private x(u: number, v: number) {
    return this.side ? this.origin + this.sign * u * this.depth : this.center + v * this.scaleX;
  }
  private y(u: number, v: number) {
    return this.side ? this.center + v : this.origin + this.sign * u * this.depth;
  }
  private ink(u: number, v: number, color: number, alpha = 1) {
    this.pixel(this.x(u, v), this.y(u, v), color, alpha);
  }

  /** Set the frame on the glass for a blow: its edge, its place and its depth. */
  private aim(hit: HitMark) {
    const { source, strength } = hit;
    this.side = abs(source.x) > 0.72;
    const side = this.side;
    this.seed = hit.seed;
    this.sign = side ? (source.x < 0 ? 1 : -1) : source.y < 0 ? -1 : 1;
    this.origin = this.sign === 1 ? 0 : (side ? W : H) - 1;
    this.center = side ? H * 0.5 - 83 * source.y : W * (0.5 + 0.44 * source.x);
    this.depth = (side ? this.scaleX : 0.74) * (0.73 + strength * 0.27);
  }

  /** One blow becomes a splash. The scratch or bite shapes where the drops start. */
  private strike(hit: HitMark, ink: number) {
    const { contact, strength: k, source, seed } = hit;
    // Damage sets how much blood there is, not only how far it goes.
    const might = k ** 1.7 * (1 - 0.45 * this.liquid.load);
    const n = (j: number) => noise(seed * 13 + j);
    // A frontal blow lands beside the enemy's face, never over it.
    const shift = this.side ? 0 : (n(3) > 0.5 ? 1 : -1) * W * 0.2 * (1 - abs(source.x));
    if (contact === "claw") {
      const cuts = 2 + Math.round(2 * k);
      const lean = (n(5) > 0.5 ? 1 : -1) * (0.28 + 0.42 * n(6));
      for (let j = 0; j < cuts; j++) {
        const mid = 1 - abs((2 * j) / (cuts - 1 || 1) - 1) * 0.45;
        this.throwAt(
          0,
          shift + (j - (cuts - 1) / 2) * (9 + 8 * k) + 15 * (n(j + 8) - 0.5) - lean * 30,
          lean + 0.3 * (n(j + 20) - 0.5),
          (10 + 52 * k) * mid * (0.35 + 0.72 * n(j + 30)),
          (1.7 + 3.6 * might) * (0.6 + 0.6 * n(j + 40)),
          ink,
          0.012 * j,
        );
      }
      this.burst(shift, 10 + 40 * might, 36 + 60 * k, 1.3 + 3.2 * might, 2.1, ink);
      this.core(shift, might, ink);
    } else if (contact === "bite") {
      const u = 26 + 22 * k,
        span = 13 + 17 * k,
        tilt = (n(12) - 0.5) * 0.7;
      for (let j = 0; j < 12; j++) {
        const jaw = j < 6 ? -1 : 1;
        const a = ((j % 6) - 2.5) * 0.4;
        const fang = j % 6 === 1 || j % 6 === 4;
        if (!fang && n(j + 40) > 0.3 + k) continue;
        const v = span * a * 1.25;
        this.throwAt(
          u + jaw * span * (0.75 - 0.3 * a * a) + v * tilt,
          shift + v,
          jaw * -0.35 + tilt,
          4 + 9 * k * n(j + 50),
          (fang ? 1.9 : 1.1) + (fang ? 2.7 : 1.3) * might * (0.6 + 0.6 * n(j + 60)),
          ink,
          0.02 * n(j + 70),
        );
      }
      this.burst(shift, 9 + 34 * might, 32 + 54 * k, 1.2 + 2.9 * might, 2.2, ink);
      this.core(shift, might * 0.6, ink);
    } else if (contact === "spikes") {
      for (let j = -2; j <= 2; j++)
        this.throwAt(0, 51 * j, 0.1 * j, 44 + 46 * k - 7 * abs(j), 2 + 2.4 * k, ink, 0.02);
      this.burst(0, 10 + 24 * might, 40 + 50 * k, 1.3 + 2.4 * might, 2.4, ink);
    } else if (contact === "toxin") {
      // Two fangs leave two wells. The venom runs from both.
      const gap = 13 + 9 * k,
        tilt = (n(12) - 0.5) * 8;
      for (let j = 0; j < 12; j++) {
        const fang = j % 2 ? 1 : -1;
        const first = j < 2;
        this.throwAt(
          24 + 12 * k + fang * tilt + (first ? 0 : 7 * (n(j + 20) - 0.5)),
          shift + fang * gap + (first ? 0 : 7 * (n(j + 40) - 0.5)),
          (n(j + 60) - 0.5) * 6,
          first ? 2 : 4 + 15 * k * n(j + 80),
          first ? 2.4 + 2.6 * might : 0.9 + 1.7 * might * n(j + 100),
          ink,
          0.02 * n(j + 120),
        );
      }
      this.burst(shift, 8 + 18 * might, 30 + 44 * k, 1.2 + 2.2 * might, 2.4, ink);
      this.core(shift, might * 0.7, ink);
    } else if (contact === "slime") {
      this.burst(shift, 8 + 14 * might, 24 + 40 * k, 3 + 2 * might, 2.3, ink);
      this.core(shift, might * 1.2, ink);
      this.burst(shift, 10 + 14 * might, 46 + 50 * k, 1.6, 2.4, ink);
    } else {
      // A blunt blow presses a broad, dense pool with a short crown.
      for (let j = -1; j <= 1; j++)
        this.core(shift + 34 * k * j, might * (1.25 - 0.4 * abs(j)), ink);
      this.burst(shift, 14 + 26 * might, 26 + 46 * k, 2 + 2.8 * might, 2.5, ink);
      this.burst(shift, 6 + 14 * might, 30 + 40 * k, 1.5, 2.5, ink);
    }
  }

  /** The bulk of the liquid lands together at the edge and feeds the first runs. */
  private core(v: number, might: number, ink: number) {
    for (let j = 0; j < 2 + 11 * might; j++) {
      const n = (i: number) => noise(this.seed * 29 + j * 11 + i + floor(v) * 7);
      const spread = 7 + 27 * might;
      const r = (2 + 3.7 * might) * (0.4 + 0.75 * n(0));
      const u = 2 + 26 * might * n(1) ** 1.6;
      this.throwAt(u * 0.3, v + (n(2) - 0.5) * 2 * spread, n(3) - 0.5, u, r, ink, 0.01 * n(4));
    }
  }

  private burst(v: number, count: number, reach: number, big: number, fan: number, ink: number) {
    for (let j = 0; j < count; j++) {
      const at = this.seed * 13 + 300 + j * 9 + floor(big * 100);
      const size = noise(at) ** 3;
      const r = 0.7 + big * size;
      const a = (noise(at + 1) + noise(at + 2) - 1) * fan * 0.5;
      // Fine drops outrun the heavy ones and land clear of the main pool.
      const far = reach * (0.16 + 0.94 * noise(at + 3)) * (1 - 0.55 * size);
      // Every drop crosses the air and only its last stretch smears the glass.
      const start = r < 1.5 ? 0.9 : 0.58 + 0.3 * noise(at + 6);
      this.throwAt(
        far * start * cos(a),
        v + (noise(at + 4) - 0.5) * reach * 0.42 + far * start * sin(a),
        a,
        far * (1 - start),
        r,
        ink,
        (start * far) / 1500 + 0.012 * noise(at + 5),
      );
    }
  }

  /** Launch from the struck edge. `a` turns away from the straight way in. */
  private throwAt(
    u: number,
    v: number,
    a: number,
    far: number,
    r: number,
    ink: number,
    wait: number,
  ) {
    const du = cos(a) * far * this.sign,
      dv = sin(a) * far;
    const x = this.side ? this.origin + this.sign * u * this.scaleX : this.center + v * this.scaleX;
    const y = this.side ? this.center + v : this.origin + this.sign * u * 0.8;
    this.liquid.fling(
      x,
      y,
      this.side ? du : dv,
      this.side ? dv : du * 0.8,
      r,
      ink,
      wait,
      v + this.seed,
    );
  }

  /** A small red breath at the struck edge. It never reaches the middle. */
  private flush(s: HurtState) {
    if (s.contact !== "bruise" && liquids[s.contact] !== BLOOD) return;
    this.aim(s);
    const k = s.strength;
    const { side, sign, origin, center, data } = this;
    const level =
      (0.08 + 0.24 * k) *
      (s.reduced ? 1 : smooth(s.age, 0, 0.05)) *
      (1 - smooth(s.age, 0.12 + 0.2 * k, 0.75 + 0.5 * k));
    if (level <= 0) return;
    const along = side ? H : W,
      deep = side ? W * this.scaleX : H;
    for (let v = 0; v < along; v++) {
      const corner = (2 * v) / (along - 1) - 1;
      const near = 1 - 0.6 * min(1, abs(v - center) / along);
      const reach = deep * (side ? 0.11 : 0.15) * (0.7 + 0.3 * k) * (1 + 0.75 * corner * corner);
      for (let u = 0; u < reach; u++) {
        const f = 1 - u / reach;
        const a = level * near * f * f * (1 + 0.05 * noise(u * 331 + v));
        const k4 = 4 * (side ? v * W + origin + sign * u : (origin + sign * u) * W + v);
        // Flames and frost already on the rim stay whole.
        if (data[k4 + 3]! > 255 * a) continue;
        data[k4] = 0x70;
        data[k4 + 1] = 0x0b;
        data[k4 + 2] = 0x0f;
        data[k4 + 3] = 255 * min(1, a);
      }
    }
  }

  private wound(hit: HitMark, reduced: boolean, opacity: number) {
    const { contact, strength: k, age } = hit;
    if (contact in liquids) return;
    const mark = contact as Mark;
    this.aim(hit);
    const t = reduced ? 0.16 : age;
    const reach = 0.32 + 0.68 * smooth(t, 0, contact === "frost" ? 0.21 : 0.085);
    this.opacity = opacity * (0.73 + 0.27 * k) * (1 - smooth(age, 0.31 + 0.17 * k, MARK_LIFE));

    this.pressure(mark, reach, reduced ? 0 : 1 - smooth(t, 0.016, 0.19));
    switch (mark) {
      case "frost":
        for (let i = 0; i < 19; i++) {
          const v = 8 * i - 72,
            len = (31 + 61 * noise(i + this.seed)) * reach;
          const tilt = (noise(i + 824) - 0.5) * 0.66 + v * 0.004;
          this.shard(
            this.x(0, v),
            this.y(0, v),
            this.x(len, v + tilt * len),
            this.y(len, v + tilt * len),
            3 + noise(i) * 6,
          );
          for (let j = 1; j < 6; j++) {
            const u = len * j * 0.13,
              a = v + u * tilt;
            this.shard(
              this.x(u, a),
              this.y(u, a),
              this.x(u + len * 0.19, a + (j % 2 ? 1 : -1) * len * 0.16),
              this.y(u + len * 0.19, a + (j % 2 ? 1 : -1) * len * 0.16),
              1.8,
            );
          }
        }
        break;
      case "ghost":
      case "fire":
        this.flow(mark, reach, t);
        break;
    }
    this.flecks(mark, t, reach, k, reduced);
  }

  // Fill one line per tangent coordinate, fading in from the struck edge.
  private pressure(contact: Mark, reach: number, heat: number) {
    const tint = pigments[contact];
    const { side, depth, sign, center, origin, opacity, data } = this;
    const step = 4 * (side ? sign : sign * W);
    for (let v = -104; v <= 104; v++) {
      const along = Math.round(center + (side ? v : v * this.scaleX));
      if (along < 0 || along >= (side ? H : W)) continue;
      const span = 1 - (v / 104) ** 2;
      const len = (58 + 9 * sin(v * 0.09) + 5 * sin(v * 0.29)) * span * reach * depth;
      let k = 4 * (side ? along * W + origin : origin * W + along);
      for (let u = 0; u < len; u++, k += step) {
        const grit = noise(this.seed + u + v * 211);
        const f = (1 - u / len) * span;
        const color = grit + heat * f > 1 ? tint.lip : tint.body;
        data[k] = color >> 16;
        data[k + 1] = color >> 8;
        data[k + 2] = color;
        data[k + 3] = 255 * opacity * f * f * (0.26 + grit * 0.19 + 0.38 * heat);
      }
    }
  }

  /** Iron drives in from below and pulls back. The liquid does the rest. */
  private spikes(reach: number, t: number) {
    this.opacity = 1 - smooth(t, 0.24, 0.34);
    if (this.opacity <= 0) return;
    const retract = smooth(t, 0.105, 0.32);
    for (let j = -2; j <= 2; j++) {
      const len = (86 - 10 * abs(j) + 8 * sin(j * 13)) * reach;
      for (let u = 0; u < len; u++) {
        const metal = (len * (1 - retract) - u) * 0.16;
        for (let b = -floor(metal) - 1; b <= metal + 1; b++) {
          const grit = noise(531 * u + j * 87 + b);
          if (abs(b) >= metal || u >= len - 2 - grit * 8) continue;
          const steel =
            b < 1 - metal
              ? 0x9a8573
              : b < -0.34 * metal
                ? 0x6f6058
                : b < metal - 1
                  ? 0x312427
                  : 0x170f14;
          this.ink(u, 51 * j * (1 - u * 0.002) + b, steel, 0.89 + grit * 0.11);
        }
      }
    }
    this.opacity = 1;
  }

  private flow(contact: "ghost" | "fire", reach: number, t: number) {
    // Ghost fingers curl around a hollow palm. Tar burns away from its bright
    // front.
    for (let v = -77; v <= 77; v++) {
      const wave = 0.54 * sin(v * 0.18) + 0.28 * cos(v * 0.31) + 0.18 * sin(v * 0.74);
      const taper = 1 - (v / 78) ** 2;
      const digit = cos(v * 0.22 + sin(v * 0.079) * 0.75);
      const length =
        (contact === "ghost"
          ? 25 + 6 * wave + (61 + 7 * sin(v * 0.11)) * max(0, digit) ** 0.58
          : 46 + 30 * wave + 12 * sin(v * 0.22 + t * 13)) *
        reach *
        taper ** (contact === "fire" ? 0.9 : 0.5);
      for (let u = 0; u < length; u++) {
        const n = noise(this.seed + u + v * 211),
          d = length - u + n * 2,
          f = u / length;
        if (contact === "ghost") {
          const curl = sin(u * 0.068 + t * 4 + 0.026 * v) * 7 + u * 0.13;
          const wisp = sin(u * 0.16 + v * 0.4 - t * 7);
          const bone = digit > 0.9 && u > 18 && wisp + n * 0.31 > -0.63;
          this.ink(
            u,
            v + curl,
            bone ? 0xc5e2d4 : d < 6 || wisp > 0.6 ? 0x659692 : 0x382f4e,
            (0.21 + n * 0.24 + 0.25 * f + 0.14 * wisp) * (1 - smooth(t, 0.45, 1.27) * n),
          );
        } else {
          const char = d + n * 6 + 7 * sin(0.39 * v + u * 0.17 - t * 11) - 19 * t;
          const c =
            d < 2 && n > 0.55
              ? 0xe99139
              : char < 1
                ? 0xdb571b
                : char < 7
                  ? 0xa43713
                  : char < 14
                    ? 0x701b10
                    : n > 0.8
                      ? 0x452220
                      : 0x170e12;
          this.ink(u, v, c, 0.64 + 0.33 * n);
        }
      }
    }
  }

  private flecks(contact: Mark, t: number, reach: number, k: number, reduced: boolean) {
    const pigment = pigments[contact];
    for (let j = 0; j < 56 * k; j++) {
      const a = noise(j + this.seed),
        b = noise(j + 84 + this.seed),
        c = noise(j + 900 + this.seed);
      const u = (5 + 94 * a) * reach,
        v = (b - 0.5) * (106 + 98 * a) + (noise(this.seed + 25) - 0.5) * 49 * a;
      const x = this.x(u, v),
        y = this.y(u, v) - (reduced ? 0 : min(31, t * 38) * a);
      if (abs(y - H * 0.5) < H * 0.21 && abs(x - W * 0.5) < W * 0.22) continue;
      const color = j % 4 === 0 ? pigment.body : pigment.lip;
      // Single grains with a short tail. A round spark reads as an icon.
      this.pixel(x, y, color, 0.54 + c * 0.44);
      if (c > 0.6) this.pixel(x, y + 1, pigment.body, 0.3 + 0.4 * c);
    }
  }
  private shard(x: number, y: number, tx: number, ty: number, r: number) {
    const dx = tx - x,
      dy = ty - y,
      l = Math.hypot(dx, dy);
    for (let i = 0; i < l; i += 0.7) {
      const w = r * (1 - i / l);
      for (let j = -w; j <= w; j += 0.8) {
        this.pixel(
          x + (i * dx - j * dy) / l,
          y + (i * dy + j * dx) / l,
          j < 1 - w ? 0xb7c9ca : j < 0 ? 0x93b3d1 : j < 1 ? 0x9db4bf : 0x526d92,
          j < 1 - w ? 0.92 : 0.6,
        );
      }
    }
  }
  private crystals(level: number) {
    this.opacity = level * 0.68;
    for (let i = 0; i < 84; i++) {
      const dx = i % 2 ? 1 : -1,
        dy = i % 4 < 2 ? 1 : -1;
      const x = dx > 0 ? 0 : W,
        y = dy > 0 ? 0 : H;
      const along = i % 8 < 4,
        u = noise(i) * 92,
        v = noise(i + 134) * 48;
      const rootX = x + (along ? dx * u : 0),
        rootY = y + (!along ? dy * v : 0);
      const length = (13 + noise(i + 734) * 38) * level;
      this.shard(
        rootX,
        rootY,
        rootX + dx * length * (along ? 0.65 : 1),
        rootY + dy * length * (along ? 1 : 0.58),
        3 + noise(i + 38) * 7,
      );
    }
  }

  // The uneven char front eats along the paper fibres. Hotter pockets lag
  // behind the rim, then turn to soot. Only the sparks travel freely.
  private burn(s: HurtState) {
    const t = s.reduced ? 0 : s.clock,
      heat = s.fire,
      tick = s.reduced ? 0 : s.tick;
    this.opacity = heat * 0.81;
    const linger = 1 - smooth(heat, 0.22, 0.8);
    for (let y = 0; y < H; y++) {
      const dy = min(y, H - 1 - y);
      for (let x = 0; x < W; x++) {
        const dx = min(x, W - 1 - x);
        if (dy > 38 && dx > 46) {
          x = W - 47;
          continue;
        }
        const d = min(dx * 0.84, dy) - max(0, 52 - dx - dy) * 0.38;
        const f =
          sin(x * 0.071 + y * 0.093 + t * 2.8) +
          0.53 * sin(x * 0.23 - y * 0.21 + t * 4.8) +
          0.24 * cos(x * 0.55 + y * 0.47 + t * 7);
        const n = noise(y * W + x);
        const depth =
          (9 + f * 8 + tick * 4 + 9 * max(0, 1 - dx / 64) * max(0, 1 - dy / 70)) * heat - d + n * 2;
        if (depth < -5) continue;
        const coal = noise((y >> 1) * W + (x >> 1));
        const hot = depth + n * 3 + (coal - 0.5) * 4 + sin(x * 0.28 + y * 0.24 - t * 4) * 2;
        if (linger > 0.54 && depth > 0) this.pixel(x, y, n > 0.77 ? 0x5b2819 : 0x291c1c, 0.93);
        else if (depth < 0) this.pixel(x, y, 0xbd4015, 0.25 * (1 + depth / 5) ** 2);
        else
          this.pixel(
            x,
            y,
            depth < 2.5 && coal > 0.68
              ? 0xe58a37
              : hot < 4
                ? 0xca5821
                : hot < 7
                  ? 0xa23a1b
                  : hot < 10
                    ? 0x75261a
                    : hot < 15
                      ? 0x491715
                      : n > 0.67
                        ? 0x261318
                        : 0x120e13,
            0.96,
          );
      }
    }
    // Embers are single hot grains with a cooling tail. Dark ash rides with them.
    for (let j = 0; j < 40; j++) {
      const f = (noise(j + 214) + t * (0.3 + 0.42 * noise(j))) % 1;
      const drift = noise(j + 114) ** 1.6 * 62 + sin(j + t * 3 + f * 5) * 5 * f;
      const x = j % 2 ? W - 1 - drift : drift;
      const y = H * (1 - f);
      const glow = (1 - f) ** 1.5;
      if (j % 3 === 0) {
        this.spot(x, y, 0.6 + noise(j + 9), 0x1a1210, 0.8 * (1 - f));
        continue;
      }
      this.pixel(x, y, f < 0.35 ? 0xc9642a : 0x9c3a17, glow);
      const tail = 1 + floor(3 * noise(j + 61));
      for (let k = 1; k <= tail; k++) this.pixel(x, y + k, 0x5e2010, glow * (1 - k / (tail + 1)));
    }
  }
}
