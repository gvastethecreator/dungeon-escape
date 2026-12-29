import { describe, expect, test } from "bun:test";

import { listDungeonMoodIds } from "../src/systems/DungeonMood";
import {
  ENEMY_ANIMATIONS,
  ENEMY_ATLAS_SRC,
  ENEMY_ROSTER,
  enemyAnimationFrameIndex,
  enemyAnimationSetsForMood,
  enemyAnimationsForMood,
  enemyAtlasSrcForMood,
  enemyAtlasUsesAttackRows,
  listEnemyAtlasSources,
  type EnemyAtlasFrame,
} from "../src/world/EnemySpriteAtlas";
import { hasLocalSourceAssets } from "./local-source-assets";
import { INFERNO_ROSTER } from "../src/world/InfernoRoster";

interface AtlasManifest {
  animation: {
    rows: Record<string, { fps: number; frames: number; loop: boolean }>;
  };
  frame_layout: {
    sheetWidth: number;
    sheetHeight: number;
    cellWidth: number;
    cellHeight: number;
    rows: Record<string, EnemyAtlasFrame[]>;
  };
}

describe("enemy atlas runtime contract", () => {
  test.skipIf(!hasLocalSourceAssets("enemies", "v8", "manifest.json"))(
    "runtime frame data matches the shipped manifest",
    async () => {
      const manifestFile = Bun.file(
        new URL("../assets-source/enemies/v8/manifest.json", import.meta.url),
      );
      const manifest = JSON.parse(await manifestFile.text()) as AtlasManifest;

      expect(manifest.frame_layout).toMatchObject({
        sheetWidth: 640,
        sheetHeight: 1760,
        cellWidth: 160,
        cellHeight: 160,
      });
      expect(Object.keys(manifest.frame_layout.rows)).toEqual([...ENEMY_ROSTER]);

      for (const kind of ENEMY_ROSTER) {
        const animation = ENEMY_ANIMATIONS[kind];
        const manifestAnimation = manifest.animation.rows[kind];
        expect(animation.src).toBe(ENEMY_ATLAS_SRC);
        expect(animation.frames).toEqual(manifest.frame_layout.rows[kind]);
        expect(manifestAnimation).toMatchObject({ fps: 8, frames: 4, loop: true });
      }
    },
  );

  test("four-frame walk loop advances at eight frames per second", () => {
    expect(enemyAnimationFrameIndex("goblin", 0)).toBe(0);
    expect(enemyAnimationFrameIndex("goblin", 0.124)).toBe(0);
    expect(enemyAnimationFrameIndex("goblin", 0.125)).toBe(1);
    expect(enemyAnimationFrameIndex("goblin", 0.25)).toBe(2);
    expect(enemyAnimationFrameIndex("goblin", 0.375)).toBe(3);
    expect(enemyAnimationFrameIndex("goblin", 0.5)).toBe(0);
  });

  test("each biome ships a dedicated enemy atlas plus the base sheet", async () => {
    const sources = listEnemyAtlasSources();
    expect(sources).toHaveLength(1 + listDungeonMoodIds().length);
    expect(sources[0]).toBe(ENEMY_ATLAS_SRC);

    for (const moodId of listDungeonMoodIds()) {
      const src = enemyAtlasSrcForMood(moodId);
      expect(src).toBe(`/assets/sprites/enemies-v8/biomes/${moodId}-enemies.webp`);
      const animations = enemyAnimationsForMood(moodId);
      for (const kind of ENEMY_ROSTER) {
        expect(animations[kind].src).toBe(src);
        const origin = moodId === "inferno" ? INFERNO_ROSTER[kind] : moodId;
        expect(animations[kind].frames).toHaveLength(origin === "ancient" ? 6 : 4);
        expect(animations[kind].size).toEqual([4096, 4096]);
      }
      const file = Bun.file(new URL(`../public${src}`, import.meta.url));
      expect(await file.exists()).toBe(true);
      expect(file.size).toBeGreaterThan(500_000);
    }
  });

  test("every biome exposes the authored movement and attack frames per enemy", () => {
    for (const moodId of listDungeonMoodIds()) {
      expect(enemyAtlasUsesAttackRows(moodId)).toBe(true);
      const sets = enemyAnimationSetsForMood(moodId);
      for (const [index, kind] of ENEMY_ROSTER.entries()) {
        const { movement, attack } = sets[kind];
        const origin = moodId === "inferno" ? INFERNO_ROSTER[kind] : moodId;
        expect(movement.size).toEqual([4096, 4096]);
        expect(attack?.loop).toBe(false);
        expect(attack?.fps).toBe(16);
        const turns = movement.turns!;
        expect(turns.attack).toHaveLength(48);
        expect(turns.idle).toHaveLength(96);
        expect(turns.death).toHaveLength(8);
        expect(turns.hit).toHaveLength(24);
        expect(turns.move).toHaveLength(48);
        for (const cell of [
          ...turns.attack,
          ...turns.move,
          ...turns.idle,
          ...turns.hit,
          ...turns.death,
        ]) {
          expect(cell.x + cell.w).toBeLessThanOrEqual(4096);
          expect(cell.y + cell.h).toBeLessThanOrEqual(4096);
          if (origin === "ancient" && cell.view === 0 && (!turns.death.includes(cell) || index < 2))
            expect(cell.eyes).toHaveLength(kind === "spider" ? 8 : 4);
          if (cell.eyes) for (const pos of cell.eyes) expect(pos >= 0 && pos < 160).toBe(true);
          if (cell.view >= 3 && cell.view <= 5) expect(cell.eyes).toBeUndefined();
        }
        if (origin === "ancient") {
          expect(attack?.frames).toHaveLength(6);
          expect(movement.fps).toBe(12);
          for (const [strip, frames] of [
            [turns.move, movement.frames],
            [turns.attack, attack!.frames],
          ] as const) {
            expect(frames).toEqual(
              strip.filter((f) => f.view === 0).map(({ x, y, w, h }) => ({ x, y, w, h })),
            );
          }
          continue;
        }
        for (const strip of [turns.move, turns.attack]) {
          for (let view = 0; view < 8; view++) {
            const frames = strip.filter((cell) => cell.view === view);
            expect(frames).toHaveLength(6);
            expect(new Set(frames.map(({ x, y }) => x + y * 4096)).size).toBeGreaterThan(1);
          }
        }
        expect(sets[kind].movement.frames[0]?.y).toBe(index * 320);
        expect(sets[kind].attack?.frames).toHaveLength(4);
        expect(sets[kind].attack?.frames[0]?.y).toBe(index * 320 + 160);
      }
    }
  });
});
