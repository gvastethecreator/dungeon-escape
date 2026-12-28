import { MathUtils, type Group } from "three";
import type { RoomMotes } from "./RoomMotes";

const { sin, cos } = Math;
const smooth = MathUtils.smoothstep;

// A rolling front leaves the mouth first. Smaller, hotter curls follow it.
// Age drives both the bend in the sheet and the changing cross-section.
export function vent(
  motes: RoomMotes,
  x: number,
  y: number,
  z: number,
  time: number,
  scale: number,
  kind: "smoke" | "steam" | "heat",
) {
  if (!motes.inReach(x, z)) return;
  const steam = kind === "steam";
  const heat = kind === "heat";
  const seed = x * 1.13 + z * 3.73;
  const phase = time * (steam ? 0.92 : 1.14 + 0.17 * sin(seed)) + Math.abs(seed);
  const facing = motes.facing(x, z);
  const burst = 0.5 + 0.5 * sin(phase * 2.9 + 0.7 * sin(phase * 4.4));
  for (let i = 0; i < 4; i++) {
    // Keep two pockets of hot gas on the metal. The wider fork flares
    // briefly between the slower surges of the taller tongue.
    if (heat && i % 2 === 0) {
      const fork = i === 2;
      const clock = phase * (fork ? 7.47 : 5.31) + i;
      const gust = sin(phase * (fork ? 3.86 : 2.64) + seed);
      const pulse = 0.5 + 0.5 * sin(clock + 1.24 * gust);
      const reach = scale * (fork ? 0.19 + 0.48 * pulse : 0.43 + 0.65 * pulse);
      const offset = scale * (fork ? 0.26 : -0.29);
      motes.flame(
        x + offset * cos(seed),
        y,
        z + offset * sin(seed),
        facing,
        fork,
        scale * ((fork ? 0.29 : 0.21) + 0.06 * pulse),
        reach,
        reach * 0.12 * sin(1.93 * clock - gust),
        reach * (0.27 * gust + 0.09 * cos(clock)),
        fork ? 0.89 * smooth(pulse, 0.03, 0.67) : 0.47 + 0.47 * pulse,
      );
      continue;
    }
    const f = (phase * (0.49 + i * 0.044) + i * 0.613) % 1;
    const turn = seed + i * 2.4 + f * 3.3;
    const lift = scale * f * (heat ? 1.55 - 0.48 * f : 1.98 - 0.49 * f);
    const width = scale * (0.082 + 0.35 * f);
    const gain = smooth(f, 0, 0.14) * (1 - smooth(f, 0.26, 1)) * (0.52 + 0.48 * burst);
    const spread = (heat ? 0.38 : 0.042) * scale + 0.19 * lift;
    motes.add(
      i === 1 ? "puff" : "wisp",
      x + spread * cos(turn),
      y + lift,
      z + spread * sin(turn),
      i % 2 ? -width : width,
      width * (2.05 + 0.32 * cos(turn) - 0.62 * f),
      facing,
      1.57 + 0.32 * sin(turn),
      steam ? 0xb2cad8 : heat ? 0xe88954 : 0xc58d6b,
      gain * (steam ? 0.72 : heat ? 0.42 : 0.51),
      0.11 * width,
    );
  }
  if (steam) return;
  for (let i = 0; i < 7; i++) {
    const angle = seed + i * 2.4;
    const age = (phase * (0.87 + 0.26 * sin(angle * 3)) + 0.177 * i) % 1.51;
    if (age >= 1) continue;
    const drift = angle + age * 2.1 + sin(phase * 2 + angle) * age;
    const reach = scale * ((heat ? 0.37 : 0.081) + age * 0.23);
    const size = scale * (0.022 + 0.017 * cos(angle) ** 2) * (1 - 0.54 * age);
    motes.add(
      "ember",
      x + reach * cos(drift),
      y + scale * age * (1.65 + 0.64 * sin(angle) - 0.79 * age),
      z + reach * sin(drift),
      size,
      size * (2.75 - 1.7 * age),
      facing,
      1.57,
      age < 0.32 ? 0xffce62 : 0xff5e19,
      smooth(age, 0, 0.048) * (1 - smooth(age, 0.32, 1)) * (0.73 + 0.26 * cos(angle + 7 * age)),
    );
  }
}

// Dust shaken loose by the bolts, then a low gust of air from the other floor.
// Follow the actual lift. The existing stop impact owns the falling sparks.
export function gateDraft(motes: RoomMotes, gate: Group) {
  const { travel: t, opening, tunnel } = gate.userData;
  if (!(t > 0.76 && t < 2.84)) return;
  const { x, z } = gate.position,
    yaw = gate.rotation.y,
    dx = sin(yaw),
    dz = cos(yaw);
  const light = tunnel.light.getHex();
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 6; i++) {
      const f = (t - (i % 2 ? 0.86 : 1.24) - 0.038 * i) / 0.79;
      if (f <= 0 || f >= 1) continue;
      const u = side * (1.01 - 0.41 * f * cos(i * 3.7)),
        v = 0.27 + 0.46 * f;
      const s = 0.012 + 0.012 * sin(i * 4.3) ** 2;
      motes.add(
        "ash",
        x + u * dz + v * dx,
        2.64 - 0.23 * cos(i) - 2.34 * f * f,
        z - u * dx + v * dz,
        s,
        s * 1.64,
        yaw,
        1.4 + 5 * f,
        0xffdead,
        sin(f * Math.PI),
      );
    }
    if (opening < 0.01) continue;
    for (let i = 0; i < 5; i++) {
      const age = (t - 1.586 - side * 0.026 - i * 0.066) / (0.86 + 0.07 * sin(i + side));
      if (age <= 0 || age >= 1) continue;
      const r = 0.13 + 0.44 * age;
      const u = side * (0.11 + i * 0.164 + age * (0.56 + 0.29 * cos(i * 13)));
      const v = 0.13 + age * (2.4 - 0.2 * i - 0.91 * age);
      motes.add(
        "plume",
        x + u * dz + v * dx,
        0.07 + r * (0.31 + 0.09 * i + 0.14 * sin(i * 2 + side)),
        z - u * dx + v * dz,
        side * r * 1.49,
        r * (0.67 + 0.19 * cos(i + side)),
        yaw,
        1.46 + 0.42 * sin(i + age * 4),
        light,
        0.22 * smooth(age, 0, 0.2) * (1 - smooth(age, 0.34, 1)),
      );
    }
  }
}
