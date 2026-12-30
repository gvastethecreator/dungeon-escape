import type { EnemyRosterKind } from "./EnemySpriteAtlas.ts";
import type { DungeonMoodId } from "../systems/DungeonMood.ts";
import { INFERNO_ROSTER } from "./InfernoRoster.ts";
import {
  ENEMY_VISUAL_METRICS,
  ENEMY_VISUAL_METRIC_FRAME_SIZE,
} from "./EnemyVisualSizes.generated.ts";

export type EnemyKind = EnemyRosterKind;
export type EnemyBehavior =
  | "pursue"
  | "stalk"
  | "guard"
  | "orbit"
  | "skitter"
  | "dash_halt"
  | "phase"
  | "erratic";
export type EnemySilhouette = "humanoid" | "creature" | "spectral";

export interface EnemyArchetype {
  /** Canonical gameplay width and visual fallback for an unknown biome. */
  width: number;
  /** Canonical gameplay height and visual fallback for an unknown biome. */
  height: number;
  speed: number;
  detectionRange: number;
  preferredRange: number;
  attackRange: number;
  damage: number;
  attackCooldown: number;
  behavior: EnemyBehavior;
  silhouette: EnemySilhouette;
  lowProfile: boolean;
  hoverOffset: number;
}

/**
 * Canonical gameplay footprint and combat intent for the front-facing roster.
 * Humanoids, creatures, and spectral threats stay separate in the runtime too.
 */
export const ENEMY_ARCHETYPES: Readonly<Record<EnemyKind, EnemyArchetype>> = {
  carrion: {
    width: 1.38,
    height: 0.86,
    speed: 1.55,
    detectionRange: 15,
    preferredRange: 0.78,
    attackRange: 1.04,
    damage: 9,
    attackCooldown: 0.82,
    behavior: "skitter",
    silhouette: "creature",
    lowProfile: true,
    hoverOffset: 0,
  },
  goblin: {
    width: 0.88,
    height: 1.42,
    speed: 1.95,
    detectionRange: 17,
    preferredRange: 0.88,
    attackRange: 1.12,
    damage: 8,
    attackCooldown: 0.72,
    behavior: "dash_halt",
    silhouette: "humanoid",
    lowProfile: false,
    hoverOffset: 0,
  },
  ghost: {
    width: 0.9,
    height: 1.84,
    speed: 0.92,
    detectionRange: 20,
    preferredRange: 1.5,
    attackRange: 1.4,
    damage: 10,
    attackCooldown: 1.15,
    behavior: "phase",
    silhouette: "spectral",
    lowProfile: false,
    hoverOffset: 0.22,
  },
  ratling: {
    width: 0.95,
    height: 0.9,
    speed: 1.78,
    detectionRange: 15,
    preferredRange: 0.7,
    attackRange: 1.02,
    damage: 7,
    attackCooldown: 0.68,
    behavior: "skitter",
    silhouette: "creature",
    lowProfile: true,
    hoverOffset: 0,
  },
  husk: {
    width: 0.78,
    height: 1.78,
    speed: 0.72,
    detectionRange: 14,
    preferredRange: 1.1,
    attackRange: 1.32,
    damage: 16,
    attackCooldown: 1.4,
    behavior: "pursue",
    silhouette: "humanoid",
    lowProfile: false,
    hoverOffset: 0,
  },
  imp: {
    width: 0.9,
    height: 1.05,
    speed: 1.58,
    detectionRange: 18,
    preferredRange: 2.35,
    attackRange: 1.06,
    damage: 9,
    attackCooldown: 0.88,
    behavior: "orbit",
    silhouette: "humanoid",
    lowProfile: false,
    hoverOffset: 0.26,
  },
  "zombie-orc": {
    width: 1.35,
    height: 2.18,
    speed: 0.76,
    detectionRange: 16,
    preferredRange: 1.2,
    attackRange: 1.46,
    damage: 19,
    attackCooldown: 1.48,
    behavior: "pursue",
    silhouette: "humanoid",
    lowProfile: false,
    hoverOffset: 0,
  },
  spider: {
    width: 1.55,
    height: 0.68,
    speed: 1.68,
    detectionRange: 16,
    preferredRange: 0.72,
    attackRange: 1.06,
    damage: 8,
    attackCooldown: 0.7,
    behavior: "skitter",
    silhouette: "creature",
    lowProfile: true,
    hoverOffset: 0,
  },
  "bone-slime": {
    width: 1.25,
    height: 0.8,
    speed: 0.82,
    detectionRange: 15,
    preferredRange: 1.02,
    attackRange: 1.25,
    damage: 13,
    attackCooldown: 1.14,
    behavior: "guard",
    silhouette: "creature",
    lowProfile: true,
    hoverOffset: 0,
  },
  "white-eyed-shadow": {
    width: 0.82,
    height: 1.88,
    speed: 1.18,
    detectionRange: 20,
    preferredRange: 1.72,
    attackRange: 1.3,
    damage: 12,
    attackCooldown: 0.95,
    behavior: "erratic",
    silhouette: "humanoid",
    lowProfile: false,
    hoverOffset: 0,
  },
  "carrion-stalker": {
    width: 1.48,
    height: 1.1,
    speed: 1.74,
    detectionRange: 16,
    preferredRange: 0.7,
    attackRange: 1.08,
    damage: 11,
    attackCooldown: 0.78,
    behavior: "skitter",
    silhouette: "creature",
    lowProfile: true,
    hoverOffset: 0,
  },
};

export interface EnemySpriteMetrics {
  frameSize: number;
  opaqueWidth: number;
  opaqueHeight: number;
  topPadding: number;
  bottomPadding: number;
}

/** Canonical fallback for unknown biome ids and the legacy base atlas. */
export const ENEMY_SPRITE_METRICS: Readonly<Record<EnemyKind, EnemySpriteMetrics>> = {
  carrion: {
    frameSize: 320,
    opaqueWidth: 288,
    opaqueHeight: 276,
    topPadding: 28,
    bottomPadding: 16,
  },
  goblin: {
    frameSize: 320,
    opaqueWidth: 184,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
  ghost: { frameSize: 320, opaqueWidth: 147, opaqueHeight: 288, topPadding: 16, bottomPadding: 16 },
  ratling: {
    frameSize: 320,
    opaqueWidth: 288,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
  husk: { frameSize: 320, opaqueWidth: 135, opaqueHeight: 288, topPadding: 16, bottomPadding: 16 },
  imp: { frameSize: 320, opaqueWidth: 256, opaqueHeight: 256, topPadding: 32, bottomPadding: 32 },
  "zombie-orc": {
    frameSize: 320,
    opaqueWidth: 246,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
  spider: {
    frameSize: 320,
    opaqueWidth: 288,
    opaqueHeight: 181,
    topPadding: 123,
    bottomPadding: 16,
  },
  "bone-slime": {
    frameSize: 320,
    opaqueWidth: 288,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
  "white-eyed-shadow": {
    frameSize: 320,
    opaqueWidth: 127,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
  "carrion-stalker": {
    frameSize: 320,
    opaqueWidth: 288,
    opaqueHeight: 288,
    topPadding: 16,
    bottomPadding: 16,
  },
};

export interface EnemySpriteRenderMetrics {
  planeWidth: number;
  planeHeight: number;
  bottomPaddingRatio: number;
  topPaddingRatio: number;
}

export interface EnemyVisualBodySize {
  width: number;
  height: number;
}

/** One world height per kind. Visible width follows the shipped pose. */
export function getEnemyVisualBodySize(
  kind: EnemyKind,
  moodId: DungeonMoodId | string = "ash",
): EnemyVisualBodySize {
  const metric = ENEMY_VISUAL_METRICS[moodId as DungeonMoodId]?.[kind];
  if (!metric) {
    const fallback = ENEMY_ARCHETYPES[kind];
    return { width: fallback.width, height: fallback.height };
  }
  const height = ENEMY_ARCHETYPES[kind].height;
  return { width: (height * metric.width) / metric.height[0]!, height };
}

export function getEnemySpriteRenderMetrics(
  kind: EnemyKind,
  moodId: DungeonMoodId | string = "ash",
): EnemySpriteRenderMetrics {
  const metric = ENEMY_VISUAL_METRICS[moodId as DungeonMoodId]?.[kind];
  const sprite = metric
    ? {
        frameSize: ENEMY_VISUAL_METRIC_FRAME_SIZE,
        opaqueHeight: metric.height[0]!,
        topPadding: ENEMY_VISUAL_METRIC_FRAME_SIZE - metric.height[0]! - metric.bottom[0]!,
        bottomPadding: metric.bottom[0]!,
      }
    : ENEMY_SPRITE_METRICS[kind];
  const body = ENEMY_ARCHETYPES[kind];
  // Every atlas frame is square and contains square pixels. Use one world scale
  // for both axes so the billboard never stretches the authored silhouette.
  const planeSize = body.height / (sprite.opaqueHeight / sprite.frameSize);
  return {
    planeWidth: planeSize,
    planeHeight: planeSize,
    bottomPaddingRatio: sprite.bottomPadding / sprite.frameSize,
    topPaddingRatio: sprite.topPadding / sprite.frameSize,
  };
}

// Phoenix lethality belongs to each biome's roster. Texture padding and
// presentation scale must not promote a kill to a stagger or vice versa.
export function vulnerableToPhoenix(kind: EnemyKind, mood: DungeonMoodId): boolean {
  if (mood === "inferno") mood = INFERNO_ROSTER[kind];
  switch (kind) {
    case "bone-slime":
    case "carrion-stalker":
      return true;
    case "goblin":
      return mood === "molten" || mood === "frost";
    case "carrion":
      return mood !== "grim";
    case "ratling":
      return mood !== "verdant";
    case "imp":
      return mood !== "grim" && mood !== "verdant";
    case "spider":
      return mood !== "grim" && mood !== "verdant" && mood !== "ash" && mood !== "backrooms";
    default:
      return false;
  }
}

// Three routing lanes fit across a tile. Keep the torso inside the lane,
// excluding weapons and outstretched arms.
export const MAX_ENEMY_FOOT_RADIUS = 0.32;
export function enemyFootRadius(kind: EnemyKind): number {
  return Math.min(MAX_ENEMY_FOOT_RADIUS, Math.max(0.2, ENEMY_ARCHETYPES[kind].height * 0.18));
}

export interface EnemyMotion {
  gather?: number;
  charging?: boolean;
  forward: number;
  strafe: number;
  speedMultiplier: number;
}

export function isHumanoidEnemy(kind: EnemyKind): boolean {
  return ENEMY_ARCHETYPES[kind].silhouette === "humanoid";
}

export function isLowProfileEnemy(kind: EnemyKind): boolean {
  return ENEMY_ARCHETYPES[kind].lowProfile;
}

export function isHoverEnemy(kind: EnemyKind): boolean {
  return ENEMY_ARCHETYPES[kind].hoverOffset > 0;
}

export function spiderBeat(
  elapsed: number,
  phase: number,
  behavior: EnemyArchetype["behavior"],
  elite: boolean,
): number {
  return (elapsed * huntTempo(behavior) + phase) % (elite ? 1.28 : 1.82);
}

function huntTempo(behavior: EnemyArchetype["behavior"]): number {
  return behavior === "erratic" ? 1.09 : behavior === "guard" ? 0.94 : 1;
}

export function getEnemyMotion(
  kind: EnemyKind,
  distance: number,
  elapsed: number,
  phase: number,
  /** Live combat stats (biome/difficulty). Defaults to the authored base. */
  archetype: EnemyArchetype = ENEMY_ARCHETYPES[kind],
  elite = false,
): EnemyMotion {
  if (!elite && distance > archetype.detectionRange) return halt;
  // Biomes colour the cadence. They never turn a flanker into a guard.
  const t = elapsed * huntTempo(archetype.behavior) + phase;
  const side = Math.cos(phase) < 0 ? -1 : 1;
  const close = distance < archetype.preferredRange;
  switch (kind) {
    case "goblin":
    case "zombie-orc": {
      // The simulation starts this clock on acquisition and pins the heading
      // at the end of the approach. A dodge buys the whole braking interval.
      const heavy = kind === "zombie-orc";
      const beat = elapsed % chargePeriod(kind, elite);
      const wind = heavy ? 0.64 : 0.42;
      const sprint = heavy ? 1.48 : 0.94;
      if (beat < 0.35) return { forward: 1, strafe: heavy ? 0 : side * 0.6, speedMultiplier: 0.8 };
      const run = beat - 0.35 - wind;
      if (run < 0) return { ...halt, gather: 1 + run / wind };
      if (run >= sprint) return halt;
      const ramp = Math.min(1, run / (heavy ? 0.65 : 0.26));
      return {
        forward: 1,
        strafe: 0,
        speedMultiplier: 0.72 + ramp * (heavy ? 3.85 : 1.65),
        charging: true,
      };
    }
    case "ratling":
      return {
        forward: 1,
        strafe: elite ? side * 0.36 * Math.sin(t * 3) : 0,
        speedMultiplier: elite ? 1.24 : 1,
      };
    case "carrion-stalker": {
      const beat = t % 2.2;
      if (beat < 0.36) return halt;
      return {
        forward: 1,
        strafe: beat < 1.24 ? -side * 1.52 : 0,
        speedMultiplier: beat < 1.24 ? 0.87 : 1.64,
      };
    }
    case "carrion":
    case "imp": {
      // Shared beat, opposite banks. Both commit even when the player backs away.
      const air = kind === "imp";
      const beat = elapsed % 4.8;
      const ring = air ? 3.45 : 2.6;
      if (beat < 2.52)
        return {
          forward: Math.max(-0.85, Math.min(1.5, (distance - ring) * 1.15)),
          strafe: air ? -1 : 1,
          speedMultiplier: air ? 1.42 : 1.2,
        };
      if (beat < 2.92) return { ...halt, gather: (beat - 2.52) / 0.4 };
      return { forward: 1, strafe: 0, speedMultiplier: air ? 1.91 : 1.59 };
    }
    case "spider": {
      const beat = spiderBeat(elapsed, phase, archetype.behavior, elite);
      if (beat < 0.38) return { ...halt, gather: beat / 0.38 };
      const leap = beat < 0.94;
      return {
        forward: leap ? 1 : 0.07,
        strafe: 0.22 * Math.sin(t * 4.6),
        speedMultiplier: leap ? 2.04 : 0.66,
      };
    }
    case "bone-slime":
      return { forward: close ? 0 : 1, strafe: 0, speedMultiplier: distance < 3.1 ? 1.45 : 0.55 };
    case "husk":
      return { forward: 1, strafe: 0, speedMultiplier: 2.1 };
    case "white-eyed-shadow": {
      const beat = t % 2.9;
      if (beat < 0.42 || (beat > 1.1 && beat < 1.45)) return halt;
      const dart = beat < 1.1 || beat > 2.42;
      return {
        forward: dart ? 0.16 : 1,
        strafe: (beat < 1.1 ? side : -side) * (dart ? 1.62 : 0.23) + 0.16 * Math.sin(t * 8),
        speedMultiplier: dart ? 2.36 : 1.27,
      };
    }
    case "ghost":
      return {
        forward: 1,
        strafe: Math.sin(t * 1.32) * 0.76,
        speedMultiplier: Math.sin(t * 1.32) < -0.68 ? 0.21 : 1.34,
      };
  }
}

const halt: EnemyMotion = { forward: 0, strafe: 0, speedMultiplier: 0 };

export function chargePeriod(kind: EnemyKind, elite: boolean): number {
  return kind === "goblin" ? 2.46 : elite ? 3.08 : 3.65;
}

export function enemyGroundY(kind: EnemyKind, moodId: DungeonMoodId | string = "ash"): number {
  const archetype = ENEMY_ARCHETYPES[kind];
  const sprite = getEnemySpriteRenderMetrics(kind, moodId);
  return (
    sprite.planeHeight / 2 -
    sprite.bottomPaddingRatio * sprite.planeHeight +
    0.02 +
    archetype.hoverOffset
  );
}

export function enemyCeilingY(
  kind: EnemyKind,
  wallHeight: number,
  clearance = 0.38,
  moodId: DungeonMoodId | string = "ash",
): number {
  const sprite = getEnemySpriteRenderMetrics(kind, moodId);
  return (
    wallHeight - clearance - sprite.planeHeight / 2 + sprite.topPaddingRatio * sprite.planeHeight
  );
}
