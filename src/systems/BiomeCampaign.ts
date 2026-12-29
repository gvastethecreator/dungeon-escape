import { DEFAULT_DUNGEON_PARAMS, type DungeonParams } from "../domain/core";
import type { BiomeId } from "./BiomeIdentity";
import { CAMPAIGN_ORDER, listBiomeIds } from "./BiomeIdentity";

/**
 * Default New Game campaign ramps: Ancient is the softest, Backrooms is a
 * large, dense outlier. Values stay inside DUNGEON_GENERATION_INPUT_RANGES.
 */
const BIOME_CAMPAIGN_OVERRIDES: Record<BiomeId, Partial<DungeonParams>> = {
  ancient: {
    roomTarget: 8,
    loopRate: 50,
    decorDensity: 45,
    mapWidth: 41,
    mapHeight: 41,
    minRoomSize: 4,
    maxRoomSize: 7,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 26,
    lightLevel: 78,
  },
  molten: {
    roomTarget: 11,
    loopRate: 12,
    decorDensity: 48,
    mapWidth: 51,
    mapHeight: 51,
    minRoomSize: 4,
    maxRoomSize: 7,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 34,
    lightLevel: 70,
  },
  frost: {
    roomTarget: 12,
    loopRate: 14,
    decorDensity: 50,
    mapWidth: 55,
    mapHeight: 55,
    minRoomSize: 4,
    maxRoomSize: 8,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 40,
    lightLevel: 68,
  },
  grim: {
    roomTarget: 13,
    loopRate: 16,
    decorDensity: 55,
    mapWidth: 59,
    mapHeight: 59,
    minRoomSize: 4,
    maxRoomSize: 8,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 46,
    lightLevel: 58,
  },
  verdant: {
    roomTarget: 14,
    loopRate: 18,
    decorDensity: 60,
    mapWidth: 63,
    mapHeight: 63,
    minRoomSize: 5,
    maxRoomSize: 8,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 52,
    lightLevel: 64,
  },
  ash: {
    roomTarget: 15,
    loopRate: 20,
    decorDensity: 62,
    mapWidth: 67,
    mapHeight: 67,
    minRoomSize: 5,
    maxRoomSize: 9,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 58,
    lightLevel: 56,
  },
  iron: {
    roomTarget: 16,
    loopRate: 22,
    decorDensity: 58,
    mapWidth: 71,
    mapHeight: 71,
    minRoomSize: 5,
    maxRoomSize: 9,
    corridorRadius: 0,
    roomPadding: 1,
    enemyDensity: 66,
    lightLevel: 52,
  },
  obsidian: {
    roomTarget: 18,
    loopRate: 24,
    decorDensity: 64,
    mapWidth: 77,
    mapHeight: 77,
    minRoomSize: 5,
    maxRoomSize: 10,
    corridorRadius: 0,
    roomPadding: 1,
    enemyDensity: 74,
    lightLevel: 48,
  },
  sunken: {
    roomTarget: 20,
    loopRate: 28,
    decorDensity: 68,
    mapWidth: 83,
    mapHeight: 83,
    minRoomSize: 5,
    maxRoomSize: 10,
    corridorRadius: 1,
    roomPadding: 1,
    enemyDensity: 82,
    lightLevel: 46,
  },
  fungal: {
    roomTarget: 22,
    loopRate: 32,
    decorDensity: 74,
    mapWidth: 89,
    mapHeight: 89,
    minRoomSize: 5,
    maxRoomSize: 11,
    corridorRadius: 1,
    roomPadding: 1,
    enemyDensity: 90,
    lightLevel: 42,
  },
  // Still the largest layout, with less endless-office maze pressure.
  backrooms: {
    roomTarget: 34,
    loopRate: 42,
    decorDensity: 88,
    mapWidth: 105,
    mapHeight: 105,
    minRoomSize: 4,
    maxRoomSize: 8,
    corridorRadius: 0,
    roomPadding: 1,
    enemyDensity: 100,
    lightLevel: 55,
  },
  // Wide circuits leave room to dodge and reload between encounters.
  inferno: {
    roomTarget: 20,
    loopRate: 50,
    decorDensity: 38,
    mapWidth: 77,
    mapHeight: 77,
    minRoomSize: 6,
    maxRoomSize: 11,
    corridorRadius: 1,
    roomPadding: 1,
    enemyDensity: 100,
    lightLevel: 55,
  },
};

export function biomeCampaignParams(biomeId: BiomeId): DungeonParams {
  return {
    ...DEFAULT_DUNGEON_PARAMS,
    ...BIOME_CAMPAIGN_OVERRIDES[biomeId],
    // The layout belongs to the saved profile so existing seeds keep their original terrain.
    profile: `campaign-${biomeId}`,
  };
}

/** 0 = easiest (Ancient), higher = harder. */
export function biomeDifficultyRank(biomeId: BiomeId): number {
  return listBiomeIds().indexOf(biomeId);
}

/** Each gate leads to an independent map. The final arena has one exit. */
export function biomeCampaignFloorCount(biomeId: BiomeId): number {
  if (biomeId === "inferno") return 1;
  const rank = biomeDifficultyRank(biomeId);
  if (rank <= 2) return 1;
  if (rank <= 6) return 2;
  return biomeId === "backrooms" ? 4 : 3;
}

export const CAMPAIGN_FLOOR_COUNT = CAMPAIGN_ORDER.reduce(
  (count, id) => count + biomeCampaignFloorCount(id),
  0,
);

/** Original difficulty index for seeded chest placement, independent of travel order. */
export function campaignMapIndex(biomeId: BiomeId, floor: number): number {
  for (const id of listBiomeIds()) {
    if (id === biomeId) break;
    floor += biomeCampaignFloorCount(id);
  }
  return floor;
}

/** Next campaign biome after `biomeId`, or null on the final step (Inferno). */
export function nextBiomeId(biomeId: BiomeId): BiomeId | null {
  const ids = CAMPAIGN_ORDER;
  const index = ids.indexOf(biomeId);
  if (index < 0 || index >= ids.length - 1) return null;
  return ids[index + 1]!;
}
