/**
 * Movement and impact tuning outside the enemy rules. Distances are meters,
 * times are seconds, speeds are m/s.
 */
export const PACE = {
  /** SHIFT is a short burst with a fast recharge, not a held sprint drain. */
  dash: { guard: 0.18, cooldown: 0.72, duration: 0.145, speed: 18, punchWindow: 0.26 },
} as const;

/** Camera feedback strengths that are not part of the run sandbox. */
export const FEEL = {
  trauma: {
    /** The player takes a hit. */
    hurt: 0.8,
  },
} as const;
