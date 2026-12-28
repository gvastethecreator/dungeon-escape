import { stride, type TurnFrame, type TurnSet } from "./AncientTurns";
import { eyeLayout } from "./EnemyEyes";
import type { EnemyRosterKind } from "./EnemySpriteAtlas";
import type { DungeonMoodId } from "../systems/DungeonMood";
import molten from "./molten-eyes.json";

const landmarks: Partial<Record<DungeonMoodId, number[][][]>> = { molten };
const cell = 144;
const columns = 24;

// The first 640 columns retain the exact four drawn steps and strikes, including
// their original eye positions. Seven full-height projections follow each pose.
export function biomeTurns(
  mood: DungeonMoodId,
  kind: EnemyRosterKind,
  row: number,
): TurnSet | undefined {
  const marks = landmarks[mood]?.[row];
  if (!marks) return;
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
      const pair = view >= 3 && view <= 5 ? undefined : marks![pose * 4 + index];
      return {
        view,
        x: 640 + (slot % columns) * cell,
        y: Math.floor(slot / columns) * cell,
        w: cell,
        h: cell,
        resolution: cell,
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
