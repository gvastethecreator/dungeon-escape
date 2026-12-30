import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import type { FloorExplorationSnapshot } from "../src/game/FloorExploration";
import type { LocalRunResumeState } from "../src/game/LocalRunSave";
import type { KeyId } from "../src/ui/copy";
import {
  captureRunResume,
  planGateDescentRestore,
  planRunResumeRestore,
  type RunSessionSource,
} from "../src/game/RunResumeMapping";

function domain(): RunSessionSource {
  return {
    seed: "DOMAIN-SEED",
    resolve: 63,
    foundKeyIds: ["bone", "eye"],
    gateOpen: false,
    runMode: "playing",
    exitReached: false,
  };
}

function resume(): LocalRunResumeState {
  return {
    runSeconds: 187.5,
    difficultyElapsed: 166,
    player: {
      x: 4,
      y: 1.62,
      z: 7,
      yaw: 0.5,
      pitch: -0.2,
      distanceTravelled: 84,
    },
    visitedCells: ["10,12", "11,12"],
    timeFreezeRemaining: 2.5,
    luminousWardRemaining: 1.25,
    handTorchRemaining: 6,
    annihilationPulseRemaining: 0.75,
    mapRevealed: false,
    mobilityBoostRemaining: 3.5,
    fogClearRemaining: 8,
    activeFloor: 1,
    campaignRootSeed: " CAMPAIGN ",
    campaignBiomeId: "frost",
    perKeySeconds: { bone: 42, eye: 119 },
  };
}

describe("run resume mapping", () => {
  test("captures every live resume field without retaining aliases", () => {
    const visitedCells = ["2,2"];
    const exploration: FloorExplorationSnapshot = {
      activeFloor: 1,
      visitedCells,
      mapRevealed: true,
    };
    const perKeySeconds: Partial<Record<KeyId, number>> = { bone: 21 };

    const captured = captureRunResume({
      play: { runMode: "playing", runSeconds: 90, perKeySeconds },
      player: {
        position: { x: 4, y: 1.62, z: 7 },
        lookYaw: 0.5,
        lookPitch: -0.2,
        distanceTravelled: 84,
      },
      world: {
        difficultyElapsed: 70,
        timeFreezeRemaining: 3,
        luminousWardRemaining: 2,
        annihilationPulseRemaining: 1,
        mapRevealed: false,
        mobilityBoostRemaining: 4,
        fogClearRemaining: 9,
        slowCurseRemaining: 0,
        frenzyCurseRemaining: 0,
        gloomCurseRemaining: 0,
        swarmCurseActive: false,
        cullBrandRemaining: 0,
        shotgunShells: 4,
        shotgunPumpRemaining: 0.2,
        handTorchRemaining: 7,
        mirrorCurseRemaining: 0,
        spinCurseRemaining: 0,
        phoenixCharges: 0,
      },
      exploration,
      campaign: { rootSeed: "ROOT", biomeId: "frost" },
    });

    expect(captured).toEqual({
      runSeconds: 90,
      difficultyElapsed: 70,
      player: {
        x: 4,
        y: 1.62,
        z: 7,
        yaw: 0.5,
        pitch: -0.2,
        distanceTravelled: 84,
      },
      visitedCells: ["2,2"],
      timeFreezeRemaining: 3,
      luminousWardRemaining: 2,
      annihilationPulseRemaining: 1,
      mapRevealed: true,
      mobilityBoostRemaining: 4,
      fogClearRemaining: 9,
      slowCurseRemaining: 0,
      frenzyCurseRemaining: 0,
      gloomCurseRemaining: 0,
      swarmCurseActive: false,
      cullBrandRemaining: 0,
      shotgunShells: 4,
      shotgunPumpRemaining: 0.2,
      handTorchRemaining: 7,
      mirrorCurseRemaining: 0,
      spinCurseRemaining: 0,
      phoenixCharges: 0,
      activeFloor: 1,
      campaignRootSeed: "ROOT",
      campaignBiomeId: "frost",
      perKeySeconds: { bone: 21 },
    });

    visitedCells.push("3,2");
    perKeySeconds.iron = 99;
    expect(captured?.visitedCells).toEqual(["2,2"]);
    expect(captured?.perKeySeconds).toEqual({ bone: 21 });
  });

  test("does not capture finished play state", () => {
    expect(
      captureRunResume({
        play: { runMode: "won", runSeconds: 10 },
        player: {
          position: { x: 0, y: 0, z: 0 },
          lookYaw: 0,
          lookPitch: 0,
          distanceTravelled: 0,
        },
        world: {
          difficultyElapsed: 0,
          timeFreezeRemaining: 0,
          luminousWardRemaining: 0,
          annihilationPulseRemaining: 0,
          mapRevealed: false,
          mobilityBoostRemaining: 0,
          fogClearRemaining: 0,
          slowCurseRemaining: 0,
          frenzyCurseRemaining: 0,
          gloomCurseRemaining: 0,
          swarmCurseActive: false,
          cullBrandRemaining: 0,
          shotgunShells: 0,
          shotgunPumpRemaining: 0,
          handTorchRemaining: 0,
          mirrorCurseRemaining: 0,
          spinCurseRemaining: 0,
          phoenixCharges: 0,
        },
        exploration: {
          activeFloor: 0,
          visitedCells: [],
          mapRevealed: false,
        },
        campaign: { biomeId: "ancient" },
      }),
    ).toBeUndefined();
  });

  test("projects one continue plan for session, runtime, player, generation, and exploration", () => {
    const source = domain();
    const local = { ...resume(), mirrorCurseRemaining: 6 };
    const plan = planRunResumeRestore(source, local);

    expect(plan).toEqual({
      persistedSession: {
        resolve: 63,
        foundKeyIds: ["bone", "eye"],
        gateOpen: false,
        runMode: "playing",
        exitReached: false,
        runSeconds: 187.5,
        perKeySeconds: { bone: 42, eye: 119 },
      },
      runtimeProgress: {
        progress: {
          difficultyElapsed: 166,
          timeFreezeRemaining: 2.5,
          luminousWardRemaining: 1.25,
          annihilationPulseRemaining: 0.75,
          mapRevealed: false,
          mobilityBoostRemaining: 3.5,
          fogClearRemaining: 8,
          slowCurseRemaining: undefined,
          frenzyCurseRemaining: undefined,
          gloomCurseRemaining: undefined,
          swarmCurseActive: undefined,
          cullBrandRemaining: undefined,
          shotgunShells: undefined,
          shotgunPumpRemaining: undefined,
          handTorchRemaining: 6,
          mirrorCurseRemaining: 0,
          spinCurseRemaining: undefined,
          phoenixCharges: undefined,
        },
        player: { x: 4, z: 7 },
      },
      playerPose: local.player,
      generation: { seed: "CAMPAIGN", activeFloor: 1, campaignBiomeId: "frost" },
      exploration: {
        kind: "restore",
        state: {
          activeFloor: 1,
          visitedCells: ["10,12", "11,12"],
          mapRevealed: false,
        },
      },
    });

    (source.foundKeyIds as string[]).push("iron");
    local.player.x = 99;
    local.visitedCells.push("12,12");
    local.perKeySeconds!.iron = 99;
    expect(plan.persistedSession.foundKeyIds).toEqual(["bone", "eye"]);
    expect(plan.persistedSession.perKeySeconds).toEqual({ bone: 42, eye: 119 });
    expect(plan.playerPose?.x).toBe(4);
    expect(plan.exploration).toEqual({
      kind: "restore",
      state: {
        activeFloor: 1,
        visitedCells: ["10,12", "11,12"],
        mapRevealed: false,
      },
    });
  });

  test("gate descent starts the next floor with no keys while run and power clocks continue", () => {
    const local: LocalRunResumeState = {
      ...resume(),
      mapProgress: {
        startSeconds: 3,
        startDistance: 1,
        defeated: 2,
        biomeCleared: true,
        legacyMap: "started",
      },
      shotgunShells: 4,
      shotgunPumpRemaining: 0.3,
      items: {
        spare: 5,
        load: 0,
        armed: true,
        firstChest: "one",
        bitten: ["two"],
        collected: ["shotgun"],
      },
      mapRevealed: true,
      swarmCurseActive: true,
    };
    expect(planRunResumeRestore(domain(), local).runtimeProgress?.progress.items).toEqual(
      local.items,
    );
    const plan = planGateDescentRestore(
      {
        ...domain(),
        maxHearts: 7,
        resolve: 120,
        foundKeyIds: ["bone", "iron", "eye", "crown"],
        gateOpen: true,
      },
      local,
      { rootSeed: "CAMPAIGN", activeFloor: 2, campaignBiomeId: "frost" },
    );

    expect(plan.persistedSession).toEqual({
      maxHearts: 7,
      resolve: 120,
      foundKeyIds: [],
      gateOpen: false,
      runMode: "playing",
      exitReached: false,
      runSeconds: 187.5,
      perKeySeconds: {},
    });
    expect(plan.runtimeProgress?.progress).toMatchObject({
      difficultyElapsed: 166,
      timeFreezeRemaining: 2.5,
      luminousWardRemaining: 1.25,
      annihilationPulseRemaining: 0.75,
      mapRevealed: false,
      mobilityBoostRemaining: 3.5,
      fogClearRemaining: 8,
      swarmCurseActive: false,
    });
    expect(plan.runtimeProgress?.progress).toMatchObject({
      shotgunShells: 0,
      shotgunPumpRemaining: 0,
      handTorchRemaining: 6,
      items: { spare: 9, load: 0, bitten: [], collected: [] },
    });
    expect(planRunResumeRestore(domain(), local).mapProgress).toEqual(local.mapProgress);
    expect(planRunResumeRestore(domain(), local).runtimeProgress?.legacyMap).toBe("started");
    expect(plan.runtimeProgress?.legacyMap).toBeUndefined();
    expect(plan.mapProgress).toEqual({
      startSeconds: local.runSeconds,
      startDistance: local.player.distanceTravelled,
      defeated: 0,
    });
    expect(plan.distanceAtSpawn).toBe(local.player.distanceTravelled);
    expect(plan.playerPose).toBeUndefined();
    expect(plan.generation).toEqual({
      seed: "CAMPAIGN",
      activeFloor: 2,
      campaignBiomeId: "frost",
    });
    expect(plan.exploration).toEqual({ kind: "start" });
  });

  test("projects legacy domain state without inventing local restore fields", () => {
    const plan = planRunResumeRestore(domain());

    expect(plan).toEqual({
      persistedSession: {
        resolve: 63,
        foundKeyIds: ["bone", "eye"],
        gateOpen: false,
        runMode: "playing",
        exitReached: false,
        runSeconds: 0,
        perKeySeconds: undefined,
      },
      generation: { seed: "DOMAIN-SEED", activeFloor: 0, campaignBiomeId: null },
      exploration: { kind: "start" },
    });
  });

  test("a domain save from a later floor resumes on that floor with its keys", () => {
    const plan = planRunResumeRestore({ ...domain(), floor: 3, seed: "ROOT-SEED" });

    expect(plan.generation).toEqual({
      seed: "ROOT-SEED",
      activeFloor: 2,
      campaignBiomeId: null,
    });
    expect(plan.persistedSession.foundKeyIds).toEqual(["bone", "eye"]);
    expect(plan.exploration).toEqual({ kind: "start" });
  });

  test("host uses activation plans only for run restore, not physical floor traversal", () => {
    const main = readFileSync("src/main.ts", "utf8");

    expect(main).not.toContain("function domainToPersistedSession");
    expect(main).not.toContain("function runtimeProgressFromResume");
    expect(main).not.toContain("transitionResume");
    expect(main).not.toContain("options.resume");
    expect(main).toContain("planRunResumeRestore");
    expect(main).not.toContain("planFloorTransition");
    expect(main).not.toContain("FloorTransitionDirector");
  });

  test("gate descent carries loaded fire shells into fireSpare without inflating ordinary spare", () => {
    const plan = planGateDescentRestore(
      domain(),
      {
        ...resume(),
        shotgunShells: 5,
        shotgunFireShells: 2,
        items: { spare: 4, fireSpare: 1, armed: true, load: 0, bitten: [], collected: [] },
      },
      { rootSeed: "NEXT-SEED", activeFloor: 2, campaignBiomeId: "molten" },
    );
    expect(plan.runtimeProgress?.progress.shotgunShells).toBe(0);
    expect(plan.runtimeProgress?.progress.shotgunFireShells).toBe(0);
    expect(plan.runtimeProgress?.progress.items?.spare).toBe(7);
    expect(plan.runtimeProgress?.progress.items?.fireSpare).toBe(3);
  });
});
