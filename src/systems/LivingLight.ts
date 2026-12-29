import type { EnemyKind } from "../world/EnemyArchetypes";

import type { DungeonMoodId } from "./DungeonMood";

// Source colours are sRGB. Radius and width describe the pool on the stone.
// Short shafts start at ground level (embers, vents and luminous spores).
export const roomLight = {
  ancient: { fire: 0xffa554, shaft: 0x91b8e6, radius: 5, height: 4.2, width: 0.95 },
  molten: { fire: 0xff6528, shaft: 0xc73a17, radius: 6, height: 0.58, width: 1.65 },
  frost: { fire: 0x97bded, shaft: 0x9bdfff, radius: 6, height: 4.2, width: 0.5 },
  grim: { fire: 0xff9852, shaft: 0xbdec67, radius: 3.3, height: 1.38, width: 0.65 },
  verdant: { fire: 0xffbc69, shaft: 0xeaffb3, radius: 5.8, height: 4.2, width: 1.8 },
  ash: { fire: 0xf79248, shaft: 0xffcd90, radius: 4, height: 3.9, width: 1.24 },
  iron: { fire: 0xff9639, shaft: 0xff792e, radius: 5, height: 0.94, width: 1.25 },
  obsidian: { fire: 0xff6542, shaft: 0xce81ff, radius: 4.5, height: 3, width: 0.44 },
  sunken: { fire: 0x68cbbf, shaft: 0x6ef5ed, radius: 6.8, height: 4.2, width: 1.52 },
  fungal: { fire: 0x81dacc, shaft: 0xcaef62, radius: 4.1, height: 1.8, width: 1.1 },
  inferno: { fire: 0xff8547, shaft: 0xff633d, radius: 5.1, height: 3.8, width: 0.65 },
  backrooms: { fire: 0xfff2a5, shaft: 0xfff2a5, radius: 6, height: 4.2, width: 0.8 },
} satisfies Record<
  DungeonMoodId,
  { fire: number; shaft: number; radius: number; height: number; width: number }
>;

// Reflected skylight cools the edges of held fire without turning it into
// another blue or green room light.
export function torchTint(mood: DungeonMoodId, warm: number): number {
  return mood === "frost" || mood === "sunken" || mood === "fungal" ? 0xff9c4a : warm;
}

// Every third ballast is dead. The intermittent one dips slowly rather than
// strobing. The same envelope drives the panel and its reflected light.
export function tubeStrength(time: number, index: number, reduced: boolean): number {
  if (index % 3 === 2) return 0;
  if (index % 3 === 0) return 1;
  const pulse = Math.max(0, Math.sin(time * 2.7 + index)) ** 8;
  return reduced ? 0.64 : 0.74 - pulse * 0.52;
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
