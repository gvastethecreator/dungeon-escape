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
