/* ---------------- RNG ---------------- */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function makeRng(seed) {
  const r = mulberry32(seed);
  return {
    f: (a, b) => a + r() * (b - a),
    i: (a, b) => a + Math.floor(r() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
    raw: r,
  };
}

/* ---------------- constants ---------------- */
export const FLOOR = 1,
  WALL = 2,
  POOL = 3;
export const TYPE = {
  ENTRANCE: "entrance",
  COMBAT: "combat",
  ELITE: "elite",
  TREASURE: "treasure",
  SHRINE: "shrine",
  BOSS: "boss",
};
