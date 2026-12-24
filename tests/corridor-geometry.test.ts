import { test, expect } from "bun:test";
test("Forge renders an arch profile", async () => {
  const rendererSource = await Bun.file(new URL("../src/forge/main.js", import.meta.url)).text();
  expect(rendererSource).toContain("TorusGeometry(0.46, 0.11");
});
