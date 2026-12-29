import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  DEFAULT_USER_SETTINGS,
  USER_SETTINGS_KEY,
  readUserSettings,
  writeUserSettings,
} from "../src/game/UserSettings";
import { applyTextureSmoothing } from "../src/systems/TextureSmoothing";
import { readMusicMuted, writeMusicMuted } from "../src/game/MusicMutePreference";
import {
  DEFAULT_DISPLAY_POST_FX_TUNING,
  readDisplayPostFxTuning,
  writeDisplayPostFxTuning,
} from "../src/systems/DisplayPostFxTuning";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

describe("persistent user settings", () => {
  test("keeps startup preferences usable when access to localStorage is denied", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });
    try {
      expect(readUserSettings()).toEqual(DEFAULT_USER_SETTINGS);
      expect(writeUserSettings(DEFAULT_USER_SETTINGS)).toBe(false);
      expect(readMusicMuted()).toBe(false);
      expect(writeMusicMuted(true)).toBe(false);
      expect(readDisplayPostFxTuning()).toEqual(DEFAULT_DISPLAY_POST_FX_TUNING);
      expect(writeDisplayPostFxTuning(DEFAULT_DISPLAY_POST_FX_TUNING)).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("defaults texture smoothing to off and round-trips bounded volumes", () => {
    const storage = memoryStorage();
    expect(readUserSettings(storage)).toEqual(DEFAULT_USER_SETTINGS);
    expect(
      writeUserSettings(
        {
          ...DEFAULT_USER_SETTINGS,
          musicVolume: 0.35,
          playerLines: false,
          voiceVolume: 0,
          effectsVolume: 0.8,
          keyCamera: false,
          detailedLight: false,
          textureSmoothing: true,
          audioMuted: true,
          crtEnabled: false,
          bodycam: true,
          bodycamLens: 0.75,
        },
        storage,
      ),
    ).toBe(true);
    expect(readUserSettings(storage)).toEqual({
      ...DEFAULT_USER_SETTINGS,
      musicVolume: 0.35,
      playerLines: false,
      voiceVolume: 0,
      effectsVolume: 0.8,
      keyCamera: false,
      detailedLight: false,
      textureSmoothing: true,
      audioMuted: true,
      crtEnabled: false,
      bodycam: true,
      bodycamLens: 0.75,
    });
    storage.setItem(
      USER_SETTINGS_KEY,
      JSON.stringify({
        musicVolume: 4,
        effectsVolume: -2,
        textureSmoothing: "yes",
        bodycam: "yes",
        bodycamLens: 5,
      }),
    );
    expect(readUserSettings(storage)).toEqual({
      ...DEFAULT_USER_SETTINGS,
      musicVolume: 1,
      playerLines: true,
      effectsVolume: 0,
      keyCamera: true,
      detailedLight: true,
      textureSmoothing: false,
      audioMuted: false,
      crtEnabled: null,
      bodycam: false,
      bodycamLens: 1,
    });
  });

  test("switches live material textures between nearest and linear sampling", () => {
    const scene = new THREE.Scene();
    const texture = new THREE.Texture();
    const shaderTexture = new THREE.Texture();
    // Synthetic image so the smoother can touch fully-ready textures only.
    texture.image = { width: 4, height: 4 };
    shaderTexture.image = { width: 4, height: 4 };
    texture.generateMipmaps = true;
    scene.add(
      new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: texture })),
    );
    scene.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(),
        new THREE.ShaderMaterial({ uniforms: { atlas: { value: shaderTexture } } }),
      ),
    );
    expect(applyTextureSmoothing(scene, false)).toBe(2);
    expect(texture.magFilter).toBe(THREE.NearestFilter);
    // Non-mip nearest avoids black uploads on atlases still decoding.
    expect(texture.minFilter).toBe(THREE.NearestFilter);
    expect(shaderTexture.magFilter).toBe(THREE.NearestFilter);
    expect(applyTextureSmoothing(scene, true)).toBe(2);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    // Re-applying the same policy must not bump texture versions (no GPU re-upload).
    const versionBefore = texture.version;
    const shaderVersionBefore = shaderTexture.version;
    expect(applyTextureSmoothing(scene, true)).toBe(2);
    expect(texture.version).toBe(versionBefore);
    expect(shaderTexture.version).toBe(shaderVersionBefore);
  });
});
