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

export function stainTimber(g: THREE.BufferGeometry, start: number, end: number) {
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    c = g.getAttribute("color");
  for (let i = start; i < end; i++) {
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

// Long clefts in split oak, seen from either side of the raised gates.
// Each cleft has a dark lip and a splinter that catches the water light.
export function splitOak(width: number, height: number, depth: number) {
  const alongX = width > height;
  const length = alongX ? width : height;
  const span = alongX ? height : width;
  const positions: number[] = [],
    uvs: number[] = [];
  for (const side of [-1, 1]) {
    const count = Math.ceil(span * length * 24);
    for (let i = 0; i < count; i++) {
      const offset = span * 0.35 * Math.sin(i * 3.87 + length);
      const mid = (length - 0.25) * 0.45 * Math.cos(12.94 * i + width);
      const reach = Math.min(length / 2 - 0.04 - Math.abs(mid), 0.24 + 0.21 * Math.sin(i * 7.31));
      const size = 0.004 + 0.005 * Math.sin(i * 2.2) ** 2;
      const point = (t: number, u: number, r: number) => {
        const a = mid + reach * t,
          b = offset + size * u + 0.012 * t * Math.sin(i * 5);
        positions.push(alongX ? a : b, height / 2 + (alongX ? b : a), side * (depth / 2 + r));
        uvs.push(a, b);
      };
      const s = side * (alongX ? 1 : -1);
      point(-s, -1, -0.003);
      point(s, 0, 0.005);
      point(0, 1, 0.008);
      point(-s, -1, -0.003);
      point(0, -2, 0.003);
      point(s, 0, 0.005);
    }
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  lines.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  lines.computeVertexNormals();
  lines.computeBoundingBox();
  return lines;
}

// Bake short, broken wave crests into the existing slope map. Keep the
// channels used for silt and contact intact so the shoreline stays dirty.
export function waterGrain(grit: Uint8Array, size: number) {
  const water = grit.slice();
  for (let i = 0; i < water.length; i += 4) {
    const x = (i / 4) % size,
      y = Math.floor(i / (4 * size));
    const phase = (Math.PI * 2) / size;
    const crest = Math.sin(
      x * phase * 22 +
        Math.sin(y * phase * 3) +
        Math.cos((x + y) * phase * 4) +
        grit[i + 3]! * 0.009,
    );
    water[i] = THREE.MathUtils.clamp(118 + (grit[i]! - 128) * 0.82 + crest ** 3 * 64, 0, 255);
    water[i + 1] = THREE.MathUtils.clamp(
      126 + (grit[i + 1]! - 128) * 0.96 + Math.sin(y * phase * 13 + crest) * 29,
      0,
      255,
    );
  }
  return water;
}

export function floodPaving(
  pixels: Uint8Array,
  beams: readonly THREE.Object3D[],
  stamp: (channel: number, x: number, z: number, w: number, h: number, fade: number) => void,
) {
  // Dark water over the paving, with brighter broken crests below
  // each actual opening. Preserve contact under props and walls.
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = Math.max(pixels[i]!, 130);
    pixels[i + 2] = Math.max(pixels[i + 2]!, 147);
  }
  for (const beam of beams) {
    const { x, z } = beam.position;
    stamp(2, x, z, 0.5, 0.5, 1.38);
    const dx = Math.sin(beam.rotation.y),
      dz = Math.cos(beam.rotation.y);
    // Narrow runs of clear water under the slots of the grate.
    for (const across of [-0.6, 0, 0.6]) {
      for (let j = 1; j <= 16; j++) {
        const along = j * 0.22;
        stamp(2, x + across * dz - along * dx, z - across * dx - along * dz, 0.065, 0.065, 0.23);
      }
    }
  }
}
