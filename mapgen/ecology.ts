import type { BiomeId } from "../src/systems/BiomeIdentity";
import type { DungeonDoorway, DungeonRoom, RoomBeat, Decoration } from "../src/dungeon/types";
import { hashSeed } from "../src/core/random";

// District size, preferred cut direction, landmark plan, extra paths,
// broad gallery interval and two local materials.
function profile(
  cluster: number,
  axis: number,
  hall: number,
  loops: number,
  interval: number,
  ...props: string[]
) {
  return { cluster, axis, hall, loops, interval, props };
}
export const ecology: Record<BiomeId, ReturnType<typeof profile>> = {
  ancient: profile(6, 1, 3, 0, 3, "pillar", "sarco"),
  molten: profile(4, 1.8, 4, 0.04, 5, "debris", "pillar"),
  frost: profile(8, 0.53, 2, 0.02, 2, "pillar", "debris"),
  grim: profile(3, 1.2, 1, 0.01, 6, "grave", "bones"),
  verdant: profile(5, 0.8, 2, 0.12, 4, "roots", "moss"),
  ash: profile(7, 1.5, 1, 0.03, 3, "crack", "debris"),
  iron: profile(4, 0.46, 4, 0.09, 2, "pillar", "debris"),
  obsidian: profile(8, 1.9, 3, 0.08, 4, "pillar", "crack"),
  sunken: profile(5, 0.64, 1, 0.07, 5, "pillar", "moss"),
  fungal: profile(3, 1.05, 2, 0.13, 3, "moss", "roots"),
  inferno: profile(5, 1, 4, 0.22, 2, "bones", "roots"),
  backrooms: profile(9, 1.42, 0, 0.17, 7, "pillar", "debris"),
};
export function furnish(
  rooms: DungeonRoom[],
  beats: RoomBeat[],
  ids: Int16Array,
  width: number,
  biome: BiomeId,
  seed: string,
  doorways: readonly DungeonDoorway[],
  density = 1,
) {
  const result: Decoration[] = [];
  const doors = new Set(doorways.map(({ cell }) => cell.y * width + cell.x));
  // Every floor has eight guaranteed power rewards, even with no bonus loot.
  let chestSeats = 8;
  for (const room of rooms) {
    const { id, center } = room,
      beat = beats[id]!;
    const key = hashSeed(seed + "|" + id);
    const kinds = ecology[biome].props;
    const corners = [
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ] as const;
    let placed = 0;
    const wet =
      biome === "sunken" ||
      biome === "molten" ||
      biome === "obsidian" ||
      biome === "frost" ||
      biome === "fungal";
    // Wet districts flood the outer edge, leaving a dry cross through every room.
    if (wet && beat.kind !== "safe" && beat.kind !== "exit") {
      for (let x = room.x; x < room.x + room.width; x++) {
        const y = room.y;
        if (
          Math.abs(x - center.x) < 2 ||
          center.y - y < 2 ||
          doors.has(y * width + x) ||
          ids[y * width + x] !== id
        )
          continue;
        const kind = biome === "frost" || (biome === "sunken" && x < center.x) ? "lake" : "pool";
        result.push({ roomId: id, kind, x, y, rot: 0 });
      }
    }
    if (density < 1 && hashSeed(seed + "/" + id) / 4294967296 >= density) continue;
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = corners[(key + i) % 4]!;
      const x = dx < 0 ? room.x : room.x + room.width - 1,
        y = dy < 0 ? room.y : room.y + room.height - 1;
      if (
        (wet && y === room.y) ||
        doors.has(y * width + x) ||
        ids[y * width + x] !== id ||
        Math.abs(x - center.x) < 2 ||
        Math.abs(y - center.y) < 2
      )
        continue;
      const kind =
        beat.kind === "treasure" && !placed && chestSeats > 0
          ? "chest"
          : beat.kind === "safe"
            ? "campfire"
            : beat.kind === "key"
              ? "pillar"
              : kinds[(key + placed) % kinds.length]!;
      if (kind === "chest") chestSeats--;
      result.push({ roomId: id, kind, x, y, rot: Math.atan2(-dx, -dy) });
      if (++placed === (beat.kind === "arena" || beat.kind === "key" ? 2 : 1)) break;
    }
  }
  return result;
}
