import { MOBILITY_BOOST_STRIDE_RATE } from "../game/MobilityBoost";

// One pi per footfall. Use actual travel (including scripted walks through a gate).
// Even contacts plant the right foot. Keep phase continuous when speed changes.
export function advanceStride(
  phase: number,
  distance: number,
  dt: number,
  running = false,
  boosted = false,
  limp = 0,
): number {
  const length = (running ? 2.08 : 1.76) * (boosted ? MOBILITY_BOOST_STRIDE_RATE : 1);
  // Peak midway through support so the two feet take unequal time to plant.
  const support = Math.sin(phase) * limp;
  return phase + Math.PI * Math.min(distance / (length * (1 - support * 0.19)), dt * 4.8);
}

export function footPlanted(previous: number, phase: number): boolean {
  return Math.floor(phase / Math.PI) > Math.floor(previous / Math.PI);
}

export interface WalkPose {
  rightOffset: number;
  verticalOffset: number;
  roll: number;
}

/** Camera-local metres and radians. Scale by the camera movement preference,
 * zero for reduced motion. Does not alter pitch or yaw. Reuse out each frame. */
export function sampleWalk(out: WalkPose, phase: number, amplitude: number, limp = 0): void {
  // The knee yields just after contact, then extends over the planted foot.
  const load = 2 * phase - 0.58;
  const weight = Math.sin(phase + 0.29);
  const weakSide = limp * (1 + Math.cos(phase)) * 0.5;
  out.rightOffset = (0.064 * weight - 0.022 * weakSide) * amplitude;
  out.verticalOffset =
    (-0.045 * Math.cos(load) - 0.009 * Math.cos(2 * load) - 0.05 * weakSide) * amplitude;
  out.roll = (-0.013 * Math.sin(phase - 0.16) + 0.024 * weakSide) * amplitude;
}
