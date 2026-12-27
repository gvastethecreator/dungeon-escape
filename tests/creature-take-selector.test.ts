import { describe, expect, test } from "bun:test";

import { CreatureTakeSelector, creatureToneForMood } from "../src/audio/CreatureTakeSelector";

describe("CreatureTakeSelector", () => {
  test("maps dungeon moods to creature tone families", () => {
    expect(creatureToneForMood("frost")).toBe("frost");
    expect(creatureToneForMood("sunken")).toBe("sunken");
    expect(creatureToneForMood("fungal")).toBe("fungal");
    expect(creatureToneForMood("molten")).toBe("molten");
    expect(creatureToneForMood("obsidian")).toBe("obsidian");
    expect(creatureToneForMood("backrooms")).toBe("backrooms");
    expect(creatureToneForMood("ancient")).toBe("base");
    expect(creatureToneForMood(null)).toBe("base");
  });

  test("uses the supplied random unit for deterministic base takes", () => {
    const selector = new CreatureTakeSelector();

    expect(selector.select("goblin", "idle", "base", 0)).toEqual({
      bank: "ancient-goblin",
      offset: 0,
      duration: 1.4,
    });
    expect(selector.select("ratling", "attack", "base", 0.99).offset).toBe(15.4);
  });

  test("always uses the biome performance and avoids an immediate repeat", () => {
    const selector = new CreatureTakeSelector();
    const next = () => selector.select("carrion", "hunt", "frost", 0.99);
    const first = next(),
      second = next(),
      third = next();
    expect(first.bank).toBe("frost-carrion");
    expect(second.bank).toBe(first.bank);
    expect(third.bank).toBe(first.bank);
    expect(new Set([first.offset, second.offset, third.offset]).size).toBe(3);
  });

  test("tracks voice and attack pools independently", () => {
    const selector = new CreatureTakeSelector();

    expect(selector.select("imp", "idle", "base", 0).offset).toBe(0);
    expect(selector.select("imp", "attack", "base", 0).offset).toBe(12.6);
    expect(selector.select("imp", "idle", "base", 0).offset).toBe(1.4);
  });
});
