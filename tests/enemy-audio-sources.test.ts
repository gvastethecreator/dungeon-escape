import { describe, expect, test } from "bun:test";

import { CREATURE_TONES, CREATURE_VOICES, creatureBank } from "../src/audio/AudioAssetCatalog";
import {
  ACTIONS,
  CreatureTakeSelector,
  creatureToneForMood,
} from "../src/audio/CreatureTakeSelector";
import { INFERNO_ROSTER } from "../src/world/InfernoRoster";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import { ENEMY_AUDIO_SOURCES, enemyAudioEncodeKey } from "../scripts/enemy-audio-sources";

describe("enemy audio sources", () => {
  test("covers every roster take and biome skin with unique encodes", () => {
    const byName = new Map(ENEMY_AUDIO_SOURCES.map((asset) => [asset.name, asset]));
    expect(byName.size).toBe(ENEMY_AUDIO_SOURCES.length);

    const expected = new Set<string>(["enemy-growl", "enemy-attack"]);
    expect(new Set(byName.keys())).toEqual(expected);

    const encodeKeys = ENEMY_AUDIO_SOURCES.map(enemyAudioEncodeKey);
    expect(new Set(encodeKeys).size).toBe(encodeKeys.length);
    const banks = new Set<string>();
    for (const biome of listBiomeIds()) {
      const tone = creatureToneForMood(biome);
      for (const voice of CREATURE_VOICES) {
        const bank = creatureBank(voice, tone);
        if (biome === "inferno") {
          expect(bank).toBe(`${INFERNO_ROSTER[voice]}-${voice}`);
          expect(banks.has(bank)).toBe(true);
        }
        banks.add(bank);
        let end = 0;
        for (const action of ACTIONS) {
          for (const random of [0, 0.5, 0.99]) {
            const take = new CreatureTakeSelector().select(voice, action, tone, random);
            expect(take.bank).toBe(bank);
            expect(take.offset).toBeCloseTo(end, 5);
            expect(take.duration).toBeGreaterThan(0.04);
            end += take.duration;
          }
        }
      }
    }
    expect(banks.size).toBe((listBiomeIds().length - 1) * CREATURE_VOICES.length);
  });

  test("selects the creature skin or mixed roster for each biome", () => {
    for (const biome of listBiomeIds()) {
      expect(creatureToneForMood(biome)).toBe(biome === "ancient" ? "base" : biome);
    }
    expect(creatureToneForMood(null)).toBe("base");
    expect([...CREATURE_TONES]).toEqual(
      listBiomeIds().filter((id) => id !== "ancient" && id !== "inferno"),
    );
  });
});
