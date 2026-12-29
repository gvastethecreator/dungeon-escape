import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { getBiomeIdentity, listBiomeIds, type BiomeId } from "../src/systems/BiomeIdentity";
import { biomeHoverColor, biomeIconSrc, expandBiomeStars } from "../src/systems/BiomeUi";
import { hasLocalSourceAssets } from "./local-source-assets";

const iconRoot = join(import.meta.dir, "../public/assets/ui/biome-icons");

describe("biome picker icons", () => {
  test("ships a transparent icon for every biome identity", () => {
    for (const id of listBiomeIds()) {
      expect(existsSync(join(iconRoot, `${id}.webp`))).toBe(true);
      expect(biomeIconSrc(id)).toBe(`/assets/ui/biome-icons/${id}.webp`);
      expect(biomeHoverColor(id).startsWith("#")).toBe(true);
    }
  });

  test("ships black and transparent spritesheets", () => {
    expect(existsSync(join(iconRoot, "biome-icons-sheet-black.webp"))).toBe(true);
    expect(existsSync(join(iconRoot, "biome-icons-sheet.webp"))).toBe(true);
  });

  test.skipIf(!hasLocalSourceAssets("runtime-metadata", "ui", "biome-icons", "manifest.json"))(
    "keeps the local biome-icon production manifest",
    () => {
      expect(
        existsSync(
          join(import.meta.dir, "../assets-source/runtime-metadata/ui/biome-icons/manifest.json"),
        ),
      ).toBe(true);
    },
  );

  test("expands biome star counts into a colored row", () => {
    const stars = expandBiomeStars({ Molten: 2, Frost: 1, Ancient: 1 });
    expect(stars).toHaveLength(4);
    expect(stars.map((star) => star.label)).toEqual(
      ["ancient", "frost", "molten", "molten"].map((id) => getBiomeIdentity(id as BiomeId).label),
    );
    expect(new Set(stars.map((star) => star.color)).size).toBe(3);
    expect(stars[1]?.color).toBe(biomeHoverColor("frost"));
    expect(stars[2]?.color).toBe(biomeHoverColor("molten"));
    expect(stars[3]?.color).toBe(biomeHoverColor("molten"));
  });
});
