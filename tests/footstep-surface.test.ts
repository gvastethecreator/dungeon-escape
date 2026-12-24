import { describe, expect, test } from "bun:test";

import { footstepSurfaceAt } from "../src/audio/FootstepSurface";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import type { LiquidMasks } from "../src/dungeon/types";

const dungeon = generateDungeon("SURFACE", { roomTarget: 8 });
const cell = dungeon.spawn;

function masks(kind: keyof LiquidMasks): LiquidMasks {
  const length = dungeon.width * dungeon.height;
  const liquids = { pools: new Uint8Array(length), lakes: new Uint8Array(length) };
  liquids[kind][cell.y * dungeon.width + cell.x] = 1;
  return liquids;
}

describe("footstep surface", () => {
  test("uses the rendered liquid masks for wet footsteps", () => {
    expect(footstepSurfaceAt(dungeon, masks("pools"), "ancient", cell)).toBe("water");
    expect(footstepSurfaceAt(dungeon, masks("pools"), "ancient", dungeon.exit)).toBe("stone");
  });

  test("keeps molten and frozen surfaces dry until traversal supports them", () => {
    for (const biome of ["molten", "frost"]) {
      expect(footstepSurfaceAt(dungeon, masks("lakes"), biome, cell)).toBe("stone");
    }
  });

  test("controller and play loop suppress airborne and landing footsteps", async () => {
    const controller = await Bun.file(
      new URL("../src/player/FirstPersonController.ts", import.meta.url),
    ).text();
    const main = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    expect(controller).toContain("this.verticalState.grounded && !landed ? movedDistance : 0");
    expect(main).toContain("simulationActive && result.footstep");
    expect(main).not.toContain("result.footstep || result.landed");
  });
});
