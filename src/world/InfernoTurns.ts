import { ancientTurns, type TurnSet } from "./AncientTurns";

// The ten painted rows end at y=3456. The final creature uses Ancient's
// trimmed poses instead. Pack the unique views in descending height order,
// keeping the original metric and eye anchors for every reused frame.
export function infernoStalker(): TurnSet {
  const turns = ancientTurns("carrion-stalker");
  const frames = [...turns.move, ...turns.attack, ...turns.hit, ...turns.death, ...turns.idle];
  frames.sort((a, b) => b.h - a.h || a.metric - b.metric);
  let x = 0;
  let y = 3456;
  let height = 0;
  let previous = -1;
  for (const frame of frames) {
    if (frame.metric !== previous) {
      if (x + frame.w > 4096) {
        y += height;
        x = height = 0;
      }
      height = Math.max(height, frame.h);
      x += frame.w;
      previous = frame.metric;
    }
    frame.x = x - frame.w;
    frame.y = y;
  }
  return turns;
}
