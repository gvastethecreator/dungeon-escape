import { describe, expect, test } from "bun:test";

// The sprite material contract lives in BiomeDecorMaterial since the dual-mode
// (GLSL/TSL) split; placement still lives in StaticDungeonScene.
const worldSource = [
  await Bun.file(new URL("../src/world/StaticDungeonScene.ts", import.meta.url)).text(),
  await Bun.file(new URL("../src/world/BiomeDecorMaterial.ts", import.meta.url)).text(),
].join("\n");
const assetSource = await Bun.file(new URL("../src/world/AssetLibrary.ts", import.meta.url)).text();

describe("wall sprite material contract", () => {
  test("ships every derived atlas companion", async () => {
    for (const kind of ["depth", "normal", "rough"]) {
      const file = Bun.file(
        new URL(`../public/assets/sprites/iron-ash-wall-art-${kind}.webp`, import.meta.url),
      );
      expect(await file.exists()).toBe(true);
      expect(file.size).toBeGreaterThan(4_000);
    }
  });

  test("keeps square atlas cells uniformly scaled with a raised border", () => {
    expect(worldSource).toContain("new THREE.PlaneGeometry(2.3, 2.3, 24, 24)");
    expect(worldSource).toContain("p.setZ(i, edge > 1.1 ? 0 : edge > 0.95 ? 0.085 : 0.018)");
    expect(worldSource).toContain("new THREE.Vector3(1, 1, 1)");
    expect(worldSource).not.toContain("createPictureFrameGeometry");
    expect(worldSource).not.toContain("wall decor dimensional frames");
  });

  test("binds derived PBR maps while leaving depth off the geometry", () => {
    expect(worldSource).toContain("normalMap: textures.normal");
    expect(worldSource).toContain("roughnessMap: textures.rough");
    expect(worldSource).toContain("material.userData.depthTexture = textures.depth");
    expect(worldSource).not.toContain("displacementMap: textures.depth");
    expect(assetSource).toContain("wallArtPbr");
  });

  test("wall sprites couple to scene fog so distant decals dissolve", () => {
    expect(worldSource).toContain("fog: true");
    expect(worldSource).toContain("environment-sprite-muted-fog-v4");
    expect(worldSource).toContain(
      "float biomePropFogVisibility = 1.0 - smoothstep(0.24, 0.62, fogFactor)",
    );
    expect(worldSource).toContain("gl_FragColor.a *= biomePropFogVisibility");
    expect(worldSource).not.toContain("float biomePropFogPull = 1.0 - fogFactor");
  });
});
