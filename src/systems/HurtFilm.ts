import { DataTexture, LinearFilter, Vector4 } from "three";
import { type HurtState, type Contact, type HitMark, MARK_LIFE, sat, smooth } from "./HurtState";
import { FrostFilm } from "./FrostFilm";
import { type Gas, GasFilm } from "./GasFilm";
import { cloud, H, LiquidFilm, type Matter, noise, W } from "./LiquidFilm";

const { sin, cos, abs, min, max, sqrt, floor } = Math;
/** Rows of glass over which an effect gives way to an instrument. */
const PART = 10;

// Paint the damage mask in logical pixels. The film sampler softens the rim.
export class Film {
  readonly data = new Uint8Array(W * H * 4);
  pixel(x: number, y: number, c: number, a = 1) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const k = (y * W + x) * 4;
    this.data[k] = c >> 16;
    this.data[k + 1] = c >> 8;
    this.data[k + 2] = c;
    this.data[k + 3] = Math.round(255 * sat(a));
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
// Forged iron, old rust and the blood it drew. None of them shines.
const SPIKES = 6;
const IRON = [0x110e0f, 0x211c1c, 0x383130, 0x544a45, 0x756960];
const RUST = [0x130d0b, 0x261712, 0x40261b, 0x5a3725, 0x734b34];
const GORE = [0x1a0706, 0x330b0a, 0x4c100e, 0x641713, 0x7a2a20];
const liquids: Partial<Record<Contact, number>> = {
  claw: BLOOD,
  bite: BLOOD,
  spikes: BLOOD,
  bruise: BRUISE,
  slime: SLIME,
  toxin: TOXIN,
};
const FLAME: Gas = {
  tones: [
    [0x35110d, 0.34],
    [0x54180f, 0.62],
    [0x7b2512, 0.8],
    [0x9d3816, 0.88],
    [0xbb511d, 0.92],
    [0xcf6e29, 0.94],
    [0xdd8d3d, 0.95],
    [0xe6aa5a, 0.95],
  ],
  levels: [0.07, 0.15, 0.27, 0.4, 0.54, 0.68, 0.82, 0.95],
  rise: 104,
  curl: 40,
  cool: 1.75,
  ragged: 1,
  grain: 0.05,
  burns: true,
};
// The dead leave a cold breath, thinner than smoke.
const MIST: Gas = {
  tones: [
    [0x23272f, 0.18],
    [0x2f373d, 0.32],
    [0x414e50, 0.44],
    [0x586a67, 0.54],
    [0x72867d, 0.62],
    [0x8fa396, 0.68],
  ],
  levels: [0.05, 0.13, 0.25, 0.4, 0.58, 0.78],
  rise: 12,
  curl: 62,
  cool: 0.62,
  ragged: 0.9,
  grain: 0.06,
  burns: false,
};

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

/** A part of the screen that has to be read: left, top, right and bottom, from 0 to 1. */
export type Seat = readonly [number, number, number, number];
const NO_SEAT: Seat = [0, 0, 0, 0];

/** The matter on the glass moves in sixtieths. A faster screen shows the last one again. */
const BEAT = 1 / 60;
/** Seconds in which the glass passes from one mode of motion to the other. */
const TURN = 0.25;

/** A single reusable linear texture. Only repaint while the glass is marked. */
export class HurtFilm extends Film {
  readonly texture = new DataTexture(this.data, W, H);
  readonly params = new Vector4(0, 0, 0, 0);
  /** Centre and half size of the hearts. They sit in the scene, so the lens leaves them still. */
  readonly life = new Vector4(0, 0, -9, -9);
  /** Notices, shells and the lone heart of a small screen. */
  seats: readonly Seat[] = [];
  private hearts = NO_SEAT;
  private seated = "";
  private readonly room = new Float32Array(W * H);
  private readonly open = new Float32Array(W * H);
  private kept: number[] = [];
  private readonly liquid = new LiquidFilm();
  private readonly flame = new GasFilm(FLAME);
  /** With motion reduced, a burning blow lies over the fire of the floor. */
  private readonly flare = new GasFilm(FLAME);
  private readonly mist = new GasFilm(MIST);
  private readonly frost = new FrostFilm();
  private readonly wounds = pool(cornerLip, 40);
  private readonly bile = pool(sideLip, 640);
  private clock = 0;
  private next = 0;
  private lastHit = -1;
  private lastSpray = -1;
  private lastBeat = 0;
  private reduced = false;
  private marked = false;
  /** The glass as it was when motion was last reduced or allowed, and how far it is gone. */
  private readonly photo = new Uint8Array(W * H * 4);
  private turned = 1;
  /** The last blow of that time. */
  private past = -1;
  private readonly causes = {
    fire: { was: 0, felt: 0 },
    ice: { was: 0, felt: 0 },
    toxin: { was: 0, felt: 0 },
    vital: { was: 0, felt: 0 },
  };
  constructor() {
    super();
    matters.forEach((matter, i) => this.liquid.setMatter(i, matter));
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }
  update(s: HurtState, active: boolean, aspect = W / H) {
    const { liquid, flame, flare, mist, frost } = this;
    // A new run starts its own clock on clean glass.
    if (s.clock < this.clock) {
      this.wipe();
      for (const cause of Object.values(this.causes)) cause.was = cause.felt = 0;
      this.lastHit = this.lastSpray = this.past = -1;
      this.turned = 1;
      this.marked = false;
      this.clock = s.clock;
      this.next = 0;
    }
    const dt = s.clock - this.clock;
    // Look and cost stay the same at any refresh rate. A new blow never waits.
    const due =
      dt > 0.0145 ||
      s.clock > this.next - 0.001 ||
      !this.params.x ||
      s.reduced !== this.reduced ||
      (s.age < 0.3 && s.seed !== this.lastHit);
    if (!due) {
      this.params.set(+active, this.params.y, active ? s.toxin : 0, active ? s.fire : 0);
      return;
    }
    this.next = min(s.clock, max(this.next, s.clock - BEAT)) + BEAT;
    this.clock = s.clock;
    this.scaleX = min(1, W / (H * aspect));
    for (const layer of [liquid, flame, flare, mist, frost]) layer.scaleX = this.scaleX;
    if (active) {
      const turn = s.reduced !== this.reduced;
      if (turn) this.turn(s);
      this.pour(s, dt, turn);
      // The picture waits for a fire that lasts to take shape behind it.
      if (!flame.settling) this.turned = min(1, this.turned + dt / TURN);
    }
    const live =
      this.turned < 1 || liquid.wet || flame.alive || flare.alive || mist.alive || frost.alive;
    const enabled = active && (s.visible || live);
    this.params.set(
      +enabled,
      s.reduced ? 1 - this.turned : this.turned,
      active ? s.toxin : 0,
      active ? s.fire : 0,
    );
    if (active) this.marked = enabled;
    if (!enabled) return;
    this.data.fill(0);
    frost.paint(this.data);
    flame.paint(this.data);
    flare.paint(this.data);
    mist.paint(this.data);
    if (s.age < MARK_LIFE && s.seed !== this.past) {
      this.flush(s);
      if (s.contact === "spikes") {
        this.aim(s);
        // With motion reduced only the blood tells of the spikes.
        if (!s.reduced) this.spikes(s.age, s.seed);
      }
    }
    liquid.paint(this.data);
    if (this.turned < 1) this.dissolve();
    this.part(1 - Math.exp(-14 * dt), aspect);
    this.texture.needsUpdate = true;
  }

  private wipe() {
    for (const layer of [this.liquid, this.flame, this.flare, this.mist, this.frost]) layer.clear();
  }

  /**
   * Motion was reduced or allowed again. No layer carries its marks over: what the
   * glass shows dissolves as a picture and only causes that still last start anew.
   */
  private turn(s: HurtState) {
    this.reduced = s.reduced;
    // A blow that is still landing lands anew.
    if (s.age < 0.1) this.lastHit = -1;
    this.past = this.lastHit;
    this.turned = 1;
    this.wipe();
    const { photo, data, open } = this;
    if (!this.marked || !data.some((v, k) => v > 0 && k % 4 === 3)) return;
    photo.set(data);
    // The openings around the readouts are cut again over the mix.
    for (const i of this.kept)
      if (open[i]! < 1) photo[4 * i + 3] = min(255, data[4 * i + 3]! / (1 - open[i]!));
    this.turned = 0;
  }

  private dissolve() {
    const { photo, data, turned } = this;
    for (let k = 0; k < data.length; k += 4) {
      const old = photo[k + 3]! * (1 - turned),
        sum = old + data[k + 3]! * turned;
      data[k + 3] = sum;
      if (sum <= 0) continue;
      const f = old / sum;
      for (let c = k; c < k + 3; c++) data[c] = data[c]! + (photo[c]! - data[c]!) * f;
    }
  }

  /** Strength of a lasting cause. One that was leaving when the mode turned has to grow back. */
  private level(name: keyof HurtFilm["causes"], now: number, turn: boolean) {
    const cause = this.causes[name];
    const { was, felt } = cause;
    cause.was = now;
    if (turn && now < was) return (cause.felt = 0);
    if (felt === was || now === 0 || now === 1) return (cause.felt = now);
    return (cause.felt =
      now > was ? felt + ((1 - felt) * (now - was)) / (1 - was) : (felt * now) / was);
  }

  /** Where the hearts are drawn, or nothing while they are away. */
  seatLife(seat: Seat | null) {
    const [left, top, right, bottom] = (this.hearts = seat ?? NO_SEAT);
    if (!seat) this.life.set(0, 0, -9, -9);
    else
      this.life.set((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2);
  }

  /**
   * One rule for every effect: the paint parts around what has to be read. It runs
   * last, so no layer needs to know about the instruments. The glass clears at once
   * and closes again little by little.
   */
  private part(ease: number, aspect: number) {
    const { room, open, data } = this;
    this.survey(aspect);
    for (const i of this.kept) {
      open[i] = max(room[i]!, open[i]! + (room[i]! - open[i]!) * ease);
      data[4 * i + 3]! *= 1 - open[i]!;
    }
  }
  private survey(aspect: number) {
    const cells = [this.hearts, ...this.seats]
      .filter(([left, top, right, bottom]) => right > left && bottom > top)
      .map(([left, top, right, bottom]) => [
        floor(left * W),
        floor(top * H),
        Math.ceil(right * W),
        Math.ceil(bottom * H),
      ]);
    const key = aspect.toFixed(3) + cells.join("|");
    if (key === this.seated) return;
    this.seated = key;
    const { room, open } = this;
    // Distances are in rows, so the opening is as wide on any screen.
    const wide = (H * aspect) / W;
    room.fill(0);
    for (const [left, top, right, bottom] of cells) {
      const reach = Math.ceil(PART / wide);
      for (let y = max(0, top! - PART); y < min(H, bottom! + PART); y++)
        for (let x = max(0, left! - reach); x < min(W, right! + reach); x++) {
          const dx = max(0, left! - x, x + 1 - right!) * wide,
            dy = max(0, top! - y, y + 1 - bottom!);
          const torn = 4 * cloud(x * wide, y, 6, 51);
          const near = 1 - smooth(sqrt(dx * dx + dy * dy) + torn, 4, PART);
          room[y * W + x] = max(room[y * W + x]!, near);
        }
    }
    this.kept = [];
    for (let i = 0; i < room.length; i++) if (room[i]! + open[i]! > 0.002) this.kept.push(i);
  }

  /** Turn new blows, shots and hazards into matter on the glass, then let it move. */
  private pour(s: HurtState, dt: number, turn: boolean) {
    const { liquid, flame, flare, mist, frost } = this;
    const vital = this.level("vital", s.vital, turn),
      toxin = this.level("toxin", s.toxin, turn),
      fire = this.level("fire", s.fire, turn),
      ice = this.level("ice", s.ice, turn);
    if (vital > 0.02 && s.cleanse < 0.05) this.soak(this.wounds, vital, BLOOD);
    if (toxin > 0.02) this.soak(this.bile, toxin, TOXIN);
    if (!s.reduced) {
      // Low health bleeds once per heartbeat. A flask lets the pools go.
      const beat = s.pulse > 0.6;
      if (beat && !this.lastBeat) {
        const j = floor(s.clock * 60);
        if (vital > 0.5) this.weep(j, 2.7 + 0.9 * noise(j + 5), 16, BLOOD);
        if (toxin > 0.5) this.weep(j + 77, 3.2 + 1.3 * noise(j + 6), 62, TOXIN);
      }
      this.lastBeat = +beat;
      if (s.spray && s.sprayAge < 0.2 && s.spraySeed !== this.lastSpray) {
        this.lastSpray = s.spraySeed;
        this.recoil(s.spray, s.spraySeed);
      }
    }
    if (s.age < 0.3 && s.seed !== this.lastHit) {
      this.lastHit = s.seed;
      this.aim(s);
      const { side, sign } = this;
      // Like blood, a frontal blow opens beside the enemy's face.
      const swerve = side
        ? 0
        : (noise(s.seed * 13 + 3) > 0.5 ? 0.17 : -0.17) * (1 - abs(s.source.x));
      const at = this.center / (side ? H : W) + swerve;
      if (s.contact in liquids) {
        this.strike(s, liquids[s.contact]!);
        if (s.reduced) liquid.freeze(0.42);
      } else if (s.contact === "fire")
        (s.reduced ? flare : flame).blow(side, sign, at, s.strength, s.seed);
      else if (s.contact === "ghost") mist.blow(side, sign, at, s.strength, s.seed);
      else frost.strike(side, sign, at, s.strength, s.seed, s.clock);
    }
    liquid.advance(dt, !s.reduced);
    // Burning floor flares in short bursts, so the glass catches fire at once.
    // Each burn makes the flames jump before they settle again.
    flame.advance(dt, smooth(fire, 0, 0.42) * min(1, 0.84 + 0.3 * s.tick), !s.reduced, turn);
    flare.advance(dt, 0, !s.reduced);
    mist.advance(dt, 0, !s.reduced);
    frost.advance(s.clock, ice, !s.reduced);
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
      // Each spike opens its own wound: a few run far, the rest only well up.
      for (let j = 0; j < SPIKES; j++) {
        const { at, lean, late } = this.spike(j, seed);
        const deep = n(j + 30) ** 2;
        for (let i = 0; i < 4; i++)
          this.throwAt(
            2 + 10 * n(j * 5 + i + 50),
            at + 26 * (n(j * 5 + i + 80) - 0.5),
            lean + 1.5 * (n(j * 5 + i + 110) - 0.5),
            (i ? 8 + 26 * n(j * 5 + i + 140) : 12 + 62 * deep) * (0.5 + 0.5 * k),
            (i ? 1 + 2.2 * n(j * 5 + i + 170) : 2.2 + 2.6 * deep) * (0.6 + 0.6 * k),
            ink,
            late + 0.02 * i,
          );
      }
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

  /** Iron drives in from below and pulls back. The liquid does the rest. */
  /** Uneven forged iron, lower in the middle to leave the aim clear. */
  private spike(j: number, seed: number) {
    const n = (i: number) => noise(seed * 7 + j * 19 + i);
    const off = j - (SPIKES - 1) / 2;
    return {
      at: off * 47 + 22 * (n(1) - 0.5),
      long: (62 + 46 * n(2)) * (0.7 + 0.12 * abs(off)),
      lean: 0.07 * off + 0.16 * (n(3) - 0.5),
      wide: 9 + 5 * n(4),
      late: 0.03 * n(5),
    };
  }

  private spikes(t: number, seed: number) {
    if (t >= 0.36) return;
    for (let j = 0; j < SPIKES; j++) {
      const { at, long, lean, wide, late } = this.spike(j, seed);
      const out = smooth(t - late, 0, 0.045) * (1 - smooth(t - late, 0.12, 0.32) ** 1.5);
      const tip = long * out;
      for (let u = 0; u < tip; u++) {
        const left = tip - u;
        // A long taper that ends in a blunt, chipped point.
        const half = min(wide, wide * (left / long) ** 0.8 + 0.4);
        const from = at + lean * u;
        for (let b = Math.ceil(from - half); b <= from + half; b++) {
          const x = (b - from) / half;
          const grit = noise(531 * floor(left) + j * 87 + floor(x * 9));
          const rust = cloud(b, left, 7, seed + j);
          // Square section: one face takes the light, the other stays dark.
          let lit = x < -0.12 ? 0.62 - 0.2 * abs(x + 0.55) : 0.24 - 0.12 * x;
          lit += 0.16 * (rust - 0.5) + 0.09 * (grit - 0.5);
          // The floor swallows the base.
          lit *= 0.42 + 0.58 * smooth(u, 0, 34);
          const wet = left < long * (0.08 + 0.4 * cloud(b * 3, j * 31, 9, seed + 60));
          const tones = wet ? GORE : rust > 0.6 ? RUST : IRON;
          this.ink(u, b, tones[min(4, max(0, floor(lit * 6.5)))]!, 1);
        }
      }
    }
  }
}
