import { describe, expect, test } from "bun:test";
import {
  applyWorldUpdate,
  createRunSession,
  resetRunSession,
  restoreRunSession,
  snapshotRunSession,
} from "../src/game/RunSession";
import { QuestState } from "../src/game/QuestState";
import type { KeyId } from "../src/ui/copy";
import { COPY, KEY_ORDER } from "../src/ui/copy";

function emptyUpdate(over: Partial<Parameters<typeof applyWorldUpdate>[2]> = {}) {
  return {
    collectedKeyId: null,
    keysFound: 0,
    keysTotal: 4,
    gateOpen: false,
    resolveGain: 0,
    damage: 0,
    reachedLockedExit: false,
    reachedOpenExit: false,
    ...over,
  };
}

describe("RunSession applyWorldUpdate", () => {
  test("collects keys and opens gate on the fourth via quest", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);
    for (let i = 0; i < 3; i += 1) {
      const id = KEY_ORDER[i] as KeyId;
      const fx = applyWorldUpdate(session, quest, emptyUpdate({ collectedKeyId: id }), i * 1000);
      expect(fx.questKeysFound).toBe(i + 1);
      expect(fx.questGateOpen).toBe(false);
      expect(fx.playPickup).toBe(true);
    }
    const last = KEY_ORDER[3] as KeyId;
    const fx = applyWorldUpdate(session, quest, emptyUpdate({ collectedKeyId: last }), 4000);
    expect(fx.questGateOpen).toBe(true);
    expect(fx.questKeysFound).toBe(4);
    expect(quest.gateOpen).toBe(true);
    expect(fx.sessionChanged).toBe(true);
  });

  test("keeps quest and gate in sync when one update binds several keys", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);

    const fx = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({
        collectedKeyId: "crown",
        collectedKeyIds: [...KEY_ORDER],
        keysFound: 4,
        gateOpen: true,
      }),
      4_000,
    );

    expect(quest.snapshot(4_000)).toMatchObject({
      foundIds: [...KEY_ORDER],
      keysFound: 4,
      gateOpen: true,
    });
    expect(fx).toMatchObject({
      questKeysFound: 4,
      questKeysTotal: 4,
      questGateOpen: true,
      sessionChanged: true,
    });
  });

  test("ignores a duplicate key without emitting effects", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);

    applyWorldUpdate(session, quest, emptyUpdate({ collectedKeyId: "bone" }), 1_000);
    const duplicate = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedKeyId: "bone" }),
      2_000,
    );

    expect(quest.keysFound).toBe(1);
    expect(duplicate).toEqual({});
  });

  test("damage to zero ends the run as dead", () => {
    const session = createRunSession(15);
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(session, quest, emptyUpdate({ damage: 20 }));
    expect(session.resolve).toBe(0);
    expect(session.runMode).toBe("dead");
    expect(fx.endOverlay).toBe("dead");
    expect(fx.status).toBeUndefined();
    expect(quest.isRunning).toBe(false);
  });

  test("damage feedback does not emit a status toast", () => {
    const session = createRunSession(40);
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(session, quest, emptyUpdate({ damage: 9 }));
    expect(session.resolve).toBe(30);
    expect(fx.damageHit).toBe(true);
    expect(fx.flash).toBe("damage");
    expect(fx.status).toBeUndefined();
  });

  test("fatal damage wins over an open exit in the same update", () => {
    const session = createRunSession(15);
    const quest = new QuestState();
    quest.start(0);
    for (const id of KEY_ORDER) quest.collectKey(id, 1_000);

    const fx = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ damage: 20, reachedOpenExit: true }),
      2_000,
    );

    expect(session.runMode).toBe("dead");
    expect(session.exitReached).toBe(false);
    expect(quest.escaped).toBe(false);
    expect(fx.endOverlay).toBe("dead");
  });

  test("a flask heals up to capacity and the abandoned heart extends it", () => {
    const session = createRunSession(90);
    const quest = new QuestState();
    quest.start(0);
    applyWorldUpdate(session, quest, emptyUpdate({ resolveGain: 28 }));
    expect(session.resolve).toBe(100);
    applyWorldUpdate(session, quest, emptyUpdate({ resolveGain: 30, heartFound: true }));
    expect(session.maxHearts).toBe(6);
    expect(session.resolve).toBe(120);
    for (let i = 0; i < 12; i++)
      applyWorldUpdate(session, quest, emptyUpdate({ resolveGain: 30, heartFound: true }));
    expect(session.maxHearts).toBe(17);
    expect(session.resolve).toBe(340);
    session.maxHearts = 30;
    session.resolve = 590;
    applyWorldUpdate(session, quest, emptyUpdate({ resolveGain: 30, heartFound: true }));
    expect(session.maxHearts).toBe(30);
    expect(session.resolve).toBe(600);
  });

  test("emits the time-freeze pickup feedback without changing health", () => {
    const session = createRunSession(64);
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "time-freeze" }),
    );

    expect(session.resolve).toBe(60);
    expect(fx.pickup).toEqual({ label: COPY.pickup.timeFreeze, timeFreeze: true });
    expect(fx.status).toBeUndefined();
    expect(fx.playPickup).toBe(true);
    expect(fx.flash).toBe("event");
  });

  test("emits the luminous ward pickup feedback without changing health", () => {
    const session = createRunSession(64);
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "luminous-ward" }),
    );

    expect(session.resolve).toBe(60);
    expect(fx.pickup).toEqual({ label: COPY.pickup.luminousWard, luminousWard: true });
    expect(fx.status).toBeUndefined();
    expect(fx.playPickup).toBe(true);
    expect(fx.flash).toBe("event");
  });

  test("emits the annihilation pulse pickup feedback without changing health", () => {
    const session = createRunSession(64);
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "annihilation-pulse" }),
    );

    expect(session.resolve).toBe(60);
    expect(fx.pickup).toEqual({
      label: COPY.pickup.annihilationPulse,
      annihilationPulse: true,
    });
    expect(fx.status).toBeUndefined();
    expect(fx.playPickup).toBe(true);
    expect(fx.flash).toBe("event");
  });

  test("emits curse pickup feedback without changing health", () => {
    const session = createRunSession(70);
    const quest = new QuestState();
    quest.start(0);

    const swarm = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "swarm-curse" }),
    );
    expect(session.resolve).toBe(70);
    expect(swarm.pickup).toEqual({ label: COPY.pickup.swarmCurse, swarmCurse: true });
    expect(swarm.flash).toBe("damage");
    expect(swarm.sessionChanged).toBe(true);

    const slow = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "slow-curse" }),
    );
    expect(slow.pickup).toEqual({ label: COPY.pickup.slowCurse, slowCurse: true });
    expect(slow.flash).toBe("damage");

    const frenzy = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "frenzy-curse" }),
    );
    expect(frenzy.pickup).toEqual({ label: COPY.pickup.frenzyCurse, frenzyCurse: true });

    const gloom = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "gloom-curse" }),
    );
    expect(gloom.pickup).toEqual({ label: COPY.pickup.gloomCurse, gloomCurse: true });
  });

  test("reveals the map and activates mobility as persistent utility pickups", () => {
    const session = createRunSession(64);
    const quest = new QuestState();
    quest.start(0);

    const map = applyWorldUpdate(session, quest, emptyUpdate({ collectedPickupKind: "map" }));
    expect(map).toMatchObject({
      pickup: { label: COPY.pickup.map, mapReveal: true },
      playPickup: true,
      sessionChanged: true,
    });

    const mobility = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "mobility" }),
    );
    expect(mobility).toMatchObject({
      pickup: { label: COPY.pickup.mobility, mobilityBoost: true },
      playPickup: true,
      sessionChanged: true,
    });

    const clarity = applyWorldUpdate(
      session,
      quest,
      emptyUpdate({ collectedPickupKind: "clarity" }),
    );
    expect(clarity).toMatchObject({
      pickup: { label: COPY.pickup.clarity, fogClear: true },
      playPickup: true,
      sessionChanged: true,
    });
    expect(session.resolve).toBe(60);
  });

  test("keeps a quest-sealed exit active", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);

    const fx = applyWorldUpdate(session, quest, emptyUpdate({ reachedOpenExit: true }), 5_000);

    expect(session.runMode).toBe("playing");
    expect(session.exitReached).toBe(false);
    expect(fx.endOverlay).toBeUndefined();
    expect(fx.status).toBeUndefined();
    expect(quest.escaped).toBe(false);
  });

  test("open exit wins once after quest opens gate", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);
    for (const id of KEY_ORDER) {
      applyWorldUpdate(session, quest, emptyUpdate({ collectedKeyId: id }));
    }
    const fx = applyWorldUpdate(session, quest, emptyUpdate({ reachedOpenExit: true }), 5000);
    expect(session.runMode).toBe("won");
    expect(session.exitReached).toBe(true);
    expect(fx.endOverlay).toBe("won");
    expect(quest.escaped).toBe(true);

    const again = applyWorldUpdate(session, quest, emptyUpdate({ reachedOpenExit: true }), 6000);
    expect(again.endOverlay).toBeUndefined();
    expect(again).toEqual({});
    expect(quest.runSeconds(6_000)).toBe(5);
  });

  test("locked exit does not win", () => {
    const session = createRunSession();
    const quest = new QuestState();
    quest.start(0);
    const fx = applyWorldUpdate(session, quest, emptyUpdate({ reachedLockedExit: true }));
    expect(session.runMode).toBe("playing");
    expect(fx.endOverlay).toBeUndefined();
    expect(fx.status).toBeUndefined();
  });

  test("reset restores playing vitals", () => {
    const session = createRunSession(10);
    session.runMode = "dead";
    session.exitReached = true;
    resetRunSession(session, 100);
    expect(session).toEqual({ resolve: 100, maxHearts: 5, runMode: "playing", exitReached: false });
  });

  test("restores resolve, keys, gate and result from one persisted snapshot", () => {
    const session = createRunSession(12);
    const quest = new QuestState();
    quest.start(0);
    for (const id of KEY_ORDER) quest.collectKey(id, 1_000);
    applyWorldUpdate(session, quest, emptyUpdate({ reachedOpenExit: true }), 2_000);
    const persisted = snapshotRunSession(session, quest, 2_000);

    const restoredSession = createRunSession();
    const restoredQuest = new QuestState();
    restoreRunSession(restoredSession, restoredQuest, persisted, 10_000);

    expect(restoredSession).toEqual(session);
    expect(restoredQuest.snapshot(10_000)).toMatchObject({
      foundIds: [...KEY_ORDER],
      gateOpen: true,
      escaped: true,
      runSeconds: 2,
    });
    expect(persisted.runSeconds).toBeCloseTo(2, 5);
  });

  test("continue snapshot keeps the live run clock", () => {
    const session = createRunSession(80);
    const quest = new QuestState();
    quest.start(0);
    quest.collectKey("bone", 40_000);
    const persisted = snapshotRunSession(session, quest, 95_000);
    expect(persisted.runSeconds).toBeCloseTo(95, 5);
    expect(persisted.perKeySeconds?.bone).toBeCloseTo(40, 5);

    const restoredSession = createRunSession();
    const restoredQuest = new QuestState();
    restoreRunSession(restoredSession, restoredQuest, persisted, 500_000);
    expect(restoredQuest.runSeconds(500_000)).toBeCloseTo(95, 5);
    expect(restoredQuest.runSeconds(510_000)).toBeCloseTo(105, 5);
    expect(restoredSession.resolve).toBe(80);
  });
});
