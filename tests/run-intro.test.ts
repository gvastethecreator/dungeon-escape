import { describe, expect, test } from "bun:test";

describe("new-game corridor", () => {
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
    expect(source).toContain("return runIntroDirector.start");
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
    expect(source).toContain("arrival.present(resolveActiveMood(map).id, signal)");
    expect(director).toContain('path: "corridor"');
    expect(director).toContain("restorePlayInputAndFocus");
  });

  test("copy exposes loading and entering status lines", async () => {
    const copy = await Bun.file(new URL("../src/ui/copy.ts", import.meta.url)).text();
    expect(copy).toContain("pleaseWait:");
    expect(copy).toContain("preparingDungeon:");
    expect(copy).toContain("restoringDungeon:");
    expect(copy).toContain("openingUndercroft:");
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
