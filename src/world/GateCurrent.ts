import { MathUtils } from "three";

// Distance decreases towards the threshold and becomes negative down the stairs.
// A short bright leading edge and a long cooling tail give the wave a direction.
export const spacing = 2.86;

export function gateCurrent(metres: number, flow: number) {
  const cycles = metres / spacing + flow;
  const lag = cycles - Math.floor(cycles + 0.12);
  return MathUtils.smoothstep(lag, -0.12, 0.005) * (1 - MathUtils.smoothstep(lag, 0.005, 0.46));
}
