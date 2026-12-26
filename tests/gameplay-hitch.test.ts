import { describe, expect, test } from "bun:test";

describe("gameplay hitch recovery", () => {
  test("map builds yield between atmosphere and biome props", async () => {
    const scene = await Bun.file(
      new URL("../src/world/StaticDungeonScene.ts", import.meta.url),
    ).text();

    expect(scene).toContain("this.scatterCobwebs(dungeon, random)");
    expect(scene).toContain("this.scatterRoomAtmosphereProps(dungeon, random)");
    expect(scene).toContain("this.scatterBiomeSpriteProps(dungeon)");
    expect(scene).toMatch(
      /this\.addAtmosphereProps\([^)]+\);\s*yield;\s*(?:\/\/[^\n]*\s*)*this\.scatterBiomeSpriteProps/,
    );
  });
});
