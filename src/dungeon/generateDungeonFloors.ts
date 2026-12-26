import { generateDungeon } from "./generateDungeon";
import type { DungeonData, DungeonOptions } from "./types";

/** Campaign sequence ceiling; each entry is an independent escape map. */
export const MAX_DUNGEON_FLOORS = 4;

export interface DungeonFloorSet {
  rootSeed: string;
  floors: DungeonData[];
  signature: string;
}

function clampFloorCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_DUNGEON_FLOORS, Math.max(1, Math.floor(value)));
}

/** Each gate loads a single map at ground level, even when revisiting a seed. */
export function generateDungeonFloor(
  rootSeed: string,
  options: DungeonOptions,
  requestedFloorCount = 1,
  activeFloor = 0,
): DungeonData {
  const count = clampFloorCount(requestedFloorCount);
  const index = Number.isFinite(activeFloor)
    ? Math.min(count - 1, Math.max(0, Math.trunc(activeFloor)))
    : 0;
  const seed = index === 0 ? rootSeed : `${rootSeed}:F${index + 1}`;
  const dungeon = generateDungeon(seed, options);
  if (count > 1) {
    dungeon.floor = { index, number: index + 1, count, rootSeed };
    dungeon.topologySignature += `:floor=${index + 1}/${count}`;
  }
  return dungeon;
}

/** Enumerate independent maps for deterministic campaign comparisons. */
export function generateDungeonFloorSet(
  seed = "BLACK-FLAG",
  options: DungeonOptions = {},
  requestedFloorCount = 1,
): DungeonFloorSet {
  const rootSeed = seed.trim() || "BLACK-FLAG";
  const count = clampFloorCount(requestedFloorCount);
  const floors = Array.from({ length: count }, (_, index) =>
    generateDungeonFloor(rootSeed, options, count, index),
  );
  return {
    rootSeed,
    floors,
    signature: floors.map((floor) => floor.topologySignature).join("||"),
  };
}
