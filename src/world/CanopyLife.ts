import type { RoomMotes } from "./RoomMotes";
import type { Matrix4, Vector3Like } from "three";

const { sin, cos } = Math;

// Short, staggered releases directly under the gills. Use the existing
// soft mote mask and leave capacity for the other room effects.
export function shedSpores(
  motes: RoomMotes,
  caps: readonly Matrix4[],
  viewer: Vector3Like,
  time: number,
) {
  let count = 0;
  for (let i = 0; i < caps.length; i++) {
    const m = caps[i]!.elements;
    const x = m[12],
      y = m[13],
      z = m[14];
    const d2 = (x - viewer.x) ** 2 + (z - viewer.z) ** 2;
    if (d2 > 100) continue;
    const phase = time * (1 + 0.12 * sin(x - z)) + Math.abs(x * 0.63 + z * 0.32);
    const turn = motes.facing(x, z);
    const cloud = (phase % 3.82) / 3.82;
    const r = 0.13 + 0.44 * cloud;
    motes.add(
      "plume",
      x + cloud * 0.3 * sin(phase),
      y - 0.18 - cloud * 1.43,
      z + 0.31 * cloud * cos(phase),
      r,
      r * 1.36,
      turn,
      1.57 + 0.18 * cos(phase),
      0xc1d93f,
      0.19 * sin(cloud * Math.PI) ** 2 * Math.min(1, (100 - d2) / 36),
    );
    for (let j = 0; j < 7; j++) {
      const age = (phase + 0.27 * j) % 3.82;
      if (age > 3.1) continue;
      const a = age * 1.2 + j * 2.4 + 0.43 * sin(age * 3 + j);
      const radius = 0.19 + age * (0.11 + 0.016 * j);
      // Keep the soft core readable under the gills as the cap recedes.
      const size = (0.046 + 0.018 * cos(j * 3.45)) * (1 + 0.008 * d2);
      motes.add(
        "ember",
        x + radius * cos(a),
        y - 0.17 - age * (0.53 + 0.1 * sin(j)) + 0.105 * sin(a * 2),
        z + radius * sin(a),
        size,
        size * 1.27,
        turn,
        Math.PI / 2,
        j % 3 ? 0xd4ed83 : 0xffca73,
        sin((age * Math.PI) / 3.1) * Math.min(1, (100 - d2) / 36),
      );
      if (++count === 24) return;
    }
  }
}

// A draft loosens a few leaves together. Each turns on its fold and
// veers sideways as the flat blade catches air.
export function fallingLeaves(motes: RoomMotes, x: number, z: number, t: number, gain: number) {
  const phase = t + Math.abs(x * 0.79 - z * 0.38);
  for (let i = 0; i < 4; i++) {
    const age = (phase + i * 1.29) % 6.4;
    if (age >= 4) continue;
    const a = i * 2.4 + phase * 0.85;
    const sway = age * 2.93 + i * 4.4;
    const y = 3.16 - age * (0.71 + 0.02 * age) + 0.085 * sin(sway * 2);
    const size = 0.092 + 0.031 * cos(i * 8);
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
