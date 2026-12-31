import { describe, expect, test } from "bun:test";

import type { DungeonDomainState } from "../src/domain/bridge";
import {
  LOCAL_RUN_SAVE_KEY,
  LOCAL_RUN_SAVE_VERSION,
  canContinueCampaign,
  canContinueLocalRun,
  clearLocalRunSave,
  readLocalRunSave,
  writeLocalRunSave,
  type LocalRunResumeState,
} from "../src/game/LocalRunSave";

function state(overrides: Partial<DungeonDomainState> = {}): DungeonDomainState {
  return {
    floor: 1,
    room: "Entrance",
    mapped: 0.1,
    threat: 0,
    seed: "SAVE-1",
    roomTarget: 16,
    loopRate: 20,
    decorDensity: 60,
    mapWidth: 73,
    mapHeight: 73,
    minRoomSize: 5,
    maxRoomSize: 9,
    corridorRadius: 0,
    roomPadding: 2,
    enemyDensity: 50,
    lightLevel: 70,
    profile: "balanced",
    exploredCells: 1,
    exitReached: false,
    resolve: 74,
    foundKeyIds: ["bone"],
    gateOpen: false,
    runMode: "playing",
    engineMode: "play",
    topologySignature: "saved-map",
    ...overrides,
  };
}

function resume(overrides: Partial<LocalRunResumeState> = {}): LocalRunResumeState {
  return {
    runSeconds: 187.5,
    difficultyElapsed: 190.2,
    player: {
      x: 4.2,
      y: 1.62,
      z: -11.8,
      yaw: 1.1,
      pitch: -0.2,
      distanceTravelled: 84,
    },
    visitedCells: ["10,12", "11,12", "12,12"],
    timeFreezeRemaining: 2.5,
    luminousWardRemaining: 0,
    perKeySeconds: { bone: 42 },
    ...overrides,
  };
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe("local dungeon continue save", () => {
  test("handles a blocked localStorage getter for reads, writes and clearing", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });
    try {
      expect(readLocalRunSave()).toBeNull();
      expect(writeLocalRunSave(state())).toBe(false);
      expect(() => clearLocalRunSave()).not.toThrow();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("round-trips a live domain and session snapshot", () => {
    const storage = memoryStorage();
    expect(writeLocalRunSave(state(), storage, 1234, undefined, "campaign")).toBe(true);
    expect(readLocalRunSave(storage)).toEqual({
      version: LOCAL_RUN_SAVE_VERSION,
      savedAt: 1234,
      runSource: "campaign",
      state: state(),
    });
    expect(canContinueLocalRun(readLocalRunSave(storage))).toBe(true);
  });

  test("round-trips resume clock, pose, and power timers", () => {
    const storage = memoryStorage();
    const payload = resume({
      mapProgress: { startSeconds: 0, startDistance: 0, defeated: 0, hallRunId: "run_12345678" },
      handTorchRemaining: 30,
      luminousWardRemaining: 15,
      items: {
        spare: 7,
        load: 0.2,
        firstChest: "first",
        bitten: ["chest"],
        collected: ["shell", "floor:0:pickup:abandoned-heart:0"],
      },
    });
    const run = state({ resolve: 110, maxHearts: 6 });
    for (const seconds of [132, 44, 7]) {
      storage.setItem(
        LOCAL_RUN_SAVE_KEY,
        JSON.stringify({
          version: 7,
          savedAt: 987,
          runSource: "campaign",
          state: run,
          resume: { ...payload, handTorchRemaining: seconds },
        }),
      );
      const migrated = readLocalRunSave(storage);
      expect(canContinueCampaign(migrated)).toBe(true);
      expect(migrated?.state.foundKeyIds).toEqual(["bone"]);
      expect(migrated?.resume).toEqual({
        ...payload,
        mapProgress: { ...payload.mapProgress!, legacyMap: "heart-taken" },
        handTorchRemaining: 0,
      });
      expect(JSON.parse(storage.getItem(LOCAL_RUN_SAVE_KEY)!)).toEqual(migrated);
    }
    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({
        version: 8,
        savedAt: 990,
        runSource: "campaign",
        state: run,
        resume: payload,
      }),
    );
    const previous = readLocalRunSave(storage)!;
    expect(previous.resume?.mapProgress?.legacyMap).toBe("heart-taken");
    expect(previous.state.maxHearts).toBe(6);
    const current = { ...payload, handTorchRemaining: 7 };
    expect(writeLocalRunSave(run, storage, 1000, current, "campaign")).toBe(true);
    expect(readLocalRunSave(storage)?.resume).toEqual(current);
    expect(writeLocalRunSave(run, storage, 5678, payload)).toBe(true);
    const loaded = readLocalRunSave(storage);
    expect(loaded?.version).toBe(LOCAL_RUN_SAVE_VERSION);
    expect(loaded?.state).toEqual(run);
    expect(loaded?.resume).toEqual(payload);
    expect(canContinueLocalRun(loaded)).toBe(true);
    const legacy = state({ resolve: 590, maxHearts: 30 });
    expect(writeLocalRunSave(legacy, storage, 5679, payload, "campaign")).toBe(true);
    expect(readLocalRunSave(storage)?.state).toEqual(legacy);
  });

  test("continues reproducible custom seeds but keeps an Undercroft map with its save", () => {
    const storage = memoryStorage();
    expect(writeLocalRunSave(state(), storage, 7, resume(), "custom", "procedural")).toBe(true);
    expect(readLocalRunSave(storage)).toMatchObject({
      runSource: "custom",
      customMapKind: "procedural",
    });
    expect(canContinueLocalRun(readLocalRunSave(storage))).toBe(true);

    expect(writeLocalRunSave(state(), storage, 8, resume(), "custom", "undercroft", "{}")).toBe(
      true,
    );
    expect(readLocalRunSave(storage)).toMatchObject({
      runSource: "custom",
      customMapKind: "undercroft",
      customMap: "{}",
    });
    expect(canContinueLocalRun(readLocalRunSave(storage))).toBe(true);

    // Without its map the run cannot be rebuilt.
    expect(writeLocalRunSave(state(), storage, 9, resume(), "custom", "undercroft")).toBe(true);
    expect(canContinueLocalRun(readLocalRunSave(storage))).toBe(false);

    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({ version: 3, savedAt: 6, state: state(), runSource: "custom" }),
    );
    expect(canContinueLocalRun(readLocalRunSave(storage))).toBe(false);
  });

  test("discards old maps once and keeps the player profile", () => {
    const storage = memoryStorage();
    storage.setItem("profile", "Ada");
    let notices = 0;
    for (const version of [1, 2, 3, 4, 5, 6]) {
      storage.setItem(
        LOCAL_RUN_SAVE_KEY,
        JSON.stringify({ version, savedAt: 9, state: { seed: "OLD", foundStoneIds: ["ember"] } }),
      );
      expect(readLocalRunSave(storage, () => notices++)).toBeNull();
      expect(storage.getItem(LOCAL_RUN_SAVE_KEY)).toBeNull();
    }
    // A current save on a map kind the game no longer has.
    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({
        version: LOCAL_RUN_SAVE_VERSION,
        savedAt: 9,
        state: state(),
        runSource: "custom",
        customMapKind: "forge",
      }),
    );
    expect(readLocalRunSave(storage, () => notices++)).toBeNull();
    expect(storage.getItem(LOCAL_RUN_SAVE_KEY)).toBeNull();
    expect(notices).toBe(7);
    expect(storage.getItem("profile")).toBe("Ada");
  });

  test("a save from a later campaign floor keeps its floor, keys and campaign identity", () => {
    const storage = memoryStorage();
    const floorTwoState = state({
      floor: 2,
      foundKeyIds: ["bone", "eye"],
      topologySignature: "saved-map-floor-2",
    });
    const floorTwoResume = resume({
      activeFloor: 1,
      campaignRootSeed: "ROOT-SEED",
      campaignBiomeId: "ancient",
      perKeySeconds: { bone: 42, eye: 87 },
    });
    expect(writeLocalRunSave(floorTwoState, storage, 4321, floorTwoResume, "campaign")).toBe(true);
    const loaded = readLocalRunSave(storage);
    expect(canContinueLocalRun(loaded)).toBe(true);
    expect(loaded?.state.floor).toBe(2);
    expect(loaded?.state.foundKeyIds).toEqual(["bone", "eye"]);
    expect(loaded?.resume).toEqual(floorTwoResume);
  });

  test("rejects malformed resume or finished saves", () => {
    const storage = memoryStorage();
    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({ version: LOCAL_RUN_SAVE_VERSION, savedAt: 2, state: {} }),
    );
    expect(readLocalRunSave(storage)).toBeNull();
    expect(
      canContinueLocalRun({
        version: LOCAL_RUN_SAVE_VERSION,
        savedAt: 2,
        state: state({ runMode: "won" }),
      }),
    ).toBe(false);
    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({
        version: LOCAL_RUN_SAVE_VERSION,
        savedAt: 3,
        state: state(),
        resume: { ...resume(), runSeconds: -1 },
      }),
    );
    expect(readLocalRunSave(storage)).toBeNull();

    storage.setItem(
      LOCAL_RUN_SAVE_KEY,
      JSON.stringify({
        version: LOCAL_RUN_SAVE_VERSION,
        savedAt: 4,
        state: state(),
        resume: {
          ...resume(),
          difficultyElapsed: 1e300,
          player: { ...resume().player, distanceTravelled: 1e300 },
        },
      }),
    );
    expect(readLocalRunSave(storage)).toBeNull();

    for (const maliciousTimer of [
      { timeFreezeRemaining: 10.01 },
      { luminousWardRemaining: 15.01 },
      { annihilationPulseRemaining: 13.01 },
      { mobilityBoostRemaining: 14.01 },
      { fogClearRemaining: 20.01 },
      { handTorchRemaining: 30.1 },
      { items: { spare: 13, load: 0, armed: false, bitten: [], collected: [] } },
    ]) {
      storage.setItem(
        LOCAL_RUN_SAVE_KEY,
        JSON.stringify({
          version: LOCAL_RUN_SAVE_VERSION,
          savedAt: 5,
          state: state(),
          resume: { ...resume(), ...maliciousTimer },
        }),
      );
      expect(readLocalRunSave(storage)).toBeNull();
    }
  });

  test("routes changed cells and browser lifecycle through the save coordinator", async () => {
    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const frameStart = source.indexOf("function frame(now: number): void {");
    const changedCellStart = source.indexOf("if (result.changedCell) {", frameStart);
    const changedCellEnd = source.indexOf("\n  } else if (now - lastMapDraw", changedCellStart);

    expect(source).toContain("const localRunSave = new LocalRunSaveCoordinator({");
    expect(source).not.toContain("localSaveTimer");
    expect(source).not.toContain("localSaveFailureNotified");
    expect(source).not.toContain("function scheduleLocalRunSave");
    expect(frameStart).toBeGreaterThanOrEqual(0);
    expect(changedCellStart).toBeGreaterThan(frameStart);
    expect(changedCellEnd).toBeGreaterThan(changedCellStart);
    expect(source.slice(changedCellStart, changedCellEnd)).toContain("localRunSave.schedule();");
    expect(source).toContain('window.addEventListener("pagehide", () => localRunSave.flush());');
    expect(source).toContain(
      'document.addEventListener("visibilitychange", flushLocalRunSaveWhenHidden);',
    );
    expect(source).toContain('if (document.visibilityState === "hidden") localRunSave.flush();');
    const pagehideStart = source.indexOf(
      'window.addEventListener("pagehide", () => localRunSave.flush());',
    );
    const teardownStart = source.indexOf('window.addEventListener("pagehide", (event) => {');
    expect(pagehideStart).toBeGreaterThanOrEqual(0);
    expect(teardownStart).toBeGreaterThan(pagehideStart);
    expect(source.slice(pagehideStart, teardownStart)).not.toContain(".dispose()");
    expect(source.slice(teardownStart)).toContain("if (event.persisted || appDisposed) return;");
    expect(source.slice(teardownStart)).toContain("localRunSave.dispose();");
    expect(source.slice(teardownStart)).toContain("appDisposed = true;");
    expect(source).toContain("renderer.setAnimationLoop(null);");
    expect(source).toContain("playRendererHandle.dispose();");
  });

  test("keeps storage writes in host callbacks and tells the player about a failed one", async () => {
    const blockedStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("Storage quota exceeded");
      },
      removeItem: () => undefined,
    };
    expect(writeLocalRunSave(state(), blockedStorage, 42)).toBe(false);

    const source = await Bun.file(new URL("../src/main.ts", import.meta.url)).text();
    const coordinatorStart = source.indexOf("const localRunSave = new LocalRunSaveCoordinator({");
    const coordinatorEnd = source.indexOf("\n});", coordinatorStart) + 4;
    const coordinatorSource = source.slice(coordinatorStart, coordinatorEnd);

    expect(coordinatorStart).toBeGreaterThanOrEqual(0);
    expect(coordinatorEnd).toBeGreaterThan(coordinatorStart);
    expect(source).toContain("return writeLocalRunSave(");
    expect(source).toContain('undercroftMap ? "undercroft" : "procedural"');
    expect(source).toContain("const validSave = canContinueCampaign(save) ? save : null;");
    expect(coordinatorSource).toContain("isActive: () => runHasStarted");
    expect(coordinatorSource).toContain("persist: persistCurrentRun");
    // The question before leaving and the menu after it both say that the run was not saved.
    expect(source).toContain("confirmLeave(!localRunSave.failed, returnToMainScreen)");
    expect(source).toContain('localRunSave.failed ? "runUnsaved" : undefined');
    const prompt = await Bun.file(new URL("../src/ui/LeaveRun.ts", import.meta.url)).text();
    expect(prompt).toContain("saved ? undefined : COPY.menu.runUnsaved");
  });

  test("round-trips fire shell ammo and rejects invalid fire shell counts", () => {
    const storage = memoryStorage();
    const valid = resume({
      shotgunShells: 5,
      shotgunFireShells: 2,
      items: {
        spare: 6,
        fireSpare: 1,
        armed: true,
        load: 0,
        bitten: [],
        collected: ["floor:0:pickup:fire-supply:0"],
      },
    });
    expect(writeLocalRunSave(state(), storage, 99, valid, "campaign")).toBe(true);
    const loaded = readLocalRunSave(storage);
    expect(loaded?.resume?.shotgunFireShells).toBe(2);
    expect(loaded?.resume?.items?.fireSpare).toBe(1);

    // Reject fire shells exceeding loaded shells or carried limit.
    const badLoaded = resume({ shotgunShells: 1, shotgunFireShells: 2 });
    writeLocalRunSave(state(), storage, 100, badLoaded, "campaign");
    expect(readLocalRunSave(storage)).toBeNull();

    const badCombined = resume({
      shotgunShells: 4,
      shotgunFireShells: 3,
      items: { spare: 0, fireSpare: 2, armed: true, load: 0, bitten: [], collected: [] },
    });
    writeLocalRunSave(state(), storage, 101, badCombined, "campaign");
    expect(readLocalRunSave(storage)).toBeNull();
  });
});
