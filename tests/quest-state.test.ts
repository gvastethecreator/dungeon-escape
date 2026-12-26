import { describe, expect, test } from "bun:test";

import { QuestState } from "../src/game/QuestState";
import { KEY_ORDER } from "../src/ui/copy";
import { createKey } from "../src/world/KeyKit";
import { createDungeonMaterials } from "../src/world/MaterialLibrary";
import * as THREE from "three";

describe("four-key quest", () => {
  test("tracks per-key find times and opens gate only at four", () => {
    const quest = new QuestState();
    quest.start(1_000);
    expect(quest.gateOpen).toBe(false);
    expect(quest.collectKey("bone", 4_000)).toBe(true);
    expect(quest.keysFound).toBe(1);
    expect(quest.perKeySeconds().bone).toBeCloseTo(3, 5);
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

  test("key kit builds four distinct pickups with a shared biome inlay", () => {
    const materials = createDungeonMaterials();
    const shapes = new Set<string>();
    for (const id of KEY_ORDER) {
      const key = createKey(id, materials);
      expect(key.root.name).toBe(id + " key");
      const size = new THREE.Box3().setFromObject(key.keyAssembly).getSize(new THREE.Vector3());
      expect(size.y).toBeGreaterThan(0.5);
      expect(size.y).toBeLessThan(1.7);
      expect(key.light.isPointLight).toBe(true);
      expect(key.keyAssembly.isGroup).toBe(true);
      expect(key.light.color.getHex()).toBe(key.effectColor);
      expect(key.glow.material.color.getHex()).toBe(key.effectColor);
      shapes.add(size.toArray().join(","));
    }
    expect(shapes.size).toBe(4);
  });

  test("restores collected key identity without replaying pickup events", () => {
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

  test("restores the stopwatch and per-key find times for continue", () => {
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
