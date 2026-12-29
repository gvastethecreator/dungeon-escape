import * as THREE from "three";
import { preserveFlameCoverage } from "./ProceduralFlameVfx";

const ease = THREE.MathUtils.smoothstep;
const scaleFor = (body: number) => THREE.MathUtils.clamp(body * 0.69, 0.77, 1.12);
const tau = Math.PI * 2;
const noise = (i: number) => 0.5 + 0.5 * Math.sin(i * 61.12 + Math.cos(i * 23.35) * 7);
const points = 16,
  tongues = 12,
  levels = 9,
  sides = 10,
  sealVertices = points * levels * 2,
  flameVertices = (tongues + 1) * levels * sides,
  ashes = 174,
  coals = 104,
  coalStart = ashes * 4,
  coalSides = 7,
  coalStride = coalSides + 2,
  sparkIndices = ashes * 12;
const grain = Float32Array.from({ length: sealVertices + flameVertices }, (_, i) => noise(i));
const radialX = Float32Array.from({ length: sides }, (_, i) => Math.cos((tau * i) / sides));
const radialZ = Float32Array.from({ length: sides }, (_, i) => Math.sin((tau * i) / sides));

// Shape and fissures are fixed for the lifetime of a coal.
const facets = Array.from({ length: coals * coalSides }, (_, j) => {
  const i = Math.floor(j / coalSides);
  const a = i + (tau * (j % coalSides)) / coalSides;
  const roughness = noise(coalStart + i * coalStride + 2 + (j % coalSides));
  const d = 0.62 + 0.59 * roughness;
  return {
    x: d * Math.cos(a),
    y: 0.2 + roughness * 0.43,
    z: d * Math.sin(a),
    heat: 0.016 + (1 - roughness) ** 4,
  };
});

function fire(count: number, alpha = false) {
  const g = new THREE.BufferGeometry();
  for (const [key, size] of [
    ["position", 3],
    ["color", alpha ? 4 : 3],
  ] as const)
    g.setAttribute(
      key,
      new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    toneMapped: false,
    side: alpha ? THREE.FrontSide : THREE.DoubleSide,
    depthWrite: false,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

// Small, nearest-filtered ridges of gold and rust follow the curling
// geometry. Keep the first texel white for the points on the ground.
function flameSkin() {
  const n = 48;
  const cells = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = i % n,
      y = Math.floor(i / n);
    const vein =
      Math.sin(1.06 * x + 2 * Math.sin(0.32 * y + 0.47 * x)) +
      0.58 * Math.cos(0.77 * y - 0.36 * x) +
      noise(i);
    const value = i === 0 || vein > 1 ? 1 : vein > 0.2 ? 0.75 : vein > -0.5 ? 0.44 : 0.19;
    cells[i * 4] = 180 + 75 * value;
    cells[i * 4 + 1] = 255 * value;
    cells[i * 4 + 2] = 255 * value * value;
    cells[i * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(cells, n, n);
  map.needsUpdate = true;
  return map;
}

export class SunFire {
  private reduced = false;
  readonly rays = fire(sealVertices + flameVertices, true);
  readonly ash = fire(coalStart + coals * coalStride);
  constructor() {
    this.rays.material.map = flameSkin();
    // Otherwise fog uses the corridor depth behind the flame and its sparks.
    preserveFlameCoverage(this.rays.material);
    preserveFlameCoverage(this.ash.material);
    const uv = new THREE.BufferAttribute(new Float32Array((sealVertices + flameVertices) * 2), 2);
    this.rays.geometry.setAttribute("uv", uv);
    const indices: number[] = [];
    for (let i = 0; i < points; i++)
      for (let j = 0; j < levels - 1; j++) {
        const a = (i * levels + j) * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    for (let i = 0; i <= tongues; i++)
      for (let j = 0; j < levels - 1; j++)
        for (let k = 0; k < sides; k++) {
          const a = sealVertices + (i * levels + j) * sides + k,
            b = a + (k === sides - 1 ? 1 - sides : 1);
          const width = i === tongues ? 0.44 : 0.21;
          const u = 0.5 + width * Math.cos((k * tau) / sides + i * 0.72);
          uv.setXY(a, u, j / (levels - 1));
          if (j === levels - 2) uv.setXY(a + sides, u, 1);
          indices.push(a, a + sides, b, b, a + sides, b + sides);
        }
    this.rays.geometry.setIndex(indices);
    this.rays.name = "Sun seal";
    indices.length = 0;
    for (let i = 0; i < coalStart; i += 4)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3, i, i + 3, i + 1, i + 1, i + 3, i + 2);
    for (let i = 0; i < coals; i++) {
      const base = coalStart + i * coalStride;
      for (let k = 0; k < coalSides; k++) {
        const j = base + 2 + k,
          next = base + 2 + ((k + 1) % coalSides);
        indices.push(base, j, next, base + 1, next, j);
      }
    }
    this.ash.geometry.setIndex(indices);
  }

  // The seal folds inward under the chosen actor. At contact the points
  // split along the floor, leaving a much narrower trail of hot stone.
  private seal(t: number, size: number, reduced: boolean) {
    const p = this.rays.geometry.getAttribute("position");
    const c = this.rays.geometry.getAttribute("color");
    const lock = reduced ? 1 : ease(t, -0.33, -0.15);
    const split = reduced ? 0 : 1 - (1 - ease(t, 0, 0.29)) ** 3;
    for (let i = 0; i < points; i++) {
      const u = noise(i);
      const a = (tau * i) / points;
      const x = Math.sin(a),
        z = Math.cos(a);
      const alpha = ease(t, -0.33, -0.27) * (1 - ease(t, 0.07, 0.41 + u * 0.36));
      for (let j = 0; j < levels; j++) {
        const v = j / (levels - 1);
        const r =
          size *
          (0.86 - 0.48 * lock + v * (i % 2 ? 0.28 : 0.55) + split * (v * (0.35 + 0.59 * u) - 0.19));
        const w = size * (1 - split * 0.76) * (j === 0 ? 0 : j === 1 ? 0.088 : 0.047 * (1 - v));
        const bend =
          size * (v * (1 - v) * 0.16 + split * v * (grain[j + i * levels]! - 0.5) * 0.28);
        const heat = (1 - v * 0.83) * (1 - split * 0.78);
        for (let k = 0; k < 2; k++) {
          const l = (i * levels + j) * 2 + k;
          const side = bend + (k ? w : -w);
          p.setXYZ(l, x * r + z * side, 0.034, z * r - x * side);
          c.setXYZW(l, 1.3, heat * heat * (k ? 0.68 : 1.16), heat ** 4 * 0.32, alpha);
        }
      }
    }
  }

  // Simulation confirms damage after the effects pass. Close the last
  // frame of travel here, even if a slow frame skipped part of the fall.
  contact(height: number, body: number, crown: number) {
    if (!this.reduced) this.blaze(0, height, body, crown, 1, false);
  }

  private blaze(
    t: number,
    height: number,
    body: number,
    head: number,
    plunge: number,
    reduced: boolean,
  ) {
    const p = this.rays.geometry.getAttribute("position");
    const c = this.rays.geometry.getAttribute("color");
    const size = scaleFor(body);
    const gather = reduced ? 1 : ease(t, -0.33, -0.15);
    const burst = reduced ? 0 : ease(t, 0, 0.15);
    const rise = reduced ? 0 : ease(t, 0.088, 0.38);
    for (let i = 0; i <= tongues; i++) {
      const core = i === tongues;
      const u = noise(i + 65),
        seed = noise(i + 12);
      const angle = (i * tau) / tongues;
      const fade = 1 - ease(t, 0.018, core || reduced ? 0.115 : 0.19 + seed * 0.22);
      const spread = reduced ? 0.26 : 0.83 - 0.54 * gather + burst * (0.3 + 0.56 * seed);
      const width =
        size * (core ? 0.42 : 0.1 + u * 0.1) * (0.4 + 0.6 * gather) * (1 + 0.58 * burst - rise);
      const length =
        size *
        (core ? 0.84 : 0.68 + 0.67 * seed) *
        (0.27 + gather * 0.73 + plunge * (core ? 0.51 : 1.1) - burst * 1.68);
      for (let j = 0; j < levels; j++) {
        const v = j / (levels - 1);
        // A broad, blunt leading edge and torn, curling tips. The outer
        // flames peel away from the centre and turn outwards on impact.
        const tail = core ? v * v * 0.4 : v;
        const r = core ? 0 : size * spread * (0.45 + tail * (1 + burst * 0.65));
        const a = angle + tail * (0.58 + 0.42 * Math.sin(v * 7 + i * 4 + (reduced ? 0 : 18 * t)));
        const x = r * Math.sin(a),
          z = r * Math.cos(a);
        const y = Math.min(height - 0.04, head + length * v + (core ? 0 : (1 - burst) * u * 0.27));
        const profile =
          j === 0 ? 0 : Math.sqrt(1 - v) * (j === 1 ? 0.83 : j === 2 ? 1.11 : 1 - tail * 0.51);
        const heat = (1 - v ** 1.6) * (core ? 1 : 0.51 + seed * 0.32) * (1 - rise);
        for (let k = 0; k < sides; k++) {
          const l = sealVertices + (i * levels + j) * sides + k;
          const facet = 0.91 + 0.17 * grain[l]!;
          const w = width * profile * facet;
          p.setXYZ(l, x + w * radialX[k]!, y, z + w * radialZ[k]!);
          const e = heat * facet;
          c.setXYZW(l, 0.73 + e, 1.44 * e * e, 0.42 * e ** 5, fade * (1 - v ** 4));
        }
      }
    }
  }

  update(
    t: number,
    height: number,
    body: number,
    head: number,
    plunge: number,
    opacity: number,
    reduced: boolean,
  ) {
    this.reduced = reduced;
    this.rays.visible = t < 0.77;
    if (this.rays.visible) {
      const size = scaleFor(body);
      this.rays.material.opacity = opacity * (reduced ? 0.52 : 1) * ease(t, -0.33, -0.275);
      this.seal(t, size, reduced);
      if (t < 0.41) this.blaze(t, height, body, head, plunge, reduced);
      this.rays.geometry.setDrawRange(0, t < 0.41 ? Infinity : points * (levels - 1) * 6);
      this.rays.geometry.getAttribute("position").needsUpdate = true;
      this.rays.geometry.getAttribute("color").needsUpdate = true;
    }

    this.ash.visible = t > (reduced ? 0.32 : -0.31);
    if (!this.ash.visible) return;
    const pos = this.ash.geometry.getAttribute("position"),
      tint = this.ash.geometry.getAttribute("color");
    this.ash.material.opacity = opacity * (1 - ease(t, 0.98, 1.79));
    // Fractured clinker falls within the footprint. Each chunk lands once
    // and darkens in place, independently of the outward shower of sparks.
    const start = reduced ? ashes : 0;
    const first = reduced ? sparkIndices : 0;
    this.ash.geometry.setDrawRange(first, t < 0.32 ? sparkIndices : Infinity);
    if (t >= 0.32) {
      const span = Math.min(0.45, body * 0.34);
      for (let i = 0; i < coals; i++) {
        const j = coalStart + i * coalStride;
        const u = noise(i + 49),
          v = noise(i + 184);
        const age = t - 0.32 - 0.37 * u;
        const cool = ease(age, 0.06, 0.46 + 0.58 * v);
        const size = (0.011 + 0.052 * noise(i + 93) ** 2) * ease(age, 0, 0.08) * (1 - cool * 0.94);
        const r = span * (0.12 + 0.88 * noise(i + 902));
        const x = r * Math.cos(i * 2.4),
          z = r * Math.sin(i * 2.4);
        const y = 0.012 + (reduced ? 0 : (1 - ease(age, 0, 0.21)) * (0.025 + u * 0.12));
        const e = (1 - cool) ** 2 * (0.2 + 3.8 * noise(i + 27));
        pos.setXYZ(j, x, y, z);
        pos.setXYZ(j + 1, x + size * (u - 0.5), y + size * (0.66 + v), z);
        tint.setXYZ(j, e * 0.5, e * 0.038, 0.002);
        tint.setXYZ(j + 1, e * 0.018, 0.006 * e, 0.004 * e);
        for (let k = 0; k < coalSides; k++) {
          const l = j + 2 + k;
          const f = facets[i * coalSides + k]!;
          pos.setXYZ(l, x + size * f.x, y + size * f.y, z + size * f.z);
          const glow = e * f.heat;
          tint.setXYZ(l, glow, 0.18 * glow * Math.sqrt(glow), 0.006 * glow);
        }
      }
    }
    for (let i = start; i < ashes; i++) {
      const u = noise(i),
        v = noise(i + 48),
        a = i * 2.399963 + Math.sin(t * 4 + i) * 0.18;
      const down = i < 43,
        splash = i >= 43 && i < 117;
      const age = t - (down ? -0.31 + v * 0.11 : splash ? u * 0.12 : v * 0.69);
      const d = Math.max(0, age);
      const radius = down
        ? 0.23 + 0.29 * u + (0.52 + u * 0.63) * (1 - ease(d, 0, 0.22))
        : splash
          ? 0.14 + (1 - Math.exp(-3 * d)) * (0.26 + v * 1.58)
          : 0.09 + u * 0.43 + d * 0.37;
      const y = down
        ? head + (0.26 + v) * (1 - ease(d, 0, 0.2)) + v * plunge
        : splash
          ? body * 0.33 * v + (2.1 + u * 3) * d - 8 * d * d
          : body * 0.51 * (1 - v) + d * (0.55 + u * 1.6);
      const x = radius * Math.cos(a),
        z = radius * Math.sin(a);
      // Droplets flatten at the floor, then cool to pinpricks of red.
      const landed = splash && y < 0.04;
      const w =
        age < 0 || (down && t >= 0) || (!landed && y < 0)
          ? 0
          : ((down ? 0.009 : 0.003) + 0.012 * noise(i + 17)) * (1 - ease(d, 0.5, 1.23));
      const floor = landed ? 0.036 : y;
      const speed = down ? -6 : splash ? 2.1 + u * 3 - d * 16 : 1;
      const heat = splash
        ? 1 - ease(d, 0.1, 1.2)
        : down
          ? 0.48
          : 0.22 + 0.19 * Math.sin(i + age * 6);
      const j = i * 4;
      const soot = !down && !splash && i % 3 !== 0;
      const base = w * (landed ? 2.7 : soot ? 1.54 : 0.68);
      pos.setXYZ(j, x - base, floor, z);
      pos.setXYZ(j + 1, x + base, floor + 0.56 * w, z - base);
      pos.setXYZ(j + 2, x, floor + w, z + base);
      pos.setXYZ(
        j + 3,
        x - (splash ? Math.cos(a) * 2 : 0) * base,
        floor - (landed ? 0 : speed * w * 0.61),
        z - (splash ? Math.sin(a) * 2 : 0) * base,
      );
      for (let k = 0; k < 4; k++) {
        const e = heat * (soot ? 0.024 : k === 3 ? 0.12 : 3.2);
        tint.setXYZ(
          j + k,
          e,
          e * (down ? 0.58 : landed ? 0.054 : 0.16 + u * 0.31),
          e * (down ? 0.19 : 0.023),
        );
      }
    }
    pos.needsUpdate = tint.needsUpdate = true;
  }
}
