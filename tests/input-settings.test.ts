import { describe, expect, test } from "bun:test";

import {
  DEFAULT_INPUT_SETTINGS,
  INPUT_SETTINGS_KEY,
  readInputSettings,
  writeInputSettings,
} from "../src/input";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

describe("input settings", () => {
  test("round-trips validated player input settings", () => {
    const storage = memoryStorage();
    expect(readInputSettings(storage)).toEqual(DEFAULT_INPUT_SETTINGS);
    expect(
      writeInputSettings(
        {
          ...DEFAULT_INPUT_SETTINGS,
          bindings: { KeyR: "KeyT", Pad3: "Pad5" },
          toggleRun: true,
          profile: "trackpad",
          mouseSensitivity: 1.2,
          trackpadSensitivity: 1.35,
          keyboardSensitivity: 0.8,
          gamepadSensitivity: 1.1,
          invertY: true,
          stickDeadZone: 0.24,
          rumble: false,
        },
        storage,
      ),
    ).toBe(true);
    expect(readInputSettings(storage)).toEqual({
      ...DEFAULT_INPUT_SETTINGS,
      bindings: { KeyR: "KeyT", Pad3: "Pad5" },
      toggleRun: true,
      profile: "trackpad",
      mouseSensitivity: 1.2,
      trackpadSensitivity: 1.35,
      keyboardSensitivity: 0.8,
      gamepadSensitivity: 1.1,
      invertY: true,
      stickDeadZone: 0.24,
      rumble: false,
    });
  });

  test("repairs damaged values from storage", () => {
    const storage = memoryStorage();
    storage.setItem(
      INPUT_SETTINGS_KEY,
      JSON.stringify({
        profile: "couch",
        mouseSensitivity: 99,
        trackpadSensitivity: -4,
        keyboardSensitivity: "fast",
        gamepadSensitivity: Number.NaN,
        invertY: "yes",
        stickDeadZone: 8,
        rumble: "off",
      }),
    );
    expect(readInputSettings(storage)).toEqual({
      ...DEFAULT_INPUT_SETTINGS,
      mouseSensitivity: 1.5,
      trackpadSensitivity: 0.5,
      stickDeadZone: 0.5,
    });

    storage.setItem(INPUT_SETTINGS_KEY, "not json");
    expect(readInputSettings(storage)).toEqual(DEFAULT_INPUT_SETTINGS);
  });
});
