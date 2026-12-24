import type { RoomBeatKind } from "../dungeon/types";

export type Mark = RoomBeatKind | "entrance" | "lock";

/** One symbol set, drawn for this project on a 24 by 24 box. */
const SHAPES: Record<Mark, string> = {
  entrance:
    "M3 22V11a9 9 0 0 1 18 0v11h-3.4V11a5.6 5.6 0 0 0-11.2 0v11zM12 8.5l4.3 5.3h-2.7V22h-3.2v-8.2H7.7z",
  exit: "M1 5h5.4v4.6H12v4.6h5.4v4.3H23V23H1zM15 1h3.6v5H22l-5.2 5.4L11.6 6H15z",
  stone:
    "M8 23l-3-4L7.3 5.5 12 1l4.7 4.5L19 19l-3 4zM10.9 6.5v3.7L8.6 13l2.3 2.4V19h2.2v-3.6l2.3-2.4-2.3-2.8V6.5z",
  arena:
    "M1.5 1.5l5 1.2L18 14.2 14.2 18 2.7 6.5zM11.5 18.8l7.3-7.3 1.7 1.7-7.3 7.3zM17 18.5l1.5-1.5 4.3 4.3-1.5 1.5zM22.5 1.5l-5 1.2-4.1 4.1 3.7 3.7 4.2-4zM9.7 10.5L6 14.2 9.8 18l3.7-3.7zM12.5 18.8l-7.3-7.3-1.7 1.7 7.3 7.3zM7 18.5L5.500 17l-4.3 4.3 1.5 1.5z",
  treasure:
    "M2 10.5A6 6 0 0 1 8 4.5h8a6 6 0 0 1 6 6v.7H2zM2 13h7.3v3.5h5.4V13H22v8.5H2zM10.9 12.5h2.2V15h-2.2z",
  safe: "M12.5 1c.6 4.2 5 5.6 5 10.3a5.5 5.5 0 0 1-11 0c0-2.3 1.2-3.6 2.3-4.8.1 1.9.8 2.9 1.8 3.2C11.7 7 10.5 4.5 12.5 1zM2.3 17.6l.7-2.3L22 20.7l-.7 2.3zM21.7 17.6l-.7-2.3-7 2 3.7 1.2zM10 18.9L2 21l.7 2.2L14 20z",
  skirmish:
    "M12 2.5a9 9 0 0 0-9 9c0 3.2 1.6 5.2 3.8 6.3V22h2.5v-2.5h1.5V22h2.4v-2.5h1.5V22h2.5v-4.2C19.4 16.7 21 14.7 21 11.5a9 9 0 0 0-9-9zM8.3 9.5a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6zM15.7 9.5a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z",
  lock: "M6 10V8a6 6 0 0 1 12 0v2h2v12H4V10zM9 10h6V8a3 3 0 0 0-6 0zM10.8 14v4h2.4v-4z",
};

const paths = new Map<Mark, Path2D>();

function fillRule(mark: Mark): CanvasFillRule {
  return mark === "arena" || mark === "safe" ? "nonzero" : "evenodd";
}

export function iconSvg(mark: Mark): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="${fillRule(mark)}" d="${SHAPES[mark]}"/></svg>`;
}

/** Fills the symbol centred on a point with the current fill style. */
export function stamp(
  c: CanvasRenderingContext2D,
  mark: Mark,
  x: number,
  y: number,
  size: number,
): void {
  let path = paths.get(mark);
  if (!path) paths.set(mark, (path = new Path2D(SHAPES[mark])));
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 24, size / 24);
  c.fill(path, fillRule(mark));
  c.restore();
}
