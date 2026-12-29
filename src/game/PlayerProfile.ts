import { normalizePlayerName } from "../leaderboard/contract";
import { CAMPAIGN_ORDER, listBiomeIds, type BiomeId } from "../systems/BiomeIdentity";

export const PLAYER_PROFILE_KEY = "blackflag.dungeon.player.v1";
export const PLAYER_PROFILE_VERSION = 1 as const;
/** Profile name cheat: unlocks every campaign biome on create/rename. */
export const UNLOCK_ALL_BIOMES_PROFILE_NAME = "unlock";

export interface PlayerProfile {
  version: typeof PLAYER_PROFILE_VERSION;
  /** Empty on a fresh start or a continued unsigned save. */
  name: string;
  /** Older names came from the Hall. Local names do not authorize publishing. */
  autoSubmitScores: boolean;
  hasCompletedRun: boolean;
  /** A migrated profile may have gaps below this rank. Authorize starts by id. */
  unlockedBiomes: readonly BiomeId[];
  highestUnlockedRank: number;
  clears: Partial<Record<BiomeId, number>>;
  updatedAt: number;
}

type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Case-insensitive match after name normalization. */
export function isUnlockAllBiomesProfileName(name: string): boolean {
  return name.toLowerCase() === UNLOCK_ALL_BIOMES_PROFILE_NAME;
}

function access(ids: readonly BiomeId[]) {
  const unlockedBiomes = CAMPAIGN_ORDER.filter((id) => ids.includes(id));
  return {
    unlockedBiomes,
    highestUnlockedRank: CAMPAIGN_ORDER.indexOf(unlockedBiomes.at(-1)!),
  };
}

// Version 13 stored a prefix of the original roster, not a set of ids.
// Retain those grants and honor each clear in the new route as well.
function readUnlocks(raw: unknown, rank: number, clears: PlayerProfile["clears"]) {
  if (raw !== undefined) {
    if (
      !Array.isArray(raw) ||
      !raw.includes("ancient") ||
      !raw.every((id) => CAMPAIGN_ORDER.includes(id))
    )
      return null;
    // Preserve gaps in explicit grants, including on profiles with an old final clear.
    return access(clears.backrooms ? [...raw, "inferno"] : raw);
  }
  const ids = listBiomeIds().slice(0, rank + 1);
  CAMPAIGN_ORDER.forEach((id, i) => {
    if (i > 0 && clears[CAMPAIGN_ORDER[i - 1]]) ids.push(id);
  });
  return access(ids);
}

function validRank(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < listBiomeIds().length
  );
}

function parseClears(value: unknown): Partial<Record<BiomeId, number>> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const ids = new Set<string>(listBiomeIds());
  const clears: Partial<Record<BiomeId, number>> = {};
  for (const [id, count] of Object.entries(value)) {
    if (
      !ids.has(id) ||
      typeof count !== "number" ||
      !Number.isInteger(count) ||
      count < 0 ||
      count > 9_999
    ) {
      return null;
    }
    if (count > 0) clears[id as BiomeId] = count;
  }
  return clears;
}

function parseProfile(value: unknown): PlayerProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const name = raw.name === undefined || raw.name === "" ? "" : normalizePlayerName(raw.name);
  const clears = parseClears(raw.clears);
  if (
    raw.version !== PLAYER_PROFILE_VERSION ||
    name === null ||
    !validRank(raw.highestUnlockedRank) ||
    (raw.hasCompletedRun !== undefined && typeof raw.hasCompletedRun !== "boolean") ||
    !clears ||
    typeof raw.updatedAt !== "number" ||
    !Number.isFinite(raw.updatedAt) ||
    raw.updatedAt < 0
  ) {
    return null;
  }
  const grants = readUnlocks(raw.unlockedBiomes, raw.highestUnlockedRank, clears);
  if (!grants) return null;
  const hasCompletedRun =
    raw.hasCompletedRun === true ||
    (raw.hasCompletedRun === undefined && raw.highestUnlockedRank > 0) ||
    Object.keys(clears).length > 0;
  return {
    version: PLAYER_PROFILE_VERSION,
    name,
    autoSubmitScores:
      !!name && (raw.autoSubmitScores === undefined || raw.autoSubmitScores === true),
    hasCompletedRun,
    ...grants,
    clears,
    updatedAt: raw.updatedAt,
  };
}

export function createPlayerProfile(
  inputName: unknown,
  updatedAt = Date.now(),
): PlayerProfile | null {
  const name = normalizePlayerName(inputName);
  return name ? initialProfile(name, updatedAt) : null;
}

function initialProfile(name: string, updatedAt: number): PlayerProfile {
  return {
    version: PLAYER_PROFILE_VERSION,
    name,
    autoSubmitScores: false,
    hasCompletedRun: false,
    ...access(isUnlockAllBiomesProfileName(name) ? CAMPAIGN_ORDER : ["ancient"]),
    clears: {},
    updatedAt,
  };
}

export function updatePlayerIdentity(
  profile: PlayerProfile,
  inputName: unknown,
  updatedAt = Date.now(),
): PlayerProfile | null {
  const name = normalizePlayerName(inputName);
  if (!name) return null;
  const grants = isUnlockAllBiomesProfileName(name) ? access(CAMPAIGN_ORDER) : {};
  return {
    ...profile,
    name,
    autoSubmitScores: name === profile.name && profile.autoSubmitScores,
    ...grants,
    updatedAt,
  };
}

export function isBiomeUnlocked(profile: PlayerProfile, biomeId: BiomeId): boolean {
  return profile.unlockedBiomes.includes(biomeId);
}

export function markPlayerRunCompleted(
  profile: PlayerProfile,
  updatedAt = Date.now(),
): PlayerProfile {
  if (profile.hasCompletedRun) return profile;
  return { ...profile, hasCompletedRun: true, updatedAt };
}

export function completeCampaignBiome(
  profile: PlayerProfile,
  biomeId: BiomeId,
  updatedAt = Date.now(),
): PlayerProfile {
  if (!isBiomeUnlocked(profile, biomeId)) return profile;
  const next = CAMPAIGN_ORDER[CAMPAIGN_ORDER.indexOf(biomeId) + 1];
  const clears = {
    ...profile.clears,
    [biomeId]: (profile.clears[biomeId] ?? 0) + 1,
  };
  return {
    ...profile,
    hasCompletedRun: true,
    ...(next && access([...profile.unlockedBiomes, next])),
    clears,
    updatedAt,
  };
}

export function readPlayerProfile(storage?: StoragePort): PlayerProfile | null {
  try {
    const raw = (storage ?? localStorage).getItem(PLAYER_PROFILE_KEY);
    return raw ? parseProfile(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/** Old Hall-only players already chose a name. Everyone else can play unsigned. */
export function loadCampaignPlayer(storage?: StoragePort): PlayerProfile {
  const saved = readPlayerProfile(storage);
  if (saved) return saved;
  try {
    const legacy = (storage ?? localStorage).getItem("dungeon-escape:leaderboard-name");
    const name = normalizePlayerName(legacy);
    if (name) return { ...initialProfile(name, Date.now()), autoSubmitScores: true };
  } catch {
    // Storage can be disabled even for reads.
  }
  return initialProfile("", Date.now());
}

export function writePlayerProfile(profile: PlayerProfile, storage?: StoragePort): boolean {
  try {
    const parsed = parseProfile(profile);
    if (!parsed) return false;
    const target = storage ?? localStorage;
    const value = JSON.stringify(parsed);
    if (target.getItem(PLAYER_PROFILE_KEY) !== value) target.setItem(PLAYER_PROFILE_KEY, value);
    return true;
  } catch {
    return false;
  }
}

export type SavePlayerIdentityResult =
  | { ok: true; profile: PlayerProfile }
  | { ok: false; reason: "invalid-identity" | "storage-blocked" };

/** Saves identity while retaining the existing campaign progress. */
export function savePlayerIdentity(
  current: PlayerProfile | null,
  name: unknown,
  storage?: StoragePort,
): SavePlayerIdentityResult {
  const profile = current ? updatePlayerIdentity(current, name) : createPlayerProfile(name);
  if (!profile) return { ok: false, reason: "invalid-identity" };
  if (writePlayerProfile(profile, storage)) return { ok: true, profile };
  return { ok: false, reason: "storage-blocked" };
}
