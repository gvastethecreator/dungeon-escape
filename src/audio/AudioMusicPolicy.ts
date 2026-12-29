/**
 * Pure biome / gate music track resolution.
 * GameAudio owns the mixer; this module owns which bed ID to request.
 */

export type BiomeMusicTrack =
  | "biome-ancient"
  | "biome-molten"
  | "biome-frost"
  | "biome-grim"
  | "biome-verdant"
  | "biome-ash"
  | "biome-iron"
  | "biome-obsidian"
  | "biome-sunken"
  | "biome-fungal"
  | "biome-backrooms"
  | "biome-inferno";

export type BiomeGateMusicTrack =
  | "biome-ancient-gate"
  | "biome-molten-gate"
  | "biome-frost-gate"
  | "biome-grim-gate"
  | "biome-verdant-gate"
  | "biome-ash-gate"
  | "biome-iron-gate"
  | "biome-obsidian-gate"
  | "biome-sunken-gate"
  | "biome-fungal-gate"
  | "biome-backrooms-gate"
  | "biome-inferno-gate";

export type ScreenMusicTrack =
  | "menu"
  | "pause"
  | "descent"
  | "hall"
  | "biome-select"
  | "win"
  | "lose";

export type MusicTrack = ScreenMusicTrack | BiomeMusicTrack | BiomeGateMusicTrack;

/** Asset ids for every music track key (files live under public/assets/audio/dungeon). */
export const MUSIC_ASSET_IDS: Readonly<Record<MusicTrack, string>> = {
  menu: "music-menu",
  pause: "music-pause",
  descent: "music-descent",
  hall: "music-hall",
  "biome-select": "music-biome-select",
  win: "music-win",
  lose: "music-lose",
  "biome-ancient": "music-biome-ancient",
  "biome-molten": "music-biome-molten",
  "biome-frost": "music-biome-frost",
  "biome-grim": "music-biome-grim",
  "biome-verdant": "music-biome-verdant",
  "biome-ash": "music-biome-ash",
  "biome-iron": "music-biome-iron",
  "biome-obsidian": "music-biome-obsidian",
  "biome-sunken": "music-biome-sunken",
  "biome-fungal": "music-biome-fungal",
  "biome-backrooms": "music-biome-backrooms",
  "biome-inferno": "music-biome-inferno",
  "biome-ancient-gate": "music-biome-ancient-gate",
  "biome-molten-gate": "music-biome-molten-gate",
  "biome-frost-gate": "music-biome-frost-gate",
  "biome-grim-gate": "music-biome-grim-gate",
  "biome-verdant-gate": "music-biome-verdant-gate",
  "biome-ash-gate": "music-biome-ash-gate",
  "biome-iron-gate": "music-biome-iron-gate",
  "biome-obsidian-gate": "music-biome-obsidian-gate",
  "biome-sunken-gate": "music-biome-sunken-gate",
  "biome-fungal-gate": "music-biome-fungal-gate",
  "biome-backrooms-gate": "music-biome-backrooms-gate",
  "biome-inferno-gate": "music-biome-inferno-gate",
};

export function musicTrackForBiome(
  moodId: string,
  options?: { gateOpen?: boolean },
): BiomeMusicTrack | BiomeGateMusicTrack {
  const normalized = moodId.trim().toLowerCase();
  const base = `biome-${normalized}` as BiomeMusicTrack;
  const exploration: BiomeMusicTrack = base in MUSIC_ASSET_IDS ? base : "biome-ancient";
  if (!options?.gateOpen) return exploration;
  const gate = `${exploration}-gate` as BiomeGateMusicTrack;
  return gate in MUSIC_ASSET_IDS ? gate : "biome-ancient-gate";
}
