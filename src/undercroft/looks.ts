import type { RoomBeatKind } from "../dungeon/types";
import type { BiomeId } from "../systems/BiomeIdentity";

/** One stone cell beside the floor, ready for a few strokes of the pen. */
export interface HatchCell {
  x: number;
  y: number;
  /** Pixel centre of the cell. */
  px: number;
  py: number;
  /** Pixels per cell. */
  s: number;
  /** Cells between here and the nearest floor, 1 to 3. */
  far: number;
  /** Stable random value for this cell, 0 to 1. */
  h: number;
  floor(x: number, y: number): boolean;
}

export type Pen = CanvasRenderingContext2D;
type Hatch = (c: Pen, cell: HatchCell) => void;
/** Strokes on a floor cell. `x` and `y` are its upper left corner in pixels. */
type FloorMark = (c: Pen, x: number, y: number, s: number, h: number) => void;

export interface Look {
  /** Paper tone as RGB. */
  paper: readonly [number, number, number];
  light: string;
  ink: string;
  /** Second ink. Its red channel must differ from `ink`: the print keeps only two tones. */
  faint: string;
  route: string;
  wash: Partial<Record<RoomBeatKind, string>>;
  liquid: string;
  rim: "torn" | "burnt" | "cut";
  hatch: Hatch;
  mark: FloorMark;
}

const line = (c: Pen, x0: number, y0: number, x1: number, y1: number): void => {
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
};
const ring = (c: Pen, x: number, y: number, r: number, from = 0, to = 7): void => {
  c.moveTo(x + Math.cos(from) * r, y + Math.sin(from) * r);
  c.arc(x, y, r, from, to);
};
/** Unit direction that leaves the wall, away from the floor. */
function outward({ x, y, floor }: HatchCell): [number, number] {
  return [
    Number(floor(x - 1, y)) - Number(floor(x + 1, y)),
    Number(floor(x, y - 1)) - Number(floor(x, y + 1)),
  ];
}

// Ancient: woven groups of three strokes.
const weave: Hatch = (c, { x, y, px, py, s, far, h }) => {
  if (far > 2 || (x + y) % 2) return;
  const a = Math.floor(h * 6) * 0.524,
    ca = Math.cos(a) * s * 0.95,
    sa = Math.sin(a) * s * 0.95;
  for (let k = -1; k <= 1; k++) {
    const ox = -Math.sin(a) * k * s * 0.55,
      oy = Math.cos(a) * k * s * 0.55;
    line(c, px + ox - ca, py + oy - sa, px + ox + ca, py + oy + sa);
  }
};
// Molten: licks of fire, always upward.
const flames: Hatch = (c, { px, py, s, far, h }) => {
  if (far > 2 || h > 0.62) return;
  const l = s * (1.5 - far * 0.35),
    b = (h - 0.3) * s * 2;
  c.moveTo(px, py + l);
  c.quadraticCurveTo(px + b, py + l * 0.2, px - b * 0.6, py - l * 1.1);
};
// Frost: splinters straight out of the wall.
const splinters: Hatch = (c, cell) => {
  const { px, py, s, far, h } = cell;
  if (far !== 1) return;
  const [dx, dy] = outward(cell),
    l = s * (0.7 + h * h * 3);
  for (const [o, k] of [
    [-0.25, 1],
    [0.25, 0.45],
  ] as const)
    line(
      c,
      px - dx * s * 0.4 + dy * o * s,
      py - dy * s * 0.4 + dx * o * s,
      px + dx * l * k,
      py + dy * l * k,
    );
};
// Grim: rows of small crosses, the plan of a full graveyard.
const crosses: Hatch = (c, { x, y, px, py, s, far, h }) => {
  if (far > 2 || (x + y * 2) % 3 || h > 0.85) return;
  line(c, px, py - s, px, py + s);
  line(c, px - s * 0.6, py - s * 0.35, px + s * 0.6, py - s * 0.35);
};
// Verdant: bent stems with one leaf.
const stems: Hatch = (c, { px, py, s, far, h }) => {
  if (far > 2 || h > 0.55) return;
  const side = h > 0.27 ? 1 : -1,
    l = s * (1.6 - far * 0.3);
  c.moveTo(px, py + l * 0.6);
  c.quadraticCurveTo(px + side * s * 0.9, py, px + side * s * 0.2, py - l);
  ring(c, px + side * s * 0.95, py - s * 0.15, s * 0.38);
};
// Ash: grains that thin out with distance.
const grains: Hatch = (c, { px, py, s, far, h }) => {
  if (far > 3 || h * far > 1.15) return;
  line(c, px, py, px + 0.1, py);
  if (far === 1) line(c, px + s * 0.5, py - s * 0.4, px + s * 0.5 + 0.1, py - s * 0.4);
};
// Iron: riveted plates with staggered seams.
const plates: Hatch = (c, { x, y, px, py, s, far }) => {
  if (far > 2) return;
  if (y % 2 === 0) line(c, px - s / 2, py - s / 2, px + s / 2, py - s / 2);
  if ((x + (y >> 1) * 2) % 4 === 0) line(c, px - s / 2, py - s / 2, px - s / 2, py + s / 2);
};
// Obsidian: broken triangles.
const shards: Hatch = (c, { px, py, s, far, h }) => {
  if (far > 2 || h > 0.5) return;
  const a = h * 25,
    l = s * (1.5 - far * 0.35);
  c.moveTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
  c.lineTo(px + Math.cos(a + 2.4) * l * 0.6, py + Math.sin(a + 2.4) * l * 0.6);
  c.lineTo(px + Math.cos(a + 3.6) * l, py + Math.sin(a + 3.6) * l);
};
// Sunken: tide lines that follow the rows.
const tide: Hatch = (c, { x, y, px, py, s, far, h }) => {
  if (far > 3 || (y + (far > 2 ? 1 : 0)) % 2 || (far > 1 && h > 0.72)) return;
  const up = x % 2 ? 0.45 : -0.45;
  c.moveTo(px - s / 2, py);
  c.quadraticCurveTo(px, py + up * s, px + s / 2, py);
};
// Fungal: caps and spores.
const caps: Hatch = (c, { px, py, s, far, h }) => {
  if (far > 3 || h > 0.42) return;
  if (far === 3 || h < 0.18) ring(c, px, py, s * 0.28);
  else {
    ring(c, px, py, s * 0.72, Math.PI, Math.PI * 2);
    line(c, px - s * 0.72, py, px + s * 0.72, py);
    line(c, px, py, px, py + s * 0.8);
  }
};
// Backrooms: the same wallpaper everywhere.
const wallpaper: Hatch = (c, { x, y, px, py, s, far }) => {
  if (far > 3 || x % 2) return;
  if (y % 3) line(c, px, py - s / 2, px, py + s / 2);
  else {
    c.moveTo(px - s * 0.6, py + s * 0.3);
    c.lineTo(px, py - s * 0.4);
    c.lineTo(px + s * 0.6, py + s * 0.3);
  }
};

const slabs: FloorMark = (c, x, y, s, h) => {
  if (h >= 0.22) return;
  line(c, x + s * 0.2, y, x + s, y);
  if (h < 0.1) line(c, x, y, x, y + s * 0.7);
};
const cracks: FloorMark = (c, x, y, s, h) => {
  if (h >= 0.13) return;
  c.moveTo(x, y + s * 0.8);
  c.lineTo(x + s * 0.5, y + s * 0.3);
  c.lineTo(x + s * 0.8, y + s * 0.6);
  c.lineTo(x + s * 1.4, y + s * 0.1);
};
const glaze: FloorMark = (c, x, y, s, h) => {
  if (h >= 0.11) return;
  line(c, x, y + s, x + s, y);
  line(c, x + s * 0.5, y + s, x + s, y + s * 0.5);
};
const tufts: FloorMark = (c, x, y, s, h) => {
  if (h >= 0.12) return;
  line(c, x + s * 0.5, y + s, x + s * 0.5, y + s * 0.3);
  line(c, x + s * 0.5, y + s, x + s * 0.1, y + s * 0.5);
  line(c, x + s * 0.5, y + s, x + s * 0.9, y + s * 0.5);
};
const specks: FloorMark = (c, x, y, s, h) => {
  if (h < 0.16) line(c, x + s * h * 5, y + s * 0.5, x + s * h * 5 + 1, y + s * 0.5);
};
const ripples: FloorMark = (c, x, y, s, h) => {
  if (h >= 0.12) return;
  c.moveTo(x, y + s * 0.5);
  c.quadraticCurveTo(x + s * 0.5, y, x + s, y + s * 0.5);
  c.quadraticCurveTo(x + s * 1.5, y + s, x + s * 2, y + s * 0.5);
};

export const LOOKS: Record<BiomeId, Look> = {
  ancient: {
    paper: [190, 172, 134],
    light: "#d8c9a3",
    ink: "#1b140e",
    faint: "#5c4a33",
    route: "#a3231a",
    wash: { arena: "#b8452f", treasure: "#c08a1e", stone: "#7d5a8c", safe: "#8c8a4a" },
    liquid: "#8f9a86",
    rim: "torn",
    hatch: weave,
    mark: slabs,
  },
  molten: {
    paper: [38, 27, 23],
    light: "#4a332a",
    ink: "#f0cfa4",
    faint: "#a5673f",
    route: "#ff7a2e",
    wash: { arena: "#a83218", treasure: "#a87a1c", stone: "#77508a", safe: "#6b5a44" },
    liquid: "#d4541a",
    rim: "burnt",
    hatch: flames,
    mark: cracks,
  },
  frost: {
    paper: [178, 180, 177],
    light: "#dfe1dd",
    ink: "#1a1c1f",
    faint: "#5f6466",
    route: "#a8202c",
    wash: { arena: "#b04a4a", treasure: "#b08c2c", stone: "#77628c", safe: "#8f9a88" },
    liquid: "#a9bcc4",
    rim: "torn",
    hatch: splinters,
    mark: glaze,
  },
  grim: {
    paper: [134, 128, 124],
    light: "#b9b2a8",
    ink: "#141110",
    faint: "#4d4542",
    route: "#8e1420",
    wash: { arena: "#9c3a34", treasure: "#a37a2a", stone: "#6a5478", safe: "#7f7c62" },
    liquid: "#6f7d72",
    rim: "torn",
    hatch: crosses,
    mark: specks,
  },
  verdant: {
    paper: [160, 158, 112],
    light: "#cfcb95",
    ink: "#181c0e",
    faint: "#4f5a2c",
    route: "#a62a16",
    wash: { arena: "#b04a2c", treasure: "#c29420", stone: "#76578a", safe: "#8b9450" },
    liquid: "#8fa27c",
    rim: "torn",
    hatch: stems,
    mark: tufts,
  },
  ash: {
    paper: [142, 136, 130],
    light: "#c4bdb4",
    ink: "#171514",
    faint: "#5a5350",
    route: "#b8401c",
    wash: { arena: "#b05232", treasure: "#ab8236", stone: "#6f5f80", safe: "#8b8676" },
    liquid: "#8d8a88",
    rim: "burnt",
    hatch: grains,
    mark: cracks,
  },
  iron: {
    paper: [150, 122, 100],
    light: "#c8ab8c",
    ink: "#170f0b",
    faint: "#5e3c28",
    route: "#8f1a12",
    wash: { arena: "#a8402a", treasure: "#c0902c", stone: "#6e5480", safe: "#8c7f5c" },
    liquid: "#7c7a70",
    rim: "cut",
    hatch: plates,
    mark: slabs,
  },
  obsidian: {
    paper: [30, 25, 34],
    light: "#3c3344",
    ink: "#ded0e4",
    faint: "#84708f",
    route: "#ff5b45",
    wash: { arena: "#96303a", treasure: "#94722a", stone: "#6f55a0", safe: "#565060" },
    liquid: "#5b3f78",
    rim: "burnt",
    hatch: shards,
    mark: cracks,
  },
  sunken: {
    paper: [122, 142, 134],
    light: "#b3c4b9",
    ink: "#0e1716",
    faint: "#3d5550",
    route: "#9c2a1c",
    wash: { arena: "#a8503c", treasure: "#b0923c", stone: "#665a86", safe: "#84907a" },
    liquid: "#6f9a9a",
    rim: "torn",
    hatch: tide,
    mark: ripples,
  },
  fungal: {
    paper: [172, 148, 152],
    light: "#d6bdbb",
    ink: "#24121c",
    faint: "#6d4458",
    route: "#a0202e",
    wash: { arena: "#b04848", treasure: "#bd8c34", stone: "#76509a", safe: "#94886c" },
    liquid: "#a98a9c",
    rim: "torn",
    hatch: caps,
    mark: specks,
  },
  backrooms: {
    paper: [196, 178, 104],
    light: "#e2d38c",
    ink: "#2a220c",
    faint: "#7d6a2c",
    route: "#b02a18",
    wash: { arena: "#bd5a30", treasure: "#c98e14", stone: "#80608c", safe: "#a39c50" },
    liquid: "#b5ab72",
    rim: "cut",
    hatch: wallpaper,
    mark: specks,
  },
};
