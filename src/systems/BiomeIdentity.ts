const BIOME_IDENTITY_SOURCE = [
  { id: "ancient", label: "Ancient" },
  { id: "molten", label: "Molten" },
  { id: "frost", label: "Frost" },
  { id: "grim", label: "Grim" },
  { id: "verdant", label: "Verdant" },
  { id: "ash", label: "Ash" },
  { id: "iron", label: "Iron" },
  { id: "obsidian", label: "Obsidian" },
  { id: "sunken", label: "Sunken" },
  { id: "fungal", label: "Fungal" },
  { id: "backrooms", label: "Backrooms" },
] as const;

export type BiomeIdentity = (typeof BIOME_IDENTITY_SOURCE)[number];
export type BiomeId = BiomeIdentity["id"];

const BIOME_IDENTITIES = Object.freeze(
  BIOME_IDENTITY_SOURCE.map((identity) => Object.freeze(identity)),
) as readonly BiomeIdentity[];
const BIOME_IDS = Object.freeze(BIOME_IDENTITIES.map((identity) => identity.id));
const BIOME_BY_ID = new Map<BiomeId, BiomeIdentity>(
  BIOME_IDENTITIES.map((identity) => [identity.id, identity]),
);

export function listBiomeIdentities(): readonly BiomeIdentity[] {
  return BIOME_IDENTITIES;
}

export function listBiomeIds(): readonly BiomeId[] {
  return BIOME_IDS;
}

export function getBiomeIdentity(id: BiomeId): BiomeIdentity {
  return BIOME_BY_ID.get(id)!;
}

export function isBiomeId(raw: string | null | undefined): raw is BiomeId {
  if (!raw) return false;
  return BIOME_BY_ID.has(raw.trim().toLowerCase() as BiomeId);
}

export function parseBiomeId(raw: string | null | undefined): BiomeId | null {
  if (!raw) return null;
  const id = raw.trim().toLowerCase();
  return isBiomeId(id) ? id : null;
}
