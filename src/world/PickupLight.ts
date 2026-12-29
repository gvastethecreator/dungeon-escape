import type { StaticPickupKind } from "./StaticDungeonActorTypes";
const curseGlow = [0xde447e, 0.64] as const;
const pickupLight: Partial<Record<StaticPickupKind, readonly [number, number]>> = {
  "phoenix-egg": [0xff5722, 1.24],
  resolve: [0xb73328, 0.72],
  "time-freeze": [0x70cbff, 1.04],
  clarity: [0xffbd65, 0.85],
  shell: [0xffae5a, 0.23],
  "shell-box": [0x96bb63, 0.32],
  "fire-shell": [0xff6a1a, 0.72],
  map: [0xffce86, 0.24],
  mobility: [0xe6b974, 0.27],
  key: [0xffd486, 0.43],
  shotgun: [0xff9b43, 0.67],
  "luminous-ward": [0xffc656, 0.92],
  "cull-brand": [0xd38fff, 0.78],
  "annihilation-pulse": [0xe26d42, 0.8],
};

export function lightForPickup(kind: StaticPickupKind) {
  return pickupLight[kind] ?? curseGlow;
}
