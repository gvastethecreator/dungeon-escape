import type { RoomMotes } from "./RoomMotes";

const { sin, cos } = Math;

// A draft loosens a few leaves together. Each turns on its fold and
// veers sideways as the flat blade catches air.
export function fallingLeaves(motes: RoomMotes, x: number, z: number, t: number, gain: number) {
  const phase = t + Math.abs(x * 0.79 - z * 0.38);
  for (let i = 0; i < 6; i++) {
    const age = (phase + i * 1.29) % 6.4;
    if (age >= 4) continue;
    const a = i * 2.4 + phase * 0.85;
    const sway = age * 2.93 + i * 4.4;
    const y = 3.16 - age * (0.71 + 0.02 * age) + 0.085 * sin(sway * 2);
    const size = 0.089 + 0.014 * cos(i * 8);
    motes.add(
      "leaf",
      x + 0.7 * cos(a) + 0.44 * sin(sway),
      y,
      z + 0.64 * sin(a) + 0.26 * cos(sway),
      size,
      size * 0.55,
      a + 1.07 * sin(sway),
      sway + sin(sway),
      i % 3 === 1 ? 0xe3b75c : 0xbcd96c,
      gain * Math.min(1, age * 3, (4 - age) * 3),
      size * 0.19,
    );
  }
}
