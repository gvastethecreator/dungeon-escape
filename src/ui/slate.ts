import { activePlan } from "./Patina";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";

/** Each adjoining cut shares its end point, even on an incremental fog update. */
export function cutWalls(
  c: CanvasRenderingContext2D,
  d: DungeonData,
  x: number,
  y: number,
  ox: number,
  oy: number,
  s: number,
) {
  if (s >= 6) {
    // A survey point keeps a newly seen stretch legible even in a room with no walls in sight.
    c.fillRect(Math.round(ox + (x + 0.5) * s), Math.round(oy + (y + 0.5) * s), 1, 1);
  }
  const grid = d.grid;
  const cut = (a: number, b: number, u: number, v: number) => {
    const sway = Math.min(1.1, Math.max(0, s - 2) * 0.14);
    const nick = (i: number, j: number) => (((i * 71 + j * 53 + i * j * 7) & 15) / 15 - 0.5) * sway;
    c.moveTo(ox + a * s + nick(a, b), oy + b * s + nick(b, a));
    c.lineTo(ox + u * s + nick(u, v), oy + v * s + nick(v, u));
  };
  if (grid[y - 1]?.[x] !== FLOOR) cut(x, y, x + 1, y);
  if (grid[y + 1]?.[x] !== FLOOR) cut(x, y + 1, x + 1, y + 1);
  if (grid[y]?.[x - 1] !== FLOOR) cut(x, y, x, y + 1);
  if (grid[y]?.[x + 1] !== FLOOR) cut(x + 1, y, x + 1, y + 1);
}
export function beginCuts(c: CanvasRenderingContext2D, s: number, colors = activePlan) {
  c.strokeStyle = colors.ink;
  c.fillStyle = colors.survey;
  c.lineCap = "square";
  c.lineWidth = Math.min(2.6, Math.max(1, s * 0.24));
  c.beginPath();
}

/** An open arch has two jambs and a lintel, distinct from the barred exit. */
export function doorway(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  const span = Math.max(5, Math.round(size));
  const u = Math.max(1, Math.round(span * 0.22));
  const l = Math.round(x - span / 2);
  const t = Math.round(y - span / 2);
  c.fillStyle = activePlan.field;
  c.fillRect(l, t, span, span);
  c.fillStyle = color;
  c.beginPath();
  c.rect(l + u, t, span - 2 * u, u);
  c.rect(l, t + u, u, span - u);
  c.rect(l + span - u, t + u, u, span - u);
  c.fill();
}

/** Use the same complete plate for the presentation and a revealed floor. */
export function drawFloor(
  c: CanvasRenderingContext2D,
  dungeon: DungeonData,
  ox: number,
  oy: number,
  size: number,
  colors = activePlan,
) {
  beginCuts(c, size, colors);
  for (let y = 0; y < dungeon.height; y++) {
    for (let x = 0; x < dungeon.width; x++) {
      if (dungeon.grid[y]![x] === FLOOR) cutWalls(c, dungeon, x, y, ox, oy, size);
    }
  }
  c.stroke();
}

/** At seven pixels per cell the gate and keys fit two pixels per glyph dot. */
export function objectiveSize(cellSize: number) {
  return Math.min(22, cellSize * 2.5);
}

// Compact silhouettes of the inventory's four keys and portcullis.
const glyphs = {
  entrance: [
    "..#####..",
    ".##...##.",
    "##.....##",
    "#...#...#",
    "#..###..#",
    "#.#####.#",
    "#...#...#",
    "#...#...#",
    "#...#...#",
  ],
  bone: [
    "..###..",
    ".#####.",
    ".#.#.#.",
    ".#####.",
    "..###..",
    "...#...",
    "...#...",
    "...#...",
    "...####",
    "...#...",
    "...###.",
  ],
  iron: [
    "...#...",
    "..#.#..",
    ".#...#.",
    "..#.#..",
    "...#...",
    "...#...",
    "...#...",
    "...#...",
    "...####",
    "...##.#",
    "...#..#",
  ],
  eye: [
    "..#.#..",
    ".#####.",
    "##.#.##",
    ".#####.",
    "..#.#..",
    "...#...",
    "...#...",
    "...#...",
    "...#.##",
    "...##.#",
    "...####",
  ],
  crown: [
    "...#...",
    ".#.#.#.",
    "##.#.##",
    ".#####.",
    ".#####.",
    "...#...",
    "...#...",
    "...#...",
    "...###.",
    "...#...",
    "...###.",
  ],
  treasure: [
    ".#######.",
    "##.....##",
    "#.......#",
    "####.####",
    "#..###..#",
    "#...#...#",
    "##.....##",
    "#########",
  ],
  exit: [
    "...#####...",
    ".#########.",
    "###########",
    "###########",
    "##.#.#.#.##",
    "###########",
    "##.#.#.#.##",
    "##.#.#.#.##",
    "##.......##",
    "##.......##",
    "##.......##",
  ],
};

export function sign(
  c: CanvasRenderingContext2D,
  kind: keyof typeof glyphs,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  const rows = glyphs[kind],
    u = Math.max(1, Math.round(size / rows.length));
  const l = Math.round(x - (rows[0]!.length * u) / 2),
    t = Math.round(y - (rows.length * u) / 2);
  c.fillStyle = activePlan.field;
  c.fillRect(l - 1, t - 1, rows[0]!.length * u + 2, rows.length * u + 2);
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < rows[i]!.length; j++) {
      if (rows[i]![j] !== "#") continue;
      c.rect(l + j * u, t + i * u, u, u);
    }
  c.fill();
}
