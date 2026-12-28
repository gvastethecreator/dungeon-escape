import * as THREE from "three";

const ease = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;
const noise = (i: number) => 0.5 + 0.5 * Math.sin(i * 61.12 + Math.cos(i * 23.35) * 7);
const strands = 32,
  levels = 9,
  sides = 5,
  ashes = 174;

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
  readonly ash = fire(ashes * 4);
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
    for (let i = 0; i < ashes * 4; i += 4)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3, i, i + 3, i + 1, i + 1, i + 3, i + 2);
    this.ash.geometry.setIndex(indices);
  }

  update(
    t: number,
    height: number,
    body: number,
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
    this.rays.visible = t < 0.72;
    this.rays.material.opacity = opacity * (reduced ? 0.19 : 1) * (1 - ease(t, 0.09, 0.72));
    // Only the nine layers of the core linger after the outer rays fade.
    const active = !reduced && t > 0.54 ? 9 : strands;
    this.rays.geometry.setDrawRange(0, active * sides * (levels - 1) * 6);
    if (this.rays.visible)
      for (let i = 0; i < active; i++) {
        const u = noise(i + 8),
          a = i * 2.39996 + angle * 0.53;
        const core = i < 9;
        const halo = (i + 1) / 9;
        const widthScale = noise(i);
        const energy = core ? 0.009 + 0.56 * (1 - halo) ** 5 : 0.018 + 0.23 * noise(i + 65) ** 5;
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
            ? 0.011 + halo * halo * (0.32 + flash * 0.6) * (0.62 + 0.65 * h)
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
          const hot = i % 5 === 2;
          for (let k = 0; k < sides; k++) {
            const l = (i * levels + j) * sides + k;
            const q = (tau * k) / sides + theta;
            p.setXYZ(l, x + width * Math.cos(q), h * height, z + width * Math.sin(q));
            const e = intensity * (0.58 + 0.42 * h);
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
    this.ash.visible = !reduced && t > -0.22;
    if (!this.ash.visible) return;
    const pos = this.ash.geometry.getAttribute("position"),
      tint = this.ash.geometry.getAttribute("color");
    this.ash.material.opacity = opacity * (1 - ease(t, 0.98, 1.79));
    for (let i = 0; i < ashes; i++) {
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
