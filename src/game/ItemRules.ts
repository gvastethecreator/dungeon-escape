import { createSeededRandom } from "../core/random";

export const ITEM_RULES = {
  warning: 1.2,
  spareLimit: 12,
  shell: 1,
  box: 4,
  loadSeconds: 0.46,
  oilSeconds: 15,
  fuelLimit: 30,
  biteDamage: 12,
  biteAt: 0.32,
  rewardAt: 0.42,
  eyes: 2 / 7,
  boxChance: 1 / 3,
  looseChance: 0.62,
  oilChance: 0.6,
} as const;

export const SUPPLIES = ["shell", "shell-box", "oil"] as const;
export type Supply = (typeof SUPPLIES)[number];
export function isSupply(kind: string): kind is Supply {
  return SUPPLIES.some((s) => s === kind);
}

// Independent stream: adding supplies never changes an existing roll.
export function planSupplies(seed: string, first: boolean): Supply[] {
  const rng = createSeededRandom(seed + ":supplies");
  const kinds: Supply[] = [];
  for (let i = 0; i < (first ? 1 : 2); i++)
    if (rng.chance(ITEM_RULES.looseChance)) kinds.push("shell");
  if (!first && rng.chance(ITEM_RULES.boxChance)) kinds.push("shell-box");
  if (rng.chance(ITEM_RULES.oilChance)) kinds.push("oil");
  return kinds;
}

export function eyeSeats(seed: string, seats: readonly { id: string; reward: { kind: string } }[]) {
  const rng = createSeededRandom(seed + ":eyes");
  const pool = seats.filter((s) => !s.reward.kind.endsWith("-curse"));
  const count = Math.min(pool.length, Math.round(seats.length * ITEM_RULES.eyes));
  const ids: string[] = [];
  for (let i = 0; i < count; i++) ids.push(pool.splice(rng.integer(0, pool.length - 1), 1)[0]!.id);
  return ids;
}

export interface ItemProgress {
  spare: number;
  load: number;
  oil: boolean;
  phoenixPulse?: boolean;
  firstChest?: string;
  bitten: string[];
  collected: string[];
}

export function validItems(value: unknown): value is ItemProgress {
  if (!value || typeof value !== "object") return false;
  const item = value as ItemProgress;
  const ids = (a: unknown) => Array.isArray(a) && a.every((id) => typeof id === "string");
  return (
    Number.isInteger(item.spare) &&
    item.spare >= 0 &&
    item.spare <= ITEM_RULES.spareLimit &&
    Number.isFinite(item.load) &&
    item.load >= 0 &&
    item.load <= ITEM_RULES.loadSeconds &&
    typeof item.oil === "boolean" &&
    (item.phoenixPulse === undefined || typeof item.phoenixPulse === "boolean") &&
    (item.firstChest === undefined || typeof item.firstChest === "string") &&
    ids(item.bitten) &&
    ids(item.collected)
  );
}

// Names and materials are shared by the pickup label, warning and final line.
export const RELICS = {
  resolve: ["Abandoned Heart", "flesh", "flask"],
  "time-freeze": ["Frozen Hourglass", "glass", "time-freeze"],
  "luminous-ward": ["Stone Fist", "stone", "luminous-ward"],
  "cull-brand": ["Cracked Mirror", "glass", "cull-brand"],
  clarity: ["Skull Candle", "bone", "clarity"],
  mobility: ["Worn Sandal", "leather", "mobility"],
  "annihilation-pulse": ["Cracked Bell", "bronze", "annihilation-pulse"],
  map: ["Dungeon Map", "paper", "map"],
  "phoenix-egg": ["Phoenix Egg", "bone", "phoenix-egg"],
  shotgun: ["Shotgun", "steel", null],
} as const;
export type Relic = keyof typeof RELICS;
