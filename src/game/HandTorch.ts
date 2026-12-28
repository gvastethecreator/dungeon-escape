import { ITEM_RULES } from "./ItemRules";
/** Per-map torch clock. Pure for save/resume and gameplay tests. */

import { isTimedSecondsActive, tickTimedSeconds } from "./TimedSeconds";

/** The opening protection ends independently of the longer light. */
export const HAND_TORCH_REPEL_SECONDS = 30;
/** Close flame: enemies reverse pursuit and cannot strike. */
export const HAND_TORCH_REPEL_RADIUS = 4.8;
/** Wider ring where enemies still approach, but much slower. */
export const HAND_TORCH_SLOW_RADIUS = 7.4;
/** Pursuit speed inside the slow ring (outside the flee radius). */
export const HAND_TORCH_SLOW_MULTIPLIER = 0.45;
/** Player lantern while unarmed — just enough to read adjacent masonry. */
export const HAND_TORCH_UNLIT_LANTERN_MUL = 0.28;
/** Player lantern + forward beam while the held torch is burning. */
export const HAND_TORCH_LIT_LANTERN_MUL = 1.38;
/** Held torch also thins fog so the corridor ahead reads. */
export const HAND_TORCH_LIT_FOG_MUL = 0.72;

export function tickHandTorch(remainingSeconds: number, deltaSeconds: number): number {
  return tickTimedSeconds(remainingSeconds, deltaSeconds, {
    maxSeconds: ITEM_RULES.fuelLimit,
  });
}

export function isHandTorchActive(remainingSeconds: number): boolean {
  return isTimedSecondsActive(remainingSeconds);
}

/** Preserve a usable core as beam and fill fade together. The final six
 * seconds burn down to the wick instead of cutting straight to black. */
export function handTorchBurnFactor(remaining: number, duration: number): number {
  if (!isHandTorchActive(remaining)) return 0;
  const quarter = duration / 4;
  if (remaining >= quarter) return 1;
  if (remaining <= 6) return (0.42 * remaining) / 6;
  return 0.42 + (0.58 * (remaining - 6)) / (quarter - 6);
}

export function handTorchLanternMultiplier(burn: number): number {
  return (
    HAND_TORCH_UNLIT_LANTERN_MUL +
    (HAND_TORCH_LIT_LANTERN_MUL - HAND_TORCH_UNLIT_LANTERN_MUL) * burn
  );
}

export function handTorchFogMultiplier(burn: number): number {
  return 1 + (HAND_TORCH_LIT_FOG_MUL - 1) * burn;
}
