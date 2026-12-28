import type { RoomMotes } from "./RoomMotes";

// The first flakes leave the lip together. A cross-draft fans them apart
// before they settle. Share the 12 Hz room clock and the existing ice atlas.
export function flurry(motes: RoomMotes, x: number, z: number, yaw: number, t: number) {
  const phase = (t + Math.abs(x * 0.27 + z * 0.8)) % 4.6;
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  for (let i = 0; i < 15; i++) {
    const f = (phase - i * 0.054) / (2.35 + 0.35 * Math.sin(i));
    if (f <= 0 || f >= 1) continue;
    const a = i * 2.41;
    const u = 0.58 * Math.sin(a) + f * (1.46 + 0.36 * Math.cos(a)) - 0.35;
    const w = 0.31 * Math.sin(6 * f + a) + 0.47 * f;
    const r = (0.018 + 0.018 * Math.cos(a) ** 2) * Math.sin(Math.PI * f);
    motes.add(
      "ice",
      x + c * u + s * w,
      3.19 - f * 2.84 + 0.114 * Math.sin(a + f * 7),
      z - s * u + c * w,
      r,
      r * 1.85,
      a + t * 0.44,
      0.8 + Math.sin(a + t * 3),
      0xd2f7ff,
      0.98,
      r * 0.54,
    );
  }
}
