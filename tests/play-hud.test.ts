import { describe, expect, test } from "bun:test";

describe("Play HUD structure (Relicario)", () => {
  test("keeps health left, clock above, and keys bottom-right", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(host).toContain('id="play-objective"');
    expect(host).not.toContain('id="play-toast"');
    expect(host).toContain('data-move="fire"');
    expect(host).toContain("interaction-prompt__coarse");
    expect(host).toContain('id="look-sensitivity"');
    expect(host).toContain('id="heart"');
    expect(host).toContain('role="meter"');
    expect(host).toContain('class="key-slots"');
    expect(host).toContain('class="play-progress"');
    expect(host).toContain('id="run-timer"');
    // Timer is a direct play-hud child so its position is viewport-relative.
    const timerIndex = host.indexOf('id="run-timer"');
    const progressIndex = host.indexOf('class="play-progress"');
    expect(timerIndex).toBeGreaterThanOrEqual(0);
    expect(progressIndex).toBeGreaterThan(timerIndex);
    expect(host).toContain('id="time-freeze-status"');
    expect(host).toContain('id="time-freeze-value"');
    expect(host).toContain('id="luminous-ward-status"');
    expect(host).toContain('id="luminous-ward-value"');
    expect(host).toContain('id="annihilation-pulse-status"');
    expect(host).toContain('id="annihilation-pulse-value"');
    expect(host).toContain('id="shotgun-status"');
    expect(host).toContain('id="shotgun-value"');
    expect(host).toContain('id="mobility-status"');
    expect(host).toContain('id="mobility-value"');
    expect(host).not.toContain("/assets/ui/pickup-icons/");
    expect(
      [...host.matchAll(/<canvas\s+class="status-chip__icon"\s+data-item="([\w-]+)"/g)].map(
        (m) => m[1],
      ),
    ).toEqual([
      "time-freeze",
      "luminous-ward",
      "annihilation-pulse",
      "cull-brand",
      "phoenix-egg",
      "mobility",
      "clarity",
      "slow-curse",
      "frenzy-curse",
      "gloom-curse",
      "swarm-curse",
      "mirror-curse",
      "spin-curse",
    ]);
    expect(host).not.toContain("/assets/ui/stone-icons/");
    expect(host).toContain('id="slow-curse-status"');
    expect(host).toContain('id="frenzy-curse-status"');
    expect(host).toContain('id="gloom-curse-status"');
    expect(host).toContain('id="swarm-curse-status"');
    expect(host).toContain('id="hazard-status"');
    expect(host).toContain('datetime="PT0S"');
    expect(
      [...host.matchAll(/class="key-slot" data-key="(\w+)"/g)].map((match) => match[1]),
    ).toEqual(["bone", "iron", "eye", "crown"]);
    expect(host.match(/class="key-slot"/g)).toHaveLength(4);
    expect(host).not.toContain('class="map-head"');
    expect(host).toContain('id="map-toggle"');
    expect(host).toContain('aria-label="Expand map"');
    expect(host).not.toContain('id="pointer-lock"');
    expect(host).toContain("MAP TOOLS");
    expect(host).toContain('data-local-dev-only="true"');
    expect(host).toContain("SERVER RUNS");
    expect(host).toContain("PUSH TO SERVER");
    expect(host).toContain("UNDERCROFT");
    expect(host).not.toContain("RUN AUTHORITY");
    expect(host).not.toContain("PUSH BACKEND");
    expect(host).not.toContain('class="resolve-track"');
    expect(host).not.toContain("map-toggle-sr");
    expect(host).not.toContain("Kredit");
  });

  test("exposes named difficulty instead of raw enemy density", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(host).toContain("<span>DIFFICULTY</span>");
    expect(host).toContain('aria-valuetext="Standard"');
    expect(host).toContain(">STANDARD</output>");
    expect(source).toContain("syncDifficultyLabel()");
    expect(source).toContain("difficulty: { ...world.getDifficultyState() }");
  });

  test("copy exposes intro objective and map toggle labels", async () => {
    const { COPY } = await import("../src/ui/copy");
    expect([0, 1, 2, 3].map((found) => COPY.objective.findKeys(found, 4))).toEqual([
      "Find the 4 keys",
      "3 keys left",
      "2 keys left",
      "1 key left",
    ]);
    expect(COPY.hud.mapExpand).toBe("EXPAND");
    expect(COPY.hud.mapShrink).toBe("SHRINK");
    expect(COPY.pickup.itemFound).toBe("ITEM FOUND");
    expect(COPY.pickup.curseFound).toBe("CURSE FOUND");
    expect(COPY.pickup.flask).toBe("Health Restored");
    expect(COPY.pickup.timeFreeze).toBe("Frozen Hourglass");
    expect(COPY.status.timeFreeze).toContain("10 seconds");
    expect(COPY.pickup.luminousWard).toBe("Sun's Blessing");
    expect(COPY.status.luminousWard).toContain("15 seconds");
    expect(COPY.pickup.annihilationPulse).toBe("Cracked Bell");
    expect(COPY.status.annihilationPulse).toContain("13 seconds");
    expect(COPY.end.loseTitle).toBe("You Died");
    expect(COPY.end.loseProgress(4, 4, 67)).toBe("4/4 keys · 01:07.00");
    expect(COPY.end.loseProgress(2, 4, 192)).toBe("2/4 keys · 03:12.00");
    expect(COPY.end.winTitle).toBe("You escaped the dungeon");
    expect(COPY.status.won).toBe("You escaped the dungeon");
    expect(COPY.end.winLead).toBe("All four keys are bound. The exit is open.");
    expect(COPY.end.retry).toBe("Try again");
    expect(COPY.end.newDungeon).toBe("New dungeon");
    expect(COPY.hud.musicOn).toBe("ON");
    expect(COPY.hud.musicOff).toBe("OFF");
    expect(COPY.hud.audioOn).toBe("ON");
    expect(COPY.hud.crtOn).toBe("ON");
  });

  test("death offers the same layout and a new dungeon as separate actions", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    expect(host).toContain('id="retry"');
    expect(host).toContain('id="new-dungeon"');
    expect(host).toContain('id="end-next-biome"');
    expect(host).toContain('role="dialog"');
    expect(host).toContain('aria-modal="true"');
    expect(source).toMatch(/audio\.play\("lose"\);[\s\S]*hideEndNextBiome\(\)/);
    expect(css).toMatch(/\.end-overlay\[data-end="dead"\]\s*\{[\s\S]*background:\s*#000;/);
    expect(css).toMatch(/\.end-overlay\[data-end="dead"\]\s+\.end-card h1/);
    expect(css).toMatch(/\.end-overlay\[data-end="dead"\] \.end-card h1\s*\{[^}]*color: #e96554/);
    expect(css).not.toContain("gargoyle.webp");
  });

  test("uses local Hierro typefaces for project chrome and titles", async () => {
    const [html, css, editor, textFont, displayFont] = await Promise.all([
      Bun.file(new URL("../index.html", import.meta.url)).text(),
      Bun.file(new URL("../src/styles.css", import.meta.url)).text(),
      Bun.file(new URL("../src/editor/DungeonEditorView.ts", import.meta.url)).text(),
      Bun.file(new URL("../public/assets/fonts/hierro-text.woff2", import.meta.url)),
      Bun.file(new URL("../public/assets/fonts/hierro-display.woff2", import.meta.url)),
    ]);
    expect(html).not.toContain("fonts.googleapis.com");
    expect(css).toContain('font-family: "Hierro Text"');
    expect(css).toContain('font-family: "Hierro Display"');
    expect(css).toContain("/assets/fonts/hierro-text.woff2");
    expect(css).toContain("/assets/fonts/hierro-display.woff2");
    expect(editor).not.toContain("Pixelify Sans");
    expect(editor).toContain('"Hierro Text"');
    for (const file of [textFont, displayFont]) {
      expect(await file.slice(0, 4).text()).toBe("wOF2");
      const header = new DataView(await file.slice(0, 12).arrayBuffer());
      expect(header.getUint32(8)).toBe(file.size);
    }
  });

  test("victory has generated art and real run result fields", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const source = await Bun.file(new URL("../src/ui/RunEndScreen.ts", import.meta.url)).text();
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const art = Bun.file(
      new URL("../public/assets/ui/biome-screens/ancient-ending.webp", import.meta.url),
    );
    expect(host).toContain("/assets/ui/biome-screens/ancient-ending.webp");
    expect(host).toContain('data-biome-id="ancient"');
    expect(host).toContain('class="end-stage"');
    expect(host.indexOf('class="end-stage"')).toBeLessThan(host.indexOf('class="end-art"'));
    expect(host.indexOf('class="end-art"')).toBeLessThan(host.indexOf('id="end-particles"'));
    expect(await art.exists()).toBe(true);
    expect(art.size).toBeLessThan(400_000);
    for (const id of ["end-time", "end-keys", "end-distance", "end-biome", "end-seed"])
      expect(host).toContain(`id="${id}"`);
    expect(source).toContain("elements.endTime.textContent");
    expect(source).toContain("elements.endBiome.textContent");
    // Keep the exit on the left and the victory ledger on the right.
    expect(css).toMatch(
      /\.end-art\s*\{[^}]*object-fit:\s*cover;[^}]*object-position:\s*left center/,
    );
    expect(host).toContain('class="end-treasure"');
    expect(css).toMatch(/\.end-overlay\[data-end="won"\]\s+\.end-stage\s*\{[\s\S]*display:\s*flex/);
    expect(css).toMatch(
      /\.end-overlay\[data-end="won"\]\s+\.end-card\s*\{[^}]*justify-self:\s*end/,
    );
  });

  test("keeps health, keys and notices readable in play", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(css).toContain(".play-vitals:is(.recent, .is-low)");
    expect(css).toContain('.play-vitals[data-damage-kind="fire"]');
    expect(css).toContain(".key-slot.is-held canvas");
    expect(css).toContain(".play-progress");
    expect(css).toMatch(/\.run-timer\s*\{[^}]*top:[^}]*right:[^}]*text-shadow:/);
    expect(css).toContain(".status-chip");
    expect(css).toContain(".status-chip__icon");
    expect(css).toContain(".status-chip__value");
    expect(css).toContain(".status-chip[data-urgent]");
    expect(css).toContain("#gate-compass");
    expect(css).toContain(".shotgun-status");
    expect(css).toContain(".curse-status");
    expect(css).toContain('.pickup-feedback[data-kind="swarm-curse"]');
    expect(css).toContain(".map-toggle");
    expect(css).toContain(".hazard-status");
    expect(css).toContain(".play-objective.is-visible");
    expect(css).toContain(".play-objective.is-fading");
    expect(css).toMatch(/\.reticle\s*\{[^}]*opacity:\s*0\.28/s);
  });

  test("play prompts follow the active controls", async () => {
    const { COPY } = await import("../src/ui/copy");
    const { InputMapper } = await import("../src/input");
    const mapper = new InputMapper();
    const label = mapper.getActionLabel.bind(mapper);
    expect(COPY.status.exploring(label)).toContain(
      "Shift run · Hold C to crouch · Tap while moving to dash or running to slide",
    );
    expect(COPY.status.enterPlay(label)).toContain("Right click");
    expect(COPY.status.exploring(label)).toContain("Left click fire");
    expect(COPY.status.exploring(label)).toContain("E / Left click interact");
  });

  test("won end-card never enables a content scrollbar", async () => {
    const css = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const wonCard = css.match(/\.end-overlay\[data-end="won"\]\s+\.end-card\s*\{[^}]+\}/g);
    expect(wonCard?.length).toBeGreaterThan(0);
    for (const block of wonCard ?? []) {
      expect(block).not.toMatch(/overflow\s*:\s*auto/);
      expect(block).not.toMatch(/overflow-y\s*:\s*auto/);
    }
  });

  test("maps a dash press through TouchAction on a 48px phone grid", async () => {
    const [host, mapper, source, css] = await Promise.all([
      Bun.file(new URL("../index.html", import.meta.url)).text(),
      Bun.file(new URL("../src/input/InputMapper.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/ui/PlayInput.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/styles.css", import.meta.url)).text(),
    ]);
    const touchControls = host.match(/<nav class="touch-controls"[\s\S]*?<\/nav>/)?.[0] ?? "";

    for (const action of [
      "forward",
      "left",
      "backward",
      "right",
      "turnLeft",
      "turnRight",
      "interact",
      "jump",
      "dash",
    ]) {
      expect(touchControls).toContain(`data-move="${action}"`);
    }
    expect(mapper).toContain('| "dash"');
    expect(source).toContain("button.dataset.move as TouchAction | undefined");
    expect(css).toMatch(
      /\.touch-move\s*\{[^}]*grid-template:\s*repeat\(2,\s*48px\)\s*\/\s*repeat\(3,\s*48px\);/s,
    );
    expect(css).toMatch(
      /\.touch-look\s*\{[^}]*grid-template:\s*repeat\(2,\s*48px\)\s*\/\s*repeat\(3,\s*48px\);/s,
    );
    expect(css).toMatch(
      /\.touch-controls button\s*\{[^}]*min-width:\s*48px;[^}]*min-height:\s*48px;/s,
    );
    expect(css).toMatch(/\.play-hud\s*\{[^}]*bottom:\s*228px;/);
    expect(css).not.toContain("repeat(2, 46px)");
  });

  test("pauses touch play after clearing held actions and keeps resume touch-ready", async () => {
    const [host, source, pauseSession, input, css] = await Promise.all([
      Bun.file(new URL("../index.html", import.meta.url)).text(),
      Bun.file(new URL("../src/main.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/ui/PlayInput.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/styles.css", import.meta.url)).text(),
    ]);
    const pauseButton = host.match(/<button id="touch-pause"[\s\S]*?<\/button>/)?.[0] ?? "";
    const clearStart = pauseSession.indexOf("  clearTouch(): void {");
    const clearEnd = pauseSession.indexOf("\n  }\n", clearStart);
    const pauseStart = pauseSession.indexOf("  pauseTouch(): void {");
    const pauseEnd = pauseSession.indexOf("\n  }\n", pauseStart);
    const cleanup = pauseSession.slice(clearStart, clearEnd);
    const pause = pauseSession.slice(pauseStart, pauseEnd);

    expect(pauseButton).toContain('type="button"');
    expect(pauseButton).toContain('aria-label="Pause game"');
    expect(pauseButton).toContain("PAUSE");
    expect(css).toMatch(
      /\.touch-look \.touch-pause\s*\{[^}]*grid-row:\s*1;[^}]*grid-column:\s*2;/s,
    );
    expect(css).toMatch(/\.touch-controls \.touch-pause\s*\{[^}]*font-size:\s*12px;/s);
    expect(cleanup).toContain("input.releaseAll();");
    expect(input).toContain('input.setTouch("interact", false);');
    expect(cleanup).toContain("this.touchActive = false;");
    expect(pause.indexOf("this.clearTouch();")).toBeLessThan(pause.indexOf("this.setOpen(true);"));
    expect(pause).toContain("this.resumeWithTouch = true;");
    expect(input).toContain(
      'elements.touchPause.addEventListener("click", () => pause.pauseTouch());',
    );
    expect(source).toContain(
      'elements.optionsResume.addEventListener("click", () => pause.resume());',
    );
    // Touch resume skips pointer lock; desktop resume requests it after closing pause.
    expect(pauseSession).toMatch(/if\s*\(\s*this\.pointerFree\s*\)\s*\{/);
    expect(pauseSession).toMatch(
      /if\s*\(\s*run\.engineMode === "play"\s*&&\s*run\.playing\s*\)\s*controller\.requestPointerLock\(\);/,
    );
    expect(pauseSession).toContain("suppressOnUnlock");
    expect(source).toContain('window.addEventListener("pagehide", () => pause.clearTouch());');
    expect(source).toContain('if (document.visibilityState === "hidden") pause.clearTouch();');
    expect(source).toContain('window.addEventListener("pagehide", () => localRunSave.flush());');
  });

  test("pause menu puts resume first and keeps restart secondary", async () => {
    const [host, source, pauseSession, css, editorCss, copySource] = await Promise.all([
      Bun.file(new URL("../index.html", import.meta.url)).text(),
      Bun.file(new URL("../src/main.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/styles.css", import.meta.url)).text(),
      Bun.file(new URL("../src/styles/editor.css", import.meta.url)).text(),
      Bun.file(new URL("../src/ui/copy.ts", import.meta.url)).text(),
    ]);
    const session = host.match(/<div class="options-session"[\s\S]*?<\/div>/)?.[0] ?? "";
    const resumeIndex = host.indexOf('id="options-resume"');
    const settingsIndex = host.indexOf('id="options-settings"');
    const sessionIndex = host.indexOf('class="options-session"');
    const modeIndex = host.indexOf('class="mode-switcher"');
    const fxIndex = host.indexOf('class="options-fx"');
    const homeIndex = host.indexOf('id="options-home"');
    const restartIndex = host.indexOf('id="options-restart"');

    expect(session).toContain('id="options-restart"');
    expect(session).toContain("Restart map");
    expect(session).toContain('id="options-home"');
    expect(session).toContain("Main menu");
    expect(resumeIndex).toBeGreaterThan(-1);
    expect(settingsIndex).toBeGreaterThan(resumeIndex);
    // Command overlay first: resume → settings → leave/restart. Settings pane follows.
    expect(sessionIndex).toBeGreaterThan(settingsIndex);
    expect(homeIndex).toBeGreaterThan(sessionIndex);
    expect(restartIndex).toBeGreaterThan(homeIndex);
    expect(fxIndex).toBeGreaterThan(restartIndex);
    expect(modeIndex).toBeGreaterThan(-1);
    expect(host).toContain('class="pause-commands pause-only"');
    expect(host).toContain('id="options-settings-back"');
    expect(host).toContain('data-pause-pane="menu"');

    expect(css).toContain('[data-pause-pane="menu"]');
    expect(css).toContain('[data-pause-pane="settings"]');
    expect(css).toMatch(
      /\[data-engine-mode="play"\]\s*:is\(\.mode-switcher,\s*\.record-panel,\s*\.options-status,[^}]*display:\s*none/,
    );
    expect(css).toContain(".options-toggle");
    expect(editorCss).toContain(".options-session");
    expect(editorCss).toMatch(
      /\.app-shell\[data-engine-mode="editor"\] \.options-session[\s\S]*display:\s*none !important;/s,
    );

    expect(source).toContain("function restartCurrentMap(): void");
    expect(source).toContain("function returnToMainScreen(): void");
    expect(pauseSession).toContain("setPane(pane:");
    expect(pauseSession).toContain("this.ports.ledger()");
    expect(source).toContain("COPY.pause.ledger(");
    expect(source).toContain('elements.optionsRestart.addEventListener("click"');
    expect(source).toContain('elements.optionsHome.addEventListener("click"');
    expect(source).toContain('elements.optionsSettings.addEventListener("click"');
    expect(source).toContain('elements.optionsSettingsBack.addEventListener("click"');
    expect(source).toContain('elements.endHome.addEventListener("click"');
    expect(source).toContain("isPlayerFacingStatus");
    expect(source).not.toContain("function showPlayToast");
    expect(source).not.toContain("playToast");
    expect(source).not.toContain("Press Enter to retry");
    expect(source).toContain("COPY.pause.restarted");
    expect(source).toContain("COPY.pause.returnedHome");
    expect(source).toContain("localRunSave.flush()");
    expect(source).toContain("setWelcomeOpen(true)");
    expect(copySource).toContain('restartMap: "RESTART MAP"');
    expect(copySource).toContain('backToMain: "MAIN MENU"');
    expect(copySource).toContain("generationPlayer");
    expect(host).toContain('id="end-home"');
    expect(host).toContain('id="end-overlay"');
  });

  test("reduced motion preserves structural transforms and fixed menu anchors", async () => {
    const [motionCss, menuCss] = await Promise.all([
      Bun.file(new URL("../src/styles/motion.css", import.meta.url)).text(),
      Bun.file(new URL("../src/styles/menu.css", import.meta.url)).text(),
    ]);
    expect(motionCss).not.toMatch(/scale\s*:\s*1\s*!important/);
    expect(motionCss).not.toMatch(/translate\s*:\s*none\s*!important/);
    expect(motionCss).toMatch(/#welcome-home\s*\{\s*transition:\s*var\(--fade-transition\)/);
    expect(menuCss).toContain("#welcome-screen #welcome-home");
    expect(menuCss).toContain(":not(#welcome-music-toggle, #menu-language)");
    expect(menuCss).not.toMatch(/:is\([^)]*#welcome-home[^)]*\)\s*\{[^}]*translate\s*:\s*0\s+8px/s);
  });
});
