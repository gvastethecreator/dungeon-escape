import { describe, expect, test } from "bun:test";
import { getBiomeIdentity, listBiomeIds, type BiomeId } from "../src/systems/BiomeIdentity";
import { biomeHoverColor, expandBiomeStars } from "../src/systems/BiomeUi";
import { ICON_GRID, MAP_ICONS, iconPath } from "../src/ui/MapIcons";

describe("biome picker icons", () => {
  test("draws every map, the padlock and the arrow on one grid, each with its own shape", () => {
    expect(Object.keys(MAP_ICONS).sort()).toEqual([...listBiomeIds(), "locked", "next"].sort());
    for (const drawing of Object.values(MAP_ICONS)) {
      const rows = drawing.trim().split("\n");
      expect(rows).toHaveLength(ICON_GRID);
      for (const row of rows) expect(row).toMatch(/^[.#]{24}$/);
    }
    const ids = [...listBiomeIds(), "locked", "next"] as const;
    expect(new Set(ids.map(iconPath)).size).toBe(ids.length);
  });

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
