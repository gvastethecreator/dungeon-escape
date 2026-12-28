import type { BiomeId } from "../systems/BiomeIdentity";

const prefix = "dungeon-escape:best:";

export function mapBest(id: BiomeId): number | null {
  try {
    const seconds = Number(localStorage.getItem(prefix + id));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export function recordMapBest(id: BiomeId, seconds: number) {
  if (!(seconds > 0 && seconds < (mapBest(id) ?? Infinity))) return;
  try {
    localStorage.setItem(prefix + id, String(seconds));
  } catch {
    // A personal time must never block the campaign or the Hall.
  }
}
