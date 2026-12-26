import { Film, H, W, noise } from "./HurtFilm";
import { sat, smooth } from "./HurtState";

const FULL = 1.78,
  // Hold opaque red through the loss score impact at 2.71 seconds.
  OPEN = 2.74,
  END = 2.88;

/** The only layer above the HUD. Keep the panel behind opaque blood until the last beat. */
export class DeathBlood extends Film {
  private time = -1;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly front = new Float32Array(W);
  private readonly folds = new Float32Array(W);
  private readonly flecks = new Float32Array(W * H);
  private readonly ridges = new Float32Array(W);
  private direction = 1;
  private soft = false;
  constructor(
    private canvas: HTMLCanvasElement,
    private cue: (sound: "heart" | "flood") => void,
    private onOpening: () => void,
  ) {
    super();
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext("2d")!;
    this.image = new ImageData(new Uint8ClampedArray(this.data.buffer), W, H);
    for (let x = 0; x < W; x++) {
      this.ridges[x] =
        6 * Math.sin(x * 0.056) + 4 * Math.sin(x * 0.13) + 2 * Math.sin(x * 0.31) + noise(x) * 2;
      for (let y = 0; y < H; y++)
        this.flecks[y * W + x] =
          noise(y * W + x) * 1.6 +
          Math.sin(x * 0.15 + Math.sin(y * 0.07 + x * 0.02) * 0.68) * 1.5 +
          Math.cos(x * 0.57 - y * 0.42);
    }
  }

  get running() {
    return this.time >= 0;
  }
  get falling() {
    return this.running && this.time < FULL;
  }
  get fall() {
    return this.soft ? 0 : smooth(this.time, 0.085, 0.76);
  }
  get roll() {
    return this.direction * this.fall;
  }
  get torchDrop() {
    return this.soft ? 0 : sat((this.time - 0.135) / 0.51) ** 2;
  }

  start(side: number) {
    this.direction = side > 0 ? -1 : 1;
    this.time = 0;
    this.canvas.hidden = false;
  }
  clear() {
    this.time = -1;
    this.canvas.hidden = true;
    this.ctx.clearRect(0, 0, W, H);
  }
  skip() {
    if (this.time < FULL) return;
    if (this.time < OPEN) this.onOpening();
    this.clear();
  }
  step(dt: number, reduced: boolean) {
    if (!this.running) return;
    const prev = this.time;
    const t = (this.time += dt);
    this.soft = reduced;
    if (prev < 0.34 && t >= 0.34) this.cue("flood");
    if (prev < FULL && t >= FULL) this.cue("heart");
    if (prev < OPEN && t >= OPEN) this.onOpening();
    if (t >= END) {
      this.clear();
      return;
    }
    const release = smooth(t, OPEN, END);
    this.canvas.style.opacity = String((reduced ? smooth(t, 0.18, FULL) : 1) * (1 - release));
    if (reduced) {
      this.ctx.fillStyle = "#9e0310";
      this.ctx.fillRect(0, 0, W, H);
      return;
    }
    this.draw(t, release);
    this.ctx.putImageData(this.image, 0, 0);
  }

  private draw(t: number, release: number) {
    const flow = sat((t - 0.31) / (FULL - 0.31));
    const surge = sat((flow - 0.16) / 0.84) ** 1.66;
    const beat = sat(1 - Math.abs(t - FULL - 0.115) * 8);
    this.data.fill(0);
    for (let x = 0; x < W; x++) {
      const ridge = this.ridges[x]!;
      this.front[x] = -24 + surge * (H + 74) + ridge * 1.45;
      this.folds[x] = 0;
    }
    // Thin rivulets move first. They swell, coalesce and disappear under the sheet.
    for (let j = 0; j < 68; j++) {
      const x = Math.round((W * (j + noise(j) * 0.88)) / 68);
      const f = sat((flow - noise(j + 85) * 0.33) * 1.6);
      const v = noise(j + 201);
      const foot = -24 + surge * (H + 74) + this.ridges[x]! * 1.45 + f * (12 + 103 * v * v);
      const r = 0.8 + f * (0.7 + v * 2 + surge * 11);
      for (let p = Math.max(0, Math.ceil(x - r * 4)); p <= Math.min(W - 1, x + r * 4); p++) {
        const a = Math.abs(x - p) / r;
        const cap = a < 1 ? foot + r * Math.sqrt(1 - a * a) : -100;
        const run = foot - r * 1.32 - Math.sqrt(a) * 16 - a * a * 10;
        this.front[p] = Math.max(this.front[p]!, cap, run);
        this.folds[p] = Math.max(this.folds[p]!, f * (1 - a * 0.25) * v);
      }
      if (f > 0 && f < 1 && j % 3 !== 0) this.drop(x, foot + 7 + f * f * 79 * v, 1 + v * 1.4, 2);
    }
    const solid = smooth(flow, 0.83, 1) * (1 - smooth(release, 0, 0.38));
    for (let x = 0; x < W; x++) {
      const tip = this.front[x]!,
        fold = this.folds[x]!,
        drain = release * (H + 59 + this.ridges[x]! * 2 - fold * 50);
      const rim = Math.min(this.front[Math.max(0, x - 2)]!, this.front[Math.min(W - 1, x + 2)]!);
      for (let y = 0; y < Math.min(H, tip); y++) {
        const n = this.flecks[((y + H - Math.floor(surge * H)) % H) * W + x]!;
        if (y < drain + n * release * 3) continue;
        const d = Math.min(tip - y, Math.max(2, rim - y + 3), release > 0 ? y - drain : 1000);
        const depth = d + n;
        const wine =
          depth < 1
            ? 0x23000b
            : depth < 3
              ? 0x520308
              : depth < 6
                ? 0x990613
                : depth < 8 && n > 1.9
                  ? 0xff9571
                  : depth < 11
                    ? 0xb80d15
                    : depth < 18
                      ? 0x72020a
                      : 0x52020a;
        // Light follows the thickness of each vertical stream.
        const band = Math.round(5 * (fold - 0.7) + n * 0.92) * 5 + fold * 19;
        const red = (wine >> 16) + band;
        const r = Math.round(
          Math.max(21, Math.min(255, red * (1 - solid) + (158 + beat * 25) * solid - 53 * release)),
        );
        this.pixel(
          x,
          y,
          (r << 16) |
            (Math.round(((wine >> 8) & 255) * (1 - solid) + 3 * solid) << 8) |
            Math.round((wine & 255) * (1 - solid) + 16 * solid),
        );
      }
    }
  }
}
