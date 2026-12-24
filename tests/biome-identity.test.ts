import { describe, expect, test } from "bun:test";

import { getBiomeIdentity, listBiomeIds, parseBiomeId } from "../src/systems/BiomeIdentity";
import { getDungeonMood, listDungeonMoodIds } from "../src/systems/DungeonMood";

const ALL_BIOMES = [
  "ancient",
  "molten",
  "frost",
  "grim",
  "verdant",
  "ash",
  "iron",
  "obsidian",
  "sunken",
  "fungal",
  "backrooms",
] as const;

describe("biome identity", () => {
  test("owns stable IDs, order and labels", () => {
    expect(listBiomeIds()).toEqual(ALL_BIOMES);
    expect(getBiomeIdentity("grim")).toEqual({ id: "grim", label: "Grim" });
    expect(Object.isFrozen(listBiomeIds())).toBe(true);
    expect(Object.isFrozen(getBiomeIdentity("grim"))).toBe(true);
  });

  test("keeps runtime mood identity and free-text parsing on the same seam", () => {
    expect(listDungeonMoodIds()).toBe(listBiomeIds());
    for (const id of ALL_BIOMES) {
      expect(getDungeonMood(id).id).toBe(id);
      expect(getDungeonMood(id).label).toBe(getBiomeIdentity(id).label);
    }
    expect(parseBiomeId(" FROST ")).toBe("frost");
    expect(parseBiomeId("nope")).toBeNull();
    expect(parseBiomeId(null)).toBeNull();
  });
});
