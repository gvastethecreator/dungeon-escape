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
  "inferno",
] as const;

describe("biome identity", () => {
  test("owns stable IDs, order and labels", () => {
    expect(listBiomeIds()).toEqual(ALL_BIOMES);
    for (const language of ["en", "es"] as const) {
      const labels = new Set<string>();
      for (const id of ALL_BIOMES) {
        const map = getBiomeIdentity(id);
        expect(id[0].toUpperCase() + id.slice(1)).toBe(map.scoreKey);
        const title = map[language];
        if (id === "backrooms") expect(title).toBe("? ? ? ? ?");
        else {
          expect(title.split(" ").length).toBeGreaterThanOrEqual(2);
          expect(title.split(" ").length).toBeLessThanOrEqual(4);
        }
        labels.add(title);
      }
      expect(labels.size).toBe(ALL_BIOMES.length);
    }
    expect(getBiomeIdentity("obsidian")).toMatchObject({
      en: "Ghostlight Prison",
      es: "Luz de ultratumba",
    });
    expect(getBiomeIdentity("sunken")).toMatchObject({
      en: "The Drowned Passage",
      es: "Los ahogados",
    });
    expect(getBiomeIdentity("inferno")).toMatchObject({
      en: "Flesh Inferno",
      es: "Infierno de carne",
    });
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
