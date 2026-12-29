import type { BiomeId } from "../src/systems/BiomeIdentity";
import type { GridCell } from "../src/dungeon/types";

// Values below 5 belong to the original districts and Ancient.
const Elbow = 5,
  Fork = 6,
  Drum = 7,
  Diamond = 8,
  Arcade = 9,
  Bays = 10,
  Choir = 11,
  Cross = 12,
  Split = 13,
  Hall = 14,
  Steps = 15;
export const profiles: Record<Exclude<BiomeId, "ancient">, readonly [number, number, number]> = {
  molten: [Diamond, Elbow, Cross],
  frost: [Drum, Hall, Bays],
  grim: [Choir, Steps, Split],
  verdant: [Drum, Elbow, Steps],
  ash: [Steps, Elbow, Hall],
  iron: [Arcade, Hall, Elbow],
  obsidian: [Diamond, Arcade, Split],
  sunken: [Cross, Drum, Bays],
  fungal: [Drum, Elbow, Cross],
  inferno: [Hall, Drum, Arcade],
  backrooms: [Split, Elbow, Fork],
};

// The caller reserves the axes and the 3x3 pad around each objective.
export function insideRoom(shape: number, x: number, y: number, w: number, h: number) {
  const u = Math.abs(x),
    v = Math.abs(y);
  switch (shape) {
    case Elbow:
      return x < 0 || y < 0;
    case Fork:
      return y < 0 || u === 1;
    case Drum:
      return w === 2 && h === 2
        ? u < 2 || y < 2
        : (u / (w + 0.25)) ** 2 + (v / (h + 0.25)) ** 2 <= 1;
    case Diamond:
      return u + v <= Math.max(w, h);
    case Arcade:
      return !(u === 2 && v === 2);
    case Bays:
      return u < w || v !== 1;
    case Choir:
      return !(v === 2 && u < w);
    case Cross:
      return u === 1 || v === 1;
    case Split:
      return x !== 2 || y < 0;
    case Hall:
      return true;
    case Steps:
      return x * y < 0 || u + v <= Math.max(w, h) - 1;
    default:
      throw new Error("Unknown campaign room shape");
  }
}

export function openPassage(
  route: GridCell[],
  width: number,
  corridors: Uint8Array,
  ids: Int16Array,
  biome: BiomeId,
  index: number,
  wide: boolean,
) {
  const horizontal = route[0]!.y === route.at(-1)!.y;
  const side = horizontal ? width : 1;
  const sign = index % 2 ? 1 : -1;
  // The room stubs already have floor. Only stamp the span between them.
  const path = route.filter(({ x, y }) => ids[y * width + x]! < 0);
  const bend = !wide && biome !== "backrooms" && path.length >= 5 && biome !== "iron";
  const dogleg = bend && path.length >= 7;
  const broad = wide || biome === "frost" || biome === "backrooms" || index % 3 === 0;
  for (const [i, { x, y }] of path.entries()) {
    const center = y * width + x;
    const inset = Math.min(i, path.length - 1 - i);
    const turn = bend && inset >= 2;
    const flare = bend && inset === 1;
    const inside = dogleg && inset >= 3;
    const from = turn ? Number(inside) : -Number(broad || flare);
    const to = turn ? 2 : 1;
    // Keep the navigation polyline on the actual floor. At each turn
    // include both cells so consecutive waypoints remain cardinal.
    if (dogleg && turn) {
      const at = route.indexOf(path[i]!);
      const offset = { x: x + (horizontal ? 0 : sign), y: y + (horizontal ? sign : 0) };
      if (i === 2) route.splice(at + 1, 0, offset);
      else if (i === path.length - 3) route.splice(at, 0, offset);
      else route[at] = offset;
    }
    for (let k = from; k <= to; k++) corridors[center + side * k * sign] = 1;
  }
}
