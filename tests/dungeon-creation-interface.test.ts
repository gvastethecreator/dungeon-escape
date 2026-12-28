import { describe, expect, test } from "bun:test";

describe("map editor entry points", () => {
  test("offer the Undercroft and never name the old editor", async () => {
    const host = await Bun.file(new URL("../index.html", import.meta.url)).text();
    const copy = await Bun.file(new URL("../src/ui/copy.ts", import.meta.url)).text();
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(host).toContain('id="undercroft"');
    expect(host).toMatch(/data-engine-mode="editor"[^>]*>\s*UNDERCROFT\s*<\/button>/);
    expect(host).not.toContain("Draw your own map in the Undercroft");
    expect(`${host}\n${copy}`).not.toMatch(/forge|dungeon creation/i);
    expect(main).not.toMatch(/from "\.\/forge\/|forgeIntake/);
  });
});
