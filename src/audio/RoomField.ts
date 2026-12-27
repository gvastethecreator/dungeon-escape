import type { DungeonData } from "../dungeon/types";
import { hasGridLineOfSight } from "../world/LightOcclusion";
import type { AudioPosition } from "./GameAudio";

// Effective mid-band absorption for the floor, ceiling and masonry together.
const absorption: Record<string, number> = {
  ancient: 0.119,
  frost: 0.087,
  iron: 0.098,
  obsidian: 0.107,
  molten: 0.145,
  sunken: 0.129,
  grim: 0.151,
  ash: 0.18,
  verdant: 0.205,
  fungal: 0.235,
  backrooms: 0.27,
};
const HEIGHT = 4.4;
const DX = [1, 0, -1, 0, 1, -1, -1, 1];
const DZ = [0, 1, 0, -1, 1, 1, -1, -1];
export const SOUND_SPEED = 343;
export type RoomSize = "corridor" | "room" | "hall";

interface Region {
  area: number;
  walls: number;
  openings: number;
  width: number;
  length: number;
}

export class RoomField {
  // Cell-centre distances in metres, E S W N SE SW NW NE. The four planes
  // are in world coordinates so a moving source keeps sub-tile precision.
  readonly rays = new Float64Array(8);
  readonly planes = new Float64Array(4);
  readonly echoes = Array.from({ length: 4 }, () => ({
    delay: 0,
    level: 0,
    pan: 0,
    x: 0,
    z: 0,
    flutter: 0,
  }));
  private readonly regions: Region[];
  readonly ids: Int16Array;
  private readonly passage: Region = { area: 0, walls: 0, openings: 0, width: 0, length: 0 };
  cell = -1;
  mood: string | null = null;
  area = 0;
  walls = 0;
  openings = 0;
  decay = 0.85;
  brightness = 4500;
  wet = 0.23;
  size: RoomSize = "room";
  private alpha = 0.119;

  constructor(
    private readonly map: DungeonData,
    private readonly tile: number,
  ) {
    const { width, height, topology, grid } = map;
    this.ids = topology?.roomIds ?? new Int16Array(width * height).fill(-1);
    this.regions = [];
    for (const r of map.rooms) {
      this.regions[r.id] = {
        area: 0,
        walls: 0,
        openings: 0,
        width: tile * Math.min(r.width, r.height),
        length: tile * Math.max(r.width, r.height),
      };
      if (!topology)
        for (let y = r.y; y < r.y + r.height; y++)
          for (let x = r.x; x < r.x + r.width; x++)
            if (grid[y]?.[x]) this.ids[y * width + x] = r.id;
    }
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const region = this.regions[this.ids[i]!];
        if (!region || !grid[y]?.[x]) continue;
        region.area += tile * tile;
        for (let k = 0; k < 4; k++) {
          const a = x + DX[k]!,
            b = y + DZ[k]!;
          if (!grid[b]?.[a]) region.walls += tile;
          else if (!topology && this.ids[b * width + a] !== this.ids[i]) region.openings += tile;
        }
      }
    if (topology)
      for (const door of topology.doorways) {
        const room = this.regions[door.roomId];
        if (room) room.openings += tile;
      }
  }

  index(p: AudioPosition): number {
    return (
      Math.floor(p.z / this.tile + this.map.height / 2) * this.map.width +
      Math.floor(p.x / this.tile + this.map.width / 2)
    );
  }

  private seconds(r: Region): number {
    // Sabine with open portals as fully absorbing surfaces. Narrow runs lose
    // energy down their axis instead of establishing a diffuse field.
    const absorb = (2 * r.area + HEIGHT * r.walls) * this.alpha + HEIGHT * r.openings;
    const scatter = Math.min(1, r.width / 10) * Math.min(1, (2.5 * r.width) / r.length);
    return Math.max(
      0.19,
      Math.min(2.55, ((0.161 * r.area * HEIGHT) / Math.max(1, absorb)) * (0.35 + 0.65 * scatter)),
    );
  }

  sourceDecay(p: AudioPosition): number {
    const region = this.regions[this.ids[this.index(p)]!];
    return region ? this.seconds(region) : 0.27;
  }

  measure(p: AudioPosition, mood: string | null): void {
    const cell = this.index(p);
    if (cell === this.cell && this.mood === mood) return;
    this.cell = cell;
    this.mood = mood;
    this.alpha = absorption[mood ?? "ancient"] ?? 0.14;
    const { width, height, grid } = this.map;
    const x = cell % width,
      z = Math.floor(cell / width),
      tile = this.tile;
    let runX = 0,
      runZ = 0,
      diagonal = 0;
    for (let k = 0; k < 8; k++) {
      const dx = DX[k]!,
        dz = DZ[k]!;
      let a = x,
        b = z,
        n = 0.5;
      let endOfRun = 0;
      while (grid[b + dz]?.[a + dx] && (!dx || !dz || (grid[b + dz]?.[a] && grid[b]?.[a + dx]))) {
        if (!endOfRun && this.ids[(b + dz) * width + a + dx]! >= 0) endOfRun = n;
        n++;
        a += dx;
        b += dz;
      }
      this.rays[k] = n * tile * (k < 4 ? 1 : Math.SQRT2);
      if (k >= 4) diagonal += this.rays[k]!;
      else if (dx) runX += (endOfRun || n) * tile;
      else runZ += (endOfRun || n) * tile;
      if (k < 4)
        this.planes[k] =
          ((dx ? x - (width - 1) / 2 : z - (height - 1) / 2) + n * (dx || dz)) * tile;
    }
    const passage = this.passage;
    passage.width = Math.min(runX, runZ);
    passage.length = Math.max(runX, runZ);
    passage.area = runX * runZ;
    passage.walls = 2 * passage.length;
    passage.openings = 2 * passage.width;
    const r = this.regions[this.ids[cell]!] ?? passage;
    this.area = r.area;
    this.walls = r.walls;
    this.openings = r.openings;
    this.decay = this.seconds(r);
    this.brightness = Math.min(8400, 650 / this.alpha);
    const spread = Math.min(1, r.width / 12) * Math.min(1, (2.5 * r.width) / r.length);
    const diffusion = Math.min(1, diagonal / (2 * Math.sqrt(r.area)));
    this.wet = (0.06 + 0.36 * spread) * Math.sqrt(0.119 / this.alpha) * (0.88 + 0.12 * diffusion);
    this.size = r === passage || r.width < 5 ? "corridor" : r.area >= 130 ? "hall" : "room";
  }

  // First-order image sources. Reject rays that hit a gap or cross another
  // wall before the reflecting face. The result is reused by the next call.
  reflect(
    listener: AudioPosition,
    source: AudioPosition,
    forward: { x: number; z: number },
  ): number {
    let count = 0;
    for (let i = 0; i < 4; i++) {
      const plane = this.planes[i]!,
        vertical = i % 2 === 0;
      const x = vertical ? 2 * plane - source.x : source.x;
      const z = vertical ? source.z : 2 * plane - source.z;
      const dx = x - listener.x,
        dz = z - listener.z;
      const path = Math.hypot(dx, dz, source.y - listener.y);
      const f = vertical ? (plane - listener.x) / dx : (plane - listener.z) / dz;
      if (!(f > 0 && f < 1) || path > 65) continue;
      const e = this.echoes[count]!;
      e.x = listener.x + dx * f;
      e.z = listener.z + dz * f;
      const wallX = Math.floor((e.x + DX[i]! * 0.01) / this.tile + this.map.width / 2);
      const wallZ = Math.floor((e.z + DZ[i]! * 0.01) / this.tile + this.map.height / 2);
      if (this.map.grid[wallZ]?.[wallX] !== 0) continue;
      e.x -= DX[i]! * 0.01;
      e.z -= DZ[i]! * 0.01;
      if (
        !hasGridLineOfSight(this.map, listener, e, this.tile) ||
        !hasGridLineOfSight(this.map, source, e, this.tile)
      )
        continue;
      e.pan = Math.max(
        -1,
        Math.min(
          1,
          (dz * forward.x - dx * forward.z) /
            Math.max(0.01, Math.hypot(dx, dz) * Math.hypot(forward.x, forward.z)),
        ),
      );
      e.delay = path / SOUND_SPEED;
      e.level = (Math.sqrt(1 - this.alpha) * 0.24) / (1 + path * 0.091);
      const axial = this.size === "corridor" && this.rays[i]! > this.tile * 2;
      e.flutter = axial ? 0.18 * (1 - this.alpha) : 0;
      if (axial) e.level *= 0.45;
      let j = count++;
      while (j > 0 && this.echoes[j - 1]!.delay > e.delay) {
        this.echoes[j] = this.echoes[j - 1]!;
        j--;
      }
      this.echoes[j] = e;
    }
    return count;
  }
}
