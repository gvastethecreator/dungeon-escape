import { describe, expect, test } from "bun:test";
import { Box3, Mesh } from "three";
import { shouldStartDeathScreen } from "../src/game/PlayStepPresentation";

import {
  planBiomeLootBudget,
  spreadDepthFractions,
  FLOOR_LOOT_HARD_CAP,
} from "../src/game/BiomeLootPlan";
import {
  armPhoenixCharge,
  hasPhoenixCharge,
  PHOENIX_REVIVE_RESOLVE,
  phoenixReviveResolve,
  tryConsumePhoenixCharge,
} from "../src/game/PhoenixEgg";
import { applyWorldUpdate, createRunSession } from "../src/game/RunSession";
import { QuestState } from "../src/game/QuestState";
import { projectPickupFeedback } from "../src/ui/PickupFeedback";
import { COPY } from "../src/ui/copy";
import { ancientItemModel } from "../src/world/AncientItems";
import { ThreeResourceDisposer } from "../src/world/ThreeResourceDisposer";

describe("biome loot plan", () => {
  test("harder biomes get more health and free support", () => {
    const soft = planBiomeLootBudget("ancient", "loot-seed-a");
    const hard = planBiomeLootBudget("backrooms", "loot-seed-a");
    expect(soft.healthTotal).toBeLessThan(hard.healthTotal);
    expect(soft.freeFlasks).toBeLessThan(hard.freeFlasks);
    expect(soft.extraSupportChests.length).toBe(0);
    expect(hard.extraSupportChests.length).toBe(2);
    expect(hard.freePowers.length).toBeGreaterThan(0);
    expect([0, 1]).toContain(soft.shotguns);
    expect(hard.shotguns).toBe(soft.shotguns);
  });

  test("is deterministic and respects hard cap projection", () => {
    const a = planBiomeLootBudget("fungal", "same-seed");
    const b = planBiomeLootBudget("fungal", "same-seed");
    expect(a).toEqual(b);
    const projected =
      a.healthChests +
      a.freeFlasks +
      a.freePowers.length +
      a.extraSupportChests.length +
      a.shotguns +
      (a.placePhoenix ? 1 : 0);
    expect(projected).toBeLessThanOrEqual(FLOOR_LOOT_HARD_CAP);
  });

  test("skips phoenix when already armed", () => {
    const armed = planBiomeLootBudget("grim", "egg", { phoenixArmed: true });
    expect(armed.placePhoenix).toBe(false);
    const fresh = planBiomeLootBudget("grim", "egg", { phoenixArmed: false });
    expect(fresh.placePhoenix).toBe(true);
  });

  test("spreadDepthFractions covers the route", () => {
    expect(spreadDepthFractions(0)).toEqual([]);
    expect(spreadDepthFractions(1)[0]).toBeCloseTo(0.525, 3);
    expect(spreadDepthFractions(3).length).toBe(3);
  });
});

describe("phoenix egg rules", () => {
  test("arms and consumes one charge", () => {
    expect(hasPhoenixCharge(0)).toBe(false);
    const armed = armPhoenixCharge(0);
    expect(hasPhoenixCharge(armed)).toBe(true);
    const spent = tryConsumePhoenixCharge(armed);
    expect(spent.consumed).toBe(true);
    expect(spent.charges).toBe(0);
    expect(phoenixReviveResolve()).toBe(PHOENIX_REVIVE_RESOLVE);
  });

  test("lethal damage with charge revives instead of dying", () => {
    const session = createRunSession(10);
    const quest = new QuestState();
    quest.start(0);
    const effects = applyWorldUpdate(
      session,
      quest,
      {
        collectedKeyId: null,
        keysFound: 0,
        keysTotal: 4,
        gateOpen: false,
        resolveGain: 0,
        damage: 40,
        reachedLockedExit: false,
        reachedOpenExit: false,
        phoenixCharges: 1,
      },
      1000,
    );
    expect(session.runMode).toBe("playing");
    expect(session.resolve).toBe(PHOENIX_REVIVE_RESOLVE);
    expect(effects.phoenixRevive).toBe(true);
    expect(shouldStartDeathScreen(effects)).toBe(false);
    expect(effects.endOverlay).toBeUndefined();
    expect(effects.phoenixCharges).toBe(0);
  });

  test("lethal damage without charge ends the run", () => {
    const session = createRunSession(5);
    const quest = new QuestState();
    quest.start(0);
    const effects = applyWorldUpdate(
      session,
      quest,
      {
        collectedKeyId: null,
        keysFound: 0,
        keysTotal: 4,
        gateOpen: false,
        resolveGain: 0,
        damage: 20,
        reachedLockedExit: false,
        reachedOpenExit: false,
        phoenixCharges: 0,
      },
      1000,
    );
    expect(session.runMode).toBe("dead");
    expect(effects.endOverlay).toBe("dead");
    expect(shouldStartDeathScreen(effects)).toBe(true);
  });

  test("pickup feedback and copy exist", () => {
    expect(projectPickupFeedback({ phoenixEgg: true })).toEqual({
      kind: "phoenix-egg",
      kickerKey: "itemFound",
      restoreResolve: false,
    });
    expect(COPY.pickup.phoenixEgg).toContain("Phoenix");
    expect(COPY.status.phoenixRevive).toContain("2.5 hearts");
  });
});

describe("host wiring smoke", () => {
  test("scene and host expose phoenix and free loot seams", async () => {
    const [scene, main, html] = await Promise.all([
      Bun.file(new URL("../src/world/StaticDungeonScene.ts", import.meta.url)).text(),
      Bun.file(new URL("../src/main.ts", import.meta.url)).text(),
      Bun.file(new URL("../index.html", import.meta.url)).text(),
    ]);
    const plan = await Bun.file(
      new URL("../src/world/ResidentDungeonPlan.ts", import.meta.url),
    ).text();
    expect(plan).toContain("planBiomeLootBudget");
    expect(scene).toContain("addFloorPickup");
    expect(scene).toContain("selectShotgunFloorSeats");
    expect(scene).toContain('source === "shotgun"');
    expect(scene).toContain("selectPhoenixEggSeat");
    expect(scene).toMatch(/placeFloor\(\s*"phoenix-egg",\s*seat \?\? undefined,/);
    expect(scene).not.toContain('placePowerChest("phoenix-egg"');
    expect(main).toContain("applyPhoenixRevive");
    expect(main).toContain("syncPhoenixHud");

    const egg = ancientItemModel("phoenix-egg");
    try {
      expect(egg.getObjectByName("phoenix-egg")).toBeInstanceOf(Mesh);
      expect(new Box3().setFromObject(egg).isEmpty()).toBe(false);
    } finally {
      new ThreeResourceDisposer().dispose(egg);
    }

    // ItemModels draws each reward into the canvas owned by its status chip.
    for (const status of ["phoenix", "cull-brand", "mirror-curse", "spin-curse"]) {
      const items: (string | null)[] = [];
      new HTMLRewriter()
        .on(`#${status}-status > canvas.status-chip__icon`, {
          element(canvas) {
            items.push(canvas.getAttribute("data-item"));
          },
        })
        .transform(html);
      expect(items).toEqual([status === "phoenix" ? "phoenix-egg" : status]);
    }
  });
});
