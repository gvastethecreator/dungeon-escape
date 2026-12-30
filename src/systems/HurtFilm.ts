import { DataTexture, LinearFilter, Vector4 } from "three";
import { type HurtState, type Contact, type HitMark, MARK_LIFE, sat, smooth } from "./HurtState";

export const W = 384,
  H = 224;
const { sin, cos, abs, min, max, sqrt, floor } = Math;
export function noise(i: number) {
  let n = Math.imul(i ^ 0xa7ed, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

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
  drop(
    x: number,
    y: number,
    r: number,
    trail: number,
    variation: number,
    pigment: NonNullable<HurtState["spray"]>,
  ) {
    const { dark: rim, mist: mid, bright } = pigment;
    // Anchor the run at the impact. The bead follows the same path as
    // the thinning film it leaves behind, even as it gains speed.
    const bend = (variation - 0.5) * min(4, r);
    const length = Math.round(trail);
    for (let j = 0; j < length; j++) {
      const dx = x + bend * sin(j * 0.16);
      const head = j / length;
      const width = r * (0.18 + 0.24 * head ** 3 + 0.06 * sin(j * 0.35));
      this.spot(dx, y - trail + j, width + 0.5, rim, 0.54 + 0.32 * head);
      this.spot(dx, y - trail + j, width, mid, 0.36 + 0.49 * head);
    }
    x += bend * sin(length * 0.16);
    const stretch = 0.98 + 0.26 * variation + min(1.15, trail * 0.075);
    for (let j = -Math.ceil(r * stretch) - 1; j <= r + 1; j++) {
      const v = j / (j < 0 ? r * stretch : r);
      const width = r * (1 + (0.17 + 0.23 * variation) * v);
      for (let i = -Math.ceil(width) - 1; i <= width + 1; i++) {
        const u = (i + bend * v * 0.34) / width;
        const d = u * u + v * v;
        if (d >= 1.2) continue;
        // Light passes through the shallow shoulder. The heavy lower
        // lobe stays dark, with a broken red rim instead of a white glint.
        const edge = d + 0.07 * noise(i + 73 * j + floor(variation * 431));
        const color =
          edge > 0.96
            ? rim
            : v > 0.54 && edge > 0.62 && u < 0
              ? mid
              : v + u * 0.28 > 0.15
                ? rim
                : u + v < -0.59 && edge > 0.33
                  ? bright
                  : mid;
        this.pixel(x + i, y + j, color, (0.95 + v * 0.22) * (1 - smooth(edge, 0.82, 1.2)));
      }
    }
  }
}

const pooledBlood = { dark: 0x300a10, mist: 0x610e15, bright: 0x981c1d };
const slime = { dark: 0x202910, mist: 0x535f21, bright: 0x909837 };
const blood = { body: 0x68101a, lip: 0xbb2a23 };
const pigments: Record<Contact, typeof blood> = {
  claw: blood,
  bite: blood,
  spikes: blood,
  bruise: { body: 0x51152b, lip: 0xb94d39 },
  fire: { body: 0x92330c, lip: 0xe6862d },
  slime: { body: 0x505811, lip: 0x9aab41 },
  toxin: { body: 0x392239, lip: 0xa65d86 },
  ghost: { body: 0x423862, lip: 0xb8e9d8 },
  frost: { body: 0x4b5e85, lip: 0xdaf7ff },
};

/** A single reusable linear texture. Only repaint while a wound is visible. */
export class HurtFilm extends Film {
  readonly texture = new DataTexture(this.data, W, H);
  readonly params = new Vector4(0, 0, 0, 0);
  private next = 0;
  private readonly trace = new Uint8Array(this.data.length);
  private traceSeed = -1;
  private traceScale = 0;
  constructor() {
    super();
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }
  update(s: HurtState, active: boolean, aspect = W / H) {
    const enabled = active && s.visible;
    this.params.set(+enabled, s.reduced ? 0 : 1, active ? s.toxin : 0, active ? s.fire : 0);
    if (!enabled) {
      this.next = 0;
      this.traceSeed = -1;
      return;
    }
    if (s.clock < this.next && s.age > 0.06) return;
    this.next = s.clock + 1 / 35;
    this.scaleX = min(1, W / (H * aspect));
    if (s.previous.age < MARK_LIFE && s.age < 0.42) this.afterimage(s);
    else {
      this.traceSeed = -1;
      this.data.fill(0);
    }
    // The recoil spray hits the outer glass independently of damage.
    // Keep the reticle and the enemy in the centre completely clear.
    if (s.spray && !s.reduced && s.sprayAge < 0.91) {
      const t = s.sprayAge;
      for (let i = 0; i < 31; i++) {
        const j = s.spraySeed + i * 7;
        const age = t - 0.043 - 0.079 * noise(j);
        if (age <= 0) continue;
        const side = noise(j + 1) > 0.5 ? 1 : -1;
        const x = W / 2 + side * W * (0.286 + 0.21 * noise(j + 2));
        const fall = age ** 1.57 * (15 + 80 * noise(j + 4));
        const y = H * (0.14 + 0.68 * noise(j + 3)) + fall;
        const r = (0.7 + 4.25 * noise(j + 5) ** 4) * smooth(age, 0, 0.042);
        this.opacity = (0.49 + 0.41 * noise(j + 3)) * (1 - smooth(age, 0.37, 0.77));
        if (r > 0.45) this.drop(x, y, r, r > 2 ? fall : 0, noise(j + 6), s.spray);
      }
      this.opacity = 1;
    }
    if (s.vital > 0) this.critical(s);
    if (s.ice > 0) this.crystals(s.ice);
    if (s.toxin > 0) this.veins(s);
    if (s.fire > 0) this.burn(s);
    if (s.age < MARK_LIFE) this.wound(s, s.reduced, 1);
    this.texture.needsUpdate = true;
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
  private readonly clot = { dark: 0x300a10, mist: 0, bright: 0 };

  private x(u: number, v: number) {
    return this.side ? this.origin + this.sign * u * this.depth : this.center + v * this.scaleX;
  }
  private y(u: number, v: number) {
    return this.side ? this.center + v : this.origin + this.sign * u * this.depth;
  }
  private ink(u: number, v: number, color: number, alpha = 1) {
    this.pixel(this.x(u, v), this.y(u, v), color, alpha);
  }

  private wound(hit: HitMark, reduced: boolean, opacity: number) {
    const { contact, strength: k, source, age } = hit;
    this.side = abs(source.x) > 0.72;
    const side = this.side;
    this.seed = hit.seed;
    this.sign = side ? (source.x < 0 ? 1 : -1) : source.y < 0 ? -1 : 1;
    this.origin = this.sign === 1 ? 0 : (side ? W : H) - 1;
    this.center = side ? H * 0.5 - 83 * source.y : W * (0.5 + 0.44 * source.x);
    const force = 0.73 + k * 0.27;
    this.depth = (side ? this.scaleX : 0.74) * force;
    const t = reduced ? 0.16 : age;
    const reach = 0.32 + 0.68 * smooth(t, 0, contact === "frost" ? 0.21 : 0.085);
    this.opacity = opacity * (0.73 + 0.27 * k) * (1 - smooth(age, 0.31 + 0.17 * k, MARK_LIFE));

    // As blood dries, lose the scarlet before the mark itself fades.
    const dry = smooth(age, 0.12, 0.88);
    this.clot.mist = (Math.round(127 - 55 * dry) << 16) | 0x1116;
    this.clot.bright = (Math.round(188 - 84 * dry) << 16) | 0x2620;

    this.pressure(contact, reach, reduced ? 0 : 1 - smooth(t, 0.016, 0.19));
    switch (contact) {
      case "claw":
        // One torn swipe with shorter branching cuts. Coherent breaks
        // stay in the wound while the running beads move under gravity.
        for (let j = 0; j < 5; j++) {
          const hash = this.seed + j * 61;
          const a = noise(hash + 36),
            b = noise(hash + 107);
          const start = j === 0 ? 0 : 5 + 34 * b;
          const length = (j === 0 ? 76 + a * 14 : 15 + 49 * a) * reach;
          const sweep = (noise(this.seed + 62) - 0.5) * 106;
          for (let i = 0; i < length; i++) {
            const u = i + start,
              f = i / length;
            const n = noise(hash + i);
            const v =
              (u / 85 - 0.4) * sweep +
              (j === 0 ? 0 : (j % 2 ? 1 : -1) * (6 + 27 * b + f * 23 * a)) +
              sin(f * 5 + b * 7) * (3 + 6 * a);
            const tear = sin(i * 0.36 + hash) + sin(i * 0.71 + hash);
            if (tear < -1.36 && j > 0) continue;
            const radius =
              (j === 0 ? 10 + 6 * k : 1.7 + 5 * a) *
              (0.52 + sin(f * 3)) *
              (1 - f) *
              (0.9 + 0.19 * tear);
            this.cut(u, v, radius, n);
            if (!reduced && i % 11 === 0 && n > 0.35) {
              this.runBlood(
                this.x(u, v + radius),
                this.y(u, v + radius),
                1.5 + 3 * n,
                t - 0.06 - b * 0.11,
                n,
              );
            }
          }
        }
        break;
      case "bite":
        this.bite(side ? -source.y : source.x, reach, k, reduced ? 0 : t);
        break;
      case "bruise":
        this.bruise(reach, t);
        break;
      case "spikes":
        this.spikes(reach, t);
        break;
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
      case "slime":
        this.flow(contact, reach, t);
        break;
      case "toxin":
        this.venom(reach);
        break;
    }
    this.flecks(contact, t, reach, k, reduced);
  }

  // Fill one scanline per tangent coordinate. The short normal span always
  // fits the film, so only the outer coordinate needs clipping.
  private pressure(contact: Contact, reach: number, heat: number) {
    const tint = pigments[contact];
    const { side, depth, sign, center, origin, opacity, data } = this;
    const step = 4 * (side ? sign : sign * W);
    // The red tint follows the struck edge. Keep it out of the centre
    // and off the opposite side, including during a second hit.
    const bloody = tint === blood || contact === "bruise";
    const half = side ? H / 2 : W / 2;
    const range = bloody ? half * 2 : 104;
    for (let v = -range; v <= range; v++) {
      const along = Math.round(center + (side ? v : v * this.scaleX));
      if (along < 0 || along >= (side ? H : W)) continue;
      const span = max(0, 1 - (v / 104) ** 2);
      const len = (58 + 9 * sin(v * 0.09) + 5 * sin(v * 0.29)) * span * reach * depth;
      const corner = ((along - half) / half) ** 2;
      const rim = bloody ? (side ? 54 : 29) * (1 + 0.66 * corner) * reach : 0;
      const tintAlpha = 0.067 * (1 + corner) * (1 - (v / range) ** 2);
      let k = 4 * (side ? along * W + origin : origin * W + along);
      for (let u = 0; u < max(len, rim); u++, k += step) {
        const wash = u < rim ? tintAlpha * (1 - u / rim) ** 2 : 0;
        let color = 0x991020,
          alpha = wash;
        if (u < len) {
          const grit = noise(this.seed + u + v * 211);
          const f = (1 - u / len) * span;
          color = grit + heat * f > 1 ? tint.lip : tint.body;
          alpha = max(wash, f * f * (0.26 + grit * 0.19 + 0.38 * heat));
        } else if (data[k + 3]! >= 255 * opacity * wash) continue;
        data[k] = color >> 16;
        data[k + 1] = color >> 8;
        data[k + 2] = color;
        data[k + 3] = 255 * opacity * alpha;
      }
    }
  }

  private bruise(reach: number, t: number) {
    // Swelling moves out from a dark, crushed centre. Only the leading rim
    // catches light. Short splits in the skin follow the pressure arc.
    const swell = reach * (0.8 + 0.2 * smooth(t, 0, 0.22));
    for (let v = -72; v <= 72; v++) {
      const w = v * 0.016;
      const fold = 0.057 * sin(v * 0.35) + 0.041 * sin(v * 0.14);
      for (let u = 0; u < 88; u++) {
        const n = noise(this.seed + u + 191 * v);
        const d = sqrt(((u - 11) / 69) ** 2 + w * w) / swell;
        if (d > 1.12) continue;
        const tissue = sin(v * 0.15 + u * 0.25) + sin(v * 0.37 - u * 0.17);
        const contour = d + fold + 0.042 * tissue + 0.1 * n;
        const pressure = 1 - smooth(d, 0.34, 1.12);
        const split = abs(contour - 0.63);
        const shade =
          contour < 0.32
            ? 0x200d1a
            : contour < 0.49
              ? 0x53102c
              : split < 0.044
                ? 0x9b2934
                : contour < 0.78
                  ? 0x6f2028
                  : 0x673b26;
        this.ink(u, v, shade, pressure * (0.68 + 0.3 * n));
      }
    }
    for (let j = 0; j < 13; j++) {
      const a = (noise(this.seed + j) - 0.5) * 2.82;
      const r = (28 + noise(j + 144) * 33) * swell;
      const len = 7 + 19 * noise(j + 91);
      const x = 10 + cos(a) * r,
        y = sin(a) * r;
      for (let i = 0; i < len; i++) {
        const f = i / len;
        const n = noise(this.seed + 47 * j + i);
        const u = x - sin(a) * i * 0.54 + f * f * 8 + n * 1.4,
          v = y + cos(a) * i;
        const width = sin(Math.PI * f) * (1 + n * 2.4);
        this.spot(this.x(u, v), this.y(u, v), width, 0x310918, 0.82);
        this.ink(u + width, v, n > 0.87 ? this.clot.bright : this.clot.mist, 0.45 + 0.48 * n);
      }
    }
  }

  private spikes(reach: number, t: number) {
    const retract = smooth(t, 0.105, 0.32);
    for (let j = -2; j <= 2; j++) {
      const len = (86 - 10 * abs(j) + 8 * sin(j * 13)) * reach;
      for (let u = 0; u < len; u++) {
        const v = 51 * j * (1 - u * 0.002);
        const n = noise(this.seed + u + j * 175);
        const taper = 1 - u / len;
        const metal = (len * (1 - retract) - u) * 0.16;
        const cut = 0.8 + taper * (2 + 4 * n);
        const r = max(cut, metal);
        for (let b = -floor(r) - 1; b <= r + 1; b++) {
          const grit = noise(531 * u + j * 87 + b);
          const wet =
            b < -cut + 1 && n > 0.6 ? this.clot.bright : b < 0 ? this.clot.dark : this.clot.mist;
          const glint = n + grit * 0.47;
          const steel =
            b < -metal + 1
              ? 0xffd7a4
              : b < -0.34 * metal
                ? glint > 0.99
                  ? 0xd0b398
                  : 0x857267
                : b < metal - 1
                  ? glint > 0.86
                    ? 0x513a38
                    : 0x312427
                  : 0x170f14;
          if (abs(b) < metal && u < len - 2 - grit * 8)
            this.ink(u, v + b, steel, 0.89 + grit * 0.11);
          else if (abs(b) < cut + n)
            this.ink(u, v + b + sin(u * 0.23 + j) * 1.6, wet, 0.72 + grit * 0.28);
        }
      }
    }
  }

  private bite(angle: number, reach: number, force: number, t: number) {
    // Rock the jaw into the glass. A glancing bite catches only one
    // side. Hold each puncture in place while its bead slips down.
    const tilt = angle * 0.46 + (noise(this.seed + 52) - 0.5) * 0.56;
    const gape = 12 + force * 14 + noise(this.seed + 27) * 9 + 13 * (1 - reach);
    const span = 35 + 24 * force + noise(this.seed + 34) * 13;
    const shift = (noise(this.seed + 13) - 0.5) * 46;
    for (let j = 0; j < 12; j++) {
      const hash = this.seed + j * 73;
      const jaw = j < 6 ? 1 : -1;
      const tooth = j % 6;
      const fang = tooth === 1 || tooth === 4;
      const a = (tooth - 2.5 + 0.48 * (noise(hash) - 0.5)) * 0.39;
      const pressure = noise(hash + 11) + force * 0.37 - a * tilt;
      if (pressure < (fang ? 0.16 : 0.58)) continue;
      const v = span * a + jaw * tilt * 17 + shift;
      const u = min(87, 42 + tilt * a * 36 + jaw * gape * (1 - 0.58 * a * a));
      const d = noise(hash + 35);
      const length = (fang ? 12 + 13 * d : 4 + 8 * d) * reach * force;
      const radius = (fang ? 4.6 : 2.4) * (0.82 + d * 0.7);
      const drag = 0.78 * tilt + 0.74 * (noise(hash + 80) - 0.5);
      for (let i = -2; i < length; i++) {
        const f = (i + 2) / (length + 2);
        const n = noise(hash + i);
        const r = radius * sqrt(1 - (2 * f - 1) ** 2) * (1.32 - f) * (0.9 + n * 0.27);
        this.cut(u - jaw * i, v + drag * i + sin(f * 4) * 1.6 * d, r, n);
      }
      if (fang || pressure > 1) {
        this.runBlood(this.x(u, v), this.y(u, v), radius * 0.76, t - d * 0.28, d);
      }
    }
  }

  private runBlood(x: number, y: number, radius: number, age: number, variation: number) {
    // Small beads cling. Larger ones gather weight and run faster, then
    // slow to a stop before reaching the enemy or the aiming area.
    const central = abs(x - W / 2) < 82;
    if (central && abs(y - H / 2) < 42) return;
    const limit = central && y < H / 2 ? H / 2 - 42 - y : 52;
    const travel = min(limit, 3 + radius * 9);
    const fall = travel * smooth(age, 0, 1.1 - 0.083 * radius);
    this.drop(
      x,
      y + fall,
      radius * (0.86 + 0.14 * smooth(fall, 0, 12)),
      fall,
      variation,
      this.clot,
    );
  }

  private cut(u: number, v: number, r: number, n: number) {
    const lip = -r * (0.26 + 0.18 * sin(u * 0.28));
    for (let b = -floor(r) - 1; b <= r; b++) {
      const edge = b - lip;
      const c =
        b < -r
          ? this.clot.dark
          : edge < -1.3
            ? this.clot.mist
            : edge < 0 && n > 0.54
              ? this.clot.bright
              : edge < 0 || b > r - 1
                ? 0x580e15
                : 0x24090e;
      this.ink(u, v + b, c, b < -r ? 0.58 : 0.99);
    }
  }
  private flow(contact: "ghost" | "fire" | "slime", reach: number, t: number) {
    // Ghost fingers curl around a hollow palm. Tar burns away from its bright
    // front. Slime forms a continuous sheet with a raised meniscus and bubbles.
    for (let v = -77; v <= 77; v++) {
      const wave = 0.54 * sin(v * 0.18) + 0.28 * cos(v * 0.31) + 0.18 * sin(v * 0.74);
      const taper = 1 - (v / 78) ** 2;
      const digit = cos(v * 0.22 + sin(v * 0.079) * 0.75);
      const length =
        (contact === "ghost"
          ? 25 + 6 * wave + (61 + 7 * sin(v * 0.11)) * max(0, digit) ** 0.58
          : contact === "fire"
            ? 46 + 30 * wave + 12 * sin(v * 0.22 + t * 13)
            : 39 + 21 * sin(v * 0.165) + 9 * cos(v * 0.24) + 4 * wave) *
        reach *
        sqrt(taper);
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
        } else if (contact === "fire") {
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
        } else {
          const c =
            d < 2
              ? 0x1a260d
              : d < 4 && n > 0.56
                ? 0x9eaa46
                : d < 10
                  ? 0x717d2d
                  : wave + n * 0.33 > 0.35
                    ? 0x576620
                    : 0x354211;
          this.ink(u, v, c, 0.77 + n * 0.19);
        }
      }
    }
    if (contact === "slime")
      for (let j = 0; j < 23; j++) {
        const x = this.x(noise(j + 85) * 26 * reach, 120 * noise(j + this.seed) - 60);
        const y = this.y(noise(j + 85) * 26 * reach, 120 * noise(j + this.seed) - 60);
        const r = 1 + noise(j + 425) * 3;
        this.spot(x, y, r + 0.8, 0x798334, 0.82);
        this.spot(x, y - 0.5, r, 0x2b380c, 0.83);
        this.pixel(x - r * 0.5, y - r * 0.5, 0x959d45);
      }
  }

  private venom(reach: number) {
    for (let j = 0; j < 2; j++) {
      const v = j ? 21 : -21;
      for (let k = 0; k < 10; k++) {
        const a = k * 2.4 + j;
        const len = (28 + noise(this.seed + k) * 32) * reach;
        const dx = cos(a),
          dy = sin(a);
        for (let i = 0; i < len; i++) {
          const r = 1 - i / len,
            drift = sin(i * 0.32 + k) * 2.4 + sin(i * 0.71) * 0.9;
          const u = 30 + i * dx - drift * dy,
            w = v + i * dy + drift * dx;
          this.spot(this.x(u, w), this.y(u, w), r * 2.8, 0x261227, 0.8);
          this.ink(u, w, 0x99577d, 0.44 + r * 0.5);
        }
      }
      for (let i = -10; i < 19; i++) {
        const n = noise(this.seed + 71 * j + i);
        const w = v + (j ? 1 : -1) * (i * 0.31 - 0.013 * i * i);
        const r = (4 + n * 2.6) * sqrt(1 - ((i - 4) / 15) ** 2);
        for (let b = -floor(r) - 2; b < r + 2; b++) {
          const c =
            b < -r
              ? 0x85418e
              : b < 1 - r && n > 0.66
                ? 0xb87486
                : b < -r * 0.45
                  ? 0xae608e
                  : b < r * 0.77
                    ? 0x150919
                    : 0x481729;
          this.ink(i + 30, w + b, c, 0.78 + n * 0.22);
        }
      }
    }
  }

  private flecks(contact: Contact, t: number, reach: number, k: number, reduced: boolean) {
    const pigment = pigments[contact];
    const wet = pigment === blood || contact === "slime";
    for (let j = 0; j < 56 * k; j++) {
      const a = noise(j + this.seed),
        b = noise(j + 84 + this.seed),
        c = noise(j + 900 + this.seed);
      const u = (5 + 94 * a) * reach,
        v = (b - 0.5) * (106 + 98 * a) + (noise(this.seed + 25) - 0.5) * 49 * a;
      const r = 0.55 + (contact === "slime" ? 5.8 : wet ? 5.9 : 2.4) * c ** 4;
      if (pigment === blood && contact !== "spikes" && r > 1.3) {
        this.runBlood(
          this.x(u, v),
          this.y(u, v),
          r,
          reduced ? 0 : t - 0.03 - 0.24 * b,
          noise(this.seed + 1204 + j),
        );
        continue;
      }
      const drift = reduced
        ? 0
        : contact === "spikes"
          ? a * min(58, 160 * t * t - 125 * t)
          : wet
            ? (0.09 + c * c) * min(74 * max(0, t - 0.03 - 0.24 * b) ** 2, 46)
            : -min(31, t * 38) * a;
      const x = this.x(u, v),
        y = this.y(u, v) + drift;
      if (abs(y - H * 0.5) < H * 0.21 && abs(x - W * 0.5) < W * 0.22) continue;
      if (wet && r > 1.3)
        this.drop(
          x,
          y,
          r,
          min(max(0, drift), 28),
          noise(this.seed + 1204 + j),
          contact === "slime" ? slime : this.clot,
        );
      else {
        const color = pigment === blood ? this.clot.mist : j % 4 === 0 ? pigment.body : pigment.lip;
        this.spot(x, y, r, color, 0.54 + c * 0.44);
      }
    }
  }
  private critical(s: HurtState) {
    const beat = s.reduced ? 0 : s.pulse;
    // Pool at the corners until a flask draws the whole edge down.
    this.opacity = s.vital;
    for (let x = 0; x < 100; x++) {
      const lip =
        ((1 - x / 100) ** 2 * (25 + sin(x * 0.23) * 5 + beat * 4) + noise(x) * 2) *
        (1 - smooth(s.cleanse, 0, 0.28));
      for (let y = 0; y < lip; y++) {
        const d = lip - y + noise(x + y * W) * 2;
        const c = d < 1.8 ? 0x300a10 : d < 4 ? 0x981c1d : d < 8 ? 0x750d14 : 0x420911;
        this.pixel(x, y, c, 0.94);
        this.pixel(W - 1 - x, y, c, 0.94);
      }
    }
    for (let j = 0; j < 46; j++) {
      const x = (j % 2 ? W : 0) + (j % 2 ? -1 : 1) * (noise(j + 45) ** 2 * 81);
      const base = 4 + noise(j + 365) * 39;
      const wash = s.reduced ? 0 : s.cleanse ** 1.55 * (0.88 + noise(j + 91) * 0.85);
      const y = base + wash * H;
      this.drop(
        x,
        y,
        (1 + noise(j + 82) ** 3 * 6) * (1 + beat * 0.14),
        base * (1 - s.cleanse),
        noise(j + 42),
        pooledBlood,
      );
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

  // Low-contrast capillaries under translucent, mottled skin. Soften
  // the leading edge and keep the centre of the field clear.
  private veins(s: HurtState) {
    const t = s.reduced ? 0 : s.clock;
    const pulse = s.reduced ? 0 : s.tick * 0.16 + s.pulse * 0.12;
    this.opacity = s.toxin * (s.fire > 0 ? 0.48 : 0.8);
    for (let y = 0; y < H; y++) {
      const fold = sin(y * 0.059 + t * 0.48) * 6 + sin(y * 0.144 - t * 0.34) * 2.5;
      const reach = 36 + fold + 15 * abs((2 * y) / H - 1) ** 3;
      for (let i = 0; i < reach; i++) {
        const d = 1 - i / reach;
        const grain = noise(y * W + i);
        const patch = noise((y >> 1) * W + (i >> 1));
        const shade =
          sin(i * 0.25 + y * 0.092 + fold * 0.57) + sin(y * 0.17 - i * 0.13) + patch - 0.5;
        const a = d * d * (0.61 + 0.14 * grain + 0.09 * shade + pulse);
        const tone = shade + grain * 0.5 > 1.38 ? 0x6e7437 : shade > -0.64 ? 0x404e22 : 0x292524;
        this.pixel(i, y, tone, a);
        this.pixel(W - 1 - i, H - 1 - y, tone, a);
      }
    }
    for (let j = 0; j < 19; j++) {
      const side = j % 2 ? 1 : -1;
      const depth = 17 + noise(j * 89) * 37;
      const start = noise(j + 41) * H;
      for (let i = 0; i < depth; i++) {
        const x = side > 0 ? i : W - 1 - i;
        const y =
          start + i * (noise(j + 18) - 0.5) * 1.8 + sin(i * 0.16 + j) * 3 + sin(i * 0.38 + j);
        const fade = 1 - i / depth;
        const width = 1 + 3 * fade;
        for (let v = -4; v <= 4; v++) {
          const alpha = 1 - abs(v) / width;
          if (alpha > 0)
            this.pixel(x, y + v, abs(v) < 1.5 ? 0x341c26 : 0x514828, alpha * fade * (0.59 + pulse));
        }
      }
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
        if (depth < -9) continue;
        const coal = noise((y >> 1) * W + (x >> 1));
        const hot = depth + n * 3 + (coal - 0.5) * 4 + sin(x * 0.28 + y * 0.24 - t * 4) * 2;
        if (linger > 0.54 && depth > 0) this.pixel(x, y, n > 0.77 ? 0x5b2819 : 0x291c1c, 0.93);
        else if (depth < 0) this.pixel(x, y, 0xbd4015, 0.25 * (1 + depth / 9) ** 2);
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
    for (let j = 0; j < 48; j++) {
      const f = (noise(j + 214) + t * (0.39 + 0.48 * noise(j))) % 1;
      const x = (j % 2 ? W : 0) + (j % 2 ? -1 : 1) * (noise(j + 114) * 72 + sin(j + t * 4) * 5);
      const y = H * (1 - f);
      if (j % 5 === 0) {
        const sx = x * (0.42 + linger * 0.5) + (j % 2 ? W * (0.58 - linger * 0.5) : 0);
        this.spot(sx, y, 3 + f * 9, 0x514343, (0.29 + linger * 0.62) * (1 - f));
        this.spot(sx + sin(j) * 4, y - 5, 2 + f * 6, 0x786454, (0.12 + linger * 0.44) * (1 - f));
      } else if (j % 4 === 0) {
        const bx = x * 0.21 + (j % 2 ? W * 0.79 : 0);
        this.spot(bx, y, 3, 0x9c2f0b);
        this.spot(bx, y - 1, 2, 0x351411);
        this.pixel(bx - 1, y - 2, 0xd9601d);
      } else {
        this.spot(x, y, 1, 0xe8430a, 1 - f, 0.5 + noise(j) * 2);
        this.pixel(x, y + 1, 0xeb9238, 1 - f);
      }
    }
  }
}
