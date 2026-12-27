import { describe, expect, test } from "bun:test";

import { FIRE_LIGHT_TUNING } from "../src/systems/LightTuning";
import {
  ENEMY_ARCHETYPES,
  enemyGroundY,
  getEnemyMotion,
  getEnemySpriteRenderMetrics,
} from "../src/world/EnemyArchetypes";
import { computeTorchLod } from "../src/world/TorchLod";

describe("world scale and behavior contracts", () => {
  test("enemy silhouettes stay grounded and within the room scale", () => {
    const hoverKinds = new Set(["ghost", "imp"]);
    for (const [kind, archetype] of Object.entries(ENEMY_ARCHETYPES)) {
      if (kind === "spider") expect(archetype.height).toBe(0.68);
      else expect(archetype.height).toBeGreaterThanOrEqual(0.7);
      expect(archetype.height).toBeLessThan(2.8);
      expect(archetype.width).toBeLessThan(1.9);
      const enemyKind = kind as keyof typeof ENEMY_ARCHETYPES;
      const sprite = getEnemySpriteRenderMetrics(enemyKind);
      const groundBias =
        enemyGroundY(enemyKind) -
        (sprite.planeHeight / 2 - sprite.bottomPaddingRatio * sprite.planeHeight);
      if (hoverKinds.has(kind)) {
        expect(groundBias).toBeGreaterThan(0.02);
      } else {
        expect(groundBias).toBeCloseTo(0.02);
      }
    }
  });

  test("humanoids read at adult scale while carrion stays low and broad", () => {
    expect(ENEMY_ARCHETYPES.husk.height).toBe(1.78);
    expect(ENEMY_ARCHETYPES["zombie-orc"].height).toBeGreaterThan(ENEMY_ARCHETYPES.husk.height);
    expect(ENEMY_ARCHETYPES.carrion.height).toBeLessThan(1.1);
    expect(ENEMY_ARCHETYPES.carrion.width).toBeGreaterThan(ENEMY_ARCHETYPES.carrion.height);
    expect(ENEMY_ARCHETYPES["carrion-stalker"].height).toBeLessThan(1.4);
    expect(ENEMY_ARCHETYPES["carrion-stalker"].width).toBeGreaterThan(
      ENEMY_ARCHETYPES["carrion-stalker"].height,
    );
  });

  test("torch LOD fades light before hiding distant geometry", () => {
    expect(computeTorchLod(6)).toEqual({
      rootVisible: true,
      flameVisible: true,
      haloVisible: true,
      lightFactor: 1,
    });
    expect(computeTorchLod(FIRE_LIGHT_TUNING.fullLodDistance).lightFactor).toBe(1);
    expect(computeTorchLod(18).lightFactor).toBeGreaterThan(0);
    expect(computeTorchLod(18).lightFactor).toBeLessThan(1);
    expect(computeTorchLod(FIRE_LIGHT_TUNING.cutoffLodDistance).lightFactor).toBe(0);
    expect(computeTorchLod(18).haloVisible).toBe(false);
    expect(computeTorchLod(30)).toEqual({
      rootVisible: true,
      flameVisible: false,
      haloVisible: false,
      lightFactor: 0,
    });
    // Geometry stays longer than the light, but ends inside fog range so an
    // unseen sconce cannot consume the render budget.
    expect(computeTorchLod(35).rootVisible).toBe(true);
    expect(computeTorchLod(36).rootVisible).toBe(false);
  });

  test("enemy families produce distinct movement decisions", () => {
    const motions = Object.keys(ENEMY_ARCHETYPES).map((kind) =>
      getEnemyMotion(kind as keyof typeof ENEMY_ARCHETYPES, 4, 1.7, 0.6),
    );
    expect(
      new Set(
        motions.map(
          (motion) =>
            `${motion.forward.toFixed(2)}:${motion.strafe.toFixed(2)}:${motion.speedMultiplier.toFixed(2)}`,
        ),
      ).size,
    ).toBeGreaterThanOrEqual(5);
  });
});
