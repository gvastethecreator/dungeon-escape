import { ancientPalette } from "./AncientPalette";
import type { DungeonData } from "../dungeon/types";
import {
  getBiomeIdentity,
  isBiomeId,
  listBiomeIds,
  parseBiomeId,
  type BiomeId,
} from "./BiomeIdentity";

/** Dungeon-wide look, from the profile or the seed. */
export type DungeonMoodId = BiomeId;

/**
 * Interior lighting response for one biome.
 * Authored colors stay in the palette fields; these scales drive LightingRig /
 * AtmosphereSystem so bright albedo biomes (frost ice) cannot wash the frame.
 */
export interface DungeonMood {
  id: DungeonMoodId;
  label: string;
  fog: number;
  fogDensity: number;
  background: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  /** Multiplies base room surface palettes (1,1,1 neutral). */
  surfaceTint: number;
  surfaceStrength: number;
  mistColor: number;
  dustColor: number;
  dustFineColor: number;
  lanternColor: number;
  /** Biome response for the player's short radial exploration light. */
  playerLightScale: number;
  /** Added to tone-mapping exposure after light-level slider. */
  exposureBias: number;
  /**
   * Scene IBL strength (RoomEnvironment PMREM). Keep low for interiors so
   * metals get a read without outdoor studio wash.
   */
  environmentIntensity: number;
  /**
   * Final albedo gain on room surfaces after mood tint.
   * Frost ice maps average ~2× other biomes — gain < 1 restores interior contrast.
   */
  albedoGain: number;
  /** Hemisphere bounce scale applied in LightingRig (practical fires win form). */
  bounceScale: number;
  /** Directional key scale. */
  keyScale: number;
  /** Directional rim scale. */
  rimScale: number;
  /** Multiplies fogDensity for FogExp2 base. */
  fogMul: number;
  /** Multiplies environmentIntensity when IBL is bound. */
  iblScale: number;
  /** Soft volumetric ground-fog density scale. */
  volumeFogMul: number;
  /** Peak dust mote opacity scale (bright ice dust must stay faint). */
  dustOpacityScale: number;
  /** Editor map floor overlay (rgba via alpha). */
  editorFloorTint: string;
  editorWallTint: string;
  editorCorridorTint: string;
}

const MOODS: Record<DungeonMoodId, DungeonMood> = {
  ancient: {
    id: "ancient",
    get label() {
      return getBiomeIdentity("ancient").label;
    },
    fog: 0x274766,
    fogDensity: 0.031,
    background: ancientPalette.soot,
    hemiSky: ancientPalette.iron,
    hemiGround: ancientPalette.soot,
    hemiIntensity: 0.94,
    keyColor: ancientPalette.limestone,
    keyIntensity: 0.89,
    rimColor: ancientPalette.slate,
    rimIntensity: 0.14,
    surfaceTint: ancientPalette.limestone,
    surfaceStrength: 0.53,
    mistColor: ancientPalette.iron,
    dustColor: ancientPalette.limestone,
    dustFineColor: ancientPalette.iron,
    lanternColor: ancientPalette.flame,
    playerLightScale: 0.82,
    exposureBias: 0.04,
    environmentIntensity: 0.18,
    albedoGain: 0.98,
    bounceScale: 0.75,
    keyScale: 0.56,
    rimScale: 0.58,
    fogMul: 1,
    iblScale: 0.64,
    volumeFogMul: 0.62,
    dustOpacityScale: 0.46,
    editorFloorTint: "rgba(90, 100, 120, 0.22)",
    editorWallTint: "rgba(12, 14, 20, 0.4)",
    editorCorridorTint: "rgba(40, 48, 62, 0.32)",
  },
  molten: {
    id: "molten",
    get label() {
      return getBiomeIdentity("molten").label;
    },
    fog: 0x6b2716,
    fogDensity: 0.034,
    background: 0x0a0504,
    hemiSky: 0x975b3c,
    hemiGround: 0x120402,
    hemiIntensity: 0.46,
    keyColor: 0xffc8a0,
    keyIntensity: 0.38,
    rimColor: 0x903018,
    rimIntensity: 0.22,
    surfaceTint: 0xf4be91,
    surfaceStrength: 0.55,
    mistColor: 0x705047,
    dustColor: 0xffb070,
    dustFineColor: 0xe88848,
    lanternColor: 0xff9860,
    playerLightScale: 0.95,
    exposureBias: 0.05,
    environmentIntensity: 0.15,
    albedoGain: 1.05,
    bounceScale: 0.72,
    keyScale: 0.6,
    rimScale: 0.4,
    fogMul: 0.96,
    iblScale: 0.58,
    volumeFogMul: 0.8,
    dustOpacityScale: 0.9,
    editorFloorTint: "rgba(140, 70, 30, 0.28)",
    editorWallTint: "rgba(40, 12, 6, 0.42)",
    editorCorridorTint: "rgba(90, 40, 18, 0.34)",
  },
  /**
   * Frost ice maps are ~2× brighter than other biomes. Keep cold blue read
   * while forcing dark corridors: lower bounce/key/IBL, denser fog, albedo cut.
   */
  frost: {
    id: "frost",
    get label() {
      return getBiomeIdentity("frost").label;
    },
    fog: 0x305977,
    fogDensity: 0.029,
    background: 0x03070e,
    hemiSky: 0x3a5470,
    hemiGround: 0x060a12,
    hemiIntensity: 0.38,
    keyColor: 0x9eb8d4,
    keyIntensity: 0.3,
    rimColor: 0x2a4058,
    rimIntensity: 0.16,
    surfaceTint: 0x6a849c,
    surfaceStrength: 0.62,
    mistColor: 0x478cac,
    dustColor: 0x88a0b8,
    dustFineColor: 0x6888a4,
    lanternColor: 0x88b0d0,
    playerLightScale: 1.05,
    exposureBias: 0.02,
    environmentIntensity: 0.11,
    albedoGain: 0.67,
    bounceScale: 0.72,
    keyScale: 0.6,
    rimScale: 0.3,
    fogMul: 0.96,
    iblScale: 0.56,
    volumeFogMul: 1.19,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(70, 100, 130, 0.28)",
    editorWallTint: "rgba(8, 14, 24, 0.45)",
    editorCorridorTint: "rgba(40, 58, 80, 0.36)",
  },
  grim: {
    id: "grim",
    get label() {
      return getBiomeIdentity("grim").label;
    },
    fog: 0x081008,
    fogDensity: 0.038,
    background: 0x050805,
    hemiSky: 0x3a5038,
    hemiGround: 0x060805,
    hemiIntensity: 0.46,
    keyColor: 0xa8c098,
    keyIntensity: 0.36,
    rimColor: 0x304028,
    rimIntensity: 0.16,
    surfaceTint: 0xac8c7c,
    surfaceStrength: 0.52,
    mistColor: 0x6a9860,
    dustColor: 0xa8c878,
    dustFineColor: 0x88a860,
    lanternColor: 0xc18c56,
    playerLightScale: 0.8,
    exposureBias: 0.04,
    environmentIntensity: 0.13,
    albedoGain: 0.71,
    bounceScale: 0.72,
    keyScale: 0.58,
    rimScale: 0.34,
    fogMul: 0.98,
    iblScale: 0.58,
    volumeFogMul: 1.02,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(70, 95, 55, 0.26)",
    editorWallTint: "rgba(8, 14, 8, 0.42)",
    editorCorridorTint: "rgba(40, 55, 35, 0.34)",
  },
  verdant: {
    id: "verdant",
    get label() {
      return getBiomeIdentity("verdant").label;
    },
    fog: 0x091d14,
    fogDensity: 0.044,
    background: 0x050a07,
    hemiSky: 0x869964,
    hemiGround: 0x304222,
    hemiIntensity: 0.83,
    keyColor: 0xc0e0b0,
    keyIntensity: 0.42,
    rimColor: 0x284838,
    rimIntensity: 0.18,
    surfaceTint: 0x87a679,
    surfaceStrength: 0.5,
    mistColor: 0x68b888,
    dustColor: 0xa8d8a0,
    dustFineColor: 0x88c090,
    lanternColor: 0xc8b070,
    playerLightScale: 0.8,
    exposureBias: -0.04,
    environmentIntensity: 0.16,
    albedoGain: 0.78,
    bounceScale: 0.75,
    keyScale: 0.58,
    rimScale: 0.36,
    fogMul: 1,
    iblScale: 0.6,
    volumeFogMul: 0.72,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(60, 110, 70, 0.24)",
    editorWallTint: "rgba(8, 18, 12, 0.4)",
    editorCorridorTint: "rgba(35, 70, 45, 0.32)",
  },
  ash: {
    id: "ash",
    get label() {
      return getBiomeIdentity("ash").label;
    },
    fog: 0x934421,
    fogDensity: 0.026,
    background: 0x070605,
    hemiSky: 0x6a6058,
    hemiGround: 0x0a0806,
    hemiIntensity: 0.46,
    keyColor: 0xe0d0b8,
    keyIntensity: 0.38,
    rimColor: 0x504838,
    rimIntensity: 0.16,
    surfaceTint: 0xf89689,
    surfaceStrength: 0.58,
    mistColor: 0x261910,
    dustColor: 0x927457,
    dustFineColor: 0x70523c,
    lanternColor: 0xe98f57,
    playerLightScale: 1,
    exposureBias: 0.04,
    environmentIntensity: 0.14,
    albedoGain: 1.04,
    bounceScale: 0.73,
    keyScale: 0.6,
    rimScale: 0.36,
    fogMul: 1,
    iblScale: 0.6,
    volumeFogMul: 1.0,
    dustOpacityScale: 1.0,
    editorFloorTint: "rgba(90, 78, 60, 0.22)",
    editorWallTint: "rgba(14, 12, 10, 0.38)",
    editorCorridorTint: "rgba(50, 44, 36, 0.3)",
  },
  iron: {
    id: "iron",
    get label() {
      return getBiomeIdentity("iron").label;
    },
    fog: 0x3a5064,
    fogDensity: 0.038,
    background: 0x040505,
    hemiSky: 0x5a6264,
    hemiGround: 0x070809,
    hemiIntensity: 0.58,
    keyColor: 0xc0c0b8,
    keyIntensity: 0.38,
    rimColor: 0x384048,
    rimIntensity: 0.2,
    surfaceTint: 0xae7c6b,
    surfaceStrength: 0.46,
    mistColor: 0x526d7f,
    dustColor: 0xa8a090,
    dustFineColor: 0x888880,
    lanternColor: 0xca8154,
    playerLightScale: 1,
    exposureBias: 0.03,
    environmentIntensity: 0.18,
    albedoGain: 0.98,
    bounceScale: 0.72,
    keyScale: 0.58,
    rimScale: 0.4,
    fogMul: 1,
    iblScale: 0.64,
    volumeFogMul: 0.88,
    dustOpacityScale: 0.34,
    editorFloorTint: "rgba(70, 76, 80, 0.24)",
    editorWallTint: "rgba(10, 12, 14, 0.4)",
    editorCorridorTint: "rgba(40, 44, 48, 0.32)",
  },
  obsidian: {
    id: "obsidian",
    get label() {
      return getBiomeIdentity("obsidian").label;
    },
    fog: 0x43254f,
    fogDensity: 0.041,
    background: 0x040306,
    hemiSky: 0x4c2858,
    hemiGround: 0x080309,
    hemiIntensity: 0.38,
    keyColor: 0xcf9fd2,
    keyIntensity: 0.32,
    rimColor: 0x76284e,
    rimIntensity: 0.25,
    surfaceTint: 0x6b49b9,
    surfaceStrength: 0.88,
    mistColor: 0xab6cba,
    dustColor: 0xc17d9c,
    dustFineColor: 0x8f527b,
    lanternColor: 0xd296db,
    playerLightScale: 0.86,
    exposureBias: 0.05,
    environmentIntensity: 0.12,
    albedoGain: 0.94,
    bounceScale: 0.75,
    keyScale: 0.64,
    rimScale: 0.46,
    fogMul: 0.95,
    iblScale: 0.62,
    volumeFogMul: 1.14,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(88, 38, 96, 0.28)",
    editorWallTint: "rgba(13, 7, 18, 0.45)",
    editorCorridorTint: "rgba(59, 25, 70, 0.35)",
  },
  sunken: {
    id: "sunken",
    get label() {
      return getBiomeIdentity("sunken").label;
    },
    fog: 0x063031,
    fogDensity: 0.041,
    background: 0x03090a,
    hemiSky: 0x315f60,
    hemiGround: 0x041010,
    hemiIntensity: 0.44,
    keyColor: 0x98ceca,
    keyIntensity: 0.34,
    rimColor: 0x1f5960,
    rimIntensity: 0.23,
    surfaceTint: 0xac9f8d,
    surfaceStrength: 0.55,
    mistColor: 0x4d8d89,
    dustColor: 0x8bc4b5,
    dustFineColor: 0x5fa095,
    lanternColor: 0x6fc7ba,
    playerLightScale: 1.08,
    exposureBias: 0.05,
    environmentIntensity: 0.14,
    albedoGain: 0.74,
    bounceScale: 0.72,
    keyScale: 0.62,
    rimScale: 0.42,
    fogMul: 0.98,
    iblScale: 0.6,
    volumeFogMul: 1.28,
    dustOpacityScale: 0.36,
    editorFloorTint: "rgba(45, 108, 105, 0.3)",
    editorWallTint: "rgba(4, 20, 22, 0.44)",
    editorCorridorTint: "rgba(28, 75, 76, 0.36)",
  },
  fungal: {
    id: "fungal",
    get label() {
      return getBiomeIdentity("fungal").label;
    },
    fog: 0x3c1b34,
    fogDensity: 0.047,
    background: 0x08050c,
    hemiSky: 0x5f3f70,
    hemiGround: 0x0f0714,
    hemiIntensity: 0.42,
    keyColor: 0xc9afd8,
    keyIntensity: 0.33,
    rimColor: 0x77aa8f,
    rimIntensity: 0.32,
    surfaceTint: 0xad8881,
    surfaceStrength: 0.54,
    mistColor: 0x974879,
    dustColor: 0x78d6c0,
    dustFineColor: 0xa17bc0,
    lanternColor: 0x68d8bd,
    playerLightScale: 1.16,
    exposureBias: 0.05,
    environmentIntensity: 0.13,
    albedoGain: 0.87,
    bounceScale: 0.74,
    keyScale: 0.64,
    rimScale: 0.61,
    fogMul: 1.08,
    iblScale: 0.58,
    volumeFogMul: 1.45,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(95, 55, 108, 0.3)",
    editorWallTint: "rgba(20, 9, 27, 0.43)",
    editorCorridorTint: "rgba(62, 40, 78, 0.35)",
  },
  inferno: {
    id: "inferno",
    get label() {
      return getBiomeIdentity("inferno").label;
    },
    fog: 0x58131b,
    fogDensity: 0.032,
    background: 0x110407,
    hemiSky: 0xd47864,
    hemiGround: 0x360b11,
    hemiIntensity: 0.71,
    keyColor: 0xffc5a6,
    keyIntensity: 0.59,
    rimColor: 0xf34334,
    rimIntensity: 0.36,
    surfaceTint: 0xffafa0,
    surfaceStrength: 0.28,
    mistColor: 0x832233,
    dustColor: 0xff7440,
    dustFineColor: 0xe59678,
    lanternColor: 0xffb071,
    playerLightScale: 0.95,
    exposureBias: 0.13,
    environmentIntensity: 0.24,
    albedoGain: 1.06,
    bounceScale: 0.78,
    keyScale: 0.69,
    rimScale: 0.68,
    fogMul: 0.91,
    iblScale: 0.72,
    volumeFogMul: 0.58,
    dustOpacityScale: 0.66,
    editorFloorTint: "rgba(164, 58, 55, 0.28)",
    editorWallTint: "rgba(47, 6, 13, 0.4)",
    editorCorridorTint: "rgba(110, 37, 32, 0.34)",
  },
  backrooms: {
    id: "backrooms",
    get label() {
      return getBiomeIdentity("backrooms").label;
    },
    fog: 0x120d06,
    fogDensity: 0.019,
    background: 0x0d0c07,
    hemiSky: 0x96744c,
    hemiGround: 0x291607,
    hemiIntensity: 1.64,
    keyColor: 0xffd588,
    keyIntensity: 0.9,
    rimColor: 0x8a7e4c,
    rimIntensity: 0.34,
    surfaceTint: 0xe8ae63,
    surfaceStrength: 0.48,
    mistColor: 0x9f6e32,
    dustColor: 0xd4ca8c,
    dustFineColor: 0xa79d69,
    lanternColor: 0xf4bf70,
    playerLightScale: 0.8,
    exposureBias: 0.26,
    environmentIntensity: 0.3,
    albedoGain: 1.03,
    bounceScale: 0.62,
    keyScale: 0.7,
    rimScale: 0.55,
    fogMul: 0.92,
    iblScale: 0.82,
    volumeFogMul: 0.52,
    dustOpacityScale: 0.32,
    editorFloorTint: "rgba(132, 116, 60, 0.28)",
    editorWallTint: "rgba(40, 36, 16, 0.42)",
    editorCorridorTint: "rgba(92, 82, 38, 0.34)",
  },
};

const ALL_MOOD_IDS = listBiomeIds();
const PROFILE_MOOD: Record<string, DungeonMoodId> = {
  crypt: "grim",
  gauntlet: "molten",
  tight: "iron",
  sprawl: "ancient",
  balanced: "ash",
};
const REGULAR_SEED_ORDER: readonly DungeonMoodId[] = [
  "ancient",
  "molten",
  "frost",
  "grim",
  "verdant",
  "ash",
  "iron",
  "obsidian",
  "sunken",
  "fungal",
];

/** Backrooms share of seeded runs (percent). Rare, but always in the NEW GAME pool. */
const BACKROOMS_SEED_CHANCE = 8;
/** When a generation profile is set, chance to stick to its preferred mood. */
const PROFILE_PREFERENCE_CHANCE = 50;

/**
 * Independent hash channel so rare rolls and mood picks never share the same modulus.
 * Previous logic used `seedHash % 10` for both profile bias and regular pick, which
 * locked the alternate branch to only three biomes (obsidian/sunken/fungal).
 */
function moodChannel(seedHash: number, salt: number): number {
  return Math.imul(Math.abs(seedHash) ^ salt, 2654435761) >>> 0;
}

function pickRegularMood(seedHash: number, salt = 0xb7e15163): DungeonMoodId {
  const index = moodChannel(seedHash, salt) % REGULAR_SEED_ORDER.length;
  return REGULAR_SEED_ORDER[index]!;
}

function pickSeededMood(seedHash: number, preferred: DungeonMoodId | null): DungeonMoodId {
  // Keep the special biome uncommon, but include it in every NEW GAME path.
  if (moodChannel(seedHash, 0xa5a5a5a5) % 100 < BACKROOMS_SEED_CHANCE) {
    return "backrooms";
  }
  if (preferred && moodChannel(seedHash, 0xc3c3c3c3) % 100 < PROFILE_PREFERENCE_CHANCE) {
    return preferred;
  }
  let pick = pickRegularMood(seedHash);
  // Avoid collapsing variety when the random regular equals the profile favorite.
  if (preferred && pick === preferred) {
    pick = pickRegularMood(seedHash, 0x27d4eb2f);
    if (pick === preferred) {
      const idx = REGULAR_SEED_ORDER.indexOf(preferred);
      pick = REGULAR_SEED_ORDER[(idx + 1) % REGULAR_SEED_ORDER.length]!;
    }
  }
  return pick;
}

export function getDungeonMood(id: DungeonMoodId): DungeonMood {
  return MOODS[id];
}

export function listDungeonMoodIds(): readonly DungeonMoodId[] {
  return ALL_MOOD_IDS;
}

/** True when `raw` is a known mood id (case-insensitive). */
export function isDungeonMoodId(raw: string | null | undefined): raw is DungeonMoodId {
  return isBiomeId(raw);
}

/** Parse a mood id from free text (URL param, etc.). */
export function parseDungeonMoodId(raw: string | null | undefined): DungeonMoodId | null {
  return parseBiomeId(raw);
}

/**
 * Rec.709 luminance of a packed RGB hex (0..1).
 * Used by lighting/atmosphere to keep bright mist/ice from bleaching interiors.
 */
export function moodColorLuminance(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

/**
 * Pick mood from the editor profile or the seed hash.
 * Same seed + same profile always resolves the same look.
 *
 * Seeded NEW GAME runs keep the pre-Inferno pool, including Backrooms (~8%).
 * Generation profiles only bias the look; they no longer lock out whole biomes.
 */
export function resolveDungeonMood(
  dungeon: Pick<DungeonData, "seedHash">,
  profile?: string,
): DungeonMood {
  const profileKey = (profile ?? "").toLowerCase();
  const preferred = profileKey && PROFILE_MOOD[profileKey] ? PROFILE_MOOD[profileKey]! : null;
  return MOODS[pickSeededMood(dungeon.seedHash, preferred)];
}
