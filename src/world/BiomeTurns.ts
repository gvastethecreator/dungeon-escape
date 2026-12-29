import { stride, type TurnFrame, type TurnSet } from "./AncientTurns";
import { eyeLayout } from "./EnemyEyes";
import type { EnemyRosterKind } from "./EnemySpriteAtlas";
import type { DungeonMoodId } from "../systems/DungeonMood";
import ash from "./ash-eyes.json";
import backrooms from "./backrooms-eyes.json";
import frost from "./frost-eyes.json";
import fungal from "./fungal-eyes.json";
import grim from "./grim-eyes.json";
import iron from "./iron-eyes.json";
import molten from "./molten-eyes.json";
import obsidian from "./obsidian-eyes.json";
import sunken from "./sunken-eyes.json";
import verdant from "./verdant-eyes.json";

type PaintedMood = Exclude<DungeonMoodId, "ancient" | "inferno">;
const landmarks: Record<PaintedMood, number[][][]> = {
  ash,
  backrooms,
  frost,
  fungal,
  grim,
  iron,
  molten,
  obsidian,
  sunken,
  verdant,
};
const cell = 144;
const columns = 24;
// Match the painted shoulder height across the turn. Wide tails and crouched
// bodies occupy less of a cell. Keep one scale through the whole stride.
const pixelsPerUnit: Partial<Record<PaintedMood, Partial<Record<EnemyRosterKind, number>>>> = {
  ash: { carrion: 131, ratling: 112, imp: 120, "carrion-stalker": 113 },
  backrooms: { "bone-slime": 150, "carrion-stalker": 130 },
  fungal: { husk: 162, spider: 158 },
  grim: { goblin: 140, "carrion-stalker": 124 },
  iron: { carrion: 128, ratling: 134, imp: 139, "zombie-orc": 125, spider: 158 },
  molten: { goblin: 122, "carrion-stalker": 128 },
  obsidian: { goblin: 114, spider: 158 },
  sunken: { goblin: 110, spider: 146 },
  verdant: { carrion: 133, ratling: 108, husk: 126 },
};

// The first 640 columns retain the exact four drawn steps and strikes, including
// their original eye positions. Seven full-height projections follow each pose.
export function biomeTurns(mood: PaintedMood, kind: EnemyRosterKind, row: number): TurnSet {
  const marks = landmarks[mood][row]!;
  const resolution = pixelsPerUnit[mood]?.[kind] ?? cell;
  const eyes = eyeLayout(mood, kind);
  function strip(front: number[], poses: number[]): TurnFrame[] {
    return Array.from({ length: 8 * front.length }, (_, i) => {
      const frame = front[i >> 3]!;
      const view = i % 8;
      if (!view) {
        const pair = eyes[frame];
        return {
          view,
          x: (frame % 4) * 160,
          y: row * 320 + (frame >= 4 ? 160 : 0),
          w: 160,
          h: 160,
          resolution: 160,
          metric: frame,
          eyes: pair ? [...pair] : undefined,
        };
      }
      const pose = poses[i >> 3]!;
      const slot = (row * 8 + pose) * 7 + view - 1;
      const index = view <= 2 ? view - 1 : view - 4;
      const pair = view >= 3 && view <= 5 ? undefined : marks[pose * 4 + index];
      return {
        view,
        x: 640 + (slot % columns) * cell,
        y: Math.floor(slot / columns) * cell,
        w: cell,
        h: cell,
        resolution,
        metric: 0,
        eyes: pair?.length === 2 ? [...pair, ...pair] : pair?.length ? pair : undefined,
      };
    });
  }
  const rest = strip([0], [0]);
  return {
    stride: stride[kind],
    move: strip([0, 1, 1, 2, 3, 3], [0, 1, 2, 3, 4, 5]),
    attack: strip([4, 5, 5, 6, 6, 7], [0, 6, 6, 7, 7, 0]),
    hit: strip([0, 0, 0], [0, 6, 0]),
    idle: Array(12).fill(rest).flat(),
    death: rest,
  };
}
