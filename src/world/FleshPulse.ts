// One heart for the whole level. The vertex and fragment stages, the eyes and
// the lights read the same beat, so a contraction arrives everywhere together.
// Seconds of play. It holds still in a pause and while time is frozen.
export const fleshClock = { value: 0 };
/** 1 in normal play, 0 with reduced motion. Multiply both waves by it. */
export const fleshMotion = { value: 1 };

/** Advance with the play delta. Reduced motion returns the tissue to rest. */
export function advanceFlesh(delta: number, calm: boolean): void {
  fleshMotion.value = calm ? 0 : 1;
  if (!calm) fleshClock.value += delta;
}

// Two strokes, a short refill below the resting line, then stillness. The wave
// needs about 0.16 s per metre, so a corridor tightens from one end to the other.
const beat = /* glsl */ `
  float delay = 0.128*x+0.096*z+0.17*sin(0.31*x+0.9)+0.17*sin(0.27*z-1.3)+lag;
  float s = 2.3*fract((t-delay)/2.3);
  float first = smoothstep(0.0,0.15,s)*(1.0-smoothstep(0.17,0.5,s));
  float second = 0.56*smoothstep(0.37,0.49,s)*(1.0-smoothstep(0.51,0.94,s));
  float refill = 0.24*smoothstep(0.76,1.15,s)*(1.0-smoothstep(1.2,1.95,s));
  return first+second-refill;
`;
const breath = /* glsl */ `
  return sin(6.2831853*fract((t-0.075*x-0.056*z)/7.1));
`;

export const pulseGLSL = `
float fleshBeat(float t,float x,float z,float lag){${beat}}
float fleshBreath(float t,float x,float z){${breath}}`;
const wgsl = (body: string) => body.replaceAll("float ", "let ");
export const beatWGSL = `fn fleshBeat(t:f32,x:f32,z:f32,lag:f32)->f32{${wgsl(beat)}}`;
export const breathWGSL = `fn fleshBreath(t:f32,x:f32,z:f32)->f32{${wgsl(breath)}}`;

const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Contraction at a point: 0 at rest, 1 at the peak, slightly below 0 while it refills. */
export function fleshBeat(t: number, x: number, z: number, lag = 0): number {
  const delay =
    0.128 * x + 0.096 * z + 0.17 * Math.sin(0.31 * x + 0.9) + 0.17 * Math.sin(0.27 * z - 1.3) + lag;
  const turn = (t - delay) / 2.3;
  const s = 2.3 * (turn - Math.floor(turn));
  return (
    step(0, 0.15, s) * (1 - step(0.17, 0.5, s)) +
    0.56 * step(0.37, 0.49, s) * (1 - step(0.51, 0.94, s)) -
    0.24 * step(0.76, 1.15, s) * (1 - step(1.2, 1.95, s))
  );
}
