import { describe, expect, test } from "bun:test";

describe("welcome and map flow", () => {
  test("loads with New Game, Continue, and Custom Run, without the redundant Enter button", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="welcome-screen"');
    expect(host).toContain('id="welcome-new"');
    expect(host).toContain('id="welcome-continue"');
    expect(host).toContain('id="welcome-custom"');
    expect(host).toContain("Custom run");
    expect(host).toContain('id="welcome-biome-picker"');
    expect(host).toContain('id="biome-picker-grid"');
    expect(host).toContain("Choose a map");
    expect(host).toContain('id="boot-screen"');
    expect(host).toContain('class="is-booting"');
    expect(host).toContain('class="welcome-art"');
    expect(host).toContain("/assets/ui/biome-screens/ancient-main.webp");
    expect(host).toContain('data-biome-id="ancient"');
    expect(host).toContain("Dungeon Escape");
    expect(host).not.toContain("Iron Ash");
    expect(host).not.toContain('id="pointer-lock"');
  });

  test("the name editor is optional and never starts a descent", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    expect(host).toContain('id="welcome-profile-submit"');
    expect(host).toContain("SAVE NAME");
    expect(host).not.toContain("START NEW GAME");
    expect(shell).toMatch(/function hydrateWelcome[\s\S]*?showHome\(\);/);
    expect(shell).not.toContain("profile-submit");
  });

  test("boot screen covers the shell until main dismisses it", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(host).toContain('id="boot-fill"');
    expect(host).toContain('id="boot-status"');
    expect(css).toContain("body.is-booting");
    expect(css).toContain(".boot-screen");
    expect(main).toContain("dismissBootScreen");
    expect(main).toContain("waitForRendererWarmup");
    expect(main).toContain("setBootProgress");
  });

  test("normal first-run boot reaches the menu before building or warming a play world", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const qaBranchAt = main.lastIndexOf("if (visualQaState)");
    const normalBranchAt = main.indexOf("} else {", qaBranchAt);
    const bootEndAt = main.indexOf("syncThreeRenderLoop();", normalBranchAt);
    const normalBoot = main.slice(normalBranchAt, bootEndAt);

    expect(qaBranchAt).toBeGreaterThan(-1);
    expect(normalBranchAt).toBeGreaterThan(qaBranchAt);
    expect(bootEndAt).toBeGreaterThan(normalBranchAt);
    expect(normalBoot).not.toContain("buildDungeon(");
    expect(normalBoot).not.toContain("waitForRendererWarmup");
    expect(normalBoot).toContain("setWelcomeOpen(true)");
    expect(main).toContain('setEditorSurface("runtime")');
  });

  test("Continue uses the covered intro and Custom Run builds no world", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const continueAt = main.indexOf('elements.welcomeContinue.addEventListener("click"');
    const customAt = main.indexOf('elements.welcomeCustom.addEventListener("click"');
    const optionsAt = main.indexOf('elements.optionsResume.addEventListener("click"');
    const continueHandler = main.slice(continueAt, customAt);
    const customHandler = main.slice(customAt, optionsAt);

    expect(main).toContain("function setWelcomeTransitionBusy");
    expect(main).toContain('elements.welcomeScreen.setAttribute("aria-busy", "true")');
    expect(main).toContain('elements.welcomeScreen.removeAttribute("aria-busy")');
    expect(continueAt).toBeGreaterThan(-1);
    expect(customAt).toBeGreaterThan(continueAt);
    expect(optionsAt).toBeGreaterThan(customAt);
    expect(continueHandler).toContain(
      "setWelcomeTransitionBusy(true, COPY.status.restoringDungeon)",
    );
    expect(css).toContain(".welcome-card .welcome-status:empty");
    expect(continueHandler).toContain(
      "await startPlayWithSeed(restore.generation.seed, { restore })",
    );
    expect(continueHandler).not.toContain("setSceneFadeOpaque(");
    expect(main).toContain("await waitForRendererWarmup(timeoutMs, signal)");
    expect(main).toContain("arrival.begin(mood, !!restore)");
    expect(customHandler).toContain(
      "setWelcomeTransitionBusy(true, COPY.status.openingUndercroft)",
    );
    expect(customHandler).not.toContain("buildDungeon(");
  });

  test("uses a full-frame biome cover without baking menu copy into the image", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const art = Bun.file(
      new URL("../public/assets/ui/biome-screens/ancient-main.webp", import.meta.url),
    );
    expect(css).toMatch(/\.welcome-art,[^{]*\{[\s\S]*object-fit:\s*cover/);
    expect(css).toContain(".welcome-screen:after");
    expect(css).toContain(".welcome-menu");
    expect(css).toContain(".welcome-menu__item--primary");
    expect(css).toContain("justify-items: center");
    expect(css).toContain(".biome-picker-option__icon");
    expect(css).toContain("--vista");
    expect(await art.exists()).toBe(true);
    expect(art.size).toBeLessThan(400_000);
  });

  test("aligns the standalone logo with the centered welcome card", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(css).toMatch(/\.welcome-brand,\s*\.welcome-home\s*\{[^}]*text-align:\s*center/);
  });

  test("routes New Game to biome pick, Custom Run to the Undercroft, and Continue to play", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(source).toContain("showBiomePicker()");
    expect(source).toContain("startNewGameWithBiome(");
    expect(source).toContain("forcedPlayMoodId");
    expect(source).toMatch(
      /welcomeCustom[\s\S]*setEngineMode\("editor"[\s\S]*setEditorSurface\("undercroft"\)/,
    );
    expect(source).toMatch(/welcomeContinue[\s\S]*planRunResumeRestore[\s\S]*startPlayWithSeed/);
    expect(source).toMatch(/activatePlayMode\(\) \{\s*setEngineMode\("play"/);
  });

  test("M uses the large map state and keeps the compact map available", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const input = await Bun.file(new URL("../src/ui/PlayInput.ts", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const { InputMapper } = await import("../src/input");
    const mapper = new InputMapper();
    mapper.keyDown("KeyM");
    expect(mapper.update(1 / 60).actions.map.pressed).toBe(true);
    expect(input).toContain("frame.actions.map.pressed");
    expect(source).toContain('classList.toggle("is-expanded", mapExpanded)');
    expect(css).toContain(".map-panel.is-expanded");
    expect(css).not.toContain(".map-panel.is-collapsed");
  });
});
