/**
 * Pure composition of floor-hazard surface effects with biome-event scales.
 */

export const BIOME_EVENT_MOVEMENT_MIN = 0.55;
export const BIOME_EVENT_MOVEMENT_MAX = 1.2;

export interface BiomeEventSurfaceScales {
  hazardDamageScale: number;
  movementScale: number;
}

export interface ComposableHazardSurface {
  poison?: "residue" | "tick";
  kind: string | null;
  label: string;
  damage: number;
  movementScale: number;
  traction: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Apply biome-event damage and locomotion scales to a sampled floor surface.
 * Movement stays inside the playable clamp so extreme profiles cannot softlock.
 */
export function composeHazardWithBiomeEvent<T extends ComposableHazardSurface>(
  surface: T,
  event: BiomeEventSurfaceScales,
  out?: T,
): T {
  const damageScale = Number.isFinite(event.hazardDamageScale) ? event.hazardDamageScale : 1;
  const movementScale = Number.isFinite(event.movementScale) ? event.movementScale : 1;
  if (out && out !== surface) out.poison = surface.poison;
  if (damageScale === 1 && movementScale === 1) {
    if (!out || out === surface) return surface;
    out.kind = surface.kind;
    out.label = surface.label;
    out.damage = surface.damage;
    out.movementScale = surface.movementScale;
    out.traction = surface.traction;
    return out;
  }
  const target = out ?? ({ ...surface } as T);
  if (target !== surface) {
    target.kind = surface.kind;
    target.label = surface.label;
    target.traction = surface.traction;
  }
  target.damage = surface.damage * damageScale;
  target.movementScale = clamp(
    surface.movementScale * movementScale,
    BIOME_EVENT_MOVEMENT_MIN,
    BIOME_EVENT_MOVEMENT_MAX,
  );
  return target;
}

/** Scale run difficulty by biome-event enemy pressure, clamped to 0..1. */
export function composeDifficultyWithBiomeEvent(
  difficulty: number,
  enemyPressureScale: number,
): number {
  const base = Number.isFinite(difficulty) ? difficulty : 0;
  const scale = Number.isFinite(enemyPressureScale) ? enemyPressureScale : 1;
  return clamp(base * scale, 0, 1);
}
