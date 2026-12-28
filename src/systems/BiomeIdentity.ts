const languageKey = "dungeon-escape:language";

function initialLanguage(): "en" | "es" {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    // Local storage is optional.
  }
  return globalThis.navigator?.language?.startsWith("es") ? "es" : "en";
}

export let mapLanguage = initialLanguage();

export function setMapLanguage(language: "en" | "es") {
  mapLanguage = language;
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    // Keep the choice for this session.
  }
}

// The Hall stores the original case-sensitive keys across locales and versions.
const BIOME_IDENTITY_SOURCE = [
  { id: "ancient", scoreKey: "Ancient", en: "Vault of Bones", es: "Bóveda de huesos" },
  { id: "molten", scoreKey: "Molten", en: "Chains Above Fire", es: "Cadenas sobre fuego" },
  { id: "frost", scoreKey: "Frost", en: "Winter's Blue Vigil", es: "Vigilia de hielo" },
  { id: "grim", scoreKey: "Grim", en: "Procession of the Damned", es: "Cortejo de condenados" },
  { id: "verdant", scoreKey: "Verdant", en: "Where Roots Feast", es: "Raíces hambrientas" },
  { id: "ash", scoreKey: "Ash", en: "Last of the Pyres", es: "Última pira" },
  { id: "iron", scoreKey: "Iron", en: "Gaol of Hooks", es: "Prisión de garfios" },
  { id: "obsidian", scoreKey: "Obsidian", en: "Altar of Black Glass", es: "Altar de vidrio negro" },
  { id: "sunken", scoreKey: "Sunken", en: "Beneath the Cistern", es: "Bajo la cisterna" },
  { id: "fungal", scoreKey: "Fungal", en: "Choir of Spores", es: "Coro de esporas" },
  {
    id: "backrooms",
    scoreKey: "Backrooms",
    en: "Halls of False Day",
    es: "Pasillos del falso día",
  },
] as const;

export type BiomeIdentity = (typeof BIOME_IDENTITY_SOURCE)[number] & { readonly label: string };
export type BiomeId = BiomeIdentity["id"];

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
