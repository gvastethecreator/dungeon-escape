import { describe, expect, test } from "bun:test";
import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { isFloorCell } from "../src/dungeon/generateDungeon";
import { gridToWorld } from "../src/dungeon/gridCollision";
import { biomeCampaignFloorCount, biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { findRoomEntrance } from "../src/world/RoomEntrance";
import { WORLD_TILE_SIZE } from "../src/world/WorldMetrics";

describe("new-game corridor", () => {
  test("Backrooms crossroads leave a real corner behind, even with the first approach occupied", () => {
    const { dungeon } = generateDungeonBuild({
      seed: "ASH-M9",
      params: biomeCampaignParams("backrooms"),
      floorCount: biomeCampaignFloorCount("backrooms"),
    });
    const spawn = gridToWorld(dungeon, dungeon.spawn, WORLD_TILE_SIZE);
    const first = findRoomEntrance(dungeon, [], []);
    const position = {
      x: spawn.x + Math.sin(first.yaw) * 2,
      z: spawn.z + Math.cos(first.yaw) * 2,
    };
    const next = findRoomEntrance(dungeon, [], [{ position }]);
    expect(next.yaw).not.toBe(first.yaw);
    expect(next.depth).toBeGreaterThan(0);
    // Held movement after the handoff should lead into an open aisle.
    const forwardX = Math.round(Math.sin(next.lookYaw));
    const forwardZ = Math.round(Math.cos(next.lookYaw));
    expect(
      isFloorCell(dungeon, dungeon.spawn.x - 2 * forwardX, dungeon.spawn.y - 2 * forwardZ),
    ).toBe(true);
    const x = Math.round(Math.sin(next.yaw));
    const z = Math.round(Math.cos(next.yaw));
    expect(isFloorCell(dungeon, dungeon.spawn.x + 2 * x, dungeon.spawn.y + 2 * z)).toBe(false);
  });

  test("host markup includes fade and intro status surfaces", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="scene-fade"');
    expect(host).toContain('id="run-intro-status"');
    expect(host).toContain('class="scene-fade"');
  });

  test("main delegates New Game and Hall seeds to the run intro director", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const fade = await Bun.file(new URL("../src/ui/SceneFade.ts", import.meta.url)).text();
    const director = await Bun.file(
      new URL("../src/game/RunIntroDirector.ts", import.meta.url),
    ).text();
    expect(source).toContain("const runIntroDirector = new RunIntroDirector");
    expect(source).toMatch(/return runIntroDirector\s*\.start\(request\)/);
    expect(source).toContain('startPlayWithSeed(entry.seed, { runSource: "campaign" })');
    expect(source).not.toContain("runIntroToken");
    expect(source).not.toContain("buildPlayWorldForIntro");
    expect(director).toContain("startPresentation");
    expect(director).toContain("clearLoader");
    expect(director).toContain("showLoader: false");
    expect(source).toContain("setSceneLoaderVisible");
    expect(source).toContain("moodId: resolveSceneLoaderMoodId");
    expect(fade).toContain("enemy.show(ports.moodId())");
    expect(fade).toContain("enemy.hide()");
    expect(source).toContain("generateDungeonBuild");
    expect(source).toContain("runIntroInputGate");

    expect(source).not.toContain("presentMap(");
    expect(source).toMatch(
      /const mood = resolveActiveMood\(map\).id;\s*return arrival.present\(mood, activeMapLabel\(mood\), signal\)/,
    );
    expect(director).toContain('path: "corridor"');
    expect(director).toContain("restorePlayInputAndFocus");
  });

  test("copy exposes loading and entering status lines", async () => {
    const copy = await Bun.file(new URL("../src/ui/copy.ts", import.meta.url)).text();
    expect(copy).toContain("pleaseWait:");
    expect(copy).toContain("preparingDungeon:");
    expect(copy).toContain("restoringDungeon:");
    expect(copy).not.toContain("openingUndercroft:");
    expect(copy).not.toContain("drawingMap:");
    expect(copy).toContain("enteringDungeon:");
  });

  test("the corridor stays above Play without exposing the editor or HUD", async () => {
    const editorCss = await Bun.file(new URL("../src/styles/editor.css", import.meta.url)).text();
    const shellCss = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(editorCss).not.toContain("data-run-intro");
    expect(shellCss).toContain(".scene-fade");
    expect(shellCss).toContain(".scene-fade.is-opaque");
    expect(shellCss).toContain(".app-shell[data-arrival]");
    expect(shellCss).toContain(":not(#menu-corridor, #scene, #run-intro-status");
  });
});
