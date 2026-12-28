import { isTimedSecondsActive, tickTimedSeconds } from "./TimedSeconds";

export const TORCH_SECONDS = 30;
export const WICK_SECONDS = 5;

/** Player lantern while unarmed — just enough to read adjacent masonry. */
export const HAND_TORCH_UNLIT_LANTERN_MUL = 0.28;
/** Player lantern + forward beam while the held torch is burning. */
export const HAND_TORCH_LIT_LANTERN_MUL = 1.38;
/** Held torch also thins fog so the corridor ahead reads. */
export const HAND_TORCH_LIT_FOG_MUL = 0.72;

export function tickHandTorch(remainingSeconds: number, deltaSeconds: number): number {
  const left = tickTimedSeconds(remainingSeconds, deltaSeconds);
  return left < 1e-9 ? 0 : left;
}

export function isHandTorchActive(remainingSeconds: number): boolean {
  return isTimedSecondsActive(remainingSeconds);
}

/** The wick sputters twice before the last coal fades. */
export function handTorchBurnFactor(remaining: number, reduced = false): number {
  if (!isHandTorchActive(remaining)) return 0;
  if (remaining >= WICK_SECONDS) return 1;
  const t = remaining / WICK_SECONDS;

  const flicker = reduced
    ? 0
    : 0.39 * Math.max(0, 1 - Math.abs(remaining - 3.5) / 0.36) +
      0.66 * Math.max(0, 1 - Math.abs(remaining - 1.45) / 0.36);
  return Math.pow(t, 0.73) * (1 - flicker);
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
