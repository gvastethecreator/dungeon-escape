import { describe, expect, test } from "bun:test";

import { QuestState } from "../src/game/QuestState";
import { KEY_ORDER } from "../src/ui/copy";
import { createMagicStone } from "../src/world/MagicStoneKit";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import * as THREE from "three";

describe("four-stone quest", () => {
  test("tracks per-stone find times and opens portal only at four", () => {
    const quest = new QuestState();
    quest.start(1_000);
    expect(quest.gateOpen).toBe(false);
    expect(quest.collectKey("bone", 4_000)).toBe(true);
    expect(quest.keysFound).toBe(1);
    expect(quest.perKeySeconds().ember).toBeCloseTo(3, 5);
    expect(quest.collectKey("bone", 5_000)).toBe(false);
    quest.collectKey("iron", 7_000);
    quest.collectKey("eye", 10_000);
    expect(quest.gateOpen).toBe(false);
    quest.collectKey("crown", 13_500);
    expect(quest.gateOpen).toBe(true);
    expect(quest.snapshot(13_500).foundIds).toEqual([...KEY_ORDER]);
    quest.markEscaped(15_000);
    expect(quest.runSeconds(15_000)).toBeCloseTo(14, 5);
    expect(quest.snapshot(15_000).escaped).toBe(true);
  });

  test("magic stone kit builds four distinct action-ready pickups", () => {
    const materials = createDungeonMaterials();
    const effectColors = new Set<number>();
    for (const id of KEY_ORDER) {
      const stone = createMagicStone(id, materials);
      const size = new THREE.Box3().setFromObject(stone.root).getSize(new THREE.Vector3());
      expect(stone.root.userData.pickupKind).toBe("key");
      expect(stone.root.userData.keyId).toBe(id);
      expect(size.y).toBeGreaterThan(0.5);
      expect(size.y).toBeLessThan(1.7);
      expect(stone.light.isPointLight).toBe(true);
      expect(stone.crystalAssembly.isGroup).toBe(true);
      expect(stone.glow.name).toBe(`${id} ritual ground light`);
      effectColors.add(stone.effectColor);
    }
    expect(effectColors.size).toBe(4);
  });

  test("restores collected stone identity without replaying pickup events", () => {
    const quest = new QuestState();
    quest.restore({ foundIds: ["bone", "eye"], escaped: false, running: true }, 8_000);

    expect(quest.snapshot(8_000)).toMatchObject({
      foundIds: ["bone", "eye"],
      keysFound: 2,
      gateOpen: false,
      escaped: false,
    });
    expect(quest.collectKey("bone", 9_000)).toBe(false);
    expect(quest.collectKey("iron", 9_000)).toBe(true);
  });

  test("restores the stopwatch and per-stone find times for continue", () => {
    const quest = new QuestState();
    quest.restore(
      {
        foundIds: ["bone", "iron"],
        escaped: false,
        running: true,
        runSeconds: 120,
        perKeySeconds: { bone: 30, iron: 90 },
      },
      200_000,
    );

    expect(quest.runSeconds(200_000)).toBeCloseTo(120, 5);
    expect(quest.runSeconds(205_000)).toBeCloseTo(125, 5);
    expect(quest.perKeySeconds()).toEqual({ bone: 30, iron: 90 });
  });
});
