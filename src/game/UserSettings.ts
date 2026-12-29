import { BODYCAM_LENS_DEFAULT } from "../systems/BodycamOptics";

export const USER_SETTINGS_KEY = "dungeon-escape:user-settings-v1";

export interface UserSettings {
  readonly masterVolume: number;
  readonly voiceVolume: number;
  readonly ambienceVolume: number;
  readonly interfaceVolume: number;
  readonly muteAway: boolean;
  readonly brightness: number;
  readonly scale: number;
  readonly fov: number;
  readonly fps: number;
  readonly fullscreen: boolean;
  readonly cameraMotion: number;
  readonly shake: number;
  readonly reducedMotion: boolean;
  readonly largeText: boolean;
  readonly highContrast: boolean;
  readonly musicVolume: number;
  readonly playerLines: boolean;
  readonly effectsVolume: number;
  readonly keyCamera: boolean;
  readonly detailedLight: boolean;
  readonly textureSmoothing: boolean;
  readonly audioMuted: boolean;
  readonly crtEnabled: boolean | null;
  readonly bodycam: boolean;
  readonly bodycamLens: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = Object.freeze({
  masterVolume: 1,
  voiceVolume: 1,
  ambienceVolume: 1,
  interfaceVolume: 1,
  muteAway: true,
  brightness: 100,
  scale: 100,
  fov: 70,
  fps: 0,
  fullscreen: false,
  cameraMotion: 0.72,
  shake: 1,
  reducedMotion: false,
  largeText: false,
  highContrast: false,
  musicVolume: 1,
  playerLines: true,
  effectsVolume: 1,
  keyCamera: true,
  detailedLight: true,
  textureSmoothing: false,
  audioMuted: false,
  crtEnabled: null,
  bodycam: false,
  bodycamLens: BODYCAM_LENS_DEFAULT,
});

type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function volume(value: unknown, fallback: number): number {
  return bounded(value, 0, 1, fallback);
}

export function readUserSettings(storage?: SettingsStorage): UserSettings {
  try {
    const raw = (storage ?? localStorage).getItem(USER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      masterVolume: volume(value.masterVolume, 1),
      voiceVolume: value.playerLines === false ? 0 : volume(value.voiceVolume, 1),
      ambienceVolume: volume(value.ambienceVolume, 1),
      interfaceVolume: volume(value.interfaceVolume, 1),
      muteAway: value.muteAway !== false,
      brightness: bounded(value.brightness, 60, 150, 100),
      scale: bounded(value.scale, 50, 100, 100),
      fov: bounded(value.fov, 55, 95, 70),
      fps: [30, 60, 90, 120].includes(Number(value.fps)) ? Number(value.fps) : 0,
      fullscreen: value.fullscreen === true,
      cameraMotion: volume(value.cameraMotion, 0.72),
      shake: volume(value.shake, 1),
      reducedMotion: value.reducedMotion === true,
      largeText: value.largeText === true,
      highContrast: value.highContrast === true,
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
      bodycam: value.bodycam === true,
      bodycamLens: bounded(value.bodycamLens, 0, 1, BODYCAM_LENS_DEFAULT),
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
