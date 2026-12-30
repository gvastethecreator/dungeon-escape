import { smooth } from "./HurtState";
import { blend, cloud, H, noise, shut, W } from "./LiquidFilm";

const { abs, cos, floor, hypot, max, min, sin, PI } = Math;
const NEVER = 1e9;
const BRANCH = PI / 3;
// Matte ice, from the clouded film to the ridge that catches the light.
const TONES = [0x2f3840, 0x46525b, 0x616e76, 0x7f8c91, 0x9ca7a9] as const;

/** Ice drawn once, with the moment at which each pixel freezes. */
class Sheet {
  readonly born = new Float32Array(W * H).fill(NEVER);
  readonly body = new Float32Array(W * H);
  // The part of the glass this sheet has touched.
  x0 = W;
  x1 = -1;
  y0 = H;
  y1 = -1;

  clear() {
    for (let y = this.y0; y <= this.y1; y++) {
      this.born.fill(NEVER, y * W + this.x0, y * W + this.x1 + 1);
      this.body.fill(0, y * W + this.x0, y * W + this.x1 + 1);
    }
    this.x0 = W;
    this.y0 = H;
    this.x1 = this.y1 = -1;
  }

  put(x: number, y: number, body: number, born: number) {
    const i = y * W + x;
    if (shut[i]) return;
    this.born[i] = min(this.born[i]!, born);
    this.body[i] = max(this.body[i]!, body);
    this.x0 = min(this.x0, x);
    this.x1 = max(this.x1, x);
    this.y0 = min(this.y0, y);
    this.y1 = max(this.y1, y);
  }

  /** Growth slows down as it leaves the source, like real frost on a pane. */
  private stroke(
    x: number,
    y: number,
    a: number,
    length: number,
    r: number,
    t: number,
    bend: number,
    squeeze: number,
  ) {
    const path: [number, number, number, number][] = [];
    for (let s = 0; s < length; s++) {
      const f = s / length;
      const half = r * (1 - f) + 0.3;
      const nx = -sin(a),
        ny = cos(a);
      for (let o = -Math.ceil(half); o <= half; o++) {
        const px = Math.round(x + nx * o * squeeze),
          py = Math.round(y + ny * o);
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const thick = max(0.2, 1 - abs(o) / (half + 0.8)) * min(1, 0.34 + 0.4 * r) * (1 - 0.45 * f);
        this.put(px, py, thick, t + s + abs(o) * 2);
      }
      path.push([x, y, a, t + s]);
      x += cos(a) * squeeze;
      y += sin(a);
      a += bend;
    }
    return path;
  }

  /** A feather of ice: one rib, and barbs at sixty degrees that shorten to the tip. */
  fern(x: number, y: number, a: number, length: number, seed: number, t: number, squeeze: number) {
    const bend = (noise(seed) - 0.5) * 0.05;
    const rib = this.stroke(x, y, a, length, 0.5 + length * 0.012, t, bend, squeeze);
    for (let s = 2; s < rib.length - 2; s += 2 + floor(1.6 * noise(seed + s))) {
      const [px, py, pa, pt] = rib[s]!;
      const f = s / length;
      for (const side of [-1, 1]) {
        const n = noise(seed + s * 3 + side);
        if (n < 0.1) continue;
        // Some barbs outgrow the rest and become a feather of their own.
        const long = length * (0.13 + 0.34 * n ** 4) * (1 - f) ** 0.6;
        const barb = this.stroke(
          px,
          py,
          pa + side * (BRANCH + (n - 0.5) * 0.5),
          long,
          0.25,
          pt,
          bend + side * 0.012,
          squeeze,
        );
        for (let q = 3; q < barb.length - 2; q += 3) {
          const [bx, by, ba, bt] = barb[q]!;
          this.stroke(bx, by, ba - side * BRANCH, (long - q) * 0.42, 0.2, bt, 0, squeeze);
        }
      }
    }
  }
}

/** The pane freezes from the corners while the floor is ice. */
function pane() {
  const sheet = new Sheet();
  for (let j = 0; j < 76; j++) {
    const n = (i: number) => noise(j * 17 + i + 60);
    const right = j % 2,
      low = j % 4 > 1;
    const flat = n(0) < 0.62;
    const x0 = flat ? n(1) ** 1.5 * W * 0.46 : 0,
      y0 = flat ? 0 : n(1) ** 1.3 * H * 0.47;
    // Ferns start late and stay short far from the corner.
    const away = flat ? x0 / (W * 0.46) : y0 / (H * 0.47);
    const length = (16 + 44 * n(2)) * (1 - 0.72 * away);
    const inward = flat ? PI / 2 - 0.75 + 0.9 * n(3) : 0.75 - 0.9 * n(3);
    const a = low ? -inward : inward;
    sheet.fern(
      right ? W - 1 - x0 : x0,
      low ? H - 1 - y0 : y0,
      right ? PI - a : a,
      length,
      j * 31,
      46 * away + 14 * n(4),
      1,
    );
  }
  for (let i = 0; i < W * H; i++) {
    const x = i % W,
      y = floor(i / W);
    const dx = min(x, W - 1 - x) / 74,
      dy = min(y, H - 1 - y) / 46;
    const patch = 0.6 * cloud(x, y, 15, 3) + 0.4 * cloud(x, y, 5, 71);
    const mist = 1.05 - hypot(dx, dy) * (0.55 + 1.1 * patch);
    const rim = 1.15 * cloud(x, y, 23, 91) - 0.12 - min(dx * 5, dy * 4) * (0.5 + patch);
    const film = max(mist, rim) * 0.42 + 0.08 * (noise(i) - 0.5);
    if (film <= 0.03) continue;
    sheet.put(x, y, min(0.36, film), 74 - film * 70);
  }
  return sheet;
}

/**
 * Frost on the glass. It grows as ferns from where the cold touches, and it
 * thaws from the thin barbs inwards, so the ribs are the last to go.
 */
export class FrostFilm {
  scaleX = 1;
  alive = false;
  private readonly rim = pane();
  private readonly bite = new Sheet();
  private readonly patch = new Sheet();
  private readonly gone = new Float32Array(W * H);
  private last = -NEVER;
  private level = 0;
  private moving = true;
  private clock = 0;

  clear() {
    this.bite.clear();
    this.gone.fill(0);
    this.last = -NEVER;
    this.level = 0;
    this.alive = false;
  }

  /** A freezing blow. The ferns leave the struck edge and open like a fan. */
  strike(side: boolean, sign: number, at: number, power: number, seed: number, clock: number) {
    const { bite, gone } = this;
    if (clock - this.last > 1.4) this.clear();
    const { patch } = this;
    patch.clear();
    const squeeze = this.scaleX;
    const count = 7 + Math.round(6 * power);
    for (let j = 0; j < count; j++) {
      const n = (i: number) => noise(seed + j * 13 + i);
      const o = (j + 0.5) / count - 0.5;
      const spread = (side ? 58 : 76 * squeeze) * (0.6 + 0.4 * power);
      const v = at * (side ? H : W) + (o + 0.16 * (n(0) - 0.5)) * spread;
      const length = (26 + 52 * power) * (0.42 + 0.75 * n(1)) * (1 - 0.5 * abs(o));
      const fan = o * 2.5 + 0.4 * (n(2) - 0.5);
      const edge = sign > 0 ? 0 : (side ? W : H) - 1;
      const a = side ? (sign > 0 ? fan : PI - fan) : sign > 0 ? PI / 2 - fan : fan - PI / 2;
      patch.fern(
        side ? edge : v,
        side ? v : edge,
        a,
        length * (side ? 1 : 0.86),
        seed + j * 7,
        abs(o) * 20,
        squeeze,
      );
    }
    // Clouded glass around the root, so the feathers do not float.
    const long = side ? H : W;
    const root = at * long,
      size = 0.6 + 0.4 * power;
    const wide = 1.8 * 62 * size * (side ? 1 : squeeze);
    for (let q = max(0, floor(root - wide)); q < min(long, root + wide); q++)
      for (let u = 0; u < 72 * size; u++) {
        const far = hypot(u / 40, (q - root) / (side ? 62 : 62 * squeeze)) / size;
        if (far > 1.8) break;
        const deep = sign > 0 ? u : (side ? W : H) - 1 - u;
        const x = side ? deep : q,
          y = side ? q : deep;
        const film =
          (1 - far * (0.55 + 0.95 * cloud(x, y, 11, seed))) * 0.46 +
          0.07 * (noise(y * W + x) - 0.5);
        if (film > 0.04)
          patch.put(x, y, min(0.36, film), far * (14 + 46 * cloud(x, y, 7, seed + 5)));
      }
    const pace = 0.2 / 60;
    for (let y = patch.y0; y <= patch.y1; y++)
      for (let x = patch.x0; x <= patch.x1; x++) {
        const i = y * W + x;
        if (patch.born[i]! >= NEVER) continue;
        const born = clock + patch.born[i]! * pace;
        const body = patch.body[i]!;
        // Ice that already thawed starts again from the new blow.
        if (clock >= gone[i]!) {
          bite.born[i] = NEVER;
          bite.body[i] = 0;
        }
        bite.put(x, y, body, born);
        gone[i] = clock + 0.52 + 0.24 * power + 0.42 * bite.body[i]! + 0.1 * noise(i >> 1);
      }
    this.last = clock;
    this.alive = true;
  }

  advance(clock: number, level: number, moving: boolean) {
    this.clock = clock;
    this.level = level;
    this.moving = moving;
    this.alive = level > 0 || clock - this.last < 1.36;
  }

  paint(data: Uint8Array) {
    if (!this.alive) return;
    const { rim, bite, gone, clock, level, moving } = this;
    const front = moving ? 96 * level : NEVER / 2;
    const quick = clock - this.last < 1.36;
    const held = moving ? 1 : level;
    const settled = moving ? 1 : 1 - smooth(clock - this.last, 0.5, 1.3);
    for (let i = 0; i < W * H; i++) {
      let body = 0,
        fresh = 0,
        a = 0;
      if (level > 0 && rim.born[i]! < front) {
        body = rim.body[i]!;
        a = held * smooth(front - rim.born[i]!, 0, 5);
        // Growth leads at the tips. Those are the brightest while they form.
        fresh = moving ? 1 - smooth(front - rim.born[i]!, 0, 9) : 0;
      }
      if (quick && bite.born[i]! < NEVER) {
        const born = moving ? smooth(clock - bite.born[i]!, 0, 0.03) : 1;
        const thaw = moving ? 1 - smooth(clock, gone[i]! - 0.16, gone[i]!) : settled;
        if (born * thaw > 0 && bite.body[i]! * born * thaw > body * a) {
          body = bite.body[i]!;
          a = born * thaw;
          fresh = moving ? 1 - smooth(clock - bite.born[i]!, 0.02, 0.12) : 0;
        }
      }
      if (a <= 0 || body <= 0) continue;
      const lit = body + 0.2 * fresh + 0.1 * (noise(i) - 0.5);
      const c = TONES[lit > 0.88 ? 4 : lit > 0.66 ? 3 : lit > 0.44 ? 2 : lit > 0.24 ? 1 : 0]!;
      blend(data, i * 4, c >> 16, (c >> 8) & 255, c & 255, a * min(0.88, 0.1 + 1.15 * body));
    }
  }
}
