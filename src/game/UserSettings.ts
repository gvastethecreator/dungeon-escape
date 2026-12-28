export const USER_SETTINGS_KEY = "dungeon-escape:user-settings-v1";

export interface UserSettings {
  readonly musicVolume: number;
  readonly playerLines: boolean;
  readonly effectsVolume: number;
  readonly keyCamera: boolean;
  readonly detailedLight: boolean;
  readonly textureSmoothing: boolean;
  readonly audioMuted: boolean;
  readonly crtEnabled: boolean | null;
}

export const DEFAULT_USER_SETTINGS: UserSettings = Object.freeze({
  musicVolume: 1,
  playerLines: true,
  effectsVolume: 1,
  keyCamera: true,
  detailedLight: true,
  textureSmoothing: false,
  audioMuted: false,
  crtEnabled: null,
});

type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

function volume(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback;
}

export function readUserSettings(storage?: SettingsStorage): UserSettings {
  try {
    const raw = (storage ?? localStorage).getItem(USER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      musicVolume: volume(value.musicVolume, DEFAULT_USER_SETTINGS.musicVolume),
      playerLines: value.playerLines !== false,
      effectsVolume: volume(value.effectsVolume, DEFAULT_USER_SETTINGS.effectsVolume),
      keyCamera: value.keyCamera !== false,
      detailedLight: value.detailedLight !== false,
      textureSmoothing:
        typeof value.textureSmoothing === "boolean"
          ? value.textureSmoothing
          : DEFAULT_USER_SETTINGS.textureSmoothing,
      audioMuted: typeof value.audioMuted === "boolean" ? value.audioMuted : false,
      crtEnabled: typeof value.crtEnabled === "boolean" ? value.crtEnabled : null,
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function writeUserSettings(settings: UserSettings, storage?: SettingsStorage): boolean {
  try {
    (storage ?? localStorage).setItem(USER_SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
