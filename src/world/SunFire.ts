import * as THREE from "three";

const ease = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;
const noise = (i: number) => 0.5 + 0.5 * Math.sin(i * 61.12 + Math.cos(i * 23.35) * 7);
const strands = 19,
  levels = 9,
  sides = 16,
  ashes = 174,
  coals = 104,
  coalStart = ashes * 4,
  coalSides = 7,
  coalStride = coalSides + 2,
  sparkIndices = ashes * 12;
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

function fire(count: number) {
  const g = new THREE.BufferGeometry();
  for (const key of ["position", "color"])
    g.setAttribute(
      key,
      new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage),
    );
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

export class SunFire {
  readonly rays = fire(strands * levels * sides);
  readonly ash = fire(coalStart + coals * coalStride);
  constructor() {
    this.ash.material.blending = THREE.NormalBlending;
    const indices: number[] = [];
    for (let i = 0; i < strands; i++)
      for (let j = 0; j < levels - 1; j++)
        for (let k = 0; k < sides; k++) {
          const a = (i * levels + j) * sides + k,
            b = a + (k === sides - 1 ? 1 - sides : 1);
          indices.push(a, b, a + sides, b, b + sides, a + sides);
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

  update(
    t: number,
    height: number,
    body: number,
    camera: THREE.Vector3,
    flash: number,
    light: THREE.Vector3,
    origin: THREE.Vector3,
    opacity: number,
    reduced: boolean,
  ) {
    const p = this.rays.geometry.getAttribute("position"),
      c = this.rays.geometry.getAttribute("color");
    const time = reduced ? 0 : t;
    const drop = reduced ? 1 : ease(t, -0.29, 0.014),
      release = ease(t, 0.065, 0.5);
    const angle = time * 4;
    const eyeHeight = (camera.y - origin.y) / height;
    const projectedX = camera.x - origin.x - (light.x - origin.x) * eyeHeight;
    const projectedZ = camera.z - origin.z - (light.z - origin.z) * eyeHeight;
    this.rays.visible = t < 0.72;
    this.rays.material.opacity = opacity * (reduced ? 0.19 : 1) * (1 - ease(t, 0.09, 0.72));
    const active = !reduced && t > 0.54 ? 3 : strands;
    this.rays.geometry.setDrawRange(0, active * sides * (levels - 1) * 6);
    if (this.rays.visible)
      for (let i = 0; i < active; i++) {
        const u = noise(i + 8),
          a = i * 2.39996 + angle * 0.53;
        const core = i < 3;
        const widthScale = noise(i);
        const energy =
          i === 0 ? 3.6 : i === 1 ? 0.65 : i === 2 ? 0.108 : 0.04 + 0.36 * noise(i + 65) ** 5;
        const delay = core ? 0 : 0.15 * u;
        const on = reduced ? 1 : ease(t, -0.32 + delay, 0.02);
        const part = reduced
          ? 1
          : ease(t, -0.23 + u * 0.1, -0.04 + u * 0.09) * (1 - ease(t, 0.09, 0.32 + u * 0.22));
        for (let j = 0; j < levels; j++) {
          const v = j / (levels - 1);
          const h = 1 - (1 - v) * on;
          let theta = a + 0.2 * Math.sin(h * 5 + time * 5 + i);
          let r = core ? 0 : (0.055 + u * u * 0.97) * (0.4 + 0.6 * h + release * 0.54);
          const width = core
            ? (i === 0 ? 0.056 : i === 1 ? 0.23 : 0.75) * (0.53 + flash * 0.72) * (0.76 + 0.65 * h)
            : 0.003 + widthScale * 0.009;
          if (!core) {
            theta += Math.sin(h * 4.7 + i) * 0.14;
            r *= 1.48 - drop * 0.59;
          }
          const pulse = 0.66 + 0.34 * Math.sin(h * 12 + i * 3 + time * 21);
          const intensity =
            energy *
            pulse *
            (core ? 1 : part) *
            (0.15 + 0.82 * flash + 0.24 * drop) *
            (1 - ease(t, 0.06, 0.27) * 0.68);
          // The column fans out above the creature. Hot air ripples along its edges.
          const bend = 0.024 * (1 - flash) * Math.sin(11 * h - 18 * time);
          const dx = (light.x - origin.x) * h + bend,
            dz = (light.z - origin.z) * h;
          const x = dx + r * Math.cos(theta),
            z = dz + r * Math.sin(theta);
          // Project the eye along the shaft onto this cross-section. Fade
          // through the tangent to zero so the outer wall never draws a seam.
          const eyeX = projectedX - bend,
            eyeZ = projectedZ;
          const inverse = 1 / Math.max(0.01, Math.hypot(eyeX, eyeZ) - width);
          const output = intensity * (0.58 + 0.42 * h) * ease(h, 0, 0.23);
          const hot = !core && i % 5 === 2;
          for (let k = 0; k < sides; k++) {
            const l = (i * levels + j) * sides + k;
            const nx = radialX[k]!,
              nz = radialZ[k]!;
            p.setXYZ(l, x + width * nx, h * height, z + width * nz);
            const facing = Math.max(0, (eyeX * nx + eyeZ * nz - width) * inverse);
            const e = output * facing * facing * (core ? facing * facing : 0.48);
            c.setXYZ(
              l,
              e * 1.61,
              e * (hot ? 0.39 : 0.72 + h * 0.47),
              e * (hot ? 0.04 : 0.14 + h * 0.52),
            );
          }
        }
      }
    p.needsUpdate = c.needsUpdate = true;
    this.ash.visible = t > (reduced ? 0.32 : -0.22);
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
      const age = t - (down ? -0.29 + v * 0.13 : splash ? u * 0.24 : v * 0.69);
      const d = Math.max(0, age);
      const radius = down
        ? 0.16 + u * 0.79
        : splash
          ? 0.14 + (1 - Math.exp(-3 * d)) * (0.26 + v * 1.58)
          : 0.09 + u * 0.43 + d * 0.37;
      const y = down
        ? height * (1 - d * 3.5)
        : splash
          ? body * 0.47 * v + (2.8 + u * 3) * d - 8 * d * d
          : body * 0.51 * (1 - v) + d * (0.55 + u * 1.6);
      const x = radius * Math.cos(a),
        z = radius * Math.sin(a);
      // Droplets flatten at the floor, then cool to pinpricks of red.
      const landed = splash && y < 0.04;
      const w =
        age < 0 || (!landed && y < 0)
          ? 0
          : (0.003 + 0.012 * noise(i + 17)) * (1 - ease(d, 0.5, 1.23));
      const floor = landed ? 0.036 : y;
      const speed = down ? -6 : splash ? 3 + u * 3 - d * 16 : 1;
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
