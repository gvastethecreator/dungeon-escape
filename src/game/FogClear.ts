/** Temporary vision pickup: clears exploration/scene fog for a short window. */

import { activateTimedSeconds } from "./TimedSeconds";

export const FOG_CLEAR_DURATION_SECONDS = 20;

export function activateFogClear(
  currentSeconds = 0,
  durationSeconds = FOG_CLEAR_DURATION_SECONDS,
): number {
  return activateTimedSeconds(currentSeconds, durationSeconds);
}
