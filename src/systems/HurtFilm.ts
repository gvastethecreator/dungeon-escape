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
  drop(x: number, y: number, r: number, trail: number, slime = false) {
    const rim = slime ? 0x182009 : 0x240309,
      mid = slime ? 0x89932b : 0x990712;
    for (let j = 0; j < trail; j++) {
      const dx = x + sin(j * 0.15) * 0.55;
      this.spot(dx, y - j, r * 0.48, rim, 0.91);
      this.spot(dx, y - j, r * 0.24, mid, 0.8);
    }
    this.spot(x, y, r + 1, rim, 1, 1.19);
    this.spot(x, y, r, mid, 0.98, 1.18);
    this.spot(x, y - r * 0.23, r * 0.77, slime ? 0x435016 : 0x570510);
    this.spot(x - r * 0.39, y - r * 0.5, r * 0.22, slime ? 0xf3ffa5 : 0xffbaa1);
    this.spot(x + r * 0.23, y + r * 0.73, r * 0.24, slime ? 0xc9db32 : 0xf32715);
  }
}

const blood = { body: 0x720616, lip: 0xf42f1e };
const pigments: Record<Contact, typeof blood> = {
  claw: blood,
  bite: blood,
  spikes: blood,
  bruise: { body: 0x51152b, lip: 0xdb7554 },
  fire: { body: 0x92330c, lip: 0xffb32d },
  slime: { body: 0x505811, lip: 0xbdd354 },
  toxin: { body: 0x392239, lip: 0xb5d547 },
  ghost: { body: 0x423862, lip: 0xb8e9d8 },
  frost: { body: 0x4b5e85, lip: 0xdaf7ff },
};

/** A single reusable linear texture. Only repaint while a wound is visible. */
export class HurtFilm extends Film {
  readonly texture = new DataTexture(this.data, W, H);
  readonly params = new Vector4(0, 0, 0, 0);
  private next = 0;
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
      return;
    }
    if (s.clock < this.next && s.age > 0.06) return;
    this.next = s.clock + 1 / 35;
    this.data.fill(0);
    if (s.vital > 0) this.critical(s);
    if (s.ice > 0) this.crystals(s.ice);
    if (s.toxin > 0) this.veins(s);
    if (s.fire > 0) this.burn(s);
    if (s.age < MARK_LIFE) {
      this.scaleX = min(1, W / (H * aspect));
      if (s.previous.age < MARK_LIFE && s.age < 0.42)
        this.wound(s.previous, s.reduced, 0.52 * (1 - smooth(s.age, 0, 0.42)));
      this.wound(s, s.reduced, 1);
    }
    this.texture.needsUpdate = true;
  }
  // The two local axes measure penetration from the rim and distance along it.
  // Keep the middle clear even with a second impact or an ultrawide viewport.
  private side = false;
  private origin = 0;
  private sign = 1;
  private scaleX = 1;
  private depth = 1;
  private seed = 0;

  private x(u: number, v: number) {
    return this.side ? this.origin + this.sign * u * this.depth : this.center + v * this.scaleX;
  }
  private center = 0;
  private y(u: number, v: number) {
    return this.side ? this.center + v : this.origin + this.sign * u * this.depth;
  }
  private ink(u: number, v: number, color: number, alpha = 1) {
    this.pixel(this.x(u, v), this.y(u, v), color, alpha);
  }

  private wound(hit: HitMark, reduced: boolean, opacity: number) {
    const { contact, strength: k, source, age } = hit;
    const side = (this.side = abs(source.x) > 0.72);
    this.seed = hit.seed;
    this.sign = side ? (source.x < 0 ? 1 : -1) : source.y < 0 ? -1 : 1;
    this.origin = this.sign === 1 ? 0 : (side ? W : H) - 1;
    this.center = side ? H * 0.5 - 83 * source.y : W * (0.5 + 0.44 * source.x);
    const force = 0.61 + k * 0.39;
    this.depth = (side ? this.scaleX : 0.64) * force;
    const t = reduced ? 0.16 : age;
    const reach = 0.32 + 0.68 * smooth(t, 0, contact === "frost" ? 0.21 : 0.085);
    this.opacity = opacity * (0.73 + 0.27 * k) * (1 - smooth(age, 0.24 + 0.17 * k, MARK_LIFE));

    const tint = pigments[contact];
    // Mottled pressure bloom. A short hot rim gives way to the darker imprint.
    const heat = reduced ? 0 : 1 - smooth(t, 0.016, 0.19);
    for (let v = -104; v <= 104; v++) {
      const span = 1 - (v / 104) ** 2;
      const len = (58 + 9 * sin(v * 0.09) + 5 * sin(v * 0.29)) * span * reach;
      for (let u = 0; u < len; u++) {
        const grit = noise(this.seed + u + v * 211);
        const f = (1 - u / len) * span;
        this.ink(
          u,
          v,
          grit + heat * f > 1 ? tint.lip : tint.body,
          f * f * (0.26 + grit * 0.19 + 0.38 * heat),
        );
      }
    }

    switch (contact) {
      case "claw":
        for (let j = -1; j <= 1; j++) {
          const len = (94 - 16 * abs(j) + 7 * j) * reach;
          for (let i = 0; i < len; i++) {
            const f = i / len,
              n = noise(this.seed + i + 137 * j);
            const v = j * 27 - 42 + 71 * f - 13 * sin(f * 3.6) + 1.7 * sin(f * 9 + j);
            const r =
              (2 + 7 * k) * (0.42 + 0.8 * sin(1.1 + f * 2.04)) * (1 - f * f) * (0.82 + 0.35 * n);
            this.cut(i, v, r, n);
          }
        }
        break;
      case "bite":
        for (let j = 0; j < 14; j++) {
          const a = ((j % 7) - 3) * 0.42,
            jaw = j < 7 ? -1 : 1;
          const big = j % 7 === 1 || j % 7 === 5;
          const u = 43 + 39 * sin(a),
            v = jaw * (53 * cos(a * 0.78) + 16 * (1 - reach));
          const length = (big ? 27 : 11) * reach;
          for (let i = 0; i < length; i++) {
            const r = (big ? 7 : 3.3) * (1 - i / length) ** 0.64;
            const n = noise(this.seed + i + 35 * j);
            for (let b = -floor(r) - 1; b <= r + 1; b++) {
              this.ink(
                u + b - i * 0.26,
                v - i * jaw,
                b < -r ? 0xfe9870 : b < -0.58 * r ? 0xc22413 : b < r - 1 ? 0x27000b : 0x850816,
                0.74 + n * 0.26,
              );
            }
          }
        }
        break;
      case "bruise":
        for (let v = -67; v <= 67; v++)
          for (let u = 0; u < 85; u++) {
            const n = noise(this.seed + u + 191 * v);
            const d =
              sqrt(((u - 14) / 65) ** 2 + (v / 59) ** 2) / reach +
              0.08 * sin(v * 0.26 + u * 0.14) +
              0.09 * n;
            if (d < 1)
              this.ink(
                u,
                v,
                d < 0.41 ? 0x200f21 : d < 0.63 ? 0x541b32 : d < 0.81 ? 0x88222d : 0xa35831,
                (1 - d * d) * (0.68 + 0.32 * n),
              );
          }
        for (let i = 0; i < 17; i++) {
          const a = i * 2.4,
            r = (33 + 41 * noise(i + this.seed)) * reach;
          this.shard(
            this.x(13, 0),
            this.y(13, 0),
            this.x(13 + cos(a) * r, sin(a) * r),
            this.y(13 + cos(a) * r, sin(a) * r),
            1.5 + 3 * noise(i),
            true,
          );
        }
        break;
      case "spikes":
        for (let j = -2; j <= 2; j++) {
          const len = (86 - 10 * abs(j) + 8 * sin(j * 13)) * reach;
          for (let u = 0; u < len; u++) {
            const v = 51 * j * (1 - u * 0.002);
            const r = (len - u) * 0.16;
            const n = noise(this.seed + u + j * 175);
            for (let b = -floor(r) - 2; b <= r + 1; b++) {
              const iron =
                b < -r + 1 ? 0xffdda3 : b < -0.35 * r ? 0xa89580 : b < r - 1 ? 0x473335 : 0x1b121b;
              const blood = b < -r ? 0xe94427 : b < 0 ? 0x530410 : 0x910a16;
              this.ink(
                u,
                v + b,
                u < len * (1 - smooth(t, 0.12, 0.32)) - n * 6 ? iron : blood,
                0.73 + n * 0.27,
              );
            }
          }
        }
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

  private cut(u: number, v: number, r: number, n: number) {
    const lip = -r * (0.26 + 0.18 * sin(u * 0.28));
    for (let b = -floor(r) - 1; b <= r; b++) {
      const edge = b - lip;
      const c =
        b < -r
          ? 0x480313
          : edge < -1.3
            ? 0x8d0919
            : edge < 0
              ? 0xcf201d
              : edge < 1 && n > 0.22
                ? n > 0.85
                  ? 0xffc4a0
                  : 0xff5832
                : b > r - 1
                  ? 0x710714
                  : 0x200209;
      this.ink(u, v + b, c, b < -r ? 0.58 : 0.99);
    }
  }
  private flow(contact: "ghost" | "fire" | "slime", reach: number, t: number) {
    // Ghost fingers curl around a hollow palm. Tar burns away from its bright
    // front. Slime forms a continuous sheet with a raised meniscus and bubbles.
    for (let v = -77; v <= 77; v++) {
      const wave = 0.54 * sin(v * 0.18) + 0.28 * cos(v * 0.31) + 0.18 * sin(v * 0.74);
      const taper = 1 - (v / 78) ** 2;
      const length =
        (contact === "ghost"
          ? 33 + 55 * max(0, cos(v * 0.224)) ** 0.4
          : contact === "fire"
            ? 46 + 30 * wave + 12 * sin(v * 0.22 + t * 13)
            : 47 + 29 * wave) *
        reach *
        sqrt(taper);
      for (let u = 0; u < length; u++) {
        const n = noise(this.seed + u + v * 211),
          d = length - u + n * 2,
          f = u / length;
        if (contact === "ghost") {
          const curl = sin(u * 0.068 + t * 4) * 7 + u * 0.13;
          const bone = cos(v * 0.224) > 0.91 && u > 26 && sin(u * 0.29) > -0.74;
          this.ink(
            u,
            v + curl,
            d < 3 || bone ? 0xd9f3e3 : d < 9 ? 0x7aaead : 0x342d53,
            (0.35 + n * 0.28 + 0.21 * f) * (1 - smooth(t, 0.45, 1.27) * n),
          );
        } else if (contact === "fire") {
          const char = d + n * 6 + 7 * sin(0.39 * v + u * 0.17 - t * 11) - 19 * t;
          const c =
            d < 2
              ? 0xffe29b
              : char < 1
                ? 0xff6814
                : char < 7
                  ? 0xc0320a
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
              : d < 4 && n > 0.23
                ? 0xd3d869
                : d < 10
                  ? 0x88932d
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
        this.spot(x, y, r + 0.8, 0x9ba738, 0.82);
        this.spot(x, y - 0.5, r, 0x2b380c, 0.83);
        this.pixel(x - r * 0.5, y - r * 0.5, 0xffffac);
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
          this.ink(u, w, 0xb4c437, 0.32 + r * 0.56);
        }
      }
      const x = this.x(30, v),
        y = this.y(30, v);
      this.spot(x, y, 9, 0x80922e, 0.92);
      this.spot(x, y, 7, 0x44192b);
      this.spot(x, y, 5, 0x100d19);
      this.spot(x - 2, y - 5, 1.1, 0xdcea83);
    }
  }

  private flecks(contact: Contact, t: number, reach: number, k: number, reduced: boolean) {
    const pigment = pigments[contact];
    const wet = pigment === blood || contact === "slime";
    for (let j = 0; j < 56 * k; j++) {
      const a = noise(j + this.seed),
        b = noise(j + 84 + this.seed),
        c = noise(j + 900);
      const u = (19 + 78 * a) * reach,
        v = (b - 0.5) * 184;
      const r = 0.4 + (contact === "slime" ? 5 : 2.4) * c ** 4;
      const drift = reduced ? 0 : wet ? (0.2 + a) * min(t * t * 21, 26) : -min(31, t * 38) * a;
      const x = this.x(u, v),
        y = this.y(u, v) + drift;
      if (abs(y - H * 0.5) < H * 0.21 && abs(x - W * 0.5) < W * 0.22) continue;
      if (wet && r > 1.3) this.drop(x, y, r, min(drift, 13), contact === "slime");
      else this.spot(x, y, r, j % 4 === 0 ? pigment.body : pigment.lip, 0.54 + c * 0.44);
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
        const d = lip - y,
          c =
            d < 1
              ? 0x28020a
              : d < 2 && noise(x + 11) > 0.63
                ? 0xff9875
                : d < 4
                  ? 0xd91d22
                  : d < 7
                    ? 0x8e0914
                    : 0x410209;
        this.pixel(x, y, c, 0.94);
        this.pixel(W - 1 - x, y, c, 0.94);
      }
    }
    for (let j = 0; j < 46; j++) {
      const x = (j % 2 ? W : 0) + (j % 2 ? -1 : 1) * (noise(j + 45) ** 2 * 81);
      const base = 4 + noise(j + 365) * 39;
      const wash = s.reduced ? 0 : s.cleanse ** 1.55 * (0.88 + noise(j + 91) * 0.85);
      const y = base + wash * H;
      this.drop(x, y, (1 + noise(j + 82) ** 3 * 6) * (1 + beat * 0.14), base * (1 - s.cleanse));
    }
  }
  private shard(x: number, y: number, tx: number, ty: number, r: number, bruise = false) {
    const dx = tx - x,
      dy = ty - y,
      l = Math.hypot(dx, dy);
    for (let i = 0; i < l; i += 0.7) {
      const w = r * (1 - i / l);
      for (let j = -w; j <= w; j += 0.8) {
        this.pixel(
          x + (i * dx - j * dy) / l,
          y + (i * dy + j * dx) / l,
          bruise
            ? j < 1 - w
              ? 0xd99064
              : 0x280f20
            : j < 1 - w
              ? 0xb7c9ca
              : j < 0
                ? 0x93b3d1
                : j < 1
                  ? 0x9db4bf
                  : 0x526d92,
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
        const shade = sin(i * 0.25 + y * 0.092 + fold * 0.57) + sin(y * 0.17 - i * 0.13);
        const a = d * d * (0.61 + 0.14 * grain + 0.09 * shade + pulse);
        const tone = shade > 0.9 ? 0x636637 : shade > -0.64 ? 0x3a4626 : 0x282e22;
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
            this.pixel(x, y + v, v < 0 ? 0x625835 : 0x29231e, alpha * fade * (0.59 + pulse));
        }
      }
    }
  }
  // The uneven char front eats along the paper fibres. Hotter pockets lag
  // behind the rim, then turn to soot. Only the sparks travel freely.
  private burn(s: HurtState) {
    const t = s.reduced ? 0 : s.clock,
      heat = s.fire;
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
          (9 + f * 8 + s.tick * 4 + 9 * max(0, 1 - dx / 64) * max(0, 1 - dy / 70)) * heat -
          d +
          n * 2;
        if (depth < -9) continue;
        const hot = depth + n * 3 + sin(x * 0.28 + y * 0.24 - t * 4) * 2;
        if (linger > 0.54 && depth > 0) this.pixel(x, y, n > 0.77 ? 0x5b2819 : 0x291c1c, 0.93);
        else if (depth < 0) this.pixel(x, y, 0xff5b08, 0.42 * (1 + depth / 9) ** 2);
        else
          this.pixel(
            x,
            y,
            depth < 1.45
              ? 0xe3ad65
              : hot < 4
                ? 0xd37930
                : hot < 7
                  ? 0xb84e22
                  : hot < 10
                    ? 0xaa2311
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
        this.pixel(bx - 1, y - 2, 0xffcf50);
      } else {
        this.spot(x, y, 1, 0xe8430a, 1 - f, 0.5 + noise(j) * 2);
        this.pixel(x, y + 1, 0xffdf77, 1 - f);
      }
    }
  }
}
