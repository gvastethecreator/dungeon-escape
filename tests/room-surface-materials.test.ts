import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import type { BiomeLayerTextures, BiomeSurfaceTextures } from "../src/world/AssetLibrary";
import {
  applyBiomeMaps,
  createRoomSurfaceMaterials,
  disposeRoomSurfaceMaterials,
} from "../src/world/RoomSurfaceMaterials";

function layer(name: string): BiomeLayerTextures {
  const albedo = new THREE.Texture();
  albedo.name = `${name}-albedo`;
  const normal = new THREE.Texture();
  normal.name = `${name}-normal`;
  const rough = new THREE.Texture();
  rough.name = `${name}-rough`;
  return { albedo, normal, rough, depth: null };
}

function biome(name: string): BiomeSurfaceTextures {
  return {
    floor: layer(`${name}-floor`),
    wall: layer(`${name}-wall`),
    ceiling: layer(`${name}-ceiling`),
  };
}

describe("room surface finishes", () => {
  test("starts without throwaway maps and leaves shared biome textures owned by the library", () => {
    const materials = createRoomSurfaceMaterials();
    expect(
      Object.values(materials).every((set) =>
        Object.values(set).every((material) => material.map === null),
      ),
    ).toBe(true);
    const first = biome("sunken");
    const second = biome("frost");
    let textureDisposals = 0;
    for (const pack of [first, second]) {
      for (const layer of Object.values(pack)) {
        for (const texture of [layer.albedo, layer.normal, layer.rough]) {
          texture?.addEventListener("dispose", () => {
            textureDisposals += 1;
          });
        }
      }
    }
    applyBiomeMaps(materials, first, "sunken");
    for (const set of Object.values(materials)) {
      expect(set.wall.map).toBe(first.wall.albedo);
      expect(set.floor.normalMap).toBe(first.floor.normal);
      expect(set.ceiling.roughnessMap).toBe(first.ceiling.rough);
    }
    applyBiomeMaps(materials, second, "frost");
    expect(materials.corridor.floor.map).toBe(second.floor.albedo);
    disposeRoomSurfaceMaterials(materials);
    expect(textureDisposals).toBe(0);
  });

  test("propagates biome-specific roughness and IBL response by layer", () => {
    const materials = createRoomSurfaceMaterials();
    applyBiomeMaps(materials, biome("sunken"), "sunken");
    expect(materials.corridor.floor.roughness).toBeCloseTo(0.94);
    expect(materials.corridor.floor.envMapIntensity).toBeCloseTo(0.22);
    expect(materials.corridor.wall.roughness).toBeCloseTo(0.97);
    expect(materials.corridor.wall.envMapIntensity).toBeCloseTo(0.17);
    expect(materials.corridor.ceiling.envMapIntensity).toBeCloseTo(0.11);

    applyBiomeMaps(materials, biome("obsidian"), "obsidian");
    expect(materials.corridor.floor.roughness).toBeCloseTo(0.82);
    expect(materials.corridor.floor.envMapIntensity).toBeCloseTo(0.3);
    expect(materials.corridor.wall.envMapIntensity).toBeCloseTo(0.24);
    expect(materials.corridor.floor.envMapIntensity).toBeGreaterThan(
      materials.corridor.wall.envMapIntensity,
    );
    expect(materials.corridor.floor.metalness).toBeCloseTo(0.02);
    disposeRoomSurfaceMaterials(materials);
  });
});
