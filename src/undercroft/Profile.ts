import type { RoomBeatKind } from "../dungeon/types";
import type { Plan } from "./InkMap";
import { KIND_LABELS } from "./InkMap";
import { stamp } from "./icons";

const HEIGHT: Record<RoomBeatKind, number> = {
  safe: 0.08,
  treasure: 0.3,
  stone: 0.45,
  skirmish: 0.55,
  exit: 0.72,
  arena: 1,
};
/** Types a pull can reach. Stones and the exit trade places, so they stay out. */
const LADDER: readonly RoomBeatKind[] = ["safe", "treasure", "skirmish", "arena"];
const INK = {
  sheet: "#15120e",
  rock: "#2a231a",
  line: "#5e503b",
  top: "#d8c9a3",
  text: "#b3a585",
  danger: "#cf4a34",
  picked: "#ffb38a",
};

export interface ProfilePort {
  select(id: number): void;
  hover(id: number | null): void;
  /** The peak was pulled to another height. */
  pull(id: number, kind: RoomBeatKind): void;
  release(): void;
}

export interface ProfileState {
  selected: number | null;
  hover: number | null;
  progress: number;
}

/** The main route as a mountain ridge: one step per room, and height is danger. */
export class Profile {
  readonly #c: CanvasRenderingContext2D;
  #plan: Plan | null = null;
  #side: number[] = [];
  #grab: number | null = null;
  #tried: RoomBeatKind | null = null;
  #left = 0;
  #step = 0;
  #base = 0;
  #rise = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    port: ProfilePort,
  ) {
    this.#c = canvas.getContext("2d")!;
    const point = (e: PointerEvent): [number, number] => {
      const box = canvas.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    canvas.addEventListener("pointerdown", (e) => {
      const id = this.#roomAt(point(e)[0]);
      if (e.button || id === null) return;
      canvas.setPointerCapture(e.pointerId);
      this.#grab = id;
      this.#tried = null;
      port.select(id);
    });
    canvas.addEventListener("pointermove", (e) => {
      const [x, y] = point(e);
      if (this.#grab === null) {
        const id = this.#roomAt(x);
        canvas.style.cursor = id !== null && this.#canPull(id) ? "ns-resize" : "pointer";
        port.hover(id);
        return;
      }
      if (!this.#canPull(this.#grab)) return;
      const level = (this.#base - y) / this.#rise,
        gap = (kind: RoomBeatKind) => Math.abs(HEIGHT[kind] - level),
        kind = LADDER.reduce((a, b) => (gap(b) < gap(a) ? b : a)),
        now = this.#plan!.kind(this.#grab);
      if (kind === this.#tried || (kind === now && this.#tried === null)) return;
      this.#tried = kind;
      port.pull(this.#grab, kind);
    });
    const end = () => {
      if (this.#grab === null) return;
      this.#grab = null;
      port.release();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("pointerleave", () => port.hover(null));
  }

  #canPull(id: number): boolean {
    const mark = this.#plan!.mark(id);
    return mark !== "entrance" && mark !== "exit" && mark !== "stone";
  }

  #roomAt(px: number): number | null {
    const path = this.#plan?.path;
    if (!path?.length) return null;
    const i = Math.round((px - this.#left) / this.#step);
    return path[Math.min(path.length - 1, Math.max(0, i))]!.id;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  show(plan: Plan): void {
    this.#plan = plan;
    // Rooms off the route hang from the step they branch from.
    const root = new Map(plan.path.map((room, i) => [room.id, i])),
      queue = plan.path.map((room) => room.id);
    this.#side = plan.path.map(() => 0);
    for (const id of queue)
      for (const next of plan.neighbours(id))
        if (!root.has(next)) {
          const i = root.get(id)!;
          root.set(next, i);
          this.#side[i]!++;
          queue.push(next);
        }
  }

  paint({ selected, hover, progress }: ProfileState): void {
    const plan = this.#plan,
      c = this.#c,
      { width: W, height: H } = this.canvas;
    if (!plan || !W) return;
    const steps = plan.path.length;
    this.#left = Math.min(44, W * 0.06 + 10);
    this.#step = (W - this.#left * 2) / Math.max(1, steps - 1);
    this.#base = H - 34;
    this.#rise = H - 92;
    const half = Math.min(17, this.#step * 0.3),
      base = this.#base,
      x = (i: number) => this.#left + i * this.#step;
    const top = plan.path.map((room, i) => {
      const danger = plan.mark(room.id) === "entrance" ? 0 : HEIGHT[plan.kind(room.id)],
        grown = Math.min(1, Math.max(0, (progress * 1.25 - (i / steps) * 0.8) / 0.25));
      return base - (6 + danger * this.#rise) * grown;
    });
    const ridge = () => {
      c.beginPath();
      c.moveTo(0, base);
      top.forEach((y, i) => {
        c.lineTo(x(i) - half, y);
        c.lineTo(x(i) + half, y);
      });
      c.lineTo(W, base);
    };
    c.fillStyle = INK.sheet;
    c.fillRect(0, 0, W, H);
    c.save();
    ridge();
    c.closePath();
    c.fillStyle = INK.rock;
    c.fill();
    c.clip();
    c.strokeStyle = INK.line;
    c.lineWidth = 1;
    c.beginPath();
    for (let y = base - 0.5; y > base - this.#rise - 10; y -= 6) {
      c.moveTo(0, y);
      c.lineTo(W, y);
    }
    c.stroke();
    c.restore();
    ridge();
    c.strokeStyle = INK.danger;
    c.lineWidth = 3;
    c.stroke();

    c.textAlign = "center";
    c.textBaseline = "top";
    c.font = "12px 'Hierro Text'";
    const picked = plan.path.findIndex((room) => room.id === selected);
    // Labels thin out before they touch each other.
    const every = Math.ceil(66 / this.#step);
    plan.path.forEach((room, i) => {
      const mark = plan.mark(room.id),
        on = i === picked,
        px = Math.round(x(i)),
        py = Math.round(top[i]!);
      c.fillStyle = on ? INK.picked : room.id === hover ? "#fff" : INK.top;
      c.fillRect(Math.round(px - half), py - 2, Math.round(half * 2), 5);
      stamp(c, mark, px, py - 18, Math.min(mark === "skirmish" ? 16 : 22, this.#step));
      if (plan.sheet.locked.has(room.id)) stamp(c, "lock", px + 17, py - 18, 12);
      const beside = picked >= 0 && !on && Math.abs(i - picked) < every,
        shown = on || i === steps - 1 || (i % every === 0 && steps - 1 - i >= every);
      if (shown && !beside) {
        c.fillStyle = on || room.id === hover ? INK.top : INK.text;
        c.fillText(KIND_LABELS[mark], Math.min(W - 34, Math.max(34, px)), base + 15);
      }
      c.fillStyle = INK.line;
      const count = Math.min(7, this.#side[i]!, Math.floor(this.#step / 7));
      for (let j = 0; j < count; j++)
        c.fillRect(Math.round(px - (count * 7) / 2 + j * 7), base + 5, 4, 5);
    });
  }
}
