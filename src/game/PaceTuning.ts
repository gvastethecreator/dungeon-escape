/**
 * Movement and impact tuning outside the enemy rules. Distances are meters,
 * times are seconds, speeds are m/s.
 */
export const PACE = {
  moveSpeed: 5.1,
  sprintMultiplier: 1.46,
  keyFlight: 1,
  pickupHold: 1.22,
  pickupFinish: 0.3,
  gateOpen: 2.58,
  entranceGrace: 3,
  slide: { speed: 15.7, drag: 17, crouch: 0.86 },
  /** Dash and slide consume the same charge. */
  dash: { guard: 0.18, cooldown: 0.72, duration: 0.145, speed: 18 },
  /** A dash collision throws a body without hurting it. */
  push: { speed: 29, lift: 5.8, weightPerTier: 0.22 },
  /** Ballistic body motion and body-to-body transfer after a push. */
  body: {
    rebound: 0.46,
    gravity: 21,
    groundDrag: 7.5,
    airDrag: 1.2,
    stagger: 0.19,
    staggerPerSpeed: 0.016,
    hitDelay: 0.45,
    wallStagger: 0.3,
    minAir: 0.01,
    playerDistance: 0.96,
    step: 0.14,
    contactSpeed: 4.2,
    maxContacts: 12,
    transfers: 5,
    contactRadiusSq: 1.32,
    transferSpeed: 26,
    transferRatio: 0.92,
    transferLift: 5.5,
    spread: 3,
    residual: 0.68,
    cell: 2.5,
  },
} as const;

/** Camera feedback strengths that are not part of the run sandbox. */
export const FEEL = {
  trauma: {
    /** The player takes a hit. */
    hurt: 0.8,
  },
} as const;
