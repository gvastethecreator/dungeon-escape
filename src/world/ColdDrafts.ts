import type { RoomMotes } from "./RoomMotes";

// Break a leak into heavy leading drops and a thinner tail. Impact timing
// follows the same gravity as the other room drips without extra audio events.
export function spillway(
  motes: RoomMotes,
  x: number,
  y: number,
  z: number,
  yaw: number,
  t: number,
  eyeX: number,
  eyeZ: number,
) {
  const turn = Math.atan2(eyeX - x, eyeZ - z);
  const fall = Math.sqrt(y / 4.9);
  const phase = (t + Math.abs(x * 0.73 + z * 1.31)) % 2.77;
  for (let i = 0; i < 10; i++) {
    const age = phase - i * 0.097 - 0.036 * Math.sin(4.2 * i);
    if (age < 0) continue;
    const u = 0.062 * Math.sin(i * 4.6) + 0.08 * Math.min(age, fall);
    const a = x + u * Math.cos(yaw),
      b = z - u * Math.sin(yaw);
    if (age < fall) {
      const width = 0.008 + 0.007 * Math.sin(i * 2.42) ** 2;
      motes.add(
        "drop",
        a,
        y - 4.9 * age * age,
        b,
        width,
        width + 0.064 * age,
        turn,
        Math.PI / 2,
        0xbdeaff,
        (0.64 + width * 13) * Math.min(1, age * 12),
      );
    } else if (i % 3 === 0) {
      const f = (age - fall) / 0.83;
      if (f >= 1) continue;
      const r = 0.032 + (0.38 + 0.055 * Math.sin(i)) * Math.sqrt(f);
      motes.add("ripple", a, 0.023, b, r, r, turn, 0, 0xadf7ef, 0.82 * (1 - f) ** 2);
      if (f < 0.32)
        for (let j = 0; j < 3; j++) {
          const angle = j * 2.4 + i;
          const h = 0.016 * (1 - f * 3);
          motes.add(
            "drop",
            a + f * Math.sin(angle),
            0.03 + f * (1.6 - 5 * f),
            b + f * Math.cos(angle),
            h,
            h * 1.45,
            turn,
            1.53,
            0xdbffff,
            0.85,
          );
        }
    }
  }
}

// The first flakes leave the lip together. A cross-draft fans them apart
// before they settle. Share the room clock and the existing ice atlas.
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
