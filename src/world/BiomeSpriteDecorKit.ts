/** Corridor ceiling hangers may face along the hall, not into masonry. */
export const BIOME_CORRIDOR_HANGER_MAX_TURN = Math.PI / 6;

export function clampBiomeSpriteYaw(baseYaw: number, targetYaw: number, maxTurn: number): number {
  const safeTurn = Math.max(0, Math.min(Math.PI, maxTurn));
  const delta = Math.atan2(Math.sin(targetYaw - baseYaw), Math.cos(targetYaw - baseYaw));
  return baseYaw + Math.max(-safeTurn, Math.min(safeTurn, delta));
}
