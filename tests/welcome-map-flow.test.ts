import { describe, expect, test } from "bun:test";

describe("welcome and map flow", () => {
  test("loads with Start game and Continue, without the redundant Enter button", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="welcome-screen"');
    expect(host).toContain('id="welcome-new"');
    expect(host).toContain('id="welcome-continue"');
    expect(host).not.toContain('id="welcome-custom"');
    expect(host).toContain("Start game");
    expect(host).toContain('id="welcome-biome-picker"');
    expect(host).toContain('id="biome-picker-grid"');
    expect(host).toContain("Choose a map");
    expect(host).toContain('id="boot-screen"');
    expect(host).toContain('class="is-booting"');
    expect(host).not.toContain('class="welcome-art"');
    expect(host).not.toContain("/assets/ui/biome-screens/ancient-main.webp");
    expect(host).toContain("Dungeon Escape");
    expect(host).not.toContain("Iron Ash");
    expect(host).not.toContain('id="pointer-lock"');
  });

  test("only Start game requests a missing name and confirmation opens the picker", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    expect(host).toContain('id="welcome-profile-submit"');
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const editor = await Bun.file(new URL("../src/ui/PlayerName.ts", import.meta.url)).text();
    expect(host).toContain("Save name");
    expect(host).toContain('id="rename-player"');
    expect(editor).toContain("if (current().name) pickMap()");
    expect(editor).toContain("else open(pickMap)");
    expect(editor).toContain("savePlayerIdentity(current(), field.value)");
    expect(editor).not.toContain("loadRuntime(");
    // The shell may unlock the final map after renderer warmup and before descent.
    const handoff = main.indexOf("if (!signal.aborted)", main.indexOf("if (welcomeGraphics)"));
    expect(handoff).toBeGreaterThan(-1);
    expect(main.indexOf("loadCampaignPlayer()")).toBeGreaterThan(handoff);
    expect(shell).toMatch(/if \(id === "welcome-new"\) \{\s*newGame\(/);
    expect(main).toMatch(/welcomeNew\.addEventListener\("click"[^}]*newGame\(showBiomePicker\)/);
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

  test("Continue uses the covered intro without an editor entry point", async () => {
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const continueAt = main.indexOf('elements.welcomeContinue.addEventListener("click"');
    const customAt = main.indexOf('elements.welcomeCustom.addEventListener("click"');
    const optionsAt = main.indexOf('elements.optionsResume.addEventListener("click"');
    const continueHandler = main.slice(continueAt, optionsAt);

    expect(main).toContain("function setWelcomeTransitionBusy");
    expect(main).toContain('elements.welcomeScreen.setAttribute("aria-busy", "true")');
    expect(main).toContain('elements.welcomeScreen.removeAttribute("aria-busy")');
    expect(continueAt).toBeGreaterThan(-1);
    expect(customAt).toBe(-1);
    expect(optionsAt).toBeGreaterThan(continueAt);
    expect(continueHandler).toContain(
      "setWelcomeTransitionBusy(true, COPY.status.restoringDungeon)",
    );
    expect(css).toContain(".welcome-card .welcome-status:empty");
    expect(continueHandler).toContain(
      "await startPlayWithSeed(restore.generation.seed, { restore })",
    );
    expect(continueHandler).not.toContain("setSceneFadeOpaque(");
    expect(main).toContain("await waitForRendererWarmup(timeoutMs, signal)");
    expect(main).toContain("arrival.begin(mood, activeMapLabel(mood), !!restore?.playerPose)");
    const arrival = await Bun.file(new URL("../src/game/MenuArrival.ts", import.meta.url)).text();
    expect(arrival).toContain("holdThreshold(mood, label).surface.append(line)");
    expect(main).toContain("if (!walk.final) menuCorridor.prepareLanding(destinationMood())");
  });

  test("the menu and loading caption share the corridor and the same lettering", async () => {
    const css = await Bun.file(new URL("../src/styles/menu.css", import.meta.url)).text();
    expect(css).toContain(".threshold-caption");
    expect(css).toContain(".map-name");
    expect(css).not.toContain("biome-screens/");
    expect(css).not.toContain("--vista");
    expect(css).not.toContain("map-crests.png");
  });

  test("ships unique single-ink symbols for all 12 maps and main menu actions", async () => {
    const { CAMPAIGN_ORDER } = await import("../src/systems/BiomeIdentity");
    const { BIOME_SYMBOL_PATHS, MENU_ACTION_PATHS, biomeSymbolMarkup, menuActionSvg } =
      await import("../src/ui/MenuSymbols");
    const css = await Bun.file(new URL("../src/styles/menu.css", import.meta.url)).text();
    const seen = new Set<string>();
    for (const id of CAMPAIGN_ORDER) {
      const path = BIOME_SYMBOL_PATHS[id];
      expect(path.length).toBeGreaterThan(20);
      expect(seen.has(path)).toBe(false);
      seen.add(path);
      const svg = biomeSymbolMarkup(id);
      expect(svg).toContain('fill="currentColor"');
      expect(svg).not.toMatch(/gradient|image|#[0-9a-f]{3}|rgb\(|hsl\(/i);
    }
    expect(seen.size).toBe(12);
    for (const [key, path] of Object.entries(MENU_ACTION_PATHS)) {
      expect(path.length).toBeGreaterThan(15);
      expect(seen.has(path)).toBe(false);
      seen.add(path);
      const svg = menuActionSvg(key as keyof typeof MENU_ACTION_PATHS);
      expect(svg).toContain('fill="currentColor"');
      expect(css).toContain(path);
    }
  });

  test("routes Start game to biome pick and Continue to play", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(source).toContain("showBiomePicker()");
    expect(source).toContain("startNewGameWithBiome(");
    expect(source).toContain("forcedPlayMoodId");
    expect(source).not.toContain("welcomeCustom");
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
