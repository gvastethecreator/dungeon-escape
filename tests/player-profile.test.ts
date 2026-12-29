import { describe, expect, test } from "bun:test";

import {
  PLAYER_PROFILE_KEY,
  completeCampaignBiome,
  createPlayerProfile,
  isBiomeUnlocked,
  markPlayerRunCompleted,
  loadCampaignPlayer,
  readPlayerProfile,
  savePlayerIdentity,
  updatePlayerIdentity,
  writePlayerProfile,
} from "../src/game/PlayerProfile";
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
      expect(writePlayerProfile(createPlayerProfile("Runner")!)).toBe(false);
      expect(savePlayerIdentity(null, "Runner")).toEqual({
        ok: false,
        reason: "storage-blocked",
      });
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("preserves unsigned progress and recognizes pre-profile Hall names", () => {
    const storage = memoryStorage();
    const player = loadCampaignPlayer(storage);
    expect(player.name).toBe("");
    const cleared = completeCampaignBiome(player, "ancient");
    expect(writePlayerProfile(cleared, storage)).toBe(true);
    expect(loadCampaignPlayer(storage)).toEqual(cleared);
    const unsigned = { ...cleared, name: undefined, autoSubmitScores: undefined };
    storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify(unsigned));
    expect(loadCampaignPlayer(storage)).toEqual(cleared);
    storage.removeItem(PLAYER_PROFILE_KEY);
    storage.setItem("dungeon-escape:leaderboard-name", "  Inés ");
    const legacy = loadCampaignPlayer(storage);
    expect(legacy.name).toBe("Inés");
    expect(legacy.autoSubmitScores).toBe(true);
    expect(updatePlayerIdentity(legacy, "Local")?.autoSubmitScores).toBe(false);
    expect(cleared.autoSubmitScores).toBe(false);
  });

  test("starts at Ancient and unlocks exactly one next biome per clear", () => {
    const profile = createPlayerProfile("Cristian", 100);
    expect(profile).not.toBeNull();
    expect(profile!.hasCompletedRun).toBe(false);
    expect(isBiomeUnlocked(profile!, "ancient")).toBe(true);
    expect(isBiomeUnlocked(profile!, "molten")).toBe(false);

    const afterAncient = completeCampaignBiome(profile!, "ancient", 200);
    expect(afterAncient.hasCompletedRun).toBe(true);
    expect(afterAncient.highestUnlockedRank).toBe(1);
    expect(afterAncient.clears.ancient).toBe(1);
    expect(isBiomeUnlocked(afterAncient, "ash")).toBe(true);
    expect(isBiomeUnlocked(afterAncient, "molten")).toBe(false);
    expect(isBiomeUnlocked(afterAncient, "frost")).toBe(false);

    // A locked biome cannot skip campaign order.
    expect(completeCampaignBiome(afterAncient, "frost", 300)).toEqual(afterAncient);
    const afterAsh = completeCampaignBiome(afterAncient, "ash", 400);
    expect(afterAsh.highestUnlockedRank).toBe(2);
    expect(isBiomeUnlocked(afterAsh, "frost")).toBe(true);
  });

  test("records the first finished game once and keeps older cleared profiles compatible", () => {
    const profile = createPlayerProfile("Runner", 100)!;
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
    const veteran = readPlayerProfile(storage)!;
    expect(veteran.hasCompletedRun).toBe(true);
    expect(veteran.autoSubmitScores).toBe(true);
    expect(veteran.unlockedBiomes).toEqual(["ancient", "ash", "molten"]);
    const advanced = completeCampaignBiome(veteran, "molten");
    expect(writePlayerProfile(advanced, storage)).toBe(true);
    const saved = readPlayerProfile(storage)!;
    expect(saved.unlockedBiomes).toEqual(["ancient", "ash", "molten", "grim"]);
    expect(saved.clears).toEqual({ ancient: 1, molten: 1 });
    expect(isBiomeUnlocked(completeCampaignBiome(saved, "ash"), "frost")).toBe(true);

    // Both rank-only saves and explicit grants shipped before the last floor.
    for (const unlockedBiomes of [undefined, ["ancient", "backrooms"]] as const) {
      const previous = { ...saved, highestUnlockedRank: 10, unlockedBiomes };
      storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify(previous));
      expect(isBiomeUnlocked(loadCampaignPlayer(storage), "inferno")).toBe(false);
      const clears = { ...saved.clears, backrooms: 2 };
      storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify({ ...previous, clears }));
      const restored = loadCampaignPlayer(storage);
      expect(restored.clears).toEqual(clears);
      if (unlockedBiomes) expect(restored.unlockedBiomes).toEqual([...unlockedBiomes, "inferno"]);
      expect(isBiomeUnlocked(restored, "inferno")).toBe(true);
      const escaped = completeCampaignBiome(restored, "inferno");
      expect(escaped.clears).toEqual({ ...clears, inferno: 1 });
      expect(writePlayerProfile(escaped, storage)).toBe(true);
      expect(loadCampaignPlayer(storage)).toEqual(escaped);
    }
  });

  test("round-trips name and campaign clears through browser storage", () => {
    const storage = memoryStorage();
    const initial = createPlayerProfile("Ada", 100)!;
    const progressed = completeCampaignBiome(initial, "ancient", 200);
    expect(writePlayerProfile(progressed, storage)).toBe(true);
    expect(readPlayerProfile(storage)).toEqual(progressed);

    const renamed = updatePlayerIdentity(progressed, "Ada Prime", 300);
    expect(renamed?.clears).toEqual({ ancient: 1 });
    expect(renamed?.highestUnlockedRank).toBe(1);
    expect(renamed?.name).toBe("Ada Prime");
  });

  test("rejects invalid names and corrupt progress without throwing", () => {
    const storage = memoryStorage();
    expect(createPlayerProfile("")).toBeNull();
    expect(createPlayerProfile("!Invalid")).toBeNull();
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
    expect(shell).toContain("loadCampaignPlayer");
    expect(shell).not.toContain("blackflag.dungeon.player.v1");
  });

  test("profile name unlock grants every campaign biome on create and rename", () => {
    const unlocked = createPlayerProfile("Unlock", 100);
    expect(unlocked).not.toBeNull();
    expect(unlocked!.highestUnlockedRank).toBe(listBiomeIds().length - 1);
    expect(isBiomeUnlocked(unlocked!, "ancient")).toBe(true);
    expect(isBiomeUnlocked(unlocked!, "backrooms")).toBe(true);
    const storage = memoryStorage();
    expect(writePlayerProfile(unlocked!, storage)).toBe(true);
    const restored = loadCampaignPlayer(storage);
    expect(restored).toEqual(unlocked!);
    expect(restored.hasCompletedRun).toBe(false);
    expect(restored.autoSubmitScores).toBe(false);
    expect(restored.clears).toEqual({});
    expect(restored.unlockedBiomes).toHaveLength(12);
    expect(isBiomeUnlocked(restored, "inferno")).toBe(true);

    const locked = createPlayerProfile("Runner", 100)!;
    expect(isBiomeUnlocked(locked, "molten")).toBe(false);
    const renamed = updatePlayerIdentity(locked, "unlock", 200);
    expect(renamed?.highestUnlockedRank).toBe(listBiomeIds().length - 1);
    expect(isBiomeUnlocked(renamed!, "backrooms")).toBe(true);
    // Renaming away from the cheat keeps the granted unlocks.
    const kept = updatePlayerIdentity(renamed!, "Runner", 300);
    expect(kept?.highestUnlockedRank).toBe(listBiomeIds().length - 1);
    expect(writePlayerProfile(kept!, storage)).toBe(true);
    expect(loadCampaignPlayer(storage)).toEqual({ ...restored, name: "Runner", updatedAt: 300 });
  });
});

test("identity save preserves campaign and leaves stored state intact after rejection", () => {
  const storage = memoryStorage();
  const original = completeCampaignBiome(createPlayerProfile("Runner", 100)!, "ancient", 200);
  const saved = savePlayerIdentity(original, "Renamed", storage);
  expect(saved.ok).toBe(true);
  expect(readPlayerProfile(storage)).toMatchObject({
    name: "Renamed",
    clears: { ancient: 1 },
    highestUnlockedRank: 1,
  });
  const before = storage.getItem(PLAYER_PROFILE_KEY);
  expect(savePlayerIdentity(original, "", storage)).toEqual({
    ok: false,
    reason: "invalid-identity",
  });
  expect(storage.getItem(PLAYER_PROFILE_KEY)).toBe(before);
  expect(
    savePlayerIdentity(original, "Valid", {
      ...memoryStorage(),
      setItem() {
        throw new Error("storage denied");
      },
    }),
  ).toEqual({ ok: false, reason: "storage-blocked" });
  expect(original.name).toBe("Runner");
});
