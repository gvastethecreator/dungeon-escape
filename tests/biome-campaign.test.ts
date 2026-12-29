import { describe, expect, test } from "bun:test";

import { DUNGEON_GENERATION_INPUT_RANGES } from "../src/domain/core";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import {
  CAMPAIGN_FLOOR_COUNT,
  campaignMapIndex,
  biomeCampaignParams,
  biomeCampaignFloorCount,
  biomeCampaignRank,
  biomeDifficultyRank,
  nextBiomeId,
} from "../src/systems/BiomeCampaign";
import { CAMPAIGN_ORDER, listBiomeIds } from "../src/systems/BiomeIdentity";

function withinGenerationRanges(params: ReturnType<typeof biomeCampaignParams>): void {
  for (const [key, range] of Object.entries(DUNGEON_GENERATION_INPUT_RANGES) as Array<
    [keyof typeof DUNGEON_GENERATION_INPUT_RANGES, { min: number; max: number }]
  >) {
    const value = params[key];
    expect(value).toBeGreaterThanOrEqual(range.min);
    expect(value).toBeLessThanOrEqual(range.max);
  }
}

describe("biome campaign difficulty ramp", () => {
  test("uses smaller campaign layouts while keeping the biome ramp", () => {
    const expectedLayouts = {
      ancient: [8, 41],
      molten: [11, 51],
      frost: [12, 55],
      grim: [13, 59],
      verdant: [14, 63],
      ash: [15, 67],
      iron: [16, 71],
      obsidian: [18, 77],
      sunken: [20, 83],
      fungal: [22, 89],
      backrooms: [34, 105],
      inferno: [20, 77],
    } as const;
    for (const biomeId of listBiomeIds()) {
      const params = biomeCampaignParams(biomeId);
      expect([params.roomTarget, params.mapWidth] as const).toEqual(expectedLayouts[biomeId]);
      expect(params.mapHeight).toBe(params.mapWidth);
    }
  });

  test("orders biomes from Ancient (easiest) to Inferno (hardest)", () => {
    const order = listBiomeIds();
    expect(order[0]).toBe("ancient");
    expect(order.slice(-2)).toEqual(["backrooms", "inferno"]);
    expect(biomeDifficultyRank("ancient")).toBe(0);
    expect(biomeDifficultyRank("backrooms")).toBe(10);
    expect(biomeDifficultyRank("inferno")).toBe(order.length - 1);
  });

  test("nextBiomeId walks campaign order and stops after Inferno", () => {
    const order = CAMPAIGN_ORDER;
    expect(order).toEqual([
      "ancient",
      "ash",
      "frost",
      "molten",
      "grim",
      "verdant",
      "iron",
      "obsidian",
      "sunken",
      "fungal",
      "backrooms",
      "inferno",
    ]);
    expect(nextBiomeId("fungal")).toBe("backrooms");
    expect(nextBiomeId("backrooms")).toBe("inferno");
    expect(nextBiomeId("inferno")).toBeNull();
    for (let i = 0; i < order.length - 1; i += 1) {
      expect(nextBiomeId(order[i]!)).toBe(order[i + 1]!);
    }
  });

  test("keeps legacy layout sizes stable while ramping enemy density in live campaign order", () => {
    const legacy = listBiomeIds();
    for (let i = 1; i < legacy.length; i += 1) {
      const prev = biomeCampaignParams(legacy[i - 1]!);
      const next = biomeCampaignParams(legacy[i]!);
      withinGenerationRanges(prev);
      withinGenerationRanges(next);
      if (legacy[i] === "inferno") {
        expect(next.loopRate).toBe(50);
        expect(next.corridorRadius).toBe(1);
      } else {
        expect(next.roomTarget).toBeGreaterThanOrEqual(prev.roomTarget);
        expect(next.mapWidth).toBeGreaterThanOrEqual(prev.mapWidth);
      }
    }
    for (let i = 1; i < CAMPAIGN_ORDER.length; i += 1) {
      const prevId = CAMPAIGN_ORDER[i - 1]!;
      const nextId = CAMPAIGN_ORDER[i]!;
      const prev = biomeCampaignParams(prevId);
      const next = biomeCampaignParams(nextId);
      expect(biomeCampaignRank(nextId)).toBe(i);
      expect(next.enemyDensity).toBeGreaterThanOrEqual(prev.enemyDensity);
      expect(campaignMapIndex(nextId, 0)).toBeGreaterThan(campaignMapIndex(prevId, 0));
    }
  });

  test("makes Backrooms a large outlier versus Ancient", () => {
    const ancient = biomeCampaignParams("ancient");
    const backrooms = biomeCampaignParams("backrooms");
    expect(backrooms.roomTarget).toBeGreaterThanOrEqual(ancient.roomTarget * 3);
    expect(backrooms.mapWidth * backrooms.mapHeight).toBeGreaterThan(
      ancient.mapWidth * ancient.mapHeight * 4,
    );
    expect(backrooms.enemyDensity).toBe(100);
  });

  test("adds floors gradually without exceeding the multi-slab stack contract", () => {
    const ids = listBiomeIds();
    let prior = 1;
    for (const id of ids) {
      const count = biomeCampaignFloorCount(id);
      if (id === "inferno") expect(count).toBe(1);
      else expect(count).toBeGreaterThanOrEqual(prior);
      expect(count).toBeGreaterThanOrEqual(1);
      expect(count).toBeLessThanOrEqual(4);
      prior = count;
    }
    expect(biomeCampaignFloorCount("ancient")).toBe(1);
    expect(biomeCampaignFloorCount("fungal")).toBe(3);
    expect(biomeCampaignFloorCount("backrooms")).toBe(4);
    expect(campaignMapIndex("backrooms", 3)).toBe(23);
    expect(campaignMapIndex("inferno", 0)).toBe(24);
    expect(CAMPAIGN_FLOOR_COUNT).toBe(25);
  });

  test("can generate a Backrooms-scale dungeon from campaign params", () => {
    const params = biomeCampaignParams("backrooms");
    const dungeon = generateDungeon("BIOME-BACKROOMS-TEST", {
      roomTarget: params.roomTarget,
      extraConnectionRate: params.loopRate / 100,
      width: params.mapWidth,
      height: params.mapHeight,
      minRoomSize: params.minRoomSize,
      maxRoomSize: params.maxRoomSize,
      corridorRadius: params.corridorRadius,
      roomPadding: params.roomPadding,
    });
    expect(dungeon.width).toBe(params.mapWidth);
    expect(dungeon.height).toBe(params.mapHeight);
    expect(dungeon.stats.roomCount).toBeGreaterThan(20);
  });
});
