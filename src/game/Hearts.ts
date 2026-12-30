import { CAMPAIGN_FLOOR_COUNT } from "../systems/BiomeCampaign";
import { CAMPAIGN_ORDER } from "../systems/BiomeIdentity";

// Resolve stays in save units. Every live change is a visible half-heart.
export const HALF_HEART = 10;
export const HEART = 2 * HALF_HEART;
export const START_HEARTS = 5;
export const MAX_HEARTS = START_HEARTS + CAMPAIGN_ORDER.length;
// Older runs could earn one heart on each floor. Keep their full capacity on restore.
export const MAX_SAVED_HEARTS = START_HEARTS + CAMPAIGN_FLOOR_COUNT;
export const FLASK_HEAL = 3 * HALF_HEART;

export function validHeartCount(count: unknown): count is number {
  return (
    typeof count === "number" &&
    Number.isInteger(count) &&
    count >= START_HEARTS &&
    count <= MAX_SAVED_HEARTS
  );
}

// Preserve a living player when loading an old save below half a heart.
export function heartSteps(amount: number): number {
  return amount > 0 ? Math.max(1, Math.round(amount / HALF_HEART)) * HALF_HEART : 0;
}

export function heartLabel(resolve: number, maxHearts: number, es: boolean) {
  const value = heartSteps(resolve) / HEART;
  return es
    ? `${String(value).replace(".", ",")} de ${maxHearts} corazones`
    : `${value} of ${maxHearts} hearts`;
}
