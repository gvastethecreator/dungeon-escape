import { describe, expect, test } from "bun:test";

import { parseForgeDungeonMessage } from "../src/dungeon/forgeIntake";
import { FORGE_THEME_PROFILES } from "../src/forge/ForgeThemeProfiles";
import type { ForgeThemeId } from "../src/forge/ForgeThemeProfiles";
import { generateForgeDungeon } from "../src/forge/generateForgeDungeon";
import { resolveForgeOverlayRoutes } from "../src/forge/ForgePresentationGeometry";
import { listForgeBiomeIds } from "../src/systems/BiomeIdentity";

const params = { seed: 424242, roomCount: 24, loopChance: 0.15, decorDensity: 0.6 };
function buildParams(themeKey: ForgeThemeId) {
  return { ...params, themeKey };
}

describe("Forge pure generation", () => {
  test("keeps each Forge profile aligned with biome identity", () => {
    // Editor chips stay on forge-supported biomes; campaign theater also needs
    // ash/iron profiles so New Game map colors match play.
    for (const id of listForgeBiomeIds()) {
      expect(FORGE_THEME_PROFILES[id]).toBeDefined();
    }
    expect(FORGE_THEME_PROFILES.ash).toBeDefined();
    expect(FORGE_THEME_PROFILES.iron).toBeDefined();
  });

  test("imports without a DOM or WebGL runtime", async () => {
    expect(globalThis.document).toBeUndefined();
    const module = await import("../src/forge/generateForgeDungeon");
    expect(module.generateForgeDungeon).toBe(generateForgeDungeon);
  });

  test("rejects a room count that cannot form a dungeon", () => {
    expect(() =>
      generateForgeDungeon({
        ...buildParams("grim"),
        roomCount: 1,
      }),
    ).toThrow("Forge generation roomCount must be an integer from 2 to 80.");
  });

  test("rejects invalid public generator parameters before generation", () => {
    const valid = buildParams("grim");
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ seed: 1e308 }, "Forge generation seed must be an unsigned 32-bit integer."],
      [{ roomCount: 2.5 }, "Forge generation roomCount must be an integer from 2 to 80."],
      [{ loopChance: Number.NaN }, "Forge generation loopChance must be a number from 0 to 1."],
      [
        { decorDensity: Number.POSITIVE_INFINITY },
        "Forge generation decorDensity must be a number from 0 to 1.",
      ],
      [{ themeKey: "nope" }, "Forge generation themeKey is unsupported."],
    ];

    for (const [override, message] of cases) {
      expect(() =>
        generateForgeDungeon({
          ...valid,
          ...override,
        } as Parameters<typeof generateForgeDungeon>[0]),
      ).toThrow(message);
    }
  });

  test("is deterministic while returning fresh, cloneable output", () => {
    const params = buildParams("molten");
    const first = generateForgeDungeon(params);
    const second = generateForgeDungeon(params);

    expect(first).not.toBe(second);
    expect(first.grid).not.toBe(second.grid);
    expect(first.roomId).not.toBe(second.roomId);
    expect(first).toEqual(second);

    const clone = structuredClone(first);
    expect(clone).not.toBe(first);
    expect(clone.grid).not.toBe(first.grid);
    expect(clone).toEqual(first);
  });

  test("exposes a complete walkable route for every rendered graph edge", () => {
    for (const themeKey of listForgeBiomeIds()) {
      const dungeon = generateForgeDungeon(buildParams(themeKey));
      const routes = resolveForgeOverlayRoutes({
        width: dungeon.W,
        height: dungeon.H,
        grid: dungeon.grid,
        rooms: dungeon.rooms,
        pairs: dungeon.edges,
        routes: dungeon.edgeRoutes,
        walkableValues: [1, 3],
      });
      expect(routes).toHaveLength(dungeon.edges.length);
      expect(
        routes.every((route) => route.length > 1),
        themeKey,
      ).toBe(true);
    }
  });

  test("produces a v1 payload accepted by the Forge intake for every theme", () => {
    for (const themeKey of listForgeBiomeIds()) {
      const dungeon = generateForgeDungeon(buildParams(themeKey));
      const result = parseForgeDungeonMessage({
        type: "black-flag:forge-dungeon",
        version: 1,
        dungeon,
      });

      expect(result.kind, themeKey).toBe("accepted");
      if (result.kind === "accepted") expect(result.value.params.profile).toBe(themeKey);
    }
  });
});
