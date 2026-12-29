export let mapLanguage: "en" | "es" = "en";

export function setMapLanguage(language: "en" | "es") {
  mapLanguage = language;
}

// Keep this roster in its original order for seeds, difficulty, atlas rows and v13 saves.
// The Hall stores the original case-sensitive keys across locales and versions.
const BIOME_IDENTITY_SOURCE = [
  { id: "ancient", scoreKey: "Ancient", en: "King's Basement", es: "El sótano del rey" },
  { id: "molten", scoreKey: "Molten", en: "The Cauldron", es: "El caldero" },
  { id: "frost", scoreKey: "Frost", en: "Below Zero", es: "Bajo cero" },
  { id: "grim", scoreKey: "Grim", en: "Midnight Mass", es: "Misa de medianoche" },
  { id: "verdant", scoreKey: "Verdant", en: "No Man's Garden", es: "El jardín de nadie" },
  { id: "ash", scoreKey: "Ash", en: "Abandoned Ruins", es: "Ruinas abandonadas" },
  { id: "iron", scoreKey: "Iron", en: "The Slaughterhouse", es: "El matadero" },
  { id: "obsidian", scoreKey: "Obsidian", en: "Ghostlight Prison", es: "Luz de ultratumba" },
  { id: "sunken", scoreKey: "Sunken", en: "The Drowned Passage", es: "Los ahogados" },
  { id: "fungal", scoreKey: "Fungal", en: "Caves of the Rotten", es: "Cuevas de los podridos" },
  {
    id: "backrooms",
    scoreKey: "Backrooms",
    en: "? ? ? ? ?",
    es: "? ? ? ? ?",
  },
  { id: "inferno", scoreKey: "Inferno", en: "Flesh Inferno", es: "Infierno de carne" },
] as const;

export type BiomeIdentity = (typeof BIOME_IDENTITY_SOURCE)[number] & { readonly label: string };
export type BiomeId = BiomeIdentity["id"];

export const CAMPAIGN_ORDER: readonly BiomeId[] = Object.freeze([
  "ancient",
  "ash",
  "frost",
  "molten",
  "grim",
  "verdant",
  "iron",
  "obsidian",
  "sunken",
  "fungal",
  "backrooms",
  "inferno",
]);

const BIOME_IDENTITIES = Object.freeze(
  BIOME_IDENTITY_SOURCE.map((identity) =>
    Object.freeze({
      ...identity,
      get label() {
        return identity[mapLanguage];
      },
    }),
  ),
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
