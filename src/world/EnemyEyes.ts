import type { EnemyKind } from "./EnemyArchetypes";

// Pixel centres in the 160 px atlas. Four walk frames followed by three attacks.
type Eyes = readonly [number, number, number, number];
type Layout = Partial<Record<EnemyKind, readonly (Eyes | null)[]>>;
const ancient: Layout = {
  ratling: [
    [73, 46, 88, 46],
    [71, 46, 86, 46],
    [73, 46, 88, 46],
    [75, 46, 90, 46],
    [72, 74, 86, 74],
    [69, 40, 91, 40],
    [73, 46, 88, 46],
  ],
  "zombie-orc": [
    [76, 19, 86, 19],
    [74, 18, 84, 18],
    [76, 19, 86, 19],
    [77, 19, 87, 19],
    [73, 51, 83, 51],
    [78, 48, 93, 48],
    [76, 19, 86, 19],
  ],
  spider: [
    [77, 108, 83, 108],
    [76, 108, 82, 108],
    [77, 108, 83, 108],
    [77, 108, 83, 108],
    [76, 110, 82, 110],
    [72, 87, 87, 87],
    [77, 108, 83, 108],
  ],
};
const shared: Layout = {
  ratling: [
    [73, 50, 80, 50],
    [85, 52, 92, 52],
    [77, 50, 84, 50],
    [83, 54, 90, 54],
    [77, 60, 84, 60],
    [85, 64, 92, 64],
    [81, 78, 88, 78],
  ],
  "zombie-orc": [
    [77, 62, 88, 62],
    [79, 58, 90, 58],
    [73, 62, 84, 62],
    [81, 60, 92, 60],
    [79, 58, 90, 58],
    [83, 54, 94, 54],
    [77, 72, 88, 72],
  ],
  spider: [
    [72, 100, 85, 100],
    [76, 90, 89, 90],
    [72, 100, 85, 100],
    [76, 96, 89, 96],
    [74, 88, 87, 88],
    [76, 88, 89, 88],
    [74, 110, 87, 110],
  ],
};
export function eyeLayout(mood: string, kind: EnemyKind) {
  return (mood === "ancient" ? ancient : shared)[kind];
}

// Additional centres used only for frenzy. The unmarked faces stay dark
// during ordinary pursuit, including the socketless biome variants.
function pairs(half: number, ...centres: [number, number][]): Eyes[] {
  return centres.map(([x, y]) => [x - half, y, x + half, y]);
}
const oldStone: Layout = {
  carrion: pairs(11, [80, 87], [75, 82], [82, 92], [85, 81], [82, 76], [92, 74], [82, 91]),
  goblin: pairs(6, [81, 36], [84, 36], [81, 36], [78, 37], [85, 38], [74, 38], [76, 34]),
  ghost: pairs(4, [79, 30], [79, 28], [79, 28], [79, 28], [79, 26], [77, 29], [79, 26]),
  husk: pairs(4, [80, 23], [80, 23], [80, 24], [80, 24], [79, 24], [77, 26], [80, 25]),
  imp: pairs(6, [79, 84], [80, 75], [79, 84], [79, 84], [80, 60], [80, 58], [79, 59]),
  "bone-slime": pairs(12, [83, 93], [81, 90], [85, 91], [81, 91], [83, 94], [81, 93], [81, 91]),
  "white-eyed-shadow": pairs(
    3,
    [79, 19],
    [79, 20],
    [79, 21],
    [79, 19],
    [79, 30],
    [79, 30],
    [79, 24],
  ),
  "carrion-stalker": pairs(9, [82, 81], [84, 73], [81, 82], [80, 74], [81, 76], [80, 86], [80, 82]),
};
const otherStone: Layout = {
  carrion: pairs(12, [79, 93], [90, 79], [78, 93], [68, 93], [79, 93], [81, 86], [85, 88]),
  goblin: pairs(4, [80, 34], [79, 34], [81, 34], [79, 34], [80, 36], [83, 40], [92, 36]),
  ghost: pairs(4, [80, 21], [81, 21], [80, 21], [81, 21], [80, 21], [80, 22], [80, 21]),
  husk: pairs(4, [79, 18], [75, 18], [79, 18], [81, 18], [79, 18], [77, 18], [79, 18]),
  imp: pairs(7, [80, 85], [80, 88], [80, 85], [80, 61], [80, 83], [80, 85], [80, 89]),
  "bone-slime": pairs(
    9,
    [79, 108],
    [80, 109],
    [79, 109],
    [80, 109],
    [79, 108],
    [80, 108],
    [79, 106],
  ),
  "white-eyed-shadow": pairs(
    4,
    [81, 17],
    [80, 17],
    [81, 17],
    [80, 17],
    [81, 19],
    [80, 21],
    [80, 21],
  ),
  "carrion-stalker": pairs(9, [78, 44], [86, 44], [78, 44], [72, 44], [78, 44], [82, 44], [78, 44]),
};
export function frenzyEyes(mood: string, kind: EnemyKind) {
  return (mood === "ancient" ? oldStone : otherStone)[kind];
}
