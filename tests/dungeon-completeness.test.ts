import { describe, expect, test } from "bun:test";

import { generateDungeon, isExitReachable } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import {
  hasValidMagicStonePlacementContract,
  hasValidPortalPlacementContract,
  selectMagicStonePlacements,
} from "../src/world/MagicStonePlacement";

function checkObjectives(dungeon: DungeonData) {
  expect(isExitReachable(dungeon)).toBe(true);
  expect(dungeon.stats.reachableFloorCount).toBeGreaterThanOrEqual(6);
  expect(hasValidPortalPlacementContract(dungeon)).toBe(true);
  const stones = selectMagicStonePlacements(dungeon);
  expect(hasValidMagicStonePlacementContract(dungeon, stones)).toBe(true);
  expect(stones).toHaveLength(4);
}

describe("dungeon play completeness", () => {
  test("campaign biomes always produce completable layouts", () => {
    for (const biomeId of listBiomeIds()) {
      const params = biomeCampaignParams(biomeId);
      for (let index = 0; index < 8; index += 1) {
        const dungeon = generateDungeon(`COMPLETE-${biomeId}-${index}`, {
          roomTarget: params.roomTarget,
          extraConnectionRate: params.loopRate / 100,
          width: params.mapWidth,
          height: params.mapHeight,
          minRoomSize: params.minRoomSize,
          maxRoomSize: params.maxRoomSize,
          corridorRadius: params.corridorRadius,
          roomPadding: params.roomPadding,
        });
        checkObjectives(dungeon);
        expect(dungeon.seed).toBe(`COMPLETE-${biomeId}-${index}`);
      }
    }
  });

  test("tight maps keep all objectives reachable", () => {
    for (let index = 0; index < 20; index += 1) {
      const dungeon = generateDungeon(`TIGHT-${index}`, {
        roomTarget: 8,
        minRoomSize: 3,
        maxRoomSize: 5,
        width: 41,
        height: 41,
        roomPadding: 1,
        corridorRadius: 0,
      });
      checkObjectives(dungeon);
    }
  });
});
