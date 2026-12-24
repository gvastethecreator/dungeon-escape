/**
 * Every value that sets the pace and the feel of a run. Change the numbers here;
 * the directors, the enemy simulation and the feedback code only read them.
 * Distances are meters, times are seconds, speeds are m/s.
 */
export const PACE = {
  /**
   * Danger of the run, 0 at the start and 1 at the escape. It sets the size, the
   * wave count and the danger tier of every pack.
   */
  rise: {
    perStone: 0.2,
    perArena: 0.1,
    /** Enemies that wait in a room get heavier with each door from the entrance. */
    perDoor: 0.07,
    /** Chargers join ambushes and second waves from this danger on. */
    chargerFrom: 0.4,
  },
  /**
   * An early arena teaches one new problem at a time: the first entry whose danger
   * limit is above the danger of the run. Each inner list is one wave, and the tier
   * limits how heavy the enemies are. Later arenas get their size from `arena`.
   */
  lessons: [
    {
      below: 0.1,
      tier: 0,
      waves: [
        ["melee", "melee"],
        ["melee", "ranged"],
      ],
    },
    {
      below: 0.35,
      tier: 1,
      waves: [
        ["melee", "melee", "ranged"],
        ["charger", "melee", "melee"],
      ],
    },
  ],
  /** This many enemies beaten with bare hands drop the first weapon. */
  firstWeaponKills: 1,
  /** Enemies already waiting in a room when the player opens its door: [calm, intense]. */
  openingPack: {
    /** Enemies added at the highest difficulty and removed at the lowest. */
    difficultySwing: 1,
    /** Most enemies in rooms one and two doors after the entrance or the stairs. */
    nearEntrance: [1, 2],
    skirmish: [2, 5],
    treasure: [1, 2],
    stone: [2, 5],
  },
  /** Set piece: starts when the player steps into an `arena` room. */
  arena: {
    /** Waves for a calm and for an intense arena. */
    waves: [2, 3],
    /** Enemies in the first wave, before difficulty: [calm, intense]. */
    firstWave: [3, 5],
    /** Extra enemies at difficulty 1. */
    difficultyBonus: 2,
    /** Extra enemies in each later wave. */
    growth: 1,
    maxWave: 9,
    /** The next wave comes when this share of the current one is still alive. */
    nextWaveAliveShare: 0.25,
    /** Shortest and longest time between waves. */
    minWaveSeconds: 2.5,
    maxWaveSeconds: 20,
    /** A late wave still waits while more enemies than this are alive. */
    maxAliveForWave: 3,
    /** Leaving the room for this long cancels the fight without a reward. */
    abandonSeconds: 12,
    /** Health for clearing the room. It also pays a weapon, like a chest. */
    rewardHealth: 30,
  },
  /** Binding a stone springs one wave in the room and restocks rooms behind the player. */
  ambush: {
    base: 3,
    perStone: 1,
    /** Enemies that return to each cleared room on the way back. */
    restockPack: 2,
    /** Closest rooms restocked per stone. */
    restockRooms: 3,
  },
  /** Quiet after a cleared set piece: no hunters and no refill. */
  restSeconds: 8,
  /** Quiet walking ends when hunters find the player. */
  lull: {
    seconds: 10,
    /** Pack size at the start and at the end of the run. */
    pack: [1, 3],
    /** Quiet time passes at this rate inside a `safe` room. */
    safeRoomRate: 0.3,
    /** No new pack while this many hunters are still alive. */
    maxHunters: 3,
  },
  /** Map-wide refill clock: enemies per room for the lowest and the highest difficulty. */
  refill: { seconds: 25, perRoom: [0.25, 0.5] },
  /** From the fourth stone to the portal. */
  escape: {
    /** Seconds between hunter packs when the clock starts and when it ends. */
    packSeconds: [5, 3],
    /** Pack size at the start and at the end. */
    pack: [2, 3],
    maxHunters: 7,
    /** Packs that block the way stay light, so a player can cut through a corridor. */
    aheadTier: 2,
    /** Guards in front of the open portal. */
    portalGuards: 4,
  },
  /** Where hunters appear: out of sight and inside this ring around the player. */
  hunterRing: [7, 17],
  /** Speed multiplier for an enemy that has seen the player. */
  pursuitSpeed: 1.35,
  /** The same for enemies that a hunter pack sends. */
  hunterSpeed: 1.9,
  melee: {
    /** Seconds to see a swing and step back, and to recover after it. */
    windup: 0.38,
    recovery: 0.2,
    /** Enemies that may swing at the same time. The others close in and wait. */
    swingers: 1,
  },
  /** Ranged attack: a slow bolt after a glowing windup. A melee strike sends it back. */
  bolt: {
    minRange: 2.4,
    maxRange: 14,
    windup: 0.75,
    cooldown: 2.6,
    speed: 8.5,
    /** Share of the shooter's melee damage. */
    damageScale: 1,
    radius: 0.36,
    lifetime: 3,
    /** Extra reach of a melee strike against a bolt. */
    deflectReach: 0.9,
    /** The strike still turns bolts around for this long after its contact frame. */
    deflectSeconds: 0.1,
    deflectSpeed: 20,
    deflectDamage: 4,
  },
  /** Heavy charge: a locked line after a long windup. A missed charge stuns the enemy. */
  charge: {
    minRange: 3,
    maxRange: 9,
    windup: 0.85,
    cooldown: 4.2,
    speed: 9.5,
    seconds: 0.85,
    hitRadius: 1.05,
    stunSeconds: 1.4,
  },
  /** Falling rocks during the cave-in. The shadow shows where a rock lands. */
  caveIn: {
    /** Seconds between rocks when the clock starts and when it ends. */
    rockSeconds: [1.1, 0.32],
    /** Every n-th rock aims at the player. */
    aimedEvery: 4,
    warnSeconds: 1,
    hitRadius: 0.85,
    damage: 8,
    /** Rocks land inside this ring. */
    ring: [2.2, 9],
  },
} as const;

/** Feedback for landed hits, input and camera. */
export const FEEL = {
  /** Walk response: higher reaches full speed sooner. */
  acceleration: 32,
  deceleration: 34,
  /** Camera follow response: higher has less lag behind the mouse. */
  lookResponse: 64,
  /** A press this long before the weapon is ready still counts. */
  attackBufferSeconds: 0.16,
  /** Freeze frame per landed hit. */
  hitStop: { light: 0.05, heavy: 0.09, perKill: 0.03, max: 0.14 },
  /** World speed while a freeze frame runs. */
  hitStopRate: 0.06,
  /** Camera shake added by each cause, 0..1. */
  trauma: {
    light: 0.18,
    heavy: 0.32,
    perExtraHit: 0.05,
    max: 0.5,
    gun: 0.22,
    wallSlam: 0.26,
    deflect: 0.24,
    rockNear: 0.38,
    /** The player takes a hit. */
    hurt: 0.8,
  },
} as const;

/** Linear blend between the two ends of a tuning pair. */
export function paceMix(pair: readonly [number, number], amount: number): number {
  const t = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
  return pair[0] + (pair[1] - pair[0]) * t;
}
