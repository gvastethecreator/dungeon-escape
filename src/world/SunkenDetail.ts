import * as THREE from "three";

// The masonry and carved timber record the same old flood. Keep the salt
// deposit above the darker film and let the existing stone grain break it up.
export const floodLevel = 0.46;
export const floodMarkGlsl = /* glsl */ `
  if (vWallWear.x > 2.5) {
    float dy = y - ${floodLevel} + .09*(streak-.5) + .065*(bfMacro-.5);
    float crust = (1.-smoothstep(.012,.056,abs(dy))) * smoothstep(.16,.68,streak);
    float wet = 1.-smoothstep(-.13,.014,dy);
    diffuseColor.rgb *= vec3(1.) - vec3(.58,.33,.45)*wet + vec3(1.54,.95,.53)*crust;
    // The heaviest sediment stays at the foot of the runnels.
    float silt = (1.-smoothstep(.05,.12+.18*pool,y)) * smoothstep(.24,.81,streak);
    diffuseColor.rgb *= vec3(1.) + vec3(1.85,.22,-.36)*silt;
  }
`;

export function stainTimber(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    c = g.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > floodLevel + 0.13) continue;
    const grain = Math.sin(p.getX(i) * 15 + p.getZ(i) * 8);
    const dy = p.getY(i) - floodLevel + 0.023 * grain;
    const edge =
      (1 - THREE.MathUtils.smoothstep(Math.abs(dy), 0.012, 0.082)) * (1 - Math.abs(n.getY(i)));
    const wet = 1 - THREE.MathUtils.smoothstep(dy, -0.15, 0.016);
    c.setXYZ(
      i,
      c.getX(i) * (1 - 0.55 * wet) + 1.37 * edge,
      c.getY(i) * (1 - 0.18 * wet) + 1.14 * edge,
      c.getZ(i) * (1 - 0.28 * wet) + 0.67 * edge,
    );
  }
}

// Vary the reach of the last wash along the stone. The mask is the existing
// weathered contact print, so its chips follow the light at grazing angles.
export function washedEdge(x: number, z: number, yaw: number) {
  const run = Math.sin(x * 1.7 + z * 2.3 + yaw);
  const drift = 0.31 * Math.cos(z * 5.7 - x * 3.2);
  return {
    x: x + Math.cos(yaw) * drift - Math.sin(yaw) * 0.13 * run,
    z: z - Math.sin(yaw) * drift - Math.cos(yaw) * 0.13 * run,
    yaw: yaw + 0.21 * drift,
    depth: 1.42 + 0.55 * run,
    width: 2.91 - 0.64 * run,
  };
}
