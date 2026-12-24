import { hashSeed } from "../core/random";
import { DEFAULT_STORY_METRICS, type StoryMetrics } from "../world/StoryMetrics";
import { FLOOR } from "./generateDungeon";
import type { DungeonData, GridCell } from "./types";

export interface StairShaftLink {
  shaftId: string;
  lowerFloor: number;
  upperFloor: number;
  /** Shared first flight cell. The physical flight starts at its near edge. */
  anchor: GridCell;
  yaw: number;
  footprint: GridCell[];
}

export interface StairShaftPlan {
  links: StairShaftLink[];
}

function inBounds(dungeon: DungeonData, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < dungeon.width && y < dungeon.height;
}

/** Unit step on the dungeon grid for a cardinal stair yaw. */
export function yawGridStep(yaw: number): { dx: number; dy: number } {
  const quarter = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
  if (quarter === 0) return { dx: 0, dy: 1 };
  if (quarter === 1) return { dx: 1, dy: 0 };
  if (quarter === 2) return { dx: 0, dy: -1 };
  return { dx: -1, dy: 0 };
}

function buildFootprint(anchor: GridCell, yaw: number, metrics: StoryMetrics): GridCell[] {
  const { dx, dy } = yawGridStep(yaw);
  const along = metrics.shaftCellsAlong + metrics.landingCells * 2;
  const across = Math.max(1, metrics.shaftCellsAcross);
  const cells: GridCell[] = [];
  // Flight runs from anchor along +yaw; landings pad both ends.
  for (let i = -metrics.landingCells; i < along - metrics.landingCells; i += 1) {
    for (let side = 0; side < across; side += 1) {
      const ox = -dy * side;
      const oy = dx * side;
      cells.push({ x: anchor.x + dx * i + ox, y: anchor.y + dy * i + oy });
    }
  }
  return cells;
}

/**
 * Return only the cells crossed by the physical flight. Landing cells remain
 * supported so the player can enter and leave the staircase without a gap.
 */
export function stairFlightFootprintCells(
  footprint: readonly GridCell[],
  metrics: StoryMetrics = DEFAULT_STORY_METRICS,
): readonly GridCell[] {
  const trim = Math.max(0, metrics.landingCells * Math.max(1, metrics.shaftCellsAcross));
  if (trim === 0) return footprint;
  if (footprint.length <= trim * 2) return [];
  return footprint.slice(trim, footprint.length - trim);
}

/** Each link shares one five-cell lane across the two decks. Search in
 * seed order and keep consecutive flights clear of each other's landings. */
export function planStairShafts(
  floors: readonly DungeonData[],
  rootSeed: string,
  metrics: StoryMetrics = DEFAULT_STORY_METRICS,
): StairShaftPlan {
  const links: StairShaftLink[] = [];
  for (let index = 0; index + 1 < floors.length; index++) {
    const a = floors[index]!,
      b = floors[index + 1]!;
    if (a.width !== b.width || a.height !== b.height) throw new Error("Floor stack size mismatch.");
    const { width, height } = a;
    const blocked = new Uint8Array(width * height);
    for (const d of [a, b]) {
      for (const c of [
        d.spawn,
        d.exit,
        ...d.rooms.filter((r) => d.beats[r.id]?.kind === "stone").map((r) => r.center),
      ])
        blocked[c.y * width + c.x] = 1;
    }
    for (const c of links.at(-1)?.footprint ?? []) blocked[c.y * width + c.x] = 1;
    const length = metrics.shaftCellsAlong + 2 * metrics.landingCells;
    let best = -1,
      anchor: GridCell | undefined,
      yaw = 0;
    const start = hashSeed(rootSeed + "#" + index) % blocked.length;
    for (let j = 0; j < blocked.length && best < length * 2; j++) {
      const pos = (j + start) % blocked.length,
        x = pos % width,
        y = Math.floor(pos / width);
      if (!a.grid[y]![x] || !b.grid[y]![x]) continue;
      for (let direction = 0; direction < 2; direction++) {
        const step = direction === 0 ? width : 1;
        if (step === 1 ? x < 1 || x + length >= width : y < 1 || y + length >= height) continue;
        let score = 0;
        for (let k = 0; k < length; k++) {
          const i = pos + step * k;
          if (blocked[i]) {
            score = -1;
            break;
          }
          const cx = i % width,
            cy = Math.floor(i / width);
          score += a.grid[cy]![cx]! + b.grid[cy]![cx]!;
        }
        if (score <= best) continue;
        best = score;
        const cell = pos + metrics.landingCells * step;
        anchor = { x: cell % width, y: Math.floor(cell / width) };
        yaw = step === 1 ? Math.PI / 2 : 0;
      }
    }
    if (!anchor) throw new Error("No common landing for floor " + index);
    links.push({
      lowerFloor: index,
      upperFloor: index + 1,
      shaftId: "shaft-" + index + "-" + (index + 1),
      anchor,
      yaw,
      footprint: buildFootprint(anchor, yaw, metrics),
    });
  }
  return { links };
}

/** Carve footprint cells to floor on both linked dungeons (mutates grids). */
export function applyStairShaftCarves(floors: DungeonData[], plan: StairShaftPlan): Set<number> {
  const changed = new Set<number>();
  for (const link of plan.links) {
    for (const floorIndex of [link.lowerFloor, link.upperFloor]) {
      const dungeon = floors[floorIndex];
      if (!dungeon) continue;
      for (const cell of link.footprint) {
        if (!inBounds(dungeon, cell.x, cell.y)) continue;
        if (dungeon.grid[cell.y]![cell.x] === FLOOR) continue;
        changed.add(floorIndex);
        dungeon.grid[cell.y]![cell.x] = FLOOR;
        if (dungeon.topology) dungeon.topology.corridors[cell.y * dungeon.width + cell.x] = 1;
      }
    }
  }
  return changed;
}
