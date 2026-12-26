import { DataTexture, NearestFilter, Vector4 } from "three";
import { type HurtState, sat, smooth } from "./HurtState";

export const W = 384,
  H = 224;
const { sin, cos, abs, min, max, sqrt, floor } = Math;
export function noise(i: number) {
  let n = Math.imul(i ^ 0xa7ed, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Draw directly on the game's pixel grid. No antialiasing or resampling on upload.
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

/** A single reusable nearest texture. Only repaint while a wound is visible. */
export class HurtFilm extends Film {
  readonly texture = new DataTexture(this.data, W, H);
  readonly params = new Vector4(0, 0, 0, 0);
  private next = 0;
  constructor() {
    super();
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }
  update(s: HurtState, active: boolean) {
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
    if (s.age < 2.5) this.wound(s);
    this.texture.needsUpdate = true;
  }
  private wound(s: HurtState) {
    const { age: t, strength: k, contact } = s;
    const spike = contact === "spikes",
      rear = !spike && s.source.y < -0.56,
      side = abs(s.source.x) > 0.56 && !rear && !spike;
    const reach = (0.62 + 0.38 * k) * (0.23 + 0.77 * smooth(t, 0, 0.09));
    this.opacity = (1 - smooth(t, 0.55, 2.5)) * (0.65 + 0.35 * k);
    const anchor = W / 2 + s.source.x * 86;
    const px = (u: number, v: number) => (side ? (s.source.x < 0 ? u : W - 1 - u) : anchor + v);
    const py = (u: number, v: number) =>
      side ? 94 + v - s.source.y * 54 : rear || spike ? H - 1 - u : u;
    if (spike) {
      for (let j = 0; j < 7; j++) {
        const x = 29 + j * 54 + noise(j) * 17;
        const height = (21 + 35 * noise(j + 341)) * reach * (1 - smooth(t, 0.1, 0.42));
        for (let i = 0; i < height; i++) {
          const w = (height - i) * 0.23;
          for (let a = -w; a < w; a++)
            this.pixel(
              x + a + i * (W / 2 - x) * 0.0018,
              H - 1 - i,
              a < -w * 0.55 ? 0xffc6a1 : a < 0 ? 0x968688 : a > w * 0.54 ? 0x3d0909 : 0x5b3740,
            );
        }
      }
    }
    if (contact === "claw") {
      for (let j = -1; j <= 1; j++) {
        const len = (side ? 119 : 53) * reach * (1 + j * 0.09);
        // Cut across the slash so the last stamp cannot bury its wet lip.
        for (let i = 0; i < len; i++) {
          const f = i / len,
            n = noise(i + j * 137);
          const v = (j * 33 + (side ? 68 : 41) * (f - 0.55) + sin(f * 5 + j) * 4) * reach;
          const r = 0.6 + (1 - f) * (5 + 6 * k) * (0.68 + n * 0.54);
          const lip = -r * (0.25 + 0.18 * sin(i * 0.28));
          for (let b = -floor(r) - 1; b < r; b++) {
            const edge = b - lip;
            const col =
              edge < -2
                ? 0x5d0718
                : edge < 0
                  ? 0xa6141e
                  : edge < 1 && n > 0.32
                    ? n > 0.84
                      ? 0xffdbc1
                      : 0xff6248
                    : edge < 2
                      ? 0xce161a
                      : 0x23010a;
            this.pixel(px(i, v + b), py(i, v + b), col);
          }
          if (side && n > 0.938 && f < 0.74) {
            const trail = (s.reduced ? 0 : smooth(t, 0.1, 0.92)) * (6 + noise(i + 15) * 29);
            this.drop(px(i, v), py(i, v) + trail, 1.2 + noise(i + 14) * 2.5, trail);
          }
        }
      }
    } else if (contact === "bite") {
      for (let j = 0; j < 12; j++) {
        const a = (j % 6) * 0.46 - 1.15,
          big = j % 6 === 1 || j % 6 === 4;
        const u = (35 + 34 * sin(a)) * reach,
          v = (j < 6 ? 1 : -1) * 51 * cos(a * 0.74) * reach;
        const length = (big ? 23 : 10) * reach;
        for (let i = 0; i < length; i++) {
          const r = (big ? 6 : 3) * (1 - i / length);
          for (let b = -floor(r) - 1; b <= r + 1; b++) {
            const x = u + b - i * 0.27,
              y = v - Math.sign(v) * i;
            this.pixel(
              px(x, y),
              py(x, y),
              b < -r ? 0xff9274 : b < -r * 0.45 ? 0xbe1a19 : b < r ? 0x30000a : 0x930b1a,
            );
          }
        }
      }
    } else if (contact === "bruise") {
      for (let j = 0; j < 94; j++) {
        const a = j * 2.4,
          r = sqrt(j) * 6 * reach;
        this.spot(
          px(4 + cos(a) * r, sin(a) * r),
          py(4 + cos(a) * r, sin(a) * r),
          4 + noise(j) * 12,
          j % 4 ? 0x230916 : 0x6c1827,
          0.86 - r * 0.008,
        );
      }
    } else if (contact === "frost") {
      for (let j = 0; j < 24; j++)
        this.shard(
          px(0, j * 6 - 72),
          py(0, j * 6 - 72),
          px(22 + noise(j) * 49 * reach, j * 8 - 96),
          py(22 + noise(j) * 49 * reach, j * 8 - 96),
          6,
        );
      return;
    }
    for (let j = 0; j < (spike ? 74 : contact === "claw" ? 35 : 46) * k; j++) {
      const a = noise(j + 70),
        b = noise(j + 84),
        c = noise(j + 900);
      const u = reach * (6 + (spike ? 40 : 75) * a * a),
        v = (b - 0.5) * (spike ? W : 158) * reach;
      const r = (0.28 + 3.3 * c ** 4) * (contact === "slime" ? 2 : 1);
      const dy =
        (s.reduced ? 0 : 1) *
        (spike ? min(150, 185 * t * t - 144 * t) * a : (0.25 + a) * min(t * t * 27, 61));
      const x = px(u, v),
        y = py(u, v) + dy;
      if (!side && !spike && y > 69 && y < 155) continue;
      if (spike && a > 0.61 && t < 0.4) {
        const len = (y - H) * -(0.49 + 0.47 * c) * (1 - smooth(t, 0.13, 0.39)),
          lean = noise(j + 62) - 0.5;
        for (let i = 0; i < len; i++) {
          const u = x + lean * i + sin(i * 0.19);
          this.spot(u, y + i, 0.55 + i * 0.056, 0x810512);
          this.pixel(u - 1, y + i, noise(j + i) > 0.77 ? 0xff8e6a : 0xce0e19);
        }
      }
      if (r < 0.9) this.pixel(x, y, 0xec3732);
      else this.drop(x, y, r, max(0, dy) * 0.8, contact === "slime");
    }
    if (rear) {
      for (let j = 0; j < 2; j++)
        for (let i = -23; i <= 23; i++) {
          const y = H - 13 - j * 9 - abs(i) * 0.55;
          for (let b = -3; b <= 3; b++) {
            this.pixel(anchor + i, y + b, abs(b) > 1 ? 0x340207 : b === -1 ? 0xffb394 : 0xf32b18);
          }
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
          j < 1 - w ? 0xe2ffff : j < 0 ? 0x93b3d1 : j < 1 ? 0xc5eaff : 0x526d92,
          j < 1 - w ? 0.92 : 0.6,
        );
      }
    }
  }
  private crystals(level: number) {
    this.opacity = level;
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

  private veins(s: HurtState) {
    const beat = s.reduced ? 0 : s.pulse * 0.42 + s.tick * 0.52,
      t = s.reduced ? 0 : s.clock;
    this.opacity = s.toxin * (s.fire > 0 ? 0.64 : 0.96);
    for (let j = 0; j < 16; j++) {
      const sign = j % 2 ? -1 : 1,
        edge = sign > 0 ? 0 : W;
      const seed = j * 71,
        y0 = (j >> 1) * 32 + noise(seed) * 20 - 12;
      const slope = (noise(seed + 3) - 0.5) * 1.6;
      const reach = (44 + noise(seed + 1) * 49) * s.toxin;
      const ordinate = (x: number) =>
        y0 + slope * x + sin(x * 0.113 + j) * 7 + sin(x * 0.28 + j) * 2;
      // The leading pulse runs along the wall of each branch.
      for (let i = 0; i < reach; i++) {
        const y = ordinate(i),
          x = edge + sign * i;
        const r = 0.3 + (1 - i / reach) * (3.4 + beat * 1.5 + sin(i * 0.31) * 0.83);
        const pulse = sin(i * 0.12 - t * 6 + j) > 0.39;
        for (let b = -Math.ceil(r) - 1; b <= r + 1; b++) {
          const c =
            abs(b) > r
              ? 0x190d1e
              : b < -0.48 * r
                ? pulse
                  ? 0xc9e140
                  : 0xad618d
                : b < 0.28 * r
                  ? pulse
                    ? 0x7f901b
                    : 0x722e5d
                  : pulse
                    ? 0x3d470b
                    : 0x3d1637;
          this.pixel(x, y + b, c, 0.94);
        }
      }
      for (let q = 0; q < 5; q++) {
        const start = 7 + q * 12 + noise(seed + q) * 8,
          dir = q % 2 ? -1 : 1;
        for (let i = 0; i < min(25, reach - start); i++) {
          const y = ordinate(start) + dir * i + sin(i * 0.26) * 3,
            x = edge + sign * (start + i * 0.8);
          this.spot(x, y, 1.53 - i * 0.052, 0x321629, 0.87);
          this.pixel(x, y - 1, 0x965470, 0.71);
        }
      }
      for (let q = 0; q < 3; q++) {
        const f = (noise(seed + q + 8) + t * 0.22) % 1;
        const x = edge + sign * (noise(seed + q + 4) * reach + sin(f * 6) * 5),
          y = y0 + 21 - f * 48;
        const r = (2 + noise(seed + q + 48) * 5) * (1 - f ** 8);
        this.spot(x, y, r + 1, 0x151709, 0.91);
        this.spot(x, y, r, 0xabc02b, 0.84);
        this.spot(x, y - 0.4, r * 0.81, 0x293014, 0.65);
        this.spot(x - r * 0.3, y - r * 0.56, r * 0.2, 0xfff8b7);
        this.spot(x + r * 0.2, y + r * 0.56, r * 0.18, 0xb2c62a);
      }
    }
  }
  // The uneven char front eats along the paper fibres. Hotter pockets lag
  // behind the rim, then turn to soot. Only the sparks travel freely.
  private burn(s: HurtState) {
    const t = s.reduced ? 0 : s.clock,
      heat = s.fire;
    this.opacity = heat;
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
              ? 0xffed91
              : hot < 4
                ? 0xffb521
                : hot < 7
                  ? 0xfa5810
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
    for (let j = 0; j < 99; j++) {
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
