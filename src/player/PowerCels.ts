// Painted in a 270-line frame. Keys are held for whole cels, with a single
// stretched drawing between the tucked and extended poses.
const fire = [
  "#35142b",
  "#741833",
  "#b32b30",
  "#ef4721",
  "#ff8122",
  "#ffc03c",
  "#ffe68b",
  "#fffee3",
];
const frost = ["#191336", "#403075", "#7251ae", "#728be0", "#5ddde4", "#a8fcfa", "#f4ffff"];
type Paint = (index: number, ...points: number[]) => void;

function painter(ctx: CanvasRenderingContext2D, palette: string[]): Paint {
  return (index, ...points) => {
    ctx.fillStyle = palette[index]!;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2)
      ctx.lineTo(Math.round(points[i]!), Math.round(points[i + 1]!));
    ctx.closePath();
    ctx.fill();
  };
}

// Each key gives wrist and outermost primary in shoulder space.
const wings = [
  [17, -17, 9, 21],
  [25, -33, 8, -56],
  [29, -32, 39, -77],
  [41, -19, 84, -61],
  [48, -10, 102, -36],
  [45, 6, 89, 35],
  [26, 13, 48, 58],
] as const;
function wing(ctx: CanvasRenderingContext2D, draw: Paint, key: number) {
  const [x, y, tipX, tipY] = wings[key]!;
  const tx = tipX - x,
    ty = tipY - y;
  const length = Math.hypot(tx, ty);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(ty, tx));
  ctx.scale(length / 50, 1);
  // Primaries curl back against the stroke, flame barbs trail the tips.
  for (let i = 6; i >= 0; i--) {
    ctx.save();
    ctx.rotate(i * 0.184);
    const h = 50 - i * 2 + (i === 1 ? 2 : 0);
    draw(1, -7, -4, 14, -6, h - 11, -5, h, -11, h - 4, -2, h - 12, 4, 17, 9, -5, 7);
    draw(3, 0, -3, h - 15, -4, h - 5, -6, h - 9, -1, h - 17, 4, 9, 7);
    draw(5, 0, -3, 14, -5, h - 12, -5, h - 3, -9, h - 9, -3, h - 22, 1, 13, 2);
    draw(6, 8, -4, h - 15, -5, h - 9, -6, h - 17, -3, 11, -1);
    draw(2, 15, 6, h - 18, 1, h - 25, 5);
    if (i % 2 === 0) draw(4, h - 5, 1, h + 5, -6, h + 1, -1, h - 3, 1);
    ctx.restore();
  }
  ctx.restore();
  draw(1, -5, -1, x - 7, y - 5, x + 6, y - 5, x + 12, y + 9, x + 6, y + 20, 16, 16, 8, 23, 2, 16);
  draw(
    3,
    0,
    -2,
    x - 4,
    y - 7,
    x + 6,
    y - 5,
    x + 9,
    y + 6,
    x + 1,
    y + 3,
    x - 1,
    y + 13,
    x - 9,
    y + 9,
    13,
    14,
  );
  draw(
    5,
    1,
    2,
    x - 8,
    y - 7,
    x + 3,
    y - 7,
    x + 9,
    y,
    x + 1,
    y - 2,
    x - 5,
    y + 1,
    x - 9,
    y + 7,
    x - 13,
    y + 4,
    9,
    11,
  );
  draw(7, 4, 1, x - 7, y - 7, x + 1, y - 6, x - 8, y - 4, 12, 1);
  for (let i = 0; i < 4; i++) {
    const a = 7 + ((x - 6) * i) / 4,
      b = 3 + (y * i) / 4;
    draw(2, a, b + 3, a + 9, b + 5, a + 12, b + 14, a + 4, b + 10);
    draw(4, a, b, a + 7, b, a + 10, b + 8, a + 3, b + 5);
    draw(6, a, b, a + 5, b, a + 7, b + 3, a + 1, b + 2);
  }
}

function bird(ctx: CanvasRenderingContext2D, t: number, reduced: boolean) {
  const draw = painter(ctx, fire);
  const frame = reduced ? 5 : Math.floor(t * 16);
  const key = [0, 0, 1, 2, 3, 3, 4, 4, 4, 5, 6, 5, 3, 2, 2, 2][frame] ?? 2;
  const rise = Math.max(0, frame - 8);
  const curl = frame % 4;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1.16 - t) * 4);
  ctx.translate(0, reduced ? 0 : frame < 3 ? 39 - frame * 10 : 9 - rise * rise * 3.15);
  const scale = reduced ? 0.66 : frame < 3 ? 0.34 + frame * 0.16 : frame === 3 ? 1.16 : 1;
  ctx.scale(scale, scale);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    // Long split train, glowing at the root and dark at the trailing edge.
    const s = 3 * curl;
    // Flame pennants follow the last two poses of the train.
    const drift = 8 * Math.sin(frame * 0.94 + side);
    draw(
      2,
      4,
      15,
      22,
      29,
      38 + drift,
      33,
      50,
      28,
      42,
      37,
      32 + drift,
      40,
      39,
      49,
      53,
      56,
      34,
      53,
      22,
      44,
      20,
      35,
    );
    draw(
      4,
      7,
      20,
      20,
      28,
      34 + drift,
      35,
      46,
      31,
      39,
      37,
      29 + drift,
      38,
      33,
      47,
      45,
      53,
      31,
      47,
      24,
      35,
    );
    draw(6, 8, 21, 26, 31, 38 + drift, 35, 28 + drift, 36, 24, 33, 29, 41);
    draw(4, 42, 45, 51, 47, 60 + drift, 56, 53, 51, 47, 51);
    draw(1, -3, 12, 14, 16, 23 + s, 36, 34 + s, 43, 19 + s, 42, 23, 56, 10, 43, 12, 32, 0, 28);
    draw(3, 1, 15, 10, 16, 16 + s, 32, 30 + s, 41, 16 + s, 38, 19, 49, 7, 39);
    draw(5, 0, 14, 9, 20, 14 + s, 33, 11, 30, 15, 40, 3, 31);
    if (frame < 15) wing(ctx, draw, reduced ? 3 : key);
    ctx.restore();
  }
  draw(2, -11, 19, -6, 31, -13, 48, -9, 66, 0, 84, -1, 61, 13, 45, 9, 27, 12, 11);
  draw(4, -8, 20, -2, 31, -9, 49, -1, 69, -1, 55, 9, 42, 7, 22);
  draw(6, -6, 14, 0, 27, -5, 44, -2, 51, 5, 38, 5, 22);
  // Breast, swept neck and crest. The beak and eye stay dark against gold.
  draw(
    0,
    -13,
    -27,
    1,
    -28,
    13,
    -32,
    8,
    -21,
    2,
    -17,
    12,
    -3,
    12,
    14,
    5,
    25,
    1,
    31,
    -12,
    21,
    -17,
    4,
    -12,
    -10,
    -17,
    -18,
    -23,
    -17,
    -20,
    -23,
  );
  draw(
    2,
    -12,
    -25,
    -3,
    -29,
    6,
    -38,
    5,
    -29,
    21,
    -37,
    14,
    -25,
    5,
    -20,
    14,
    -19,
    6,
    -13,
    15,
    -6,
    5,
    -6,
    12,
    1,
    11,
    14,
    3,
    27,
    -10,
    18,
    -15,
    6,
    -8,
    -13,
  );
  draw(
    4,
    -13,
    -25,
    -3,
    -28,
    4,
    -34,
    1,
    -27,
    17,
    -34,
    7,
    -24,
    -1,
    -21,
    9,
    -19,
    1,
    -14,
    10,
    -8,
    3,
    -7,
    9,
    2,
    6,
    14,
    2,
    25,
    -11,
    15,
    -13,
    3,
    -7,
    -15,
  );
  draw(
    6,
    -14,
    -25,
    -1,
    -27,
    9,
    -29,
    0,
    -24,
    -5,
    -20,
    2,
    -17,
    -4,
    -15,
    4,
    -9,
    -1,
    -8,
    6,
    4,
    0,
    1,
    4,
    16,
    -1,
    11,
    -3,
    20,
    -11,
    10,
    -11,
    0,
    -6,
    -13,
  );
  draw(
    7,
    -10,
    -24,
    -1,
    -26,
    -8,
    -21,
    -9,
    -12,
    -6,
    -6,
    -8,
    1,
    -3,
    9,
    -9,
    7,
    -12,
    0,
    -8,
    -14,
    -15,
    -21,
  );
  draw(1, -19, -23, -14, -24, -7, -21, -14, -18, -21, -18, -23, -15);
  draw(5, -21, -22, -15, -23, -16, -20, -21, -19, -23, -16);
  draw(0, -16, -23, -3, -25, -11, -19, -15, -20);
  draw(7, -14, -23, -10, -23, -12, -20);
  draw(3, -16, 4, -10, 12, -7, 20, -14, 15, -12, 19, -17, 15);
  ctx.restore();
}

function feather(ctx: CanvasRenderingContext2D, t: number, i: number) {
  const draw = painter(ctx, fire);
  const side = i % 2 === 1 ? -1 : 1;
  const k = t - i * 0.065;
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1.68 - t) * 3);
  ctx.translate(
    side * (32 + 76 * k + Math.sin(k * 8 + i) * 13),
    -9 - 112 * k + 136 * k * k + i * 6,
  );
  ctx.rotate(side * (k * 4 + i));
  ctx.scale(1 - i * 0.12, 1 - i * 0.12);
  draw(2, -2, 8, -5, -3, -2, -11, 6, -16, 3, -8, 5, -9, 2, 2);
  draw(4, -1, 8, -3, 0, 1, -10, 6, -16, 0, -3, 3, -6);
  draw(6, -4, 13, -1, -1, 4, -12, 0, 0);
  ctx.restore();
}

function plate(ctx: CanvasRenderingContext2D, t: number, i: number, reduced: boolean) {
  const draw = painter(ctx, frost);
  const k = Math.max(0, t - 9.97 - i * 0.007);
  const glint = Math.floor((t * 7 + i * 2.9) % 17);
  const burst = Math.max(0, 1 - t * 2.55);
  const strain = Math.max(0, t - 8);
  ctx.save();
  if (!reduced) {
    ctx.translate(
      -i * burst * 6 - k * (55 + 9 * i) - Math.min(1, Math.max(0, (t - i - 0.66) * 3)) * 11,
      k * k * 620 - 105 * k,
    );
    ctx.rotate(k * (i % 2 ? 2.5 : -2) + Math.sin(i * 5) * 0.32);
  }
  ctx.globalAlpha *= Math.min(1, Math.max(0, (10.58 - t) * 3));
  draw(0, -5, -74, 22, -56, 35, -35, 32, -19, 57, 3, 36, 25, 29, 46, 11, 65, -5, 62);
  draw(2, -5, -69, 19, -55, 32, -34, 29, -17, 53, 3, 34, 24, 24, 45, 8, 62, -5, 60);
  draw(1, -5, -64, 15, -51, 17, -19, 4, -1, 31, 23, 10, 49, -5, 51);
  draw(3, 4, -4, 30, -32, 26, -14, 51, 2, 27, 0, 16, 7, 30, 22);
  draw(4, 16, -52, 30, -33, 9, -19, 19, -33);
  draw(4, 13, 6, 27, 3, 50, 4, 30, 8, 19, 24);
  draw(5, 22, -16, 34, -7, 54, 2, 41, 0);
  draw(6, 19, -55, 32, -35, 32, -27, 27, -36);
  draw(5, 51, 4, 35, 22, 24, 44, 31, 20);
  draw(3, 4, 56, 14, 32, 24, 20, 20, 40);
  draw(2, 0, -30, 13, -39, 11, -21, 3, -9);
  draw(4, 4, 18, 17, 28, 8, 28);
  // Hoarfrost grows along the planes and sheds one spur per second.
  if (t < i + 1) {
    ctx.save();
    const f = Math.min(1, t * 2.8);
    ctx.translate(24, 1);
    ctx.rotate(i % 2 === 0 ? -0.62 : 0.39);
    ctx.scale(f, f);
    draw(0, -7, 4, 19, -2, 38, -19, 32, -5, 51, -8, 24, 6, 0, 9);
    draw(3, -6, 2, 20, -2, 37, -17, 27, -3, 48, -7, 22, 4, 0, 7);
    draw(5, 4, 3, 23, -2, 33, -13, 26, -2, 45, -6, 20, 1);
    draw(4, 0, 2, 16, 0, 29, 12, 17, 6, 10, 7);
    draw(6, 10, 0, 18, -18, 16, -4, 27, -5, 16, 1);
    if (glint < 6 && !reduced)
      draw(6, 21, -1, 27, -5, 30, -12, 31, -6, 38, -6, 31, -3, 30, 4, 28, -3);
    ctx.restore();
  }
  if (glint < 3 && !reduced) {
    const y = glint * 13 - 22;
    draw(6, 3, y + 12, 29, y - 7, 22, y + 3, 8, y + 13);
    draw(5, 6, y + 18, 19, y + 10, 10, y + 18);
  }
  if (strain > i * 0.1) {
    draw(6, 4, -48, 11, -23, 6, -11, 31, 4, 17, 17, 27, 30, 12, 17, 26, 4, 3, -9, 8, -24);
    draw(0, 9, -12, 26, -17, 17, -12, 27, 1);
  }
  ctx.restore();
}

function bloom(ctx: CanvasRenderingContext2D, t: number) {
  const draw = painter(ctx, frost);
  const size = t < 0.14 ? 0.35 + t * 4.7 : 1 + Math.min(0.4, t - 0.14);
  ctx.save();
  ctx.scale(size, size);
  ctx.globalAlpha = Math.min(1, Math.max(0, (0.48 - t) * 4));
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.save();
    ctx.translate(Math.max(0, t - 0.18) ** 2 * 1600, 0);
    draw(1, 0, 0, 14, -9, 27, -8, 45, 0, 27, 8, 13, 10);
    draw(3, 2, 0, 16, -7, 27, -7, 42, 0, 17, 7);
    draw(5, 2, 0, 17, -4, 40, 0, 13, 2);
    draw(6, 11, 0, 29, -15, 22, -5, 44, 0, 21, 1, 31, 16);
    ctx.restore();
  }
  ctx.restore();
}

export class PowerCels {
  private readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d")!;
  private last = "";
  constructor(scene: HTMLCanvasElement) {
    this.canvas.height = 270;
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated";
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.hidden = true;
    scene.after(this.canvas);
  }
  paint(ice: number, fire: number, reduced: boolean) {
    const { canvas, ctx } = this;
    if (ice < 0 && (fire < 0 || fire >= 1.67)) {
      canvas.hidden = true;
      this.last = "";
      return;
    }
    const width = Math.round((canvas.height * innerWidth) / innerHeight);
    const key = [width, Math.floor(ice * 16), Math.floor(fire * 16), reduced].join(",");
    if (key === this.last) return;
    this.last = key;
    canvas.hidden = false;
    if (canvas.width !== width) canvas.width = width;
    ctx.clearRect(0, 0, width, 270);
    ctx.save();
    ctx.translate(Math.floor(width / 2), 135);
    if (ice >= 0) {
      if (ice < 0.48 && !reduced) bloom(ctx, ice);
      if (!reduced) {
        const draw = painter(ctx, frost);
        for (let i = 0; i < 10; i++) {
          const t = ice - i - 0.87;
          if (t < 0 || t > 0.69) continue;
          ctx.save();
          ctx.scale(i % 2 === 0 ? 1 : -1, 1);
          ctx.translate(
            -width / 2 + 36 + 88 * t,
            Math.floor(i / 2) * 65 - 121 + 490 * t * t - 93 * t,
          );
          ctx.globalAlpha = Math.min(1, (0.69 - t) * 3);
          ctx.rotate(6 * t + i);
          draw(1, -4, 2, 1, -14, 6, -5, 3, 10);
          draw(3, -3, 1, 1, -13, 4, -6, 3, 8);
          draw(5, 1, -13, 4, -5, 3, 7, 1, 0);
          draw(4, -10, -6, -6, -10, -7, -2);
          ctx.restore();
        }
      }
      for (const sign of [-1, 1]) {
        ctx.save();
        ctx.scale(sign, 1);
        ctx.translate(-width / 2, 0);
        ctx.globalAlpha = Math.min(1, ice * 5) * (reduced ? 0.52 : 0.92);
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.translate(-8 + (i === 0 ? 13 : 0), i * 65 - 121 + sign * 13);
          ctx.scale(Math.min(1, width / 400) * (0.68 + 0.29 * Math.cos(i * 1.57)), 0.85);
          plate(ctx, ice, 2 * i + (sign === 1 ? 0 : 1), reduced);
          ctx.restore();
        }
        ctx.restore();
      }
    }
    if (fire >= 0 && fire < 1.67) {
      if (fire < 1.16) bird(ctx, fire, reduced);
      if (!reduced) for (let i = 0; i < 5; i++) feather(ctx, fire - 0.42, i);
    }
    ctx.restore();
  }
}
