import { describe, expect, test } from "bun:test";

describe("Dungeon Hierro typography", () => {
  test("uses local Hierro typefaces on the host page", async () => {
    const html = await Bun.file(new URL("../index.html", import.meta.url)).text();
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("Pixelify Sans");
    expect(html).not.toContain("Jacquard");
    expect(html).not.toContain("UnifrakturMaguntia");
    const styles = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    expect(styles).toContain("/assets/fonts/hierro-text.woff2");
    expect(styles).toContain("/assets/fonts/hierro-display.woff2");
  });

  test("gothic display text keeps curated mixed case without forced caps", async () => {
    const styles = await Bun.file(new URL("../src/styles.css", import.meta.url)).text();
    const editorStyles = await Bun.file(
      new URL("../src/styles/editor.css", import.meta.url),
    ).text();
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const main = await Bun.file(new URL("../src/ui/WelcomeSave.ts", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();

    expect(styles).toContain('--font-gothic: "Hierro Display"');
    expect(styles).toContain("--font-gothic-compact: var(--font-gothic)");
    for (const css of [styles, editorStyles]) {
      const gothicBlocks = css.match(
        /[^{}]+\{[^{}]*font-family:\s*var\(--(?:font-gothic(?:-compact)?|serif)\);[^{}]*\}/g,
      );
      expect(gothicBlocks?.length).toBeGreaterThan(0);
      for (const block of gothicBlocks ?? []) {
        expect(block).not.toMatch(/text-transform:\s*uppercase/);
        expect(block).not.toMatch(/font-variant-caps:\s*small-caps/);
      }
    }
    expect(host).toContain('id="welcome-save-title"></strong>');
    expect(host).not.toContain("No active descent");
    expect(main).toContain("elements.welcomeSave.hidden = state === null");
    // Continue title is the biome in pixel font (not a gothic fantasy name).
    expect(main).toContain("continueDungeonLabel");
    const labels = await Bun.file(new URL("../src/systems/BiomeUi.ts", import.meta.url)).text();
    expect(main).toContain("return campaignMapLabel(id)");
    expect(shell).toContain("const biomeLabel = campaignMapLabel(id)");
    expect(labels).toContain("return getBiomeIdentity(id).label");
    expect(styles).toMatch(/\.welcome-save\s*>\s*strong[\s\S]*font-family:\s*var\(--font-pixel\)/);
  });
});
