import { describe, expect, test } from "bun:test";

import {
  applyPlayStepPresentation,
  collectPlayStepPresentation,
  type PlayStepPresentationHost,
} from "../src/game/PlayStepPresentation";

const quietUpdate = {
  collectedPickup: null,
  annihilationPulse: null,
  cullBrandKill: null,
  shotgunFire: null,
  shotgunDryFire: null,
  doorSound: null,
  chestSound: null,
  damage: 0,
  surfaceEffect: { kind: null, damage: 0 },
  damageSource: null,
  knockback: null,
} as const;

describe("play step presentation", () => {
  test("dispatches the collected pickup context and confirms only shotgun hits", () => {
    const calls: [PropertyKey, unknown[]][] = [];
    const host = new Proxy({} as PlayStepPresentationHost, {
      get:
        (_, key) =>
        (...args: unknown[]) => {
          calls.push([key, args]);
        },
    });
    const pickup = { kind: "shotgun", position: { x: 1, y: 2, z: 3 } } as const;
    const feedback = { label: "Shotgun", shotgun: true };
    const events = collectPlayStepPresentation(
      { ...quietUpdate, collectedPickup: pickup },
      { playPickup: true, pickup: feedback },
    );
    collectPlayStepPresentation(quietUpdate, { status: "A later frame" });
    applyPlayStepPresentation(events, host);
    expect(calls).toEqual([
      ["playPickup", [pickup]],
      ["showPickupFeedback", ["Shotgun", feedback]],
    ]);
    calls.length = 0;
    applyPlayStepPresentation(
      collectPlayStepPresentation(quietUpdate, { phoenixRevive: true, phoenixCharges: 0 }),
      host,
    );
    expect(calls.slice(0, 3)).toEqual([
      ["applyPhoenixRevive", []],
      ["setPhoenixCharges", [0]],
      ["syncPhoenixHud", [0]],
    ]);
    calls.length = 0;
    for (const hits of [0, 2]) {
      applyPlayStepPresentation(
        collectPlayStepPresentation(
          { ...quietUpdate, shotgunFire: { position: pickup.position, hits, pump: true } },
          {},
        ),
        host,
      );
    }
    applyPlayStepPresentation(
      collectPlayStepPresentation(
        { ...quietUpdate, shotgunDryFire: { position: pickup.position } },
        {},
      ),
      host,
    );
    expect(calls.filter(([key]) => key === "confirmShotHit")).toHaveLength(1);
    for (const [rewardKind, chestBite] of [
      ["shotgun", false],
      ["slow-curse", false],
      ["shotgun", true],
    ] as const) {
      applyPlayStepPresentation(
        collectPlayStepPresentation(
          { ...quietUpdate, chestBite, chestSound: { position: pickup.position, rewardKind } },
          {},
        ),
        host,
      );
    }
    expect(calls.filter(([key]) => key === "playChest").map(([, args]) => args[1])).toEqual([
      true,
      false,
      false,
    ]);
  });
  test("emits pickup, pulse, shotgun, and phoenix events in order", () => {
    const events = collectPlayStepPresentation(
      {
        ...quietUpdate,
        collectedPickup: { kind: "shotgun", position: { x: 1, y: 1, z: 1 } },
        annihilationPulse: { position: { x: 2, y: 1, z: 2 }, hits: 3 },
        shotgunFire: { position: { x: 3, y: 1.4, z: 3 }, hits: 2, pump: true },
      },
      {
        playPickup: true,
        pickup: { label: "Shotgun" },
        phoenixRevive: true,
        flash: "event",
      },
    );
    expect(events.map((event) => event.kind)).toEqual([
      "pickup",
      "annihilation-pulse",
      "shotgun-fire",
      "phoenix-revive",
      "flash",
    ]);
  });

  test("reuses a provided event list", () => {
    const out: ReturnType<typeof collectPlayStepPresentation> = [];
    const events = collectPlayStepPresentation(quietUpdate, { status: "Bound." }, out);
    expect(events).toBe(out);
    expect(events.map((event) => event.kind)).toEqual(["status"]);
    collectPlayStepPresentation(quietUpdate, {}, out);
    expect(out).toHaveLength(0);
  });
});
