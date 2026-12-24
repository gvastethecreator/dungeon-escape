import { isFloorCell } from "../dungeon/generateDungeon";
import { gridToWorld, worldToGrid, type WorldPoint } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";

const STEP_X = [1, -1, 0, 0] as const;
const STEP_Y = [0, 0, 1, -1] as const;

/**
 * Walking distance in cells from one goal to every cell of a floor. Enemies read it
 * to come around corners; the encounter code reads it to pick spawn cells.
 */
export class EnemyPathField {
  private readonly distances: Int32Array;
  private readonly queue: Int32Array;
  private goal = -1;

  constructor(
    private readonly dungeon: DungeonData,
    private readonly tileSize: number,
    /** One flag per cell. Cells that solid props fill are not walkable. */
    private readonly walkable: Uint8Array,
  ) {
    const cells = dungeon.width * dungeon.height;
    this.distances = new Int32Array(cells).fill(-1);
    this.queue = new Int32Array(cells);
  }

  /** Rebuild only when the goal enters a different cell. */
  aimAt(position: WorldPoint): void {
    this.aimAtCell(worldToGrid(this.dungeon, position, this.tileSize));
  }

  aimAtCell(cell: GridCell): void {
    const { width } = this.dungeon;
    const goal = cell.y * width + cell.x;
    if (goal === this.goal || !isFloorCell(this.dungeon, cell.x, cell.y)) return;
    this.goal = goal;
    this.distances.fill(-1);
    this.distances[goal] = 0;
    this.queue[0] = goal;
    const reached = this.spread(0, 1, false);
    // Objects can close every cell around the player, who still fits between them. Then
    // enemies squeeze in as well: a second pass goes through the cells with objects.
    if (reached === 1) this.spread(0, reached, true);
  }

  /** Breadth-first walk from the queued cells. Returns the new end of the queue. */
  private spread(first: number, last: number, throughObjects: boolean): number {
    const { width } = this.dungeon;
    let end = last;
    for (let start = first; start < end; start += 1) {
      const current = this.queue[start]!;
      const x = current % width;
      const y = (current - x) / width;
      for (let side = 0; side < 4; side += 1) {
        const nextX = x + STEP_X[side]!;
        const nextY = y + STEP_Y[side]!;
        if (!isFloorCell(this.dungeon, nextX, nextY)) continue;
        const next = nextY * width + nextX;
        if (this.distances[next] !== -1 || (!throughObjects && this.walkable[next] === 0)) continue;
        this.distances[next] = this.distances[current]! + 1;
        this.queue[end] = next;
        end += 1;
      }
    }
    return end;
  }

  /** Steps to the goal, or -1 when no path exists. */
  stepsAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.dungeon.width || y >= this.dungeon.height) return -1;
    return this.distances[y * this.dungeon.width + x]!;
  }

  /** Center of the next cell toward the goal. False when the body has no path. */
  nextStepInto(position: WorldPoint, out: WorldPoint): boolean {
    const cell = worldToGrid(this.dungeon, position, this.tileSize);
    const here = this.stepsAt(cell.x, cell.y);
    let best = here < 0 ? Number.POSITIVE_INFINITY : here;
    let bestX = -1;
    let bestY = -1;
    for (let side = 0; side < 4; side += 1) {
      const x = cell.x + STEP_X[side]!;
      const y = cell.y + STEP_Y[side]!;
      const steps = this.stepsAt(x, y);
      if (steps < 0 || steps >= best) continue;
      best = steps;
      bestX = x;
      bestY = y;
    }
    if (bestX < 0) return false;
    const center = gridToWorld(this.dungeon, { x: bestX, y: bestY }, this.tileSize);
    out.x = center.x;
    out.z = center.z;
    return true;
  }
}
