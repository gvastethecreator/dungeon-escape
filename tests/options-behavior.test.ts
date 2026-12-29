import { describe, expect, test } from "bun:test";

describe("pause options behavior", () => {
  test("exposes persistent volume and texture controls", async () => {
    const [html, main, styles] = await Promise.all([
      Bun.file(new URL("../index.html", import.meta.url)).text(),
      Bun.file(new URL("../src/main.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/styles.css", import.meta.url)).text(),
    ]);
    const lab = await Bun.file(new URL("../src/ui/DisplayPostFxLab.ts", import.meta.url)).text();
    const pause = await Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text();
    expect(html).toContain('id="music-volume"');
    expect(html).toContain('id="effects-volume"');
    expect(html).toContain('id="texture-smoothing-toggle"');
    expect(html).toContain('id="display-post-fx-lab"');
    expect(html).toContain('id="display-post-fx-layer"');
    expect(html).toContain('id="display-post-fx-launch"');
    expect(html).toContain('data-display-tuning="halation"');
    expect(html).toContain('data-display-tuning="phosphorMask"');
    expect(html).not.toContain('id="palette-effect"');
    expect(html).not.toContain('id="palette-dither"');
    expect(html).not.toContain('data-display-tuning="paletteBlend"');
    expect(html).not.toContain('data-display-tuning="paletteDitherScale"');
    expect(html).toContain('id="display-post-fx-copy"');
    expect(html).toContain('id="display-post-fx-reset"');
    const session = await Bun.file(new URL("../src/audio/sessionAudio.ts", import.meta.url)).text();
    expect(session).toContain("audio.setMusicVolume(settings.musicVolume)");
    expect(session).toContain("audio.setEffectsVolume(settings.effectsVolume)");
    expect(main).toContain("textureRegistry.setSmoothing(textureSmoothing)");
    expect(main).toContain("textureRegistry.diagnostics().registered");
    expect(main).not.toContain("setPaletteEffect(");
    expect(main).not.toContain("paletteDitherStrength");
    expect(main).not.toContain("palettePostEffectProfile");
    expect(lab).toContain("povPost.setDisplayTuning(tuning)");
    expect(main).toContain("elements.displayPostFxLayer.append(elements.displayPostFxLab)");
    expect(pause).toContain("elements.shell.dataset.displayLabOpen = String(nextOpen)");
    expect(lab).toContain('elements.displayPostFxLaunch.addEventListener("click"');
    expect(styles).toContain('[data-display-lab-open="true"]');
    expect(styles).toContain(".display-post-fx-lab:not([open]) > summary");
    expect(lab).toContain("if (!devTools) return;");
    expect(lab).toContain("writeDisplayPostFxTuning(tuning)");
    expect(main).not.toContain("applyTextureSmoothing(");
    expect(main.indexOf("readUserSettings()")).toBeLessThan(
      main.indexOf("new SceneTextureRegistry("),
    );
    expect(main.indexOf("new SceneTextureRegistry(")).toBeLessThan(
      main.indexOf("new DungeonWorld("),
    );
  });

  test("handles Escape before editable controls can consume the pause shortcut", async () => {
    const input = await Bun.file(new URL("../src/ui/PlayInput.ts", import.meta.url)).text();
    const { shouldIgnoreKeyboardEvent } = await import("../src/input");
    const target = { closest: () => ({}) };
    expect(shouldIgnoreKeyboardEvent({ code: "Escape", target } as unknown as KeyboardEvent)).toBe(
      false,
    );
    expect(shouldIgnoreKeyboardEvent({ code: "KeyW", target } as unknown as KeyboardEvent)).toBe(
      true,
    );
    const handler = input.slice(
      input.indexOf("function back()"),
      input.indexOf("function update("),
    );
    expect(handler).toContain("if (pause.open) {");
    expect(handler).toContain('dataset.pausePane === "settings"');
    expect(handler).toContain('pause.setPane("menu")');
    expect(handler).toContain("if (elements.displayPostFxLab.open) {");
    expect(handler).toContain("pause.setDisplayLabOpen(false);");
    expect(handler).toContain("pause.resume();");
    expect(handler).not.toContain("if (controller.getState().locked) return;");
    expect(handler).toContain('pause.setOpen(true, "escape");');
  });

  test("Escape resume does not reopen pause when pointer lock is refused", async () => {
    const pause = await Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text();
    expect(pause).toContain("suppressOnUnlock");
    expect(pause).toContain("this.suppressOnUnlock = true");
    expect(pause).toContain("!this.suppressOnUnlock");
    expect(pause).toContain("COPY.status.pointerFailed");
    expect(pause).toContain('this.setOpen(true, "pointer-unlock")');
    expect(pause).toContain("openedByPointerUnlock");
    // Intentional resume must not treat a failed re-lock as a fresh pause open.
    const onLock = pause.slice(
      pause.indexOf("onLockChange(locked: boolean"),
      pause.indexOf("setPane(pane:"),
    );
    expect(onLock).toContain("!this.suppressOnUnlock");
    expect(onLock).toContain("setStatus(COPY.status.pointerFailed)");
  });

  test("re-arms gameplay input before pause and CRT Lab request pointer lock", async () => {
    const pause = await Bun.file(new URL("../src/ui/PauseSession.ts", import.meta.url)).text();
    const options = pause.slice(
      pause.indexOf("  setOpen(open"),
      pause.indexOf("  setDisplayLabOpen(open"),
    );
    const lab = pause.slice(
      pause.indexOf("  setDisplayLabOpen(open"),
      pause.indexOf("  resume(): void"),
    );
    const resume = pause.slice(
      pause.indexOf("  resume(): void"),
      pause.indexOf("  clearTouch(): void"),
    );

    expect(options).toContain("controller.setEnabled(false);");
    expect(
      options.indexOf("controller.setEnabled(this.ports.canEnablePlayController());"),
    ).toBeGreaterThan(options.indexOf("} else {"));
    expect(
      lab.indexOf("controller.setEnabled(this.ports.canEnablePlayController());"),
    ).toBeLessThan(lab.indexOf("controller.requestPointerLock();"));
    expect(resume.indexOf("this.setOpen(false);")).toBeLessThan(
      resume.indexOf("controller.requestPointerLock();"),
    );
  });

  test("only submits on consent and keeps retries available after failure", async () => {
    const score = await Bun.file(new URL("../src/ui/EscapeScore.ts", import.meta.url)).text();
    expect(score).toContain("if (autoSubmitScores) send()");
    expect(score).toMatch(/function onSubmit[^}]*send\(\)/);
    expect(score).toMatch(/function send[^}]*submit\.disabled = true/);
    expect(score).toMatch(/function retry[^}]*submit\.disabled = false/);
    expect(score).toContain("if (!ranked)");
    expect(score).toContain("Retry save");
  });
});
