import { shotgunLines, phoenixLines } from "./PlayerLines";
import { MUSIC_ASSET_IDS, type MusicTrack } from "./AudioMusicPolicy";

export type AudioCue =
  | "ui"
  | "uiClick"
  | "uiTick"
  | "uiHover"
  | "uiSelect"
  | "uiBack"
  | "uiToggle"
  | "uiDeny"
  | "mode"
  | "metal"
  | "spawn"
  | "step"
  | "dash"
  | "jump"
  | "wallJump"
  | "pursuer"
  | "land"
  | "pickup"
  | "damage"
  | "win"
  | "lose"
  | "enemyGrowl"
  | "enemyAttack"
  | "torch"
  | "gate";

export type AudioGroup = "sfx" | "ui" | "ambience" | "threat" | "music";

export const BIOME_AUDIO_KEYS = [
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
  "backrooms",
] as const;
export type BiomeAudioKey = (typeof BIOME_AUDIO_KEYS)[number];

export type CreatureVoice =
  | "carrion"
  | "goblin"
  | "ghost"
  | "ratling"
  | "husk"
  | "imp"
  | "zombie-orc"
  | "spider"
  | "bone-slime"
  | "white-eyed-shadow"
  | "carrion-stalker";

export const CREATURE_TONES = [
  "molten",
  "frost",
  "grim",
  "verdant",
  "ash",
  "iron",
  "obsidian",
  "sunken",
  "fungal",
  "backrooms",
] as const;
export type CreatureTone = "base" | (typeof CREATURE_TONES)[number];
export type CreatureRole = "voice" | "attack";
export type AudioAssetId = string;
export type CollectedPickupKind =
  | "key"
  | "resolve"
  | "time-freeze"
  | "luminous-ward"
  | "annihilation-pulse"
  | "cull-brand"
  | "shotgun"
  | "phoenix-egg"
  | "map"
  | "mobility"
  | "clarity"
  | "hand-torch"
  | "swarm-curse"
  | "slow-curse"
  | "frenzy-curse"
  | "gloom-curse"
  | "mirror-curse"
  | "spin-curse";

export interface AudioAssetDefinition {
  readonly file: string;
  readonly group: AudioGroup;
  readonly gain: number;
  readonly spatial?: {
    readonly refDistance: number;
    readonly maxDistance: number;
    readonly rolloff: number;
  };
}

export const CREATURE_VOICES = [
  "carrion",
  "goblin",
  "ghost",
  "ratling",
  "husk",
  "imp",
  "zombie-orc",
  "spider",
  "bone-slime",
  "white-eyed-shadow",
  "carrion-stalker",
] as const satisfies readonly CreatureVoice[];

const THREAT_PRESENCE_SPATIAL = {
  refDistance: 1.8,
  maxDistance: 19,
  rolloff: 1.45,
} as const;
export const THREAT_ATTACK_SPATIAL = {
  refDistance: 1.25,
  maxDistance: 16,
  rolloff: 1.25,
} as const;

export const CREATURE_GAIN: Readonly<Record<CreatureVoice, { voice: number; attack: number }>> = {
  carrion: { voice: 0.74, attack: 0.72 },
  goblin: { voice: 0.78, attack: 0.76 },
  ghost: { voice: 0.7, attack: 0.68 },
  ratling: { voice: 1, attack: 0.95 },
  husk: { voice: 0.68, attack: 0.7 },
  imp: { voice: 0.82, attack: 0.8 },
  "zombie-orc": { voice: 0.72, attack: 0.74 },
  spider: { voice: 0.92, attack: 0.9 },
  "bone-slime": { voice: 0.73, attack: 0.75 },
  "white-eyed-shadow": { voice: 0.7, attack: 0.72 },
  "carrion-stalker": { voice: 0.76, attack: 0.74 },
};

function threatAsset(file: string, gain: number, attack: boolean): AudioAssetDefinition {
  return {
    file,
    group: "threat",
    gain,
    spatial: attack ? { ...THREAT_ATTACK_SPATIAL } : { ...THREAT_PRESENCE_SPATIAL },
  };
}

function buildEnemyThreatAssets(): Record<AudioAssetId, AudioAssetDefinition> {
  const assets: Record<AudioAssetId, AudioAssetDefinition> = {};
  for (const kind of CREATURE_VOICES) {
    const gains = CREATURE_GAIN[kind];
    assets[`ancient-${kind}`] = threatAsset(`ancient-${kind}.opus`, gains.voice, false);
    for (let take = 0; take < 3; take++) {
      assets[`enemy-${kind}-v${take}`] = threatAsset(
        `enemy-${kind}-v${take}.opus`,
        gains.voice,
        false,
      );
      assets[`enemy-${kind}-attack-v${take}`] = threatAsset(
        `enemy-${kind}-attack-v${take}.opus`,
        gains.attack,
        true,
      );
    }
    for (const tone of CREATURE_TONES) {
      assets[`enemy-${kind}-${tone}`] = threatAsset(
        `enemy-${kind}-${tone}.opus`,
        gains.voice,
        false,
      );
      assets[`enemy-${kind}-attack-${tone}`] = threatAsset(
        `enemy-${kind}-attack-${tone}.opus`,
        gains.attack,
        true,
      );
    }
  }
  return assets;
}

const BIOME_AMBIENCE_GAIN: Readonly<Record<BiomeAudioKey, number>> = {
  ancient: 0.5,
  molten: 0.46,
  frost: 0.48,
  grim: 0.45,
  verdant: 0.42,
  ash: 0.47,
  iron: 0.4,
  obsidian: 0.43,
  sunken: 0.47,
  fungal: 0.43,
  backrooms: 0.38,
};

const BIOME_ACCENT_GAIN: Readonly<Record<BiomeAudioKey, number>> = {
  ancient: 0.42,
  molten: 0.46,
  frost: 0.4,
  grim: 0.38,
  verdant: 0.34,
  ash: 0.37,
  iron: 0.36,
  obsidian: 0.36,
  sunken: 0.4,
  fungal: 0.35,
  backrooms: 0.3,
};

function biomeAmbienceAssetId(biome: BiomeAudioKey): AudioAssetId {
  return `ambience-biome-${biome}`;
}

function biomeAccentAssetId(biome: BiomeAudioKey): AudioAssetId {
  return `ambience-biome-${biome}-accent`;
}

export function layeredBiome(mood: string | null) {
  return mood === "ancient" || mood === "sunken" || mood === "molten" ? mood : null;
}

export const SPOT_ANCHORS = [
  "fire",
  "fire",
  "iron",
  "gate",
  "stone",
  "stone",
  "above",
  "vent",
  "distant",
] as const;

function buildBiomeSoundscapeAssets(): Record<AudioAssetId, AudioAssetDefinition> {
  const assets: Record<AudioAssetId, AudioAssetDefinition> = {};
  for (const biome of BIOME_AUDIO_KEYS) {
    if (layeredBiome(biome)) {
      SPOT_ANCHORS.forEach((_, i) => {
        const id = `${biome}-spot${i}`;
        assets[id] = {
          file: id + ".opus",
          group: "ambience",
          gain: BIOME_ACCENT_GAIN[biome],
          spatial: { refDistance: 3, maxDistance: 24, rolloff: 0.85 },
        };
      });
    }
    assets[biomeAmbienceAssetId(biome)] = {
      file: `ambience-${biome}.opus`,
      group: "ambience",
      gain: BIOME_AMBIENCE_GAIN[biome],
    };
    assets[biomeAccentAssetId(biome)] = {
      file: `ambience-${biome}-accent.opus`,
      group: "ambience",
      gain: BIOME_ACCENT_GAIN[biome],
    };
  }
  return assets;
}

function pickupAsset(file: string, gain: number): AudioAssetDefinition {
  return {
    file,
    group: "sfx",
    gain,
    spatial: { refDistance: 1.55, maxDistance: 14, rolloff: 1.22 },
  };
}

function buildScores(): Record<AudioAssetId, AudioAssetDefinition> {
  const assets: Record<AudioAssetId, AudioAssetDefinition> = {};
  for (const biome of BIOME_AUDIO_KEYS) {
    const bed = "music-biome-" + biome;
    for (const [suffix, gain] of [
      ["", 0.54],
      ["-near", 0.57],
      ["-chase", 1.56],
      ["-gate", 0.9],
    ] as const) {
      assets[bed + suffix] = {
        file: bed + (suffix === "-gate" ? "-portal" : suffix) + ".ogg",
        group: "music",
        gain,
      };
    }
  }
  return assets;
}

const AUDIO_ASSETS: Readonly<Record<AudioAssetId, AudioAssetDefinition>> = {
  "ambience-cave": { file: "ambience-cave.opus", group: "ambience", gain: 0.7 },
  ...buildBiomeSoundscapeAssets(),
  ...Object.fromEntries(
    [...shotgunLines, ...phoenixLines].map((id) => [
      id,
      { file: id + ".opus", group: "sfx" as const, gain: 0.52 },
    ]),
  ),
  "torch-crackle": {
    file: "torch-crackle.opus",
    group: "ambience",
    gain: 0.69,
    spatial: { refDistance: 2.2, maxDistance: 17, rolloff: 1.5 },
  },
  dash: { file: "dash.opus", group: "sfx", gain: 0.57 },
  jump: { file: "jump.opus", group: "sfx", gain: 0.36 },
  "wall-jump": { file: "wall-jump.opus", group: "sfx", gain: 0.41 },
  pursuer: {
    file: "pursuer.opus",
    group: "threat",
    gain: 0.63,
    spatial: { refDistance: 7, maxDistance: 16, rolloff: 0.2 },
  },
  "water-edge": {
    file: "water-edge.opus",
    group: "ambience",
    gain: 0.39,
    spatial: { refDistance: 2, maxDistance: 9, rolloff: 1.1 },
  },
  "key-bone": pickupAsset("key-bone.opus", 0.49),
  "key-iron": pickupAsset("key-iron.opus", 0.49),
  "key-eye": pickupAsset("key-eye.opus", 0.49),
  "key-crown": pickupAsset("key-crown.opus", 0.49),
  "release-luminous-ward": pickupAsset("release-luminous-ward.opus", 0.49),
  "release-annihilation-pulse": pickupAsset("release-annihilation-pulse.opus", 0.49),
  "release-cull-brand": pickupAsset("release-cull-brand.opus", 0.49),
  "release-mobility": pickupAsset("release-mobility.opus", 0.49),
  "release-clarity": pickupAsset("release-clarity.opus", 0.49),
  "release-hand-torch": pickupAsset("release-hand-torch.opus", 0.49),
  "release-slow-curse": pickupAsset("release-slow-curse.opus", 0.49),
  "release-frenzy-curse": pickupAsset("release-frenzy-curse.opus", 0.49),
  "release-gloom-curse": pickupAsset("release-gloom-curse.opus", 0.49),
  "release-mirror-curse": pickupAsset("release-mirror-curse.opus", 0.49),
  "release-spin-curse": pickupAsset("release-spin-curse.opus", 0.49),
  "ice-tick": { file: "ice-tick.opus", group: "sfx", gain: 0.36 },
  "ice-break": { file: "ice-break.opus", group: "sfx", gain: 0.68 },
  land: { file: "land.opus", group: "sfx", gain: 0.42 },
  "step-ice-a": { file: "step-ice-a.opus", group: "sfx", gain: 0.11 },
  "step-ice-b": { file: "step-ice-b.opus", group: "sfx", gain: 0.1 },
  "step-sand-a": { file: "step-sand-a.opus", group: "sfx", gain: 0.11 },
  "step-sand-b": { file: "step-sand-b.opus", group: "sfx", gain: 0.1 },
  "step-metal-a": { file: "step-metal-a.opus", group: "sfx", gain: 0.11 },
  "step-metal-b": { file: "step-metal-b.opus", group: "sfx", gain: 0.1 },
  "step-moss-a": { file: "step-moss-a.opus", group: "sfx", gain: 0.11 },
  "step-moss-b": { file: "step-moss-b.opus", group: "sfx", gain: 0.1 },
  "step-carpet-a": { file: "step-carpet-a.opus", group: "sfx", gain: 0.11 },
  "step-carpet-b": { file: "step-carpet-b.opus", group: "sfx", gain: 0.1 },
  "pursuer-chain": { file: "pursuer-chain.opus", group: "threat", gain: 0.18 },
  "step-stone-a": { file: "step-stone-a.opus", group: "sfx", gain: 0.11 },
  "step-stone-b": { file: "step-stone-b.opus", group: "sfx", gain: 0.1 },
  "step-water-a": { file: "step-water-a.opus", group: "sfx", gain: 0.16 },
  "step-water-b": { file: "step-water-b.opus", group: "sfx", gain: 0.14 },
  "ui-metal": { file: "ui-metal.opus", group: "ui", gain: 0.38 },
  "ui-click": { file: "ui-click.opus", group: "ui", gain: 0.36 },
  "ui-tick": { file: "ui-tick.opus", group: "ui", gain: 0.28 },
  "ui-hover": { file: "ui-hover.opus", group: "ui", gain: 0.18 },
  "ui-select": { file: "ui-select.opus", group: "ui", gain: 0.4 },
  "ui-back": { file: "ui-back.opus", group: "ui", gain: 0.34 },
  "ui-toggle": { file: "ui-toggle.opus", group: "ui", gain: 0.34 },
  "ui-deny": { file: "ui-deny.opus", group: "ui", gain: 0.36 },
  "pickup-key": {
    file: "pickup-stone.opus",
    group: "sfx",
    gain: 0.77,
    spatial: { refDistance: 1.5, maxDistance: 13, rolloff: 1.25 },
  },
  "pickup-resolve": {
    file: "pickup-resolve.opus",
    group: "sfx",
    gain: 0.85,
    spatial: { refDistance: 1.5, maxDistance: 11, rolloff: 1.25 },
  },
  "pickup-time-freeze": {
    file: "pickup-time-freeze.opus",
    group: "sfx",
    gain: 0.83,
    spatial: { refDistance: 1.6, maxDistance: 14, rolloff: 1.2 },
  },
  "pickup-ward": {
    file: "pickup-ward.opus",
    group: "sfx",
    gain: 0.77,
    spatial: { refDistance: 1.6, maxDistance: 14, rolloff: 1.2 },
  },
  "pickup-key-v2": pickupAsset("pickup-stone-v2.opus", 0.76),
  "pickup-resolve-v2": pickupAsset("pickup-resolve-v2.opus", 0.82),
  "pickup-time-freeze-v2": pickupAsset("pickup-time-freeze-v2.opus", 0.8),
  "pickup-luminous-ward-v2": pickupAsset("pickup-luminous-ward-v2.opus", 0.75),
  "pickup-annihilation-pulse-v2": pickupAsset("pickup-annihilation-pulse-v2.opus", 0.8),
  "pickup-cull-brand-v2": pickupAsset("pickup-cull-brand-v2.opus", 0.77),
  "pickup-shotgun-v2": pickupAsset("pickup-shotgun-v2.opus", 0.82),
  "pickup-phoenix-egg-v2": pickupAsset("pickup-phoenix-egg-v2.opus", 0.8),
  "pickup-map-v2": pickupAsset("pickup-map-v2.opus", 0.66),
  "pickup-mobility-v2": pickupAsset("pickup-mobility-v2.opus", 0.72),
  "pickup-clarity-v2": pickupAsset("pickup-clarity-v2.opus", 0.7),
  "pickup-hand-torch-v2": pickupAsset("pickup-hand-torch-v2.opus", 0.62),
  "pickup-swarm-curse-v2": pickupAsset("pickup-swarm-curse-v2.opus", 0.7),
  "pickup-slow-curse-v2": pickupAsset("pickup-slow-curse-v2.opus", 0.72),
  "pickup-frenzy-curse-v2": pickupAsset("pickup-frenzy-curse-v2.opus", 0.75),
  "pickup-gloom-curse-v2": pickupAsset("pickup-gloom-curse-v2.opus", 0.69),
  "pickup-mirror-curse-v2": pickupAsset("pickup-mirror-curse-v2.opus", 0.68),
  "pickup-spin-curse-v2": pickupAsset("pickup-spin-curse-v2.opus", 0.7),
  "power-annihilation-pulse": pickupAsset("power-annihilation-pulse.opus", 0.9),
  "power-cull-brand-kill": pickupAsset("power-cull-brand-kill.opus", 0.84),
  "shotgun-fire": pickupAsset("shotgun-fire.opus", 1.03),
  "shotgun-pump": pickupAsset("shotgun-pump.opus", 0.82),
  "shotgun-dry": pickupAsset("shotgun-dry.opus", 0.61),
  "shotgun-last": pickupAsset("shotgun-last.opus", 0.82),
  "shotgun-shell": pickupAsset("shotgun-shell.opus", 0.47),
  "power-phoenix-revive": pickupAsset("power-phoenix-revive.opus", 0.88),
  "enemy-growl": {
    file: "enemy-growl.opus",
    group: "threat",
    gain: 0.68,
    spatial: { refDistance: 1.8, maxDistance: 19, rolloff: 1.45 },
  },
  "enemy-attack": {
    file: "enemy-attack.opus",
    group: "threat",
    gain: 0.67,
    spatial: { refDistance: 1.25, maxDistance: 16, rolloff: 1.25 },
  },
  ...buildEnemyThreatAssets(),
  "door-open": {
    file: "door-open.opus",
    group: "sfx",
    gain: 0.67,
    spatial: { refDistance: 2, maxDistance: 18, rolloff: 1.4 },
  },
  "door-close": {
    file: "door-close.opus",
    group: "sfx",
    gain: 0.72,
    spatial: { refDistance: 2, maxDistance: 18, rolloff: 1.4 },
  },
  "chest-open": {
    file: "chest-open.opus",
    group: "sfx",
    gain: 0.67,
    spatial: { refDistance: 1.8, maxDistance: 15, rolloff: 1.35 },
  },
  "chest-reward": {
    file: "chest-reward.opus",
    group: "sfx",
    gain: 0.73,
    spatial: { refDistance: 1.8, maxDistance: 14, rolloff: 1.3 },
  },
  ...Object.fromEntries(
    [
      "claw",
      "bite",
      "slime",
      "frost",
      "spikes",
      "fire",
      "toxin",
      "air",
      "breath",
      "heart",
      "flood",
    ].map((kind) => [
      "hurt-" + kind,
      { file: "hurt-" + kind + ".opus", group: "sfx" as const, gain: 0.81 },
    ]),
  ),
  damage: { file: "damage.opus", group: "sfx", gain: 0.74 },
  lose: { file: "lose.opus", group: "sfx", gain: 0.99 },
  win: { file: "win.opus", group: "sfx", gain: 0.98 },
  "gate-open": {
    file: "portal-open.opus",
    group: "sfx",
    gain: 1,
    spatial: { refDistance: 3.5, maxDistance: 28, rolloff: 1.2 },
  },
  "music-menu": { file: "music-menu.ogg", group: "music", gain: 0.55 },
  "music-pause": { file: "music-pause.ogg", group: "music", gain: 0.32 },
  "music-descent": { file: "music-descent.ogg", group: "music", gain: 0.5 },
  "music-hall": { file: "music-hall.ogg", group: "music", gain: 0.46 },
  "music-biome-select": { file: "music-biome-select.ogg", group: "music", gain: 0.5 },
  "music-win": { file: "music-win.ogg", group: "music", gain: 0.52 },
  "music-lose": { file: "music-lose.ogg", group: "music", gain: 0.48 },
  ...buildScores(),
};

const MUSIC_ASSETS: Readonly<Record<MusicTrack, AudioAssetId>> = MUSIC_ASSET_IDS;

function buildCreatureTakeTable(
  role: CreatureRole,
): Readonly<Record<CreatureVoice, readonly AudioAssetId[]>> {
  const table = {} as Record<CreatureVoice, readonly AudioAssetId[]>;
  for (const kind of CREATURE_VOICES) {
    const prefix = role === "voice" ? `enemy-${kind}` : `enemy-${kind}-attack`;
    table[kind] = [`${prefix}-v0`, `${prefix}-v1`, `${prefix}-v2`];
  }
  return table;
}

const CREATURE_VOICE_TAKES = buildCreatureTakeTable("voice");
const CREATURE_ATTACK_TAKES = buildCreatureTakeTable("attack");

function buildCreatureToneTable(
  role: CreatureRole,
): Readonly<Record<Exclude<CreatureTone, "base">, Readonly<Record<CreatureVoice, AudioAssetId>>>> {
  const table = {} as Record<Exclude<CreatureTone, "base">, Record<CreatureVoice, AudioAssetId>>;
  for (const tone of CREATURE_TONES) {
    const row = {} as Record<CreatureVoice, AudioAssetId>;
    for (const kind of CREATURE_VOICES) {
      row[kind] = role === "voice" ? `enemy-${kind}-${tone}` : `enemy-${kind}-attack-${tone}`;
    }
    table[tone] = row;
  }
  return table;
}

const CREATURE_VOICE_TONES = buildCreatureToneTable("voice");
const CREATURE_ATTACK_TONES = buildCreatureToneTable("attack");

const PICKUP_ASSETS: Readonly<Record<CollectedPickupKind, AudioAssetId>> = {
  key: "pickup-key-v2",
  resolve: "pickup-resolve-v2",
  "time-freeze": "pickup-time-freeze-v2",
  "luminous-ward": "pickup-luminous-ward-v2",
  "annihilation-pulse": "pickup-annihilation-pulse-v2",
  "cull-brand": "pickup-cull-brand-v2",
  shotgun: "pickup-shotgun-v2",
  "phoenix-egg": "pickup-phoenix-egg-v2",
  map: "pickup-map-v2",
  mobility: "pickup-mobility-v2",
  clarity: "pickup-clarity-v2",
  "hand-torch": "pickup-hand-torch-v2",
  "swarm-curse": "pickup-swarm-curse-v2",
  "slow-curse": "pickup-slow-curse-v2",
  "frenzy-curse": "pickup-frenzy-curse-v2",
  "gloom-curse": "pickup-gloom-curse-v2",
  "mirror-curse": "pickup-mirror-curse-v2",
  "spin-curse": "pickup-spin-curse-v2",
};

/** Canonical resident pickup cues, ordered for background prefetch. */
export const PICKUP_AUDIO_ASSET_IDS: readonly AudioAssetId[] = Object.freeze(
  Object.values(PICKUP_ASSETS),
);

const CUE_ASSETS: Readonly<Record<Exclude<AudioCue, "step" | "pickup">, AudioAssetId>> = {
  ui: "ui-click",
  uiClick: "ui-click",
  uiTick: "ui-tick",
  uiHover: "ui-hover",
  uiSelect: "ui-select",
  uiBack: "ui-back",
  uiToggle: "ui-toggle",
  uiDeny: "ui-deny",
  mode: "ui-toggle",
  metal: "ui-metal",
  spawn: "gate-open",
  dash: "dash",
  jump: "jump",
  wallJump: "wall-jump",
  pursuer: "pursuer",
  land: "land",
  damage: "damage",
  win: "win",
  lose: "lose",
  enemyGrowl: "enemy-growl",
  enemyAttack: "enemy-attack",
  torch: "torch-crackle",
  gate: "gate-open",
};

const GROUP_LEVELS: Readonly<Record<AudioGroup, number>> = {
  ambience: 0.52,
  sfx: 0.84,
  threat: 0.66,
  ui: 0.28,
  music: 0.288,
};

const AUDIO_ASSET_ENTRIES = Object.entries(AUDIO_ASSETS) as [AudioAssetId, AudioAssetDefinition][];

export function listAudioAssets(): readonly [AudioAssetId, AudioAssetDefinition][] {
  return AUDIO_ASSET_ENTRIES;
}

export function audioAssetCount(): number {
  return AUDIO_ASSET_ENTRIES.length;
}

export function getAudioAsset(id: AudioAssetId): AudioAssetDefinition {
  const asset = AUDIO_ASSETS[id];
  if (!asset) throw new Error(`Unknown audio asset: ${id}`);
  return asset;
}

export function audioAssetForCue(cue: Exclude<AudioCue, "step" | "pickup">): AudioAssetId {
  return CUE_ASSETS[cue];
}

export function audioAssetForPickup(kind: CollectedPickupKind): AudioAssetId {
  return PICKUP_ASSETS[kind];
}

function resolveBiomeAudioKey(moodId: string | null | undefined): BiomeAudioKey {
  const normalized = moodId?.trim().toLowerCase();
  return BIOME_AUDIO_KEYS.includes(normalized as BiomeAudioKey)
    ? (normalized as BiomeAudioKey)
    : "ancient";
}

export function audioAssetForBiomeAmbience(moodId: string | null | undefined): AudioAssetId {
  return biomeAmbienceAssetId(resolveBiomeAudioKey(moodId));
}

export function audioAssetForBiomeAccent(moodId: string | null | undefined): AudioAssetId {
  return biomeAccentAssetId(resolveBiomeAudioKey(moodId));
}

export function audioAssetForMusic(track: MusicTrack): AudioAssetId {
  return MUSIC_ASSETS[track];
}

export function createAudioGroupLevels(): Record<AudioGroup, number> {
  return { ...GROUP_LEVELS };
}

export function creatureBaseTakes(
  voice: CreatureVoice,
  role: CreatureRole,
): readonly AudioAssetId[] {
  return role === "voice" ? CREATURE_VOICE_TAKES[voice] : CREATURE_ATTACK_TAKES[voice];
}

export function creatureToneAsset(
  voice: CreatureVoice,
  role: CreatureRole,
  tone: Exclude<CreatureTone, "base">,
): AudioAssetId {
  return role === "voice" ? CREATURE_VOICE_TONES[tone][voice] : CREATURE_ATTACK_TONES[tone][voice];
}
