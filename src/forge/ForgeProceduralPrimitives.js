import { createSeededRandom } from "../core/random";
// Only the old drawing still needs these wire values and method names.
export const FLOOR = 1,
  WALL = 2,
  POOL = 3;
export const TYPE = { COMBAT: "combat", SHRINE: "shrine" };
export function mulberry32(seed) {
  return createSeededRandom(String(seed)).next;
}
export function makeRng(seed) {
  const r = createSeededRandom(String(seed));
  return {
    raw: r.next,
    i: r.integer.bind(r),
    chance: r.chance.bind(r),
    f: (lo, hi) => lo + r.next() * (hi - lo),
  };
}
