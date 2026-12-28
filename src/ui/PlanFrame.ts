import { wallWidth } from "./slate";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";

/** Bounds in tile space. Both walls and open ends reach the edge of their
 * surveyed tile. Recompute only when the set of visible rooms changes. */
export class PlanFrame {
  private dungeon?: DungeonData;
  private explored?: ReadonlySet<string>;
  private key = -1;
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;
  private inkLeft = 0;
  private inkRight = 0;
  private inkTop = 0;
  private inkBottom = 0;
  private shiftX = 0;
  private shiftY = 0;
  size = 0;
  x = 0;
  y = 0;

  fit(
    dungeon: DungeonData,
    explored: ReadonlySet<string> | undefined,
    key: number,
    player: GridCell | null,
    width: number,
    height: number,
  ) {
    if (this.dungeon !== dungeon || this.explored !== explored || this.key !== key) {
      this.dungeon = dungeon;
      this.explored = explored;
      this.key = key;
      this.left = dungeon.width;
      this.top = dungeon.height;
      this.right = this.bottom = 0;
      if (explored) {
        for (const cell of explored) {
          const sep = cell.indexOf(",");
          const x = Number(cell.slice(0, sep));
          const y = Number(cell.slice(sep + 1));
          if (dungeon.grid[y]?.[x] === FLOOR) this.include(x, y);
        }
      } else {
        for (let y = 0; y < dungeon.height; y++) {
          for (let x = 0; x < dungeon.width; x++) {
            if (dungeon.grid[y]![x] === FLOOR) this.include(x, y);
          }
        }
      }
      if (!this.right) {
        const center = player ?? dungeon.spawn;
        this.include(center.x, center.y);
      }
    }

    // At spawn give the first room some context, without enlarging a
    // five-tile patch to the size of an entire floor.
    const span = Math.min(width, height);
    const margin = Math.min(span * 0.1, Math.max(14, span * 0.045));
    this.size = Math.min(
      (width - 2 * margin) / (this.right - this.left),
      (height - 2 * margin) / (this.bottom - this.top),
      span / 11,
    );
    this.x = (width - (this.left + this.right) * this.size) / 2;
    this.y = (height - (this.top + this.bottom) * this.size) / 2;
    const edge = wallWidth(this.size) * 0.5;
    this.inkLeft = this.x + this.left * this.size - edge;
    this.inkTop = this.y + this.top * this.size - edge;
    this.inkRight = width - this.inkLeft;
    this.inkBottom = height - this.inkTop;
  }

  mark(l: number, t: number, r: number, b: number) {
    this.inkLeft = Math.min(this.inkLeft, l);
    this.inkTop = Math.min(this.inkTop, t);
    this.inkRight = Math.max(this.inkRight, r);
    this.inkBottom = Math.max(this.inkBottom, b);
  }

  // At narrow sizes a sign may project past the outer wall. Correct only
  // whole pixels of overhang, without reading back or repainting the plate.
  align(canvas: HTMLCanvasElement, ratio: number) {
    const x = ratio ? Math.round((canvas.width - (this.inkLeft + this.inkRight) * ratio) / 2) : 0;
    const y = ratio ? Math.round((canvas.height - (this.inkTop + this.inkBottom) * ratio) / 2) : 0;
    if (x === this.shiftX && y === this.shiftY) return;
    this.shiftX = x;
    this.shiftY = y;
    canvas.style.transform =
      x || y ? `translate(${(100 * x) / canvas.width}%, ${(100 * y) / canvas.height}%)` : "";
  }

  private include(x: number, y: number) {
    this.left = Math.min(this.left, x);
    this.top = Math.min(this.top, y);
    this.right = Math.max(this.right, x + 1);
    this.bottom = Math.max(this.bottom, y + 1);
  }

  /** Interrupted strokes across passages into fog, never across a wall. */
  drawFrontier(c: CanvasRenderingContext2D, seen: Uint8Array, dungeon: DungeonData) {
    const { width, grid } = dungeon;
    const s = this.size;
    c.strokeStyle = "#89867d";
    c.beginPath();
    for (let y = this.top; y < this.bottom; y++) {
      for (let x = this.left; x < this.right; x++) {
        const i = y * width + x;
        if (!seen[i]) continue;
        const l = this.x + x * s;
        const t = this.y + y * s;
        if (!seen[i - 1] && grid[y]![x - 1] === FLOOR) dashes(c, l, t, 0, s);
        if (!seen[i + 1] && grid[y]![x + 1] === FLOOR) dashes(c, l + s, t, 0, s);
        if (!seen[i - width] && grid[y - 1]?.[x] === FLOOR) dashes(c, l, t, s, 0);
        if (!seen[i + width] && grid[y + 1]?.[x] === FLOOR) dashes(c, l, t + s, s, 0);
      }
    }
    c.stroke();
  }
}

function dashes(c: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  const count = Math.max(1, Math.round((dx + dy) / 14));
  for (let i = 0; i < count; i++) {
    const a = (i + 0.32) / count;
    const b = (i + 0.68) / count;
    c.moveTo(x + a * dx, y + a * dy);
    c.lineTo(x + b * dx, y + b * dy);
  }
}
