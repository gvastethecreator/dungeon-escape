export const THREAT_NEAR_DISTANCE = 2.2;
export const THREAT_FAR_SPAN = 12.8;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Map nearest enemy distance to 0..1 threat intensity (squared falloff). */
export function threatIntensityFromDistance(distance: number | null): number {
  if (distance === null || !Number.isFinite(distance)) return 0;
  const linear = 1 - clamp01((distance - THREAT_NEAR_DISTANCE) / THREAT_FAR_SPAN);
  return linear * linear;
}
