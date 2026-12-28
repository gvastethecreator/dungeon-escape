import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  handTorchBurnFactor,
  HAND_TORCH_LIT_LANTERN_MUL,
  HAND_TORCH_REPEL_RADIUS,
  HAND_TORCH_SLOW_MULTIPLIER,
  HAND_TORCH_SLOW_RADIUS,
  HAND_TORCH_UNLIT_LANTERN_MUL,
  handTorchFogMultiplier,
  handTorchLanternMultiplier,
  isHandTorchActive,
  tickHandTorch,
} from "../src/game/HandTorch";
import {
  createRunPowerRuntime,
  resetRunPowerRuntime,
  restoreRunPowerRuntime,
  torchRepels,
  isHandTorchOn,
  tickRunPowerRuntime,
} from "../src/game/RunPowerRuntime";
import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { torchDurationForMap } from "../src/world/TorchRoute";
import { selectKeyPlacements } from "../src/world/KeyPlacement";
import { createNoiseFlame } from "../src/world/ProceduralFlameVfx";
import type { StaticFireEffect } from "../src/world/StaticDungeonScene";
import {
  canTakeWallTorch,
  extinguishTakenWallTorch,
  WALL_TORCH_INTERACTION_DISTANCE,
} from "../src/world/WallTorchTake";

describe("hand torch fuel", () => {
  test("the opening protection expires before the light", () => {
    expect(HAND_TORCH_REPEL_RADIUS).toBeLessThan(HAND_TORCH_SLOW_RADIUS);
    expect(HAND_TORCH_SLOW_MULTIPLIER).toBeGreaterThan(0);
    expect(HAND_TORCH_SLOW_MULTIPLIER).toBeLessThan(1);
    const state = createRunPowerRuntime();
    resetRunPowerRuntime(state, { torchDuration: 180 });
    expect(torchRepels(state)).toBe(true);
    tickRunPowerRuntime(state, 30);
    expect(torchRepels(state)).toBe(false);
    expect(isHandTorchOn(state)).toBe(true);
    restoreRunPowerRuntime(state, {
      handTorchRemaining: 59,
      items: { spare: 0, load: 0, bitten: [], collected: ["torch:12:34"] },
    });
    expect(state.handTorchDuration).toBe(60);
    expect(state.handTorchSeconds).toBe(59);
    expect(torchRepels(state)).toBe(false);
    expect(tickHandTorch(15, 4)).toBeCloseTo(11);
    expect(tickHandTorch(0.4, 1)).toBe(0);
    expect(isHandTorchActive(0)).toBe(false);
  });

  test("held torch lifts lantern and fog; unarmed stays dim", () => {
    expect(handTorchLanternMultiplier(0)).toBe(HAND_TORCH_UNLIT_LANTERN_MUL);
    expect(handTorchLanternMultiplier(handTorchBurnFactor(45, 180))).toBe(
      HAND_TORCH_LIT_LANTERN_MUL,
    );
    expect(HAND_TORCH_LIT_LANTERN_MUL).toBeGreaterThan(HAND_TORCH_UNLIT_LANTERN_MUL * 4);
    expect(handTorchFogMultiplier(handTorchBurnFactor(22, 180))).toBeLessThan(
      handTorchFogMultiplier(0),
    );
    expect(handTorchLanternMultiplier(handTorchBurnFactor(22, 180))).toBeLessThan(
      HAND_TORCH_LIT_LANTERN_MUL,
    );
  });

  test("the four-key route sets the clock and a continue never refuels it", () => {
    const duration = (seed: string) => {
      const { dungeon } = generateDungeonBuild({ seed, params: biomeCampaignParams("iron") });
      return torchDurationForMap(dungeon, selectKeyPlacements(dungeon));
    };
    const full = duration("sundial");
    expect(full).toBeGreaterThanOrEqual(120);
    expect(full).toBeLessThanOrEqual(240);
    expect(full).not.toBe(duration("w105-1"));
    expect(handTorchBurnFactor(full / 4, full)).toBe(1);
    expect(handTorchBurnFactor(full / 8, full)).toBeGreaterThan(handTorchBurnFactor(6, full));
    expect(handTorchBurnFactor(3, full)).toBeCloseTo(0.21);
    const state = createRunPowerRuntime();
    resetRunPowerRuntime(state, { torchDuration: full });
    restoreRunPowerRuntime(state, {});
    expect(state.handTorchSeconds).toBe(full);
    restoreRunPowerRuntime(state, { handTorchRemaining: 3 });
    tickRunPowerRuntime(state, 2);
    expect(state.handTorchSeconds).toBeCloseTo(1);
    tickRunPowerRuntime(state, 1);
    expect(state.handTorchSeconds).toBe(0);
    restoreRunPowerRuntime(state, { handTorchRemaining: 0 });
    expect(isHandTorchOn(state)).toBe(false);
  });
});

describe("wall torch take", () => {
  test("extinguishes the sconce after taking a wall torch", () => {
    expect(
      canTakeWallTorch(WALL_TORCH_INTERACTION_DISTANCE, { takeable: true, taken: false }),
    ).toBe(true);
    expect(
      canTakeWallTorch(WALL_TORCH_INTERACTION_DISTANCE + 0.05, { takeable: true, taken: false }),
    ).toBe(false);
    expect(canTakeWallTorch(1, { takeable: false, taken: false })).toBe(false);
    expect(canTakeWallTorch(1, { takeable: true, taken: true })).toBe(false);

    const flameAssembly = createNoiseFlame({
      name: "Take test flame",
      width: 0.4,
      height: 0.7,
      phase: 0.2,
    });
    const root = new THREE.Group();
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 8));
    glow.name = "Torch wall glow card";
    root.add(glow, flameAssembly.flame);
    const light = new THREE.PointLight(0xffaa55, 12, 10);
    const effect: StaticFireEffect = {
      root,
      flame: flameAssembly.flame,
      flameDetails: flameAssembly.details,
      halos: [glow],
      light,
      baseIntensity: 12,
      baseY: 0.8,
      baseFlameScaleY: 1,
      currentLightFactor: 1,
      cutoffDistance: 12,
      phase: 0.2,
      losOpen: true,
      losAge: 0,
      takeable: true,
      taken: false,
    };
    extinguishTakenWallTorch(effect);
    expect(effect.taken).toBe(true);
    expect(effect.flame.visible).toBe(false);
    expect(glow.visible).toBe(false);
    expect(light.intensity).toBe(0);
    expect(light.visible).toBe(true);
    expect(canTakeWallTorch(0.5, effect)).toBe(false);
  });
});
