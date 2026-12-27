import { describe, expect, test } from "bun:test";

import {
  BIOME_AUDIO_KEYS,
  CREATURE_TONES,
  CREATURE_VOICES,
  audioAssetCount,
  audioAssetForBiomeAccent,
  audioAssetForBiomeAmbience,
  audioAssetForCue,
  audioAssetForMusic,
  audioAssetForPickup,
  PICKUP_AUDIO_ASSET_IDS,
  createAudioGroupLevels,
  creatureBank,
  SPOT_ANCHORS,
  getAudioAsset,
  listAudioAssets,
  type CollectedPickupKind,
} from "../src/audio/AudioAssetCatalog";
import { hasLocalSourceAssets } from "./local-source-assets";

const PICKUP_KINDS = [
  "key",
  "resolve",
  "time-freeze",
  "luminous-ward",
  "annihilation-pulse",
  "cull-brand",
  "shotgun",
  "phoenix-egg",
  "map",
  "mobility",
  "clarity",
  "hand-torch",
  "swarm-curse",
  "slow-curse",
  "frenzy-curse",
  "gloom-curse",
  "mirror-curse",
  "spin-curse",
] as const satisfies readonly CollectedPickupKind[];

describe("AudioAssetCatalog", () => {
  test("owns every asset definition and typed public resolution", () => {
    expect(audioAssetCount()).toBe(listAudioAssets().length);
    expect(audioAssetCount()).toBeGreaterThan(100);
    expect(audioAssetForCue("uiSelect")).toBe("ui-select");
    expect(audioAssetForPickup("time-freeze")).toBe("pickup-time-freeze-v2");
    expect(audioAssetForMusic("biome-backrooms-gate")).toBe("music-biome-backrooms-gate");
    expect(audioAssetForMusic("hall")).toBe("music-hall");
    expect(audioAssetForMusic("biome-select")).toBe("music-biome-select");
    expect(getAudioAsset("music-menu")).toMatchObject({
      file: "music-menu.ogg",
      group: "music",
    });
    expect(getAudioAsset("music-biome-backrooms-gate")).toMatchObject({
      file: "music-biome-backrooms-portal.ogg",
      group: "music",
    });
    expect(() => getAudioAsset("missing-audio-asset")).toThrow(
      "Unknown audio asset: missing-audio-asset",
    );
  });

  test("gives every biome a distinct loop and accent", () => {
    const loops = BIOME_AUDIO_KEYS.map((biome) => audioAssetForBiomeAmbience(biome));
    const accents = BIOME_AUDIO_KEYS.map((biome) => audioAssetForBiomeAccent(biome));
    expect(new Set(loops).size).toBe(BIOME_AUDIO_KEYS.length);
    expect(new Set(accents).size).toBe(BIOME_AUDIO_KEYS.length);
    for (const id of [...loops, ...accents]) expect(getAudioAsset(id).group).toBe("ambience");
    expect(audioAssetForBiomeAmbience("unknown")).toBe("ambience-biome-ancient");
  });

  test("gives every pickup kind its own sound", () => {
    const ids = PICKUP_KINDS.map((kind) => audioAssetForPickup(kind));
    expect(new Set(ids).size).toBe(PICKUP_KINDS.length);
    expect(PICKUP_AUDIO_ASSET_IDS).toEqual(ids);
    for (const id of ids) expect(getAudioAsset(id).group).toBe("sfx");
  });

  test.skipIf(!hasLocalSourceAssets("audio", "library-sfx-catalog.json"))(
    "links every personal-library source record to a runtime file",
    async () => {
      const manifest = (await Bun.file(
        new URL("../assets-source/audio/library-sfx-catalog.json", import.meta.url),
      ).json()) as {
        licenseStatus: string;
        assets: Array<{ id: string; output: string }>;
      };
      expect(manifest.licenseStatus).toBe("user-review-required");
      expect(manifest.assets).toHaveLength(41);
      expect(new Set(manifest.assets.map((asset) => asset.output)).size).toBe(41);
      for (const asset of manifest.assets) {
        expect(getAudioAsset(asset.id).file).toBe(asset.output);
        const runtime = Bun.file(
          new URL(`../public/assets/audio/dungeon/${asset.output}`, import.meta.url),
        );
        expect(await runtime.exists()).toBe(true);
        expect(runtime.size).toBeGreaterThan(800);
      }
    },
  );

  test("binds each species bank and each positional sound to its own biome", () => {
    for (const tone of ["base", ...CREATURE_TONES] as const) {
      const biome = tone === "base" ? "ancient" : tone;
      for (const voice of CREATURE_VOICES) {
        expect(getAudioAsset(creatureBank(voice, tone))).toMatchObject({
          group: "threat",
          biome,
          file: `${biome}-${voice}.opus`,
        });
      }
      expect(SPOT_ANCHORS).toHaveLength(9);
      for (const i of SPOT_ANCHORS.keys())
        expect(getAudioAsset(`${biome}-spot${i}`)).toMatchObject({ group: "ambience", biome });
    }
  });

  test("returns an independent group-level record", () => {
    const first = createAudioGroupLevels();
    const second = createAudioGroupLevels();
    first.ui = 1;
    expect(second.ui).toBe(0.28);
    expect(second.music).toBe(0.288);
  });
});
