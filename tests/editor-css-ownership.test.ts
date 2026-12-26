import { describe, expect, test } from "bun:test";

const rootStylesUrl = new URL("../src/styles.css", import.meta.url);
const editorStylesUrl = new URL("../src/styles/editor.css", import.meta.url);
const mainUrl = new URL("../src/main.ts", import.meta.url);

describe("editor stylesheet ownership", () => {
  test("loads editor rules after the shared root stylesheet", async () => {
    const main = (await Bun.file(mainUrl).text()).replaceAll("\r\n", "\n");

    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    const styles = host.indexOf('href="/src/styles.css"');
    expect(styles).toBeGreaterThanOrEqual(0);
    expect(host.indexOf('src="/src/shell.ts"')).toBeGreaterThan(styles);
    expect(shell).toContain('await import("./main")');
    expect(main).toContain('import "./styles/editor.css";');
  });

  test("keeps shared option primitives in root and mode-specific editor rules isolated", async () => {
    const [rootStyles, editorStyles] = await Promise.all([
      Bun.file(rootStylesUrl).text(),
      Bun.file(editorStylesUrl).text(),
    ]);

    for (const selector of [
      ".editor-fieldset",
      ".editor-workspace",
      ".editor-toolbar",
      ".editor-tabs",
      ".editor-surface",
      ".editor-readout",
      "#editor-map",
      "#editor-status",
      ".debug-panel",
      '[data-engine-mode="editor"]',
      '[data-engine-mode="debug"]',
      "@media (max-width: 1180px)",
      "@media (max-width: 760px), (pointer: coarse)",
      "@media (max-width: 430px)",
      "@media (prefers-reduced-motion: reduce)",
      '.app-shell[data-engine-mode="editor"] .generation-form label',
      '.app-shell[data-engine-mode="debug"] .generation-form label',
      ".record-panel[open] > .generation-form",
      "backdrop-filter: none",
    ]) {
      expect(editorStyles).toContain(selector);
    }

    for (const sharedSelector of [".record-panel", ".generation-form", ".record-actions"]) {
      expect(rootStyles).toContain(sharedSelector);
    }
    expect(rootStyles).toContain(".display-post-fx-layer");
    expect(editorStyles).not.toContain(".display-post-fx-lab");

    for (const selector of [
      /\.editor-(?:fieldset|workspace|toolbar|tabs|surface|readout)(?:\b|__)/,
      /#(?:editor-map|editor-status)\b/,
      /\.debug-panel\b/,
      /\[data-engine-mode="(?:editor|debug)"\]/,
      /@keyframes editor-status-pulse/,
    ]) {
      expect(rootStyles).not.toMatch(selector);
    }
  });
});
