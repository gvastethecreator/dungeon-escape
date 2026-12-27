import { planInk } from "./Patina";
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
export function beginCuts(c: CanvasRenderingContext2D, s: number) {
  c.strokeStyle = planInk();
  c.lineCap = "square";
  c.lineWidth = Math.min(2.6, Math.max(0.68, s * 0.24));
  c.beginPath();
}

const glyphs = {
  key: [
    "..###..",
    ".##.##.",
    ".#...#.",
    ".##.##.",
    "..###..",
    "...#...",
    "...###.",
    "...#...",
    "...##..",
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
    "..#####..",
    ".##...##.",
    "##..#..##",
    "#.#.#.#.#",
    "#########",
    "#.#.#.#.#",
    "#.#.#.#.#",
    "#.......#",
    "##.....##",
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
    u = Math.max(1, Math.round(size / 9));
  const l = Math.round(x - (rows[0]!.length * u) / 2),
    t = Math.round(y - (rows.length * u) / 2);
  c.fillStyle = "#000";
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
