import { smooth } from "./HurtState";
import { blend, cloud, H, noise, shut, W } from "./LiquidFilm";

const { abs, cos, floor, hypot, max, min, sin, PI } = Math;
const NEVER = 1e9;
const BRANCH = PI / 3;
// Matte ice, from the clouded film to the ridge that catches the light.
const TONES = [0x47525b, 0x5a6770, 0x72808a, 0x8f9ca2, 0xacb6b8] as const;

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
    const bend = (noise(seed) - 0.5) * 0.07;
    const rib = this.stroke(x, y, a, length, 0.35 + length * 0.009, t, bend, squeeze);
    for (let s = 2; s < rib.length - 2; s += 2) {
      const [px, py, pa, pt] = rib[s]!;
      const f = s / length;
      for (const side of [-1, 1]) {
        const n = noise(seed + s * 3 + side);
        if (n < 0.06) continue;
        // Some barbs outgrow the rest and become a feather of their own.
        const long = length * (0.24 + 0.3 * n ** 3) * (1 - f) ** 0.8;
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
    const film = max(mist, rim) * 0.56 + 0.08 * (noise(i) - 0.5);
    if (film <= 0.03) continue;
    sheet.put(x, y, min(0.44, film), 74 - film * 70);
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
  /** Last blow that reached each pixel. */
  private readonly struck = new Float64Array(W * H);
  /** Share of each sheet that outlived a change between moving and still ice. */
  private readonly rimLeft = new Float32Array(W * H).fill(1);
  private readonly biteLeft = new Float32Array(W * H).fill(1);
  private last = -NEVER;
  private level = 0;
  private moving = true;
  private clock = 0;

  clear() {
    this.bite.clear();
    this.gone.fill(0);
    this.rimLeft.fill(1);
    this.biteLeft.fill(1);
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
    const count = 8 + Math.round(6 * power);
    for (let j = 0; j < count; j++) {
      const n = (i: number) => noise(seed + j * 13 + i);
      const o = (j + 0.5) / count - 0.5;
      const spread = (side ? 84 : 104 * squeeze) * (0.6 + 0.4 * power);
      const v = at * (side ? H : W) + (o + 0.16 * (n(0) - 0.5)) * spread;
      const length = (24 + 42 * power) * (0.5 + 0.6 * n(1)) * (1 - 0.5 * abs(o));
      const fan = o * 1.5 + 0.9 * (n(2) - 0.5);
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
          (1 - far * (0.55 + 0.95 * cloud(x, y, 11, seed))) * 0.62 +
          0.07 * (noise(y * W + x) - 0.5);
        if (film > 0.04)
          patch.put(x, y, min(0.44, film), far * (14 + 46 * cloud(x, y, 7, seed + 5)));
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
        this.struck[i] = clock;
        this.biteLeft[i] = 1;
        gone[i] = clock + 0.52 + 0.24 * power + 0.2 * bite.body[i]! + 0.1 * noise(i >> 1);
      }
    this.last = clock;
    this.alive = true;
  }

  /** Moving ice follows its front. Still ice only fades, each part from its own blow. */
  private rimShown(i: number) {
    const born = this.rim.born[i]!;
    if (this.moving) return smooth(96 * this.level - born, 0, 5);
    return born < NEVER ? this.level : 0;
  }
  private biteShown(i: number) {
    const { clock } = this;
    if (!this.moving) return 1 - smooth(clock - this.struck[i]!, 0.5, 1.3);
    const gone = this.gone[i]!;
    return smooth(clock - this.bite.born[i]!, 0, 0.03) * (1 - smooth(clock, gone - 0.16, gone));
  }

  advance(clock: number, level: number, moving: boolean) {
    const { bite, rimLeft, biteLeft } = this;
    // Reducing motion changes how the ice leaves. What already thawed stays away.
    const turned = this.alive && moving !== this.moving;
    if (turned)
      for (let i = 0; i < W * H; i++) {
        rimLeft[i] = min(1, rimLeft[i]! * this.rimShown(i));
        biteLeft[i] = min(1, biteLeft[i]! * this.biteShown(i));
      }
    // Only a floor that freezes again closes the pane.
    const risen = level > this.level ? (level - this.level) / (1 - this.level) : 0;
    this.clock = clock;
    this.level = level;
    this.moving = moving;
    this.alive = level > 0 || clock - this.last < 1.36;
    if (turned)
      for (let i = 0; i < W * H; i++) {
        const rim = this.rimShown(i),
          mark = this.biteShown(i);
        rimLeft[i] = rim > 0 ? rimLeft[i]! / rim : 0;
        // Ice on its way lands at once.
        if (clock < bite.born[i]! + 0.03) biteLeft[i] = 1;
        else biteLeft[i] = mark > 0 ? biteLeft[i]! / mark : 0;
      }
    if (level === 0) rimLeft.fill(1);
    else if (risen > 0)
      for (let i = 0; i < W * H; i++) rimLeft[i]! += (1 - rimLeft[i]!) * risen;
  }

  paint(data: Uint8Array) {
    if (!this.alive) return;
    const { rim, bite, rimLeft, biteLeft, clock, level, moving } = this;
    const front = 96 * level;
    const quick = clock - this.last < 1.36;
    for (let i = 0; i < W * H; i++) {
      let body = 0,
        fresh = 0,
        a = 0;
      if (level > 0) {
        body = rim.body[i]!;
        a = min(1, rimLeft[i]! * this.rimShown(i));
        // Growth leads at the tips. Those are the brightest while they form.
        fresh = moving ? 1 - smooth(front - rim.born[i]!, 0, 9) : 0;
      }
      if (quick && bite.born[i]! < NEVER) {
        const shown = min(1, biteLeft[i]! * this.biteShown(i));
        if (shown > 0 && bite.body[i]! * shown > body * a) {
          body = bite.body[i]!;
          a = shown;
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
