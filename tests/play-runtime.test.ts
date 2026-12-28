import { describe, expect, test } from "bun:test";
import {
  PlayRuntime,
  type PlayRuntimeProgress,
  type PlayWorldLoadOptions,
  type PlayWorldPort,
  type PlayWorldUpdate,
} from "../src/game/PlayRuntime";
import type { PersistedRunSession } from "../src/game/RunSession";
import { KEY_ORDER, type KeyId } from "../src/ui/copy";

type TestDungeon = { id: string };
type TestMood = { id: string };
type TestPlayer = { x: number; z: number };
type TestWorldUpdate = PlayWorldUpdate & { frame: number };

class FakeWorld implements PlayWorldPort<TestDungeon, TestMood, TestPlayer, TestWorldUpdate> {
  readonly calls: string[] = [];
  readonly updates: TestWorldUpdate[] = [];
  setDungeonWithYield?: (
    dungeon: TestDungeon,
    mood: TestMood,
    yieldToMain: () => Promise<void>,
    options?: PlayWorldLoadOptions,
  ) => Promise<void>;

  setDungeon(dungeon: TestDungeon, mood: TestMood): void {
    this.calls.push(`setDungeon:${dungeon.id}:${mood.id}`);
  }

  update(
    _delta: number,
    _player: TestPlayer,
    _atExit: boolean,
    _interactPressed?: boolean,
  ): TestWorldUpdate {
    this.calls.push("update");
    const next = this.updates.shift();
    if (!next) throw new Error("Fake world update was not queued.");
    return next;
  }

  restoreSession(foundKeyIds: readonly KeyId[]): void {
    this.calls.push(`restoreSession:${foundKeyIds.join(",")}`);
  }

  restoreRuntimeProgress(
    progress: PlayRuntimeProgress["progress"],
    player: { x: number; z: number },
  ): void {
    this.calls.push(
      `restoreRuntimeProgress:${progress.difficultyElapsed}:${progress.timeFreezeRemaining ?? 0}:${progress.luminousWardRemaining ?? 0}:${player.x}:${player.z}`,
    );
  }

  dispose(): void {
    this.calls.push("dispose");
  }
}

function worldUpdate(over: Partial<TestWorldUpdate> = {}): TestWorldUpdate {
  return {
    collectedKeyId: null,
    collectedPickup: null,
    keysFound: 0,
    keysTotal: KEY_ORDER.length,
    gateOpen: false,
    resolveGain: 0,
    damage: 0,
    reachedLockedExit: false,
    gateDescent: false,
    frame: 1,
    ...over,
  };
}

function createRuntime(): {
  runtime: PlayRuntime<TestDungeon, TestMood, TestPlayer, TestWorldUpdate>;
  world: FakeWorld;
} {
  const world = new FakeWorld();
  return { runtime: new PlayRuntime(world), world };
}

function collectKeys(
  runtime: PlayRuntime<TestDungeon, TestMood, TestPlayer, TestWorldUpdate>,
  world: FakeWorld,
  ids: readonly KeyId[],
): void {
  for (const [index, id] of ids.entries()) {
    world.updates.push(
      worldUpdate({
        collectedKeyId: id,
        collectedPickup: { kind: "key", position: { x: index, y: 0, z: 0 } },
      }),
    );
    runtime.step({ delta: 0.016, player, atExit: false, openGateLeadsToEscape: true });
  }
}

const dungeon = { id: "test-dungeon" };
const mood = { id: "test-mood" };
const player = { x: 4, z: 7 };

describe("PlayRuntime", () => {
  test("loads a fresh dungeon and starts one run state", () => {
    const { runtime, world } = createRuntime();

    const state = runtime.load({ dungeon, mood });

    expect(world.calls).toEqual(["setDungeon:test-dungeon:test-mood"]);
    expect(state).toMatchObject({
      resolve: 100,
      runMode: "playing",
      exitReached: false,
      quest: { keysFound: 0, gateOpen: false, isRunning: true },
    });
  });

  test("loadWithYield falls back to setDungeon when the world has no async path", async () => {
    const { runtime, world } = createRuntime();
    let yielded = 0;

    const state = await runtime.loadWithYield({ dungeon, mood }, async () => {
      yielded += 1;
    });

    expect(yielded).toBe(0);
    expect(world.calls).toEqual(["setDungeon:test-dungeon:test-mood"]);
    expect(state.runMode).toBe("playing");
  });

  test("loadWithYield uses setDungeonWithYield when the world provides it", async () => {
    const { runtime, world } = createRuntime();
    let yielded = 0;
    world.setDungeonWithYield = async (nextDungeon, nextMood, yieldToMain, options) => {
      expect(options?.carryPhoenix).toBe(true);
      world.calls.push(`setDungeonWithYield:${nextDungeon.id}:${nextMood.id}:before`);
      await yieldToMain();
      world.calls.push(`setDungeonWithYield:${nextDungeon.id}:${nextMood.id}:after`);
    };

    const state = await runtime.loadWithYield({ dungeon, mood, carryPhoenix: true }, async () => {
      yielded += 1;
    });

    expect(yielded).toBe(1);
    expect(world.calls).toEqual([
      "setDungeonWithYield:test-dungeon:test-mood:before",
      "setDungeonWithYield:test-dungeon:test-mood:after",
    ]);
    expect(state.runMode).toBe("playing");
  });

  test("steps the world once and returns the raw update, reducer effects, and frozen state", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    const update = worldUpdate({
      collectedKeyId: "bone",
      collectedPickup: { kind: "key", position: { x: 1, y: 2, z: 3 } },
      frame: 7,
    });
    world.updates.push(update);

    const result = runtime.step({
      delta: 0.016,
      player,
      atExit: false,
      openGateLeadsToEscape: true,
    });

    expect(result.worldUpdate).toBe(update);
    expect(result.effects).toMatchObject({
      playPickup: true,
      sessionChanged: true,
      pickup: { keyId: "bone" },
    });
    expect(result.state.quest.foundKeyIds).toEqual(["bone"]);
    expect(Object.isFrozen(result.state)).toBe(true);
    expect(Object.isFrozen(result.state.quest.foundKeyIds)).toBe(true);
  });

  test("keeps the gate closed with three keys and opens it with four", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });

    collectKeys(runtime, world, KEY_ORDER.slice(0, 3));
    expect(runtime.state().quest).toMatchObject({ keysFound: 3, gateOpen: false });

    const fourth = KEY_ORDER[3]!;
    world.updates.push(
      worldUpdate({
        collectedKeyId: fourth,
        collectedPickup: { kind: "key", position: { x: 3, y: 0, z: 0 } },
      }),
    );
    const result = runtime.step({
      delta: 0.016,
      player,
      atExit: false,
      openGateLeadsToEscape: true,
    });

    expect(result.effects.questGateOpen).toBe(true);
    expect(result.state.quest).toMatchObject({ keysFound: 4, gateOpen: true });
  });

  test("only the last open gate ends the run", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    collectKeys(runtime, world, KEY_ORDER);

    world.updates.push(worldUpdate({ gateOpen: true, gateDescent: true }));
    const intermediate = runtime.step({
      delta: 0.016,
      player,
      atExit: true,
      openGateLeadsToEscape: false,
    });

    expect(intermediate.worldUpdate?.gateDescent).toBe(true);
    expect(intermediate.effects.endOverlay).toBeUndefined();
    expect(intermediate.state).toMatchObject({
      runMode: "playing",
      exitReached: false,
      quest: { escaped: false, isRunning: true },
    });

    world.updates.push(worldUpdate({ gateOpen: true, gateDescent: true }));
    const final = runtime.step({
      delta: 0.016,
      player,
      atExit: true,
      openGateLeadsToEscape: true,
    });

    expect(final.effects.endOverlay).toBe("won");
    expect(final.state).toMatchObject({
      runMode: "won",
      exitReached: true,
      quest: { escaped: true, isRunning: false },
    });
  });

  test("reuses immutable state between transitions", () => {
    const { runtime, world } = createRuntime();
    const loaded = runtime.load({ dungeon, mood });

    expect(runtime.state()).toBe(loaded);
    expect(runtime.state()).toBe(loaded);

    world.updates.push(worldUpdate({ damage: 1 }));
    const stepped = runtime.step({
      delta: 0.016,
      player,
      atExit: false,
      openGateLeadsToEscape: true,
    });
    expect(stepped.state).not.toBe(loaded);
    expect(runtime.state()).toBe(stepped.state);
  });

  test("snapshots the active gameplay clock without leaking mutable arrays", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    world.updates.push(
      worldUpdate({
        collectedKeyId: "bone",
        collectedPickup: { kind: "key", position: { x: 1, y: 2, z: 3 } },
      }),
    );
    runtime.step({ delta: 0.016, player, atExit: false, openGateLeadsToEscape: true });

    const snapshot = runtime.snapshot();

    expect(snapshot).toMatchObject({
      resolve: 100,
      foundKeyIds: ["bone"],
      runMode: "playing",
      runSeconds: 0.016,
      perKeySeconds: { bone: 0.016 },
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.foundKeyIds)).toBe(true);
  });

  test("keeps the run clock frozen while the host does not step play", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    world.updates.push(worldUpdate(), worldUpdate());

    runtime.step({ delta: 1.25, player, atExit: false, openGateLeadsToEscape: true });
    expect(runtime.runSeconds()).toBeCloseTo(1.25, 5);
    expect(runtime.snapshot().runSeconds).toBeCloseTo(1.25, 5);
    expect(runtime.snapshot().runSeconds).toBeCloseTo(1.25, 5);

    runtime.step({ delta: 0.75, player, atExit: false, openGateLeadsToEscape: true });
    expect(runtime.runSeconds()).toBeCloseTo(2, 5);
  });

  test("loads a persisted run in world restore order", () => {
    const { runtime, world } = createRuntime();
    const persisted: PersistedRunSession = {
      resolve: 62,
      foundKeyIds: ["bone", "eye"],
      gateOpen: false,
      runMode: "playing",
      exitReached: false,
      runSeconds: 44,
      perKeySeconds: { bone: 12, eye: 31 },
    };

    const state = runtime.load({
      dungeon,
      mood,
      persisted,
      runtimeProgress: {
        progress: {
          difficultyElapsed: 38,
          timeFreezeRemaining: 8,
          luminousWardRemaining: 4,
        },
        player,
      },
    });

    expect(world.calls).toEqual([
      "setDungeon:test-dungeon:test-mood",
      "restoreSession:bone,eye",
      "restoreRuntimeProgress:38:8:4:4:7",
    ]);
    expect(state).toMatchObject({
      resolve: 60,
      runMode: "playing",
      quest: { foundKeyIds: ["bone", "eye"], isRunning: true },
    });
    expect(runtime.snapshot().runSeconds).toBe(44);
  });

  test("restores an already loaded world through the same session order", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    world.calls.length = 0;
    const persisted: PersistedRunSession = {
      resolve: 38,
      foundKeyIds: ["crown"],
      gateOpen: false,
      runMode: "playing",
      exitReached: false,
      runSeconds: 27,
    };

    const state = runtime.restore(persisted, { progress: { difficultyElapsed: 27 }, player });

    expect(world.calls).toEqual(["restoreSession:crown", "restoreRuntimeProgress:27:0:0:4:7"]);
    expect(state).toMatchObject({
      resolve: 40,
      quest: { foundKeyIds: ["crown"], isRunning: true },
    });
  });

  test("a bite costs half a heart, sparing the last half without spending the egg", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood, resolve: 30 });
    for (const hp of [20, 10, 10]) {
      world.updates.push(worldUpdate({ chestBite: true, phoenixCharges: 1 }));
      const step = runtime.step({
        delta: 0.016,
        player,
        atExit: false,
        openGateLeadsToEscape: false,
      });
      expect(step.state.resolve).toBe(hp);
      expect(step.effects.phoenixRevive).toBeUndefined();
      expect(step.state.runMode).toBe("playing");
    }
  });
  test("protects the player on the frame they cross the open gate", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });
    for (const [index, id] of KEY_ORDER.entries()) {
      world.updates.push(
        worldUpdate({
          collectedKeyId: id,
          collectedPickup: { kind: "key", position: { x: index, y: 0, z: 0 } },
        }),
      );
      runtime.step({ delta: 0.016, player, atExit: false, openGateLeadsToEscape: true });
    }
    world.updates.push(worldUpdate({ damage: 100, gateDescent: true }));

    const result = runtime.step({
      delta: 0.016,
      player,
      atExit: true,
      openGateLeadsToEscape: true,
    });

    expect(result.effects.endOverlay).toBe("won");
    expect(result.state).toMatchObject({
      resolve: 100,
      runMode: "won",
      exitReached: true,
      quest: { escaped: true, isRunning: false },
    });
  });

  test("provides critical, dead, gate, and won QA fixtures through the runtime", () => {
    const { runtime, world } = createRuntime();
    runtime.load({ dungeon, mood });

    expect(runtime.loadFixture("critical")).toMatchObject({
      resolve: 10,
      runMode: "playing",
      quest: { isRunning: true },
    });
    expect(runtime.loadFixture("dead")).toMatchObject({
      resolve: 0,
      runMode: "dead",
      exitReached: false,
      quest: { isRunning: false, escaped: false },
    });
    expect(runtime.loadFixture("gate")).toMatchObject({
      resolve: 100,
      runMode: "playing",
      exitReached: false,
      quest: { foundKeyIds: [...KEY_ORDER], gateOpen: true, escaped: false, isRunning: true },
    });
    expect(runtime.loadFixture("won")).toMatchObject({
      resolve: 100,
      runMode: "won",
      exitReached: true,
      quest: { foundKeyIds: [...KEY_ORDER], gateOpen: true, escaped: true },
    });
    expect(world.calls).toContain(`restoreSession:${KEY_ORDER.join(",")}`);
  });

  test("disposes the world once when called repeatedly", () => {
    const { runtime, world } = createRuntime();

    runtime.dispose();
    runtime.dispose();

    expect(world.calls).toEqual(["dispose"]);
    expect(() => runtime.snapshot()).toThrow("PlayRuntime is disposed.");
  });
});
