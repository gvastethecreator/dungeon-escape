import type { PlanFrame } from "./PlanFrame";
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
  const l = ox + x * s;
  const t = oy + y * s;
  const r = l + s;
  const b = t + s;
  if (s >= 6) {
    const dot = Math.min(2, Math.max(1, Math.round(s * 0.065)));
    c.fillRect(Math.round(l + (s - dot) / 2), Math.round(t + (s - dot) / 2), dot, dot);
  }
  const grid = d.grid;
  if (grid[y - 1]?.[x] !== FLOOR) {
    c.moveTo(l, t);
    c.lineTo(r, t);
  }
  if (grid[y + 1]?.[x] !== FLOOR) {
    c.moveTo(l, b);
    c.lineTo(r, b);
  }
  if (grid[y]?.[x - 1] !== FLOOR) {
    c.moveTo(l, t);
    c.lineTo(l, b);
  }
  if (grid[y]?.[x + 1] !== FLOOR) {
    c.moveTo(r, t);
    c.lineTo(r, b);
  }
}
export function wallWidth(s: number) {
  return Math.min(3.5, Math.max(1, s * 0.18));
}

export function beginCuts(
  c: CanvasRenderingContext2D,
  s: number,
  colors: Pick<typeof activePlan, "ink" | "survey"> = activePlan,
) {
  c.strokeStyle = colors.ink;
  c.fillStyle = colors.survey;
  c.lineCap = "square";
  c.lineWidth = wallWidth(s);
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
  const span = Math.min(18, Math.max(3, Math.round(size * 0.74)));
  const u = Math.max(1, Math.round(span * 0.18));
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
  colors: Pick<typeof activePlan, "ink" | "survey"> = activePlan,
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
  return Math.min(33, cellSize * 2.4);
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
  plan?: PlanFrame,
) {
  const rows = glyphs[kind],
    u = Math.max(1, Math.round(size / rows.length));
  const l = Math.round(x - (rows[0]!.length * u) / 2),
    t = Math.round(y - (rows.length * u) / 2);
  c.fillStyle = activePlan.field;
  const w = rows[0]!.length * u;
  const h = rows.length * u;
  plan?.mark(l, t, l + w, t + h);
  c.fillRect(l - 1, t - 1, w + 2, h + 2);
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < rows[i]!.length; j++) {
      if (rows[i]![j] !== "#") continue;
      c.rect(l + j * u, t + i * u, u, u);
    }
  c.fill();
}
