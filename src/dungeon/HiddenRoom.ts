import { brokenEdge } from "./Breach";
import type { DungeonData, GridCell } from "./types";

// Coordinates point from the approach into the room. Do not make this
// a graph node: the campaign, key tour and spawn director use that graph.
export interface HiddenRoom {
  approach: GridCell;
  dx: number;
  dy: number;
  sill: number;
  edge: { x: number; y: number }[];
  cells: GridCell[];
  chests: [GridCell, GridCell];
  shells: GridCell[];
}

export function hiddenCell(
  h: Pick<HiddenRoom, "approach" | "dx" | "dy">,
  depth: number,
  side = 0,
): GridCell {
  return {
    x: h.approach.x + depth * h.dx - side * h.dy,
    y: h.approach.y + depth * h.dy + side * h.dx,
  };
}

export function inHiddenRoom(
  h: Pick<HiddenRoom, "approach" | "dx" | "dy">,
  x: number,
  y: number,
  approach = false,
) {
  x -= h.approach.x;
  y -= h.approach.y;
  const depth = x * h.dx + y * h.dy,
    side = Math.abs(y * h.dx - x * h.dy);
  return depth >= 2 && depth <= 3
    ? side <= 1
    : side === 0 && depth <= 1 && depth >= (approach ? -1 : 1);
}

// Only dig into untouched rock. The side walls and back must retain
// a full cell of rock, including at corners next to another passage.
export function digHiddenRoom(d: DungeonData) {
  const { width: w, grid, seedHash: seed } = d;
  const reserved = new Set<number>();
  function keep(p: GridCell) {
    reserved.add(p.y * w + p.x);
  }
  for (const door of d.topology!.doorways) {
    keep(door.cell);
    keep(door.outside);
  }
  if (d.shotgunSeat) keep(d.shotgunSeat);
  for (const r of d.rooms) keep(r.center);
  let best = -Infinity;
  let found: Pick<HiddenRoom, "approach" | "dx" | "dy"> | undefined;
  const options = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  for (const room of d.rooms) {
    if (room.role === "exit") continue;
    for (let y = room.y; y < room.y + room.height; y++)
      for (let x = room.x; x < room.x + room.width; x++) {
        if (!grid[y]?.[x] || reserved.has(y * w + x)) continue;
        direction: for (const [dx, dy] of options) {
          if (
            grid[y + dy]?.[x + dx] !== 0 ||
            !grid[y - dy]?.[x - dx] ||
            reserved.has((y - dy) * w + x - dx)
          )
            continue;
          for (let k = 1; k <= 4; k++) {
            const r = k === 1 ? 1 : 2;
            for (let l = -r; l <= r; l++)
              if (grid[y + k * dy + l * dx]?.[x + k * dx - l * dy] !== 0) continue direction;
          }
          // Prefer a clear sprint across an ordinary side room, away
          // from the central altar and the entrance cutscene.
          const site = { approach: { x, y }, dx, dy };
          let rank = (Math.imul(seed ^ (y * w + x), 0x9e3779b1) >>> 0) / 4294967296;
          if (room.role === "entrance") rank -= 12;
          if (d.beats[room.id]?.kind === "key") rank -= 3;
          if (grid[y - 2 * dy]?.[x - 2 * dx]) rank += 1;
          if (x === room.center.x || y === room.center.y) rank += 1.3;
          if (d.decoration?.some((p) => inHiddenRoom(site, p.x, p.y, true))) rank -= 4;
          if (rank > best) {
            best = rank;
            found = site;
          }
        }
      }
  }
  // On the shorter district axis even the widest pitch leaves nine
  // tiles from the rim to the outermost centres (four for the room,
  // four for the cache and its wall). Room masks keep both axes open.
  if (!found) throw Error("Campaign layout has no isolated cache site: " + d.seed);
  const cell = (k: number, l = 0) => hiddenCell(found!, k, l);
  const cells = [cell(1)];
  for (const k of [2, 3]) for (let l = -1; l <= 1; l++) cells.push(cell(k, l));
  const sill = seed & 1 ? 0.62 : 0;
  const h: HiddenRoom = {
    ...found,
    sill,
    edge: brokenEdge(seed, sill, d.options.biome === "backrooms"),
    cells,
    chests: [cell(3, -1), cell(3, 1)],
    shells: [cell(2, -1), cell(2, 1), cell(3)],
  };
  d.hiddenRoom = h;
  d.decoration = d.decoration?.filter((p) => !inHiddenRoom(h, p.x, p.y, true));
  const distance = d.distances[h.approach.y * w + h.approach.x]!;
  for (const p of cells) {
    grid[p.y]![p.x] = 1;
    d.distances[p.y * w + p.x] =
      distance + Math.abs(p.x - h.approach.x) + Math.abs(p.y - h.approach.y);
  }
  d.stats.floorCount += cells.length;
  d.stats.reachableFloorCount += cells.length;
  d.topologySignature += ":cache=" + cells[0]!.x + "," + cells[0]!.y + "," + h.sill;
}
