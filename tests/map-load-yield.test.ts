import { describe, expect, test } from "bun:test";

describe("map load cover and yields", () => {
  test("host yields under a visible cover instead of blocking the tab", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const world = await Bun.file(new URL("../src/world/DungeonWorld.ts", import.meta.url)).text();
    const scene = await Bun.file(
      new URL("../src/world/StaticDungeonScene.ts", import.meta.url),
    ).text();

    expect(main).toContain("function isMapLoadCovered");
    expect(main).toContain("function yieldToEventLoop");
    expect(main).toContain("generateDungeonBuildWithYield");
    expect(main).toMatch(/await yieldMapLoadFrame\(\);\s*loadTrace\.begin\("generation"\);/);
    expect(main).toMatch(
      /if \(!isMapLoadCovered\(\) \|\| performance\.now\(\) - sliceStarted < \(arrival\.active \? 6 : 12\)\) return;\s*await yieldMapLoadFrame\(\);/,
    );
    expect(world).toContain("prepared?.enemies ?? this.buildResidentEnemyRuntime(dungeon, floor)");
    expect(world).toMatch(
      /this\.finishDungeonPopulation\(dungeon, loadTrace\);\s*await yieldToMain\(\);/,
    );
    expect(world).toContain("while (!steps.next().done) await yieldToMain();");
    expect(scene).toMatch(/yield;\s*yield\* this\.addArchitecture\(/);
  });

  test("the cover announces a load by name", async () => {
    const html = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();

    expect(html).toContain('aria-label="Loading"');
    expect(css).toContain(".scene-loader__kicker");
    expect(css).toContain('.welcome-screen[aria-busy="true"]');
  });
});
