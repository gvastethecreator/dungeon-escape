import type { DungeonData, DungeonRoom, RoomBeatKind } from "../dungeon/types";
import type { BiomeId } from "../systems/BiomeIdentity";
import { stamp, type Mark } from "./icons";
import { LOOKS, type Look, type Pen } from "./looks";

export const KIND_LABELS: Record<Mark, string> = {
  entrance: "Entrance",
  exit: "Exit",
  safe: "Rest",
  skirmish: "Skirmish",
  arena: "Arena",
  treasure: "Treasure",
  stone: "Stone",
  lock: "Locked",
};

const NOTES: Partial<Record<Mark, string>> = {
  arena: "A hard fight. Arrive in one piece.",
  treasure: "A dead end that pays.",
  safe: "A place to breathe.",
  stone: "All four open the way out.",
};
const NOTE_LIMIT: Partial<Record<Mark, number>> = { stone: 4, arena: 2, treasure: 2, safe: 1 };

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Sheet {
  dungeon: DungeonData;
  biome: BiomeId;
  locked: ReadonlySet<number>;
  /** Layout only: no room types, route or notes. Used before a run, so it spoils nothing. */
  bare?: boolean;
}

/** What changes without touching the baked sheet. */
export interface Marks {
  selected?: number | null;
  hover?: number | null;
  /** Rooms that share a passage with the one being connected. */
  linked?: readonly number[];
  /** A string from a room to the pointer, in cells. */
  cord?: { from: number; x: number; y: number } | null;
  ghost?: (Box & { fits: boolean }) | null;
}

export interface Margins {
  side: number;
  head: number;
  foot: number;
  notes: boolean;
}

type Zone = [x0: number, y0: number, x1: number, y1: number];
interface Note {
  room: DungeonRoom;
  head: string;
  text: string;
  right: boolean;
  x: number;
  y: number;
}
interface Stroke {
  points: [number, number][];
  room?: DungeonRoom;
  start: number;
  length: number;
  done: number;
}

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

function noise(x: number, y: number, k: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, k: number): number {
  const X = Math.floor(x),
    Y = Math.floor(y),
    ease = (a: number) => a * a * (3 - 2 * a),
    u = ease(x - X),
    v = ease(y - Y);
  const a = noise(X, Y, k),
    b = noise(X + 1, Y, k),
    c = noise(X, Y + 1, k),
    d = noise(X + 1, Y + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function layer(width: number, height: number, readBack = false): Pen {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", { willReadFrequently: readBack })!;
}

/** Facts about one map that the drawing and the pointer both ask for. */
export class Plan {
  readonly rooms = new Map<number, DungeonRoom>();
  /** Rooms of the main route, entrance first. */
  readonly path: DungeonRoom[];
  /** Cells the main route walks. */
  readonly route: [number, number][] = [];
  readonly #keys = new Map<number, string>();

  constructor(readonly sheet: Sheet) {
    const { dungeon, locked } = sheet;
    for (const room of dungeon.rooms) this.rooms.set(room.id, room);
    const beats = dungeon.beats.filter((beat) => beat.onCriticalPath);
    beats.sort((a, b) => a.depth - b.depth);
    this.path = beats.flatMap((beat) => this.rooms.get(beat.roomId) ?? []);
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1]!.id,
        b = this.path[i]!.id;
      const edge = dungeon.edges.findIndex(
        (e) => (e.left === a && e.right === b) || (e.left === b && e.right === a),
      );
      const cells = dungeon.topology?.routes?.[edge]?.map(({ x, y }): [number, number] => [
        x + 0.5,
        y + 0.5,
      ]);
      if (cells) this.route.push(...(dungeon.edges[edge]!.left === a ? cells : cells.reverse()));
    }
    for (const r of dungeon.rooms) {
      this.#keys.set(
        r.id,
        `${r.x},${r.y},${r.width},${r.height},${r.shape},${this.mark(r.id)},${locked.has(r.id)}`,
      );
    }
    for (const d of dungeon.decoration ?? [])
      this.#keys.set(d.roomId, `${this.#keys.get(d.roomId)};${d.kind},${d.x},${d.y},${d.rot}`);
  }

  kind(id: number): RoomBeatKind {
    return this.sheet.dungeon.beats[id]?.kind ?? "skirmish";
  }

  mark(id: number): Mark {
    return id === this.sheet.dungeon.entranceRoomId ? "entrance" : this.kind(id);
  }

  /** Floor cell in the middle of the room, in cell units. */
  centre(room: DungeonRoom): [number, number] {
    return [room.center.x + 0.5, room.center.y + 0.5];
  }

  roomAt(x: number, y: number, slack = 1): DungeonRoom | null {
    let best: DungeonRoom | null = null;
    for (const r of this.rooms.values()) {
      if (
        x >= r.x - slack &&
        y >= r.y - slack &&
        x < r.x + r.width + slack &&
        y < r.y + r.height + slack
      )
        best = r;
    }
    return best;
  }

  neighbours(id: number): number[] {
    return this.sheet.dungeon.edges.flatMap((e) =>
      e.left === id ? [e.right] : e.right === id ? [e.left] : [],
    );
  }

  /** Smallest box that holds every difference with an earlier map, or null for a new sheet. */
  changesFrom(old: Plan): Zone | "none" | null {
    const a = old.sheet,
      b = this.sheet,
      width = b.dungeon.width;
    if (
      a.biome !== b.biome ||
      a.bare !== b.bare ||
      a.dungeon.width !== width ||
      a.dungeon.height !== b.dungeon.height
    )
      return null;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -1,
      y1 = -1;
    const grow = (x: number, y: number, X: number, Y: number): void => {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, X);
      y1 = Math.max(y1, Y);
    };
    for (let y = 0; y < b.dungeon.height; y++) {
      const before = a.dungeon.grid[y]!,
        after = b.dungeon.grid[y]!;
      for (let x = 0; x < width; x++) if (before[x] !== after[x]) grow(x, y, x + 1, y + 1);
    }
    for (const [one, two] of [
      [old, this],
      [this, old],
    ] as const)
      for (const r of one.rooms.values())
        if (one.#keys.get(r.id) !== two.#keys.get(r.id))
          grow(r.x, r.y, r.x + r.width, r.y + r.height);
    return x1 < 0 ? "none" : [x0 - 7, y0 - 7, x1 + 7, y1 + 7];
  }
}

/**
 * A map drawn with a pen on paper. The finished sheet is baked in layers; a frame only copies
 * them and adds the marks, and an edit bakes again only the box it changed.
 */
export class InkMap {
  readonly #c: Pen;
  #width = 0;
  #height = 0;
  #margins: Margins = { side: 14, head: 14, foot: 14, notes: false };
  #plan: Plan | null = null;
  #paper: Pen | null = null;
  #paperOf = "";
  #ink: Pen | null = null;
  #wash: Pen | null = null;
  #mask: Pen | null = null;
  #blend: Pen | null = null;
  #notes: Note[] = [];
  #strokes: Stroke[] | null = null;
  #nibs: [number, number][] = [];
  #far = new Uint8Array(0);
  /** Share of the drawing on the sheet, 1 when finished. */
  progress = 1;
  /** Pixels per cell and the origin of the map on the canvas. */
  scale = 1;
  originX = 0;
  originY = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.#c = canvas.getContext("2d")!;
  }

  get plan(): Plan | null {
    return this.#plan;
  }

  resize(width: number, height: number, margins: Margins): void {
    this.#width = this.canvas.width = width;
    this.#height = this.canvas.height = height;
    this.#margins = margins;
    this.#ink = layer(width, height, true);
    this.#wash = layer(width, height);
    this.#mask = this.#blend = null;
    this.#paperOf = "";
    if (this.#plan) this.#bakeAll();
  }

  show(sheet: Sheet): void {
    const plan = new Plan(sheet),
      zone = this.#plan && plan.changesFrom(this.#plan);
    this.#plan = plan;
    if (!this.#width) return;
    if (zone === "none") return;
    if (!zone || !this.#ink) this.#bakeAll();
    else {
      const share =
        ((zone[2] - zone[0]) * (zone[3] - zone[1])) / (sheet.dungeon.width * sheet.dungeon.height);
      this.#bake(share < 0.7 ? zone : null);
    }
  }

  toCell(px: number, py: number): [number, number] {
    return [(px - this.originX) / this.scale, (py - this.originY) / this.scale];
  }

  toPixel(x: number, y: number): [number, number] {
    return [this.originX + x * this.scale, this.originY + y * this.scale];
  }

  #bakeAll(): void {
    const { dungeon, biome } = this.#plan!.sheet,
      { side, head, foot } = this.#margins,
      W = this.#width,
      H = this.#height;
    this.scale = Math.max(
      0.5,
      Math.min((H - head - foot) / dungeon.height, (W - side * 2) / dungeon.width),
    );
    this.originX = Math.round((W - dungeon.width * this.scale) / 2);
    this.originY = Math.round(head + (H - head - foot - dungeon.height * this.scale) / 2);
    if (this.#paperOf !== biome) {
      this.#paper = bakePaper(W, H, LOOKS[biome]);
      this.#paperOf = biome;
    }
    this.#strokes = null;
    this.#bake(null);
  }

  #bake(zone: Zone | null): void {
    const plan = this.#plan!,
      { dungeon, biome, locked, bare } = plan.sheet,
      { width: mw, height: mh, grid } = dungeon,
      look = LOOKS[biome],
      s = this.scale,
      ink = this.#ink!,
      wash = this.#wash!;
    const X = (x: number) => this.originX + x * s,
      Y = (y: number) => this.originY + y * s;
    const [zx, zy, zX, zY] = zone ?? [-99, -99, 999, 999];
    const bx = clamp(Math.floor(X(zx)), 0, this.#width),
      by = clamp(Math.floor(Y(zy)), 0, this.#height),
      bw = clamp(Math.ceil(X(zX)), 0, this.#width) - bx,
      bh = clamp(Math.ceil(Y(zY)), 0, this.#height) - by;
    if (bw <= 0 || bh <= 0) return;
    const floor = (x: number, y: number) => grid[y]?.[x] === 1;
    for (const c of [ink, wash]) {
      c.save();
      c.beginPath();
      c.rect(bx, by, bw, bh);
      c.clip();
      c.clearRect(bx, by, bw, bh);
    }
    ink.lineCap = "round";
    ink.lineJoin = "round";

    // How far each stone cell is from the floor, up to three cells.
    const area = mw * mh;
    if (this.#far.length !== area) this.#far = new Uint8Array(area);
    const far = this.#far.fill(9),
      left = clamp(zx - 5, 0, mw),
      top = clamp(zy - 5, 0, mh),
      right = clamp(zX + 5, 0, mw),
      bottom = clamp(zY + 5, 0, mh),
      floors: number[] = [];
    for (let y = top; y < bottom; y++) {
      const row = grid[y]!;
      for (let x = left; x < right; x++)
        if (row[x] === 1) {
          far[y * mw + x] = 0;
          floors.push(y * mw + x);
        }
    }
    const cells = floors.slice();
    for (let head = 0; head < cells.length; head++) {
      const i = cells[head]!,
        d = far[i]! + 1;
      if (d > 3) continue;
      const x = i % mw,
        y = (i / mw) | 0;
      if (x > left && far[i - 1]! > d) cells.push(((far[i - 1] = d), i - 1));
      if (x + 1 < right && far[i + 1]! > d) cells.push(((far[i + 1] = d), i + 1));
      if (y > top && far[i - mw]! > d) cells.push(((far[i - mw] = d), i - mw));
      if (y + 1 < bottom && far[i + mw]! > d) cells.push(((far[i + mw] = d), i + mw));
    }

    ink.strokeStyle = look.faint;
    ink.lineWidth = Math.max(1, s * 0.16);
    ink.beginPath();
    for (let n = floors.length; n < cells.length; n++) {
      const i = cells[n]!,
        x = i % mw,
        y = (i / mw) | 0;
      look.hatch(ink, {
        x,
        y,
        px: X(x + 0.5),
        py: Y(y + 0.5),
        s,
        far: far[i]!,
        h: noise(x, y, 21),
        floor,
      });
    }
    ink.stroke();

    // The floor stays clean paper.
    const cell = Math.ceil(s) + 1;
    ink.globalCompositeOperation = "destination-out";
    wash.fillStyle = look.light;
    for (const i of floors) {
      const px = Math.floor(X(i % mw)),
        py = Math.floor(Y((i / mw) | 0));
      ink.fillRect(px, py, cell, cell);
      wash.fillRect(px, py, cell, cell);
    }
    ink.globalCompositeOperation = "source-over";

    // Walls: two passes of an unsteady hand.
    ink.strokeStyle = look.ink;
    for (const [pass, weight, sway] of [
      [0, 0.42, 0.26],
      [1, 0.2, 0.68],
    ] as const) {
      const jx = (x: number, y: number) => X(x) + (noise(x, y, 31 + pass) - 0.5) * s * sway,
        jy = (x: number, y: number) => Y(y) + (noise(x, y, 41 + pass) - 0.5) * s * sway;
      const wall = (x0: number, y0: number, x1: number, y1: number) => {
        ink.moveTo(jx(x0, y0), jy(x0, y0));
        ink.lineTo(jx(x1, y1), jy(x1, y1));
      };
      ink.lineWidth = Math.max(pass ? 1 : 2, s * weight);
      ink.beginPath();
      for (const i of floors) {
        const x = i % mw,
          y = (i / mw) | 0;
        if (!floor(x, y - 1)) wall(x, y, x + 1, y);
        if (!floor(x, y + 1)) wall(x, y + 1, x + 1, y + 1);
        if (!floor(x - 1, y)) wall(x, y, x, y + 1);
        if (!floor(x + 1, y)) wall(x + 1, y, x + 1, y + 1);
      }
      ink.stroke();
    }

    const ids = dungeon.topology?.roomIds;
    ink.lineWidth = 1;
    ink.strokeStyle = look.faint;
    ink.beginPath();
    for (const i of floors) {
      if (ids && ids[i]! < 0) continue;
      const x = i % mw,
        y = (i / mw) | 0;
      look.mark(ink, X(x), Y(y), s, noise(x, y, 51));
    }
    ink.stroke();

    const near = [...plan.rooms.values()].filter(
      (r) => r.x + r.width > zx - 6 && r.x < zX + 6 && r.y + r.height > zy - 6 && r.y < zY + 6,
    );
    // Colour goes under the ink, slightly out of register, like a cheap print.
    if (!bare)
      for (const r of near) {
        const tone = look.wash[plan.kind(r.id)];
        if (!tone || plan.mark(r.id) === "entrance") continue;
        wash.fillStyle = tone;
        wash.globalAlpha = plan.kind(r.id) === "arena" ? 0.72 : 0.6;
        for (let y = r.y; y < r.y + r.height; y++)
          for (let x = r.x; x < r.x + r.width; x++)
            if (ids?.[y * mw + x] === r.id)
              wash.fillRect(Math.round(X(x) + 2), Math.round(Y(y) + 2), Math.ceil(s), Math.ceil(s));
      }
    wash.globalAlpha = 1;
    for (const d of dungeon.decoration ?? []) {
      if (d.x < zx - 3 || d.x > zX + 3 || d.y < zy - 3 || d.y > zY + 3) continue;
      if (d.kind === "pool" || d.kind === "lake") {
        wash.fillStyle = look.liquid;
        wash.fillRect(Math.floor(X(d.x)), Math.floor(Y(d.y)), cell, cell);
      }
      if (!bare || d.kind !== "chest") {
        ink.save();
        ink.translate(X(d.x) + s / 2, Y(d.y) + s / 2);
        ink.rotate(-d.rot);
        drawDecoration(ink, d.kind, -s / 2, -s / 2, s, look);
        ink.restore();
      }
    }
    crisp(ink, look, bx, by, bw, bh);

    // Symbols come after the print, so they stay whole.
    for (const r of near) {
      const mark = plan.mark(r.id),
        big = mark !== "skirmish",
        [x, y] = plan.centre(r),
        size = this.#symbolSize(r, big),
        px = Math.round(X(x)),
        py = Math.round(Y(y));
      if (bare && mark !== "entrance") continue;
      if (mark === "entrance" || mark === "exit") {
        const half = size * 0.72;
        ink.fillStyle = look.ink;
        ink.fillRect(
          Math.round(px - half),
          Math.round(py - half),
          Math.round(half * 2),
          Math.round(half * 2),
        );
        ink.fillStyle = look.light;
      } else ink.fillStyle = big ? look.ink : look.faint;
      stamp(ink, mark, px, py, size);
      if (locked.has(r.id)) {
        ink.fillStyle = look.route;
        ink.beginPath();
        ink.arc(X(r.x + r.width), Y(r.y), 10, 0, 7);
        ink.fill();
        ink.fillStyle = look.light;
        stamp(ink, "lock", X(r.x + r.width), Y(r.y), 12);
      }
    }
    ink.restore();
    wash.restore();
    this.#notes = this.#margins.notes && !bare ? this.#writeNotes() : [];
  }

  #symbolSize(r: DungeonRoom, big: boolean): number {
    const side = Math.min(r.width, r.height) * this.scale;
    return Math.round(clamp(side * (big ? 0.86 : 0.46), big ? 17 : 11, big ? 46 : 22));
  }

  /** Margin notes, only for rooms with a clear line to the margin. */
  #writeNotes(): Note[] {
    const plan = this.#plan!,
      { width } = plan.sheet.dungeon,
      rooms = [...plan.rooms.values()],
      used: Partial<Record<Mark, number>> = {},
      sides: [Note[], Note[]] = [[], []];
    const edge = (r: DungeonRoom) => Math.min(plan.centre(r)[0], width - plan.centre(r)[0]);
    for (const room of rooms.sort((a, b) => edge(a) - edge(b))) {
      const mark = plan.mark(room.id),
        limit = NOTE_LIMIT[mark],
        count = used[mark] ?? 0,
        right = plan.centre(room)[0] >= width / 2;
      if (!limit || count >= limit || edge(room) > width * 0.36) continue;
      const blocked = rooms.some(
        (o) =>
          o !== room &&
          o.y < room.y + room.height + 1 &&
          o.y + o.height > room.y - 1 &&
          (right ? o.x > room.x : o.x < room.x),
      );
      if (blocked) continue;
      used[mark] = count + 1;
      sides[Number(right) as 0 | 1].push({
        room,
        head: KIND_LABELS[mark],
        text: NOTES[mark]!,
        right,
        x: right ? this.#width - 172 : 26,
        y: 0,
      });
    }
    const gap = 78;
    for (const [i, list] of sides.entries()) {
      // The title sits above the left column and the tools below it.
      const top = i ? 34 : 112,
        bottom = this.#height - (i ? 78 : 222);
      list.sort((a, b) => a.room.center.y - b.room.center.y);
      list.length = Math.min(list.length, Math.max(0, Math.floor((bottom - top) / gap) + 1));
      let last = top - gap;
      for (const n of list)
        last = n.y = Math.max(last + gap, this.toPixel(0, plan.centre(n.room)[1])[1] - 18);
      let limit = bottom;
      for (const n of [...list].reverse()) limit = (n.y = Math.min(n.y, limit)) - gap;
    }
    return sides.flat();
  }

  /** Lifts the pen: the next frames uncover the sheet from the entrance outwards. */
  begin(): void {
    const plan = this.#plan!,
      { dungeon } = plan.sheet,
      depth = (id: number) => dungeon.beats[id]?.depth ?? 0,
      span = 1 + Math.max(...dungeon.rooms.map((r) => depth(r.id)));
    this.#mask ??= layer(this.#width, this.#height);
    this.#blend ??= layer(this.#width, this.#height);
    this.#mask.clearRect(0, 0, this.#width, this.#height);
    this.progress = 0;
    this.#strokes = dungeon.rooms.map((room) => {
      const { x, y, width: w, height: h } = room;
      return {
        room,
        points: [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
          [x, y],
        ],
        start: (depth(room.id) / span) * 0.6,
        length: 0.16,
        done: 0,
      };
    });
    dungeon.topology?.routes?.forEach((cells, i) => {
      const { left, right } = dungeon.edges[i]!,
        points = cells.map(({ x, y }): [number, number] => [x + 0.5, y + 0.5]);
      if (depth(left) > depth(right)) points.reverse();
      this.#strokes!.push({
        points,
        start: ((Math.min(depth(left), depth(right)) + 0.5) / span) * 0.6,
        length: 0.12,
        done: 0,
      });
    });
  }

  finish(): void {
    this.progress = 1;
    this.#strokes = null;
    this.#nibs = [];
  }

  #uncover(): void {
    const mask = this.#mask!,
      s = this.scale;
    mask.lineCap = "square";
    this.#nibs = [];
    for (const e of this.#strokes!) {
      const p = clamp((this.progress - e.start) / e.length);
      if (p <= e.done) continue;
      mask.lineWidth = s * (e.room ? 7 : 7.5);
      const end = this.#trace(mask, e.points, p);
      mask.stroke();
      if (p < 1) this.#nibs.push(end);
      else if (e.room)
        mask.fillRect(...this.toPixel(e.room.x, e.room.y), e.room.width * s, e.room.height * s);
      e.done = p;
    }
  }

  /** Lays part of a line in the current path and returns where the pen stops. */
  #trace(c: Pen, points: readonly [number, number][], share: number): [number, number] {
    const lengths = points.map((p, i) =>
      i ? Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : 0,
    );
    let left = lengths.reduce((a, b) => a + b, 0) * share,
      pen = this.toPixel(...points[0]!);
    c.beginPath();
    c.moveTo(...pen);
    for (let i = 1; i < points.length && left > 0; i++) {
      const f = Math.min(1, left / (lengths[i] || 1)),
        a = points[i - 1]!,
        b = points[i]!;
      pen = this.toPixel(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
      c.lineTo(...pen);
      left -= lengths[i]!;
    }
    return pen;
  }

  paint(marks: Marks = {}): void {
    const plan = this.#plan,
      c = this.#c,
      T = this.progress;
    if (!plan || !this.#paper || !this.#ink || !this.#wash) return;
    const { biome, bare } = plan.sheet,
      look = LOOKS[biome];
    c.drawImage(this.#paper.canvas, 0, 0);
    if (this.#strokes && T < 1) {
      this.#uncover();
      const t = this.#blend!;
      t.globalCompositeOperation = "copy";
      t.drawImage(this.#wash.canvas, 0, 0);
      t.globalCompositeOperation = "source-over";
      t.drawImage(this.#ink.canvas, 0, 0);
      t.globalCompositeOperation = "destination-in";
      t.drawImage(this.#mask!.canvas, 0, 0);
      c.drawImage(t.canvas, 0, 0);
    } else {
      c.drawImage(this.#wash.canvas, 0, 0);
      c.drawImage(this.#ink.canvas, 0, 0);
    }
    if (!bare) {
      this.#paintRoute(clamp((T - 0.7) / 0.22), look);
      if (T >= 1) this.#paintNames(look);
      this.#paintNotes(clamp((T - 0.86) / 0.14), look);
    }
    if (T < 1) for (const [x, y] of this.#nibs.slice(-2)) quill(c, x, y, look);
    this.#paintMarks(marks, look);
  }

  #paintRoute(share: number, look: Look): void {
    const plan = this.#plan!,
      c = this.#c;
    if (share <= 0 || plan.route.length < 2) return;
    c.save();
    c.beginPath();
    c.rect(0, 0, this.#width, this.#height);
    // The line passes behind the symbols.
    for (const r of plan.path) {
      const [x, y] = this.toPixel(...plan.centre(r)),
        big = plan.mark(r.id) !== "skirmish",
        z = big
          ? clamp(Math.min(r.width, r.height) * this.scale * 0.5, 13, 30)
          : this.#symbolSize(r, false) * 0.62;
      c.rect(x - z, y - z, z * 2, z * 2);
    }
    c.clip("evenodd");
    const weight = clamp(this.scale * 0.75, 2, 6);
    c.lineJoin = "round";
    c.strokeStyle = look.light;
    c.lineWidth = weight + 3;
    this.#trace(c, plan.route, share);
    c.stroke();
    c.strokeStyle = look.route;
    c.lineWidth = weight;
    c.setLineDash([weight * 2.6, weight * 1.1]);
    c.stroke();
    c.restore();
  }

  #paintNames(look: Look): void {
    const plan = this.#plan!,
      { dungeon } = plan.sheet,
      c = this.#c;
    c.font = "23px Hierro Display";
    c.textBaseline = "top";
    c.textAlign = "left";
    for (const id of [dungeon.entranceRoomId, dungeon.exitRoomId]) {
      const r = plan.rooms.get(id);
      if (!r) continue;
      const text = KIND_LABELS[plan.mark(id)],
        [x, y] = this.toPixel(...plan.centre(r)),
        half = this.#symbolSize(r, true) * 0.72,
        width = c.measureText(text).width,
        [left, top] = this.toPixel(r.x, r.y),
        [right, bottom] = this.toPixel(r.x + r.width, r.y + r.height);
      // Above, below or beside the room: the first place that hides no other room.
      const spots: [number, number][] = [
        [x - width / 2, Math.min(y - half, top) - 27],
        [x - width / 2, Math.max(y + half, bottom) + 5],
        [Math.min(x - half, left) - width - 12, y - 11],
        [Math.max(x + half, right) + 12, y - 11],
      ];
      if (r.y > dungeon.height / 2) spots.unshift(spots.splice(1, 1)[0]!);
      const clear = ([sx, sy]: [number, number]) => {
        if (sx < 8 || sy < 4 || sx + width > this.#width - 8 || sy > this.#height - 28)
          return false;
        const [cx, cy] = this.toCell(sx - 6, sy - 2),
          [cX, cY] = this.toCell(sx + width + 6, sy + 23);
        return !dungeon.rooms.some(
          (o) => o !== r && o.x < cX && o.x + o.width > cx && o.y < cY && o.y + o.height > cy,
        );
      };
      const spot = spots.find(clear) ?? spots[0]!,
        px = Math.round(clamp(spot[0], 8, this.#width - width - 8)),
        py = Math.round(clamp(spot[1], 4, this.#height - 28));
      c.fillStyle = look.ink;
      c.fillRect(px - 6, py - 2, width + 12, 25);
      c.fillStyle = look.light;
      c.fillText(text, px, py);
    }
  }

  #paintNotes(alpha: number, look: Look): void {
    if (alpha <= 0 || !this.#notes.length) return;
    const c = this.#c;
    c.globalAlpha = alpha;
    c.textBaseline = "top";
    c.textAlign = "left";
    c.fillStyle = c.strokeStyle = look.ink;
    c.lineWidth = 1;
    for (const { room, head, text, right, x, y } of this.#notes) {
      c.font = "24px Hierro Display";
      c.fillText(head, x, y);
      c.font = "12px 'Hierro Text'";
      wrap(text, 20).forEach((row, i) => c.fillText(row, x, y + 28 + i * 15));
      const [ex, ey] = this.toPixel(
        right ? room.x + room.width : room.x,
        this.#plan!.centre(room)[1],
      );
      const x0 = right ? x - 8 : x + 126,
        knee = right ? Math.max(ex + 6, x0 - 16) : Math.min(ex - 6, x0 + 16);
      c.setLineDash([3, 3]);
      c.beginPath();
      c.moveTo(x0, y + 14);
      c.lineTo(knee, y + 14);
      c.lineTo(ex, ey);
      c.stroke();
      c.setLineDash([]);
      c.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 5, 5);
    }
    c.globalAlpha = 1;
  }

  #paintMarks({ selected, hover, linked, cord, ghost }: Marks, look: Look): void {
    const c = this.#c,
      rooms = this.#plan!.rooms;
    for (const id of linked ?? []) {
      const room = rooms.get(id);
      if (room) this.#corners(room, look.faint, 3);
    }
    const over = hover != null && hover !== selected ? rooms.get(hover) : undefined;
    if (over) this.#corners(over, look.ink, 2);
    const on = selected != null ? rooms.get(selected) : undefined;
    if (on) {
      this.#corners(on, look.route, 4);
      if (!this.#plan!.sheet.locked.has(on.id)) {
        const [x, y] = this.handle(on);
        c.fillStyle = look.route;
        c.fillRect(x - 6, y - 6, 12, 12);
        c.fillStyle = look.light;
        c.fillRect(x - 3, y - 3, 6, 6);
      }
    }
    if (cord) {
      const from = rooms.get(cord.from);
      if (from) {
        c.strokeStyle = look.route;
        c.lineWidth = 3;
        c.setLineDash([8, 5]);
        c.beginPath();
        c.moveTo(...this.toPixel(...this.#plan!.centre(from)));
        c.lineTo(...this.toPixel(cord.x, cord.y));
        c.stroke();
        c.setLineDash([]);
      }
    }
    if (ghost) {
      const [x, y] = this.toPixel(ghost.x, ghost.y),
        w = ghost.width * this.scale,
        h = ghost.height * this.scale;
      c.globalAlpha = 0.45;
      c.fillStyle = ghost.fits ? look.light : look.route;
      c.fillRect(x, y, w, h);
      c.globalAlpha = 1;
      c.strokeStyle = ghost.fits ? look.ink : look.route;
      c.lineWidth = 3;
      c.setLineDash([6, 4]);
      c.strokeRect(x, y, w, h);
      c.setLineDash([]);
    }
  }

  /** Pixel position of the corner that resizes a room. */
  handle(r: Box): [number, number] {
    const [x, y] = this.toPixel(r.x + r.width, r.y + r.height);
    return [Math.round(x) + 7, Math.round(y) + 7];
  }

  #corners(r: Box, colour: string, weight: number): void {
    const c = this.#c,
      [px, py] = this.toPixel(r.x, r.y),
      x = Math.round(px) - 7,
      y = Math.round(py) - 7,
      w = Math.round(r.width * this.scale) + 14,
      h = Math.round(r.height * this.scale) + 14,
      k = Math.min(14, w / 3);
    c.strokeStyle = colour;
    c.lineWidth = weight;
    c.beginPath();
    for (const [a, b, dx, dy] of [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x + w, y + h, -1, -1],
      [x, y + h, 1, -1],
    ] as const) {
      c.moveTo(a + dx * k, b);
      c.lineTo(a, b);
      c.lineTo(a, b + dy * k);
    }
    c.stroke();
  }
}

function bakePaper(W: number, H: number, look: Look): Pen {
  const c = layer(W, H),
    image = c.createImageData(W, H),
    data = new Uint32Array(image.data.buffer),
    [R, G, B] = look.paper;
  const pack = (r: number, g: number, b: number) =>
    ((255 << 24) | (clamp(b, 0, 255) << 16) | (clamp(g, 0, 255) << 8) | clamp(r, 0, 255)) >>> 0;
  const beyond = pack(13, 12, 11),
    ember = pack(150, 58, 22),
    ragged = look.rim === "torn" ? 1 : look.rim === "burnt" ? 0.5 : 0.12;
  // Two by two grain keeps the paper in step with the pixel type.
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      const edge = Math.min(x, y, W - x, H - y);
      const torn =
        edge < 60
          ? (smoothNoise(x / 26, y / 26, 3) * 26 + smoothNoise(x / 7, y / 7, 4) * 9) * ragged
          : 0;
      let n =
        (smoothNoise(x / 130, y / 130, 1) - 0.5) * 34 +
        (smoothNoise(x / 38, y / 9, 2) - 0.5) * 15 +
        (noise(x, y, 5) - 0.5) * 10 -
        Math.max(0, 1 - edge / 130) ** 2 * 46;
      // Fold lines.
      if (Math.abs(x - W / 3) < 2 || Math.abs(x - (W * 2) / 3) < 2 || Math.abs(y - H / 2) < 2)
        n -= 9;
      let colour = 0;
      if (edge < torn * 0.55 - 5) colour = beyond;
      else if (look.rim === "burnt" && edge < torn + 12) {
        if (torn + 12 - edge < 5 && noise(x, y, 9) > 0.45) colour = ember;
        n -= 26;
      }
      n = Math.round(n / 5) * 5;
      colour ||= pack(R + n, G + n, B + n);
      for (let j = y; j < Math.min(H, y + 2); j++)
        for (let i = x; i < Math.min(W, x + 2); i++) data[j * W + i] = colour;
    }
  c.putImageData(image, 0, 0);
  return c;
}

/** Two inks and no soft edges: the look of a woodcut, and of the game's pixel type. */
function crisp(c: Pen, look: Look, x: number, y: number, w: number, h: number): void {
  const image = c.getImageData(x, y, w, h),
    data = new Uint32Array(image.data.buffer);
  const pack = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  };
  const ink = pack(look.ink),
    faint = pack(look.faint),
    middle = ((ink & 255) + (faint & 255)) / 2,
    pale = (ink & 255) > (faint & 255);
  for (let i = 0; i < data.length; i++) {
    const v = data[i]!;
    if (v) data[i] = v >>> 24 < 105 ? 0 : (v & 255) > middle === pale ? ink : faint;
  }
  c.putImageData(image, x, y);
}

/** Furniture of a room as small pen signs, one cell each. */
function drawDecoration(c: Pen, kind: string, x: number, y: number, s: number, look: Look): void {
  const at = (u: number, v: number): [number, number] => [x + u * s, y + v * s];
  const lines = (...points: (readonly [number, number] | null)[]) => {
    let down = false;
    for (const p of points) {
      if (p) c[down ? "lineTo" : "moveTo"](...at(...p));
      down = p !== null;
    }
  };
  c.strokeStyle = c.fillStyle = look.ink;
  c.lineWidth = Math.max(1, s * 0.2);
  c.beginPath();
  switch (kind) {
    case "pool":
    case "lake":
      c.strokeStyle = look.faint;
      c.lineWidth = 1;
      for (const v of [0.35, 0.8]) lines([0, v], [0.3, v - 0.2], [0.7, v + 0.1], [1, v], null);
      break;
    case "pillar":
      c.arc(...at(0.5, 0.5), s * 0.42, 0, 7);
      c.fill();
      return;
    case "sarco":
      lines([0.1, 0], [0.9, 0], [1, 1.3], [0, 1.3], [0.1, 0], null, [0.5, 0.2], [0.5, 1.1]);
      break;
    case "grave":
      lines([0.1, 1], [0.1, 0.35], [0.5, 0], [0.9, 0.35], [0.9, 1], [0.1, 1]);
      break;
    case "bones":
      lines([0, 0.1], [1, 0.9], null, [1, 0.1], [0, 0.9]);
      break;
    case "roots":
      lines([0, 1], [0.4, 0.5], [0.2, 0], null, [0.4, 0.5], [1, 0.3], null, [0.5, 0.45], [0.9, 1]);
      break;
    case "crack":
      lines([0, 0], [0.4, 0.4], [0.3, 0.7], [1, 1]);
      break;
    case "moss":
    case "debris":
      for (const [u, v] of [
        [0.1, 0.7],
        [0.45, 0.2],
        [0.75, 0.65],
      ] as const)
        c.rect(...at(u, v), s * 0.26, s * 0.26);
      c.fill();
      return;
    case "chest":
      lines([0, 0.2], [1, 0.2], [1, 0.9], [0, 0.9], [0, 0.2], null, [0, 0.5], [1, 0.5]);
      break;
    case "campfire":
      lines([0.1, 1], [0.5, 0], [0.9, 1], null, [0, 1], [1, 1]);
      break;
  }
  c.stroke();
}

function wrap(text: string, columns: number): string[] {
  const rows = [""];
  for (const word of text.split(" ")) {
    const row = rows.at(-1)!;
    if ((row + " " + word).trim().length > columns) rows.push(word);
    else rows[rows.length - 1] = (row + " " + word).trim();
  }
  return rows;
}

function quill(c: Pen, x: number, y: number, look: Look): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = look.light;
  c.strokeStyle = look.ink;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(5, -9);
  c.quadraticCurveTo(10, -30, 27, -40);
  c.quadraticCurveTo(26, -20, 9, -7);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}
