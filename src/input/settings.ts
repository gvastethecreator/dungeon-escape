import { INPUT_PROFILES, type InputProfile } from "./actions";

import { validBindings, type Bindings } from "./Remap";
export const INPUT_SETTINGS_KEY = "dungeon-escape:input-settings-v1";

export interface InputSettings {
  readonly bindings: Bindings;
  readonly toggleRun: boolean;
  readonly toggleCrouch: boolean;
  readonly profile: InputProfile;
  readonly mouseSensitivity: number;
  readonly trackpadSensitivity: number;
  readonly keyboardSensitivity: number;
  readonly gamepadSensitivity: number;
  readonly invertY: boolean;
  readonly stickDeadZone: number;
  readonly rumble: boolean;
}

export const DEFAULT_INPUT_SETTINGS: InputSettings = Object.freeze({
  bindings: {},
  toggleRun: false,
  toggleCrouch: false,
  profile: "keyboard-mouse",
  mouseSensitivity: 1,
  trackpadSensitivity: 1,
  keyboardSensitivity: 1,
  gamepadSensitivity: 1,
  invertY: false,
  stickDeadZone: 0.18,
  rumble: true,
});

type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function profileValue(value: unknown): InputProfile {
  return INPUT_PROFILES.includes(value as InputProfile)
    ? (value as InputProfile)
    : DEFAULT_INPUT_SETTINGS.profile;
}

export function sanitizeInputSettings(value: unknown): InputSettings {
  const source =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    bindings: validBindings(source.bindings),
    toggleRun: source.toggleRun === true,
    toggleCrouch: source.toggleCrouch === true,
    profile: profileValue(source.profile),
    mouseSensitivity: finiteNumber(
      source.mouseSensitivity,
      DEFAULT_INPUT_SETTINGS.mouseSensitivity,
      0.5,
      1.5,
    ),
    trackpadSensitivity: finiteNumber(
      source.trackpadSensitivity,
      DEFAULT_INPUT_SETTINGS.trackpadSensitivity,
      0.5,
      1.5,
    ),
    keyboardSensitivity: finiteNumber(
      source.keyboardSensitivity,
      DEFAULT_INPUT_SETTINGS.keyboardSensitivity,
      0.5,
      1.5,
    ),
    gamepadSensitivity: finiteNumber(
      source.gamepadSensitivity,
      DEFAULT_INPUT_SETTINGS.gamepadSensitivity,
      0.5,
      1.5,
    ),
    invertY: booleanValue(source.invertY, DEFAULT_INPUT_SETTINGS.invertY),
    stickDeadZone: finiteNumber(source.stickDeadZone, DEFAULT_INPUT_SETTINGS.stickDeadZone, 0, 0.5),
    rumble: booleanValue(source.rumble, DEFAULT_INPUT_SETTINGS.rumble),
  };
}

export function readInputSettings(storage?: SettingsStorage): InputSettings {
  try {
    const raw = (storage ?? localStorage).getItem(INPUT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_INPUT_SETTINGS };
    return sanitizeInputSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_INPUT_SETTINGS };
  }
}

export function writeInputSettings(settings: InputSettings, storage?: SettingsStorage): boolean {
  try {
    (storage ?? localStorage).setItem(
      INPUT_SETTINGS_KEY,
      JSON.stringify(sanitizeInputSettings(settings)),
    );
    return true;
  } catch {
    return false;
  }
}
