/** Timed control curse: reflect the world horizontally after the glass touches the camera. */

import { activateTimedSeconds } from "./TimedSeconds";

export const MIRROR_CURSE_DURATION_SECONDS = 12;

export function mirrorViewActive(remaining: number, reduced: boolean): boolean {
  return remaining > 0 && remaining <= MIRROR_CURSE_DURATION_SECONDS - (reduced ? 0.1 : 0.28);
}

export function activateMirrorCurse(
  currentSeconds = 0,
  durationSeconds = MIRROR_CURSE_DURATION_SECONDS,
): number {
  return activateTimedSeconds(currentSeconds, durationSeconds);
}
