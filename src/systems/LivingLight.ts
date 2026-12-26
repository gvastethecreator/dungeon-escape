import type { EnemyKind } from "../world/EnemyArchetypes";

export function usesLocalLight(mood: string): boolean {
  return mood === "ancient" || mood === "molten" || mood === "fungal";
}

// Atlas highlights supply the markings. Eyes have their own animated anchors.
export const creatureTint: Record<EnemyKind, number> = {
  carrion: 0xffab5c,
  goblin: 0xbfe669,
  ghost: 0x8ddaff,
  ratling: 0xffbb52,
  husk: 0xcaa5f5,
  imp: 0xff7132,
  "zombie-orc": 0x97e799,
  spider: 0x7ee1d4,
  "bone-slime": 0xcadd83,
  "white-eyed-shadow": 0xdde5ff,
  "carrion-stalker": 0xff8d65,
};

function noise(t: number): number {
  const i = Math.floor(t);
  const u = t - i;
  const hash = (n: number) =>
    ((Math.imul(n ^ 0x5ac3, 0x45d9f3b) ^ Math.imul(n, 0x27d4eb2d)) >>> 0) / 4294967296;
  const a = hash(i);
  return a + (hash(i + 1) - a) * u * u * (3 - 2 * u) - 0.5;
}

export function flameStrength(time: number, phase: number, reduced: boolean): number {
  const flutter = noise(time * 4 + phase * 37) * 0.24 + noise(time * 11 + phase * 13) * 0.12;
  return 1 + flutter * (reduced ? 0.16 : 1);
}
