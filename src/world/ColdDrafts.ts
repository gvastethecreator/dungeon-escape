import type { RoomMotes } from "./RoomMotes";

// The crown breaks into short ballistic arcs. A weaker crest follows the
// leading edge. Both ride above the liquid plane at 0.016 m.
export function splash(
  motes: RoomMotes,
  x: number,
  z: number,
  age: number,
  scale: number,
  water: boolean,
) {
  if (age >= 0.94) return;
  const turn = motes.facing(x, z);
  // A drip striking stone or carpet scatters droplets without a surface wave.
  for (let i = 0; water && i < 2; i++) {
    const f = (age - 0.124 * i) / 0.81;
    if (f <= 0 || f >= 1) continue;
    const r = 0.026 + scale * 0.47 * Math.sqrt(f);
    motes.add(
      "ripple",
      x,
      0.025,
      z,
      r,
      r * 0.94,
      turn + 0.24 * i,
      0,
      0xc1efff,
      (i ? 0.54 : 1) * Math.sin(Math.PI * Math.sqrt(f)) * (1 - f * f),
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = x * 0.7 + z + i * 2.4;
    const life = (0.32 + 0.09 * Math.cos(a)) * scale;
    if (age >= life) continue;
    const v = age / life;
    const r = v * scale * (0.29 + 0.13 * Math.sin(a * 5));
    const size = (0.019 + 0.008 * Math.sin(a)) * scale * (1 - 0.54 * v);
    motes.add(
      "drop",
      x + r * Math.sin(a),
      0.025 + 4.9 * age * (life - age),
      z + r * Math.cos(a),
      size,
      size * (1 + 1.79 * Math.abs(2 * v - 1)),
      turn,
      1.57,
      0xdfffff,
      1 - v ** 4,
    );
  }
}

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
      const width = 0.013 + 0.01 * Math.sin(i * 2.42) ** 2;
      motes.add(
        "drop",
        a,
        y - 4.9 * age * age,
        b,
        width,
        width + 0.104 * age,
        turn,
        Math.PI / 2,
        0xbdeaff,
        (0.64 + width * 12) * Math.min(1, age * 12),
      );
    } else if (i % 3 === 0) {
      splash(motes, a, b, age - fall, i === 0 ? 1.22 : 0.72, true);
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
