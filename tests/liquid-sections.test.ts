import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import { gridToWorld } from "../src/dungeon/gridCollision";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import type { DungeonData, LiquidMasks } from "../src/dungeon/types";
import { SceneTextureRegistry } from "../src/systems/SceneTextureRegistry";
import {
  collectLiquidSections,
  countLiquidBoundaryEdges,
  createLiquidSectionKit,
  disposeLiquidSectionKit,
  tickLiquidSections,
  LIQUID_SURFACE_Y,
} from "../src/world/LiquidSectionKit";
import { createDungeonMaterials, disposeDungeonMaterials } from "../src/world/MaterialLibrary";

function dungeonWithLiquids(): { dungeon: DungeonData; liquids: LiquidMasks } {
  const dungeon = generateDungeon("WATER-LEVEL", { roomTarget: 10 });
  const length = dungeon.width * dungeon.height;
  const liquids = { pools: new Uint8Array(length), lakes: new Uint8Array(length) };
  const pool = dungeon.spawn;
  liquids.pools[pool.y * dungeon.width + pool.x] = 1;
  if (pool.x + 1 < dungeon.width) liquids.lakes[pool.y * dungeon.width + pool.x + 1] = 1;
  return { dungeon, liquids };
}

describe("connected liquid sections", () => {
  test("keeps adjacent water cells in one authored surface", () => {
    const width = 6;
    const height = 4;
    const mask = new Uint8Array(width * height);
    const at = (x: number, y: number) => y * width + x;
    for (const [x, y] of [
      [1, 1],
      [2, 1],
      [1, 2],
      [4, 2],
    ] as const)
      mask[at(x, y)] = 1;

    const sections = collectLiquidSections(mask, width, height);
    expect(sections.map((section) => section.cells.length)).toEqual([3, 1]);
    expect(countLiquidBoundaryEdges(sections[0]!, mask, width, height)).toBe(8);
    expect(countLiquidBoundaryEdges(sections[1]!, mask, width, height)).toBe(4);
  });

  test("pool and lake surfaces sit at floor height, not raised platforms", () => {
    // Floor top is y=0 (box height 0.1 centered at -0.05). Liquid must match.
    expect(LIQUID_SURFACE_Y).toBeGreaterThanOrEqual(0);
    expect(LIQUID_SURFACE_Y).toBeLessThan(0.02);

    const { dungeon, liquids } = dungeonWithLiquids();
    const materials = createDungeonMaterials({ compact: true });
    const registry = new SceneTextureRegistry(true);
    const kit = createLiquidSectionKit(dungeon, liquids, materials.darkStone, 2.4, registry);
    expect(kit).not.toBeNull();
    expect(kit!.surfaces.length).toBeGreaterThanOrEqual(1);
    for (const surface of kit!.surfaces) {
      const mesh = surface.mesh as THREE.InstancedMesh;
      expect(mesh.userData.floorSightInstances).toBe(true);
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new THREE.Matrix4();
        mesh.getMatrixAt(i, matrix);
        expect(matrix.elements[13]).toBeCloseTo(LIQUID_SURFACE_Y, 6);
      }
    }
    expect(registry.diagnostics().registered).toBe(
      new Set(kit!.surfaces.map((surface) => surface.material.map)).size,
    );
    const center = gridToWorld(dungeon, dungeon.spawn, 2.4);
    const viewer = { ...center, y: 1.62 };
    const poolSurface = kit!.surfaces.find((s) => s.kind === "pool")!;
    const motion = poolSurface.material.userData.motion;
    tickLiquidSections(kit!.surfaces, 2, viewer, undefined, true);
    expect(motion.step.z).toBe(2);
    tickLiquidSections(kit!.surfaces, 3, { ...viewer, x: viewer.x - 2.4 }, undefined, true);
    expect(motion.step.z).toBe(2);
    // Project a key at eye height on a lower floor. Its reflection lies
    // halfway to the key and disappears immediately after collection.
    const below = { ...viewer, y: viewer.y - 8 };
    tickLiquidSections(kit!.surfaces, 4, below, undefined, false, {
      floorY: -8,
      key: { ...below, x: below.x + 2 },
      walker: below,
    });
    expect(motion.key.x).toBeCloseTo(below.x + 1);
    expect(motion.key.w).toBeGreaterThan(0);
    expect(motion.wake.z).toBe(4);
    tickLiquidSections(kit!.surfaces, 5, below, undefined, false, { floorY: -8 });
    expect(motion.key.w).toBe(0);
    expect(motion.wake.z).toBe(4);
    expect(poolSurface.material.emissiveIntensity).toBe(0);
    if (kit) disposeLiquidSectionKit(kit);
    expect(registry.diagnostics().registered).toBe(0);
    // Same layout, different mood. The glowing seams must stay under the
    // cracks while the plates move and release their own map with the floor.
    dungeon.options.biome = "molten";
    const molten = createLiquidSectionKit(dungeon, liquids, materials.darkStone, 2.4, registry)!;
    const pool = molten.surfaces[0]!.material;
    expect(pool.emissiveMap).not.toBe(pool.map);
    expect(pool.emissiveIntensity).toBe(0.91);
    disposeLiquidSectionKit(molten);
    const ancient = createLiquidSectionKit(
      dungeon,
      liquids,
      materials.darkStone,
      2.4,
      registry,
      "ancient",
    )!;
    const lava = ancient.surfaces[0]!.material;
    const mask = lava.emissiveMap as THREE.DataTexture;
    expect(mask).not.toBe(lava.map);
    expect(mask.image.width).toBe(256);
    const rgba = mask.image.data!;
    let lit = 0;
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i]) lit++;
    expect(lit).toBeGreaterThan(0);
    expect(lit).toBeLessThan((rgba.length / 4) * 0.2);
    tickLiquidSections(ancient.surfaces, 10);
    expect(mask.offset.length()).toBeGreaterThan(0);
    expect(mask.offset.equals(lava.map!.offset)).toBe(true);
    disposeLiquidSectionKit(ancient);
    expect(registry.diagnostics().registered).toBe(0);
    disposeDungeonMaterials(materials);
  });
});
