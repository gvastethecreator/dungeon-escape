import { describe, expect, test } from "bun:test";

import {
  PLAYER_PROFILE_KEY,
  completeCampaignBiome,
  createPlayerProfile,
  isBiomeUnlocked,
  markPlayerRunCompleted,
  readPlayerProfile,
  savePlayerIdentity,
  updatePlayerIdentity,
  writePlayerProfile,
} from "../src/game/PlayerProfile";
import { randomPortraitIndex } from "../src/leaderboard/portraits";
import { listBiomeIds } from "../src/systems/BiomeIdentity";

function memoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

describe("persistent player profile and ordered campaign", () => {
  test("handles a blocked localStorage getter without breaking profile or identity flows", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });
    try {
      expect(readPlayerProfile()).toBeNull();
      expect(writePlayerProfile(createPlayerProfile("Runner", 0)!)).toBe(false);
      expect(savePlayerIdentity(null, "Runner", 0)).toEqual({
        ok: false,
        reason: "storage-blocked",
      });
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("selects a bounded random avatar for a fresh profile draft", () => {
    expect(randomPortraitIndex(() => 0)).toBe(0);
    expect(randomPortraitIndex(() => 0.5)).toBe(36);
    expect(randomPortraitIndex(() => 0.999999)).toBe(71);
    expect(randomPortraitIndex(() => Number.NaN)).toBe(0);
  });

  test("starts at Ancient and unlocks exactly one next biome per clear", () => {
    const profile = createPlayerProfile("Cristian", 4, 100);
    expect(profile).not.toBeNull();
    expect(profile!.hasCompletedRun).toBe(false);
    expect(isBiomeUnlocked(profile!, "ancient")).toBe(true);
    expect(isBiomeUnlocked(profile!, "molten")).toBe(false);

    const afterAncient = completeCampaignBiome(profile!, "ancient", 200);
    expect(afterAncient.hasCompletedRun).toBe(true);
    expect(afterAncient.highestUnlockedRank).toBe(1);
    expect(afterAncient.clears.ancient).toBe(1);
    expect(isBiomeUnlocked(afterAncient, "molten")).toBe(true);
    expect(isBiomeUnlocked(afterAncient, "frost")).toBe(false);

    // A locked biome cannot skip campaign order.
    expect(completeCampaignBiome(afterAncient, "frost", 300)).toEqual(afterAncient);
    const afterMolten = completeCampaignBiome(afterAncient, "molten", 400);
    expect(afterMolten.highestUnlockedRank).toBe(2);
    expect(isBiomeUnlocked(afterMolten, "frost")).toBe(true);
  });

  test("records the first finished game once and keeps older cleared profiles compatible", () => {
    const profile = createPlayerProfile("Runner", 2, 100)!;
    const completed = markPlayerRunCompleted(profile, 200);
    expect(completed.hasCompletedRun).toBe(true);
    expect(completed.updatedAt).toBe(200);
    expect(markPlayerRunCompleted(completed, 300)).toBe(completed);

    const storage = memoryStorage();
    storage.setItem(
      PLAYER_PROFILE_KEY,
      JSON.stringify({
        version: 1,
        name: "Veteran",
        avatarIndex: 3,
        highestUnlockedRank: 1,
        clears: { ancient: 1 },
        updatedAt: 100,
      }),
    );
    expect(readPlayerProfile(storage)?.hasCompletedRun).toBe(true);
  });

  test("round-trips profile, avatar, and campaign clears through browser storage", () => {
    const storage = memoryStorage();
    const initial = createPlayerProfile("Ada", 7, 100)!;
    const progressed = completeCampaignBiome(initial, "ancient", 200);
    expect(writePlayerProfile(progressed, storage)).toBe(true);
    expect(readPlayerProfile(storage)).toEqual(progressed);

    const renamed = updatePlayerIdentity(progressed, "Ada Prime", 9, 300);
    expect(renamed?.clears).toEqual({ ancient: 1 });
    expect(renamed?.highestUnlockedRank).toBe(1);
    expect(renamed?.avatarIndex).toBe(9);
  });

  test("rejects invalid names, avatars, and corrupt progress without throwing", () => {
    const storage = memoryStorage();
    expect(createPlayerProfile("", 0)).toBeNull();
    expect(createPlayerProfile("Valid", 999)).toBeNull();
    storage.setItem(
      PLAYER_PROFILE_KEY,
      JSON.stringify({
        version: 1,
        name: "Valid",
        avatarIndex: 0,
        highestUnlockedRank: 99,
        clears: {},
        updatedAt: 1,
      }),
    );
    expect(readPlayerProfile(storage)).toBeNull();
  });

  test("welcome shell reads PlayerProfile instead of a private parser", async () => {
    const shell = await Bun.file(new URL("../src/shell.ts", import.meta.url)).text();
    expect(shell).toContain("readPlayerProfile");
    expect(shell).not.toContain("blackflag.dungeon.player.v1");
  });

  test("profile name unlock grants every campaign biome on create and rename", () => {
    const unlocked = createPlayerProfile("Unlock", 1, 100);
    expect(unlocked).not.toBeNull();
    expect(unlocked!.highestUnlockedRank).toBe(listBiomeIds().length - 1);
    expect(isBiomeUnlocked(unlocked!, "ancient")).toBe(true);
    expect(isBiomeUnlocked(unlocked!, "backrooms")).toBe(true);

    const locked = createPlayerProfile("Runner", 2, 100)!;
    expect(isBiomeUnlocked(locked, "molten")).toBe(false);
    const renamed = updatePlayerIdentity(locked, "unlock", 2, 200);
    expect(renamed?.highestUnlockedRank).toBe(listBiomeIds().length - 1);
    expect(isBiomeUnlocked(renamed!, "backrooms")).toBe(true);
    // Renaming away from the cheat keeps the granted unlocks.
    const kept = updatePlayerIdentity(renamed!, "Runner", 2, 300);
    expect(kept?.highestUnlockedRank).toBe(listBiomeIds().length - 1);
  });
});

test("identity save preserves campaign and leaves stored state intact after rejection", () => {
  const storage = memoryStorage();
  const original = completeCampaignBiome(createPlayerProfile("Runner", 2, 100)!, "ancient", 200);
  const saved = savePlayerIdentity(original, "Renamed", 4, storage);
  expect(saved.ok).toBe(true);
  expect(readPlayerProfile(storage)).toMatchObject({
    name: "Renamed",
    avatarIndex: 4,
    clears: { ancient: 1 },
    highestUnlockedRank: 1,
  });
  const before = storage.getItem(PLAYER_PROFILE_KEY);
  expect(savePlayerIdentity(original, "", 4, storage)).toEqual({
    ok: false,
    reason: "invalid-identity",
  });
  expect(storage.getItem(PLAYER_PROFILE_KEY)).toBe(before);
  expect(
    savePlayerIdentity(original, "Valid", 4, {
      ...memoryStorage(),
      setItem() {
        throw new Error("storage denied");
      },
    }),
  ).toEqual({ ok: false, reason: "storage-blocked" });
  expect(original.name).toBe("Runner");
});
