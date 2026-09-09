/** Timed control curse: invert look and movement axes. */

import { activateTimedSeconds } from "./TimedSeconds";

export const MIRROR_CURSE_DURATION_SECONDS = 12;

export function activateMirrorCurse(
  currentSeconds = 0,
  durationSeconds = MIRROR_CURSE_DURATION_SECONDS,
): number {
  return activateTimedSeconds(currentSeconds, durationSeconds);
}
