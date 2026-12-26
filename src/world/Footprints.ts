import * as THREE from "three";

// Reuse the torn profiles as the player turns. Only the distance, scale
// and orientation of a curl change on a step.
export const GUST_COUNT = 12;
const curls = Array.from({ length: GUST_COUNT }, (_, phase) =>
  Array.from({ length: 20 }, (_, j) => {
    const i = j + 1,
      u = i / 20,
      theta = u * (4.7 + 1.23 * Math.sin(phase));
    return {
      span: 0.43 * (1 - 0.35 * u) * Math.sin(theta),
      offset: 0.15 * u,
      ahead: 2.15 * u - 0.81 + 0.13 * Math.sin(theta),
      lift: (0.168 + 0.063 * Math.sin(phase * 3.2)) * (1 - Math.cos(theta)) * (1 - 0.29 * u),
      ripple: 0.035 + 0.021 * Math.sin(i * 4 + phase),
      taper: 0.225 * Math.sin(Math.PI * u) * (0.83 + 0.37 * Math.sin(i * 3.5 + phase)),
      fray: 0.36 - 0.31 * Math.cos(i * 4.1 + phase),
    };
  }),
);

// Strip colours come from a fixed palette. Linearize each swatch once.
const palette = new Map<number, THREE.Color>();
function pigment(hex: number) {
  let rgb = palette.get(hex);
  if (!rgb) {
    rgb = new THREE.Color(hex);
    palette.set(hex, rgb);
  }
  return rgb;
}

// A single unlit batch for cuts and wet contact highlights. The widths
// taper to the actual point of contact instead of scaling a box.
export class Footprints {
  private count = 0;
  private readonly pos = new THREE.BufferAttribute(new Float32Array(24576 * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly rgb = new THREE.BufferAttribute(
    new Float32Array(this.pos.array.length),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  private readonly tint = new THREE.Color();
  readonly mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }),
  );
  constructor() {
    this.mesh.geometry.setAttribute("position", this.pos);
    this.mesh.geometry.setAttribute("color", this.rgb);
    this.mesh.name = "Claw cuts and wet prints";
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  begin() {
    this.count = 0;
  }
  end() {
    this.mesh.geometry.setDrawRange(0, this.count);
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const attr of [this.pos, this.rgb]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * 3);
      attr.needsUpdate = true;
    }
  }
  private point(x: number, y: number, z: number, energy: number) {
    this.pos.setXYZ(this.count, x, y, z);
    this.rgb.setXYZ(this.count++, this.tint.r * energy, this.tint.g * energy, this.tint.b * energy);
  }
  private strip(
    x: number,
    y: number,
    z: number,
    xx: number,
    yy: number,
    zz: number,
    c: number,
    s: number,
    a: number,
    b: number,
    color: number,
    energy: number,
  ) {
    if (this.count + 6 > this.pos.count) return;
    this.tint.copy(pigment(color));
    this.point(x - c * a, y, z + s * a, energy * 0.47);
    this.point(x + c * a, y, z - s * a, energy);
    this.point(xx - c * b, yy, zz + s * b, energy * 0.64);
    this.point(xx - c * b, yy, zz + s * b, energy * 0.64);
    this.point(x + c * a, y, z - s * a, energy);
    this.point(xx + c * b, yy, zz - s * b, energy * 0.91);
  }
  gust(
    x: number,
    z: number,
    dx: number,
    dz: number,
    side: number,
    phase: number,
    size: number,
    heat: number,
  ) {
    const profile = curls[phase]!;
    // Begin on the flagstone and roll the crest back toward the wake.
    for (let layer = 0; layer < 3; layer++) {
      let px = x - 0.81 * size * dx,
        pz = z - 0.81 * size * dz,
        py = 0.035,
        w = 0;
      for (let i = 0; i < profile.length; i++) {
        const shape = profile[i]!;
        const span = side * (shape.offset + size * shape.span),
          ahead = size * shape.ahead;
        const qx = x + dx * ahead + dz * span,
          qz = z + dz * ahead - dx * span;
        const h = shape.ripple + size * shape.lift + 0.004 * layer;
        const b = size * shape.taper * (1 - 0.39 * layer);
        // The lifting side carries darker earth. Shreds break off near the
        // crest instead of leaving a bright outline suspended in the air.
        if (layer === 0 && i < 15 && this.count + 6 <= this.pos.count) {
          this.tint.copy(pigment(0xb76924));
          this.point(px, py, pz, heat * 0.84);
          this.point(qx, h, qz, heat);
          this.point(px - 0.22 * size * dx, py * shape.fray, pz - 0.22 * size * dz, heat * 0.34);
          this.point(px - 0.22 * size * dx, py * shape.fray, pz - 0.22 * size * dz, heat * 0.34);
          this.point(qx, h, qz, heat);
          this.point(qx - 0.32 * size * dx, h * shape.fray, qz - 0.32 * size * dz, heat * 0.19);
        }
        this.strip(
          px,
          py,
          pz,
          qx,
          h,
          qz,
          dz,
          dx,
          w,
          b,
          layer === 0 ? 0x8e4a17 : layer === 1 ? 0xdd8526 : 0xffca62,
          heat,
        );
        w = b;
        px = qx;
        pz = qz;
        py = h;
      }
    }
  }
  lip(x: number, z: number, theta: number, r: number, next: number, delta: number, power: number) {
    const c = Math.cos(theta),
      s = Math.sin(theta);
    const a = x + c * r,
      b = z + s * r,
      aa = x + Math.cos(theta + delta) * next,
      bb = z + Math.sin(theta + delta) * next;
    const height = power * (0.076 + 0.038 * Math.sin(18 * theta));
    this.strip(a, 0.01, b, aa, 0.01, bb, c, -s, 0.09, 0.09, 0x070511, power);
    this.strip(a, height, b, aa, height, bb, c, -s, 0.067, 0.067, 0x201823, power);
    this.strip(
      a,
      height + 0.004,
      b,
      aa,
      height + 0.004,
      bb,
      c,
      -s,
      0.014,
      0.007,
      0xffecc5,
      power * Math.max(0.04, 0.21 + 0.41 * Math.sin(theta * 13) + 0.32 * Math.cos(theta * 33)),
    );
  }
  scratch(x: number, z: number, yaw: number, t: number, side: number) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cool = 1 - THREE.MathUtils.smoothstep(t, 0.05, 0.68);
    const w = 1 - THREE.MathUtils.smoothstep(t, 0.56, 1.04);
    for (let j = -1; j <= 1; j++) {
      const length =
        (0.45 + 0.12 * (1 - Math.abs(j)) + 0.05 * j * side) *
        THREE.MathUtils.smoothstep(t, 0, 0.13);
      let px = x + 0.083 * c * j,
        pz = z - 0.083 * s * j,
        last = 0;
      for (let i = 1; i <= 7; i++) {
        const u = i / 7;
        const turn =
          j * (0.083 + 0.048 * u) +
          side * 0.33 * u * u +
          0.012 * Math.sin(i * 4.7 + j * 8 + x * 18);
        const qx = x + turn * c + length * s * u,
          qz = z - turn * s + length * c * u;
        const width = (0.019 + 0.009 * Math.sin(i * 2.1 + z)) * Math.sin(u * Math.PI) * w;
        this.strip(px, 0.011, pz, qx, 0.011, qz, c, s, last * 1.64, width * 1.64, 0x0c0706, 1);
        this.strip(px, 0.014, pz, qx, 0.014, qz, c, s, last, width, 0xc33e11, 0.036 + 0.82 * cool);
        const heat = cool * cool * (0.4 + 1.4 * u) * (0.68 + 0.32 * Math.sin(j * 31 + i * 26));
        if (heat > 0)
          this.strip(px, 0.016, pz, qx, 0.016, qz, c, s, last * 0.49, width * 0.49, 0xffbc58, heat);
        last = width;
        px = qx;
        pz = qz;
      }
    }
  }
  paw(x: number, z: number, yaw: number, t: number) {
    const w = 1 - THREE.MathUtils.smoothstep(t, 0.35, 1.04);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let j = -2; j <= 2; j++) {
      const pad = j === -2;
      const f = pad ? -0.041 : 0.071 + 0.048 * Math.cos((j - 0.5) * 1.6),
        l = pad ? 0 : (j - 0.5) * 0.075;
      const mx = x + c * l + s * f,
        mz = z - s * l + c * f;
      let px = 0,
        pz = 0;
      for (let i = 0; i <= 9; i++) {
        const a = (i * 6.28318) / 9;
        const across = Math.cos(a) * (pad ? 0.147 : 0.044) * w;
        const along = Math.sin(a) * (pad ? 0.12 : 0.084) * w * (0.86 + 0.14 * Math.sin(a * 3));
        const qx = mx + c * across + s * along,
          qz = mz - s * across + c * along;
        if (i && this.count + 3 <= this.pos.count) {
          this.tint.copy(pigment(0x080405));
          this.point(mx, 0.013, mz, 1);
          this.point(px, 0.013, pz, 1);
          this.point(qx, 0.013, qz, 1);
          if (i === 2 || i === 3 || i === 7)
            this.strip(
              px,
              0.015,
              pz,
              qx,
              0.015,
              qz,
              s,
              -c,
              0.014 * w,
              0.007 * w,
              0xc6bbaf,
              (i === 2 ? 0.78 : 0.34) * w,
            );
        }
        px = qx;
        pz = qz;
      }
    }
  }
  tar(x: number, z: number, dx: number, dz: number, top: number, yaw: number, f: number) {
    if (f >= 1 || dx * dx + dz * dz > 1.2) return;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let px = x,
      pz = z,
      py = 0.014,
      last = 0.076;
    for (let i = 1; i <= 9; i++) {
      const u = i / 9;
      const tear = THREE.MathUtils.smoothstep(f, 0.69, 1);
      const curve = 0.089 * Math.sin(u * Math.PI) * Math.sin(11 * x + 5 * z);
      const qx = x + u * dx + c * curve,
        qz = z + u * dz - s * curve;
      const neck = 1 - Math.sin(u * Math.PI);
      const y = 0.016 + top * (u * u * u * (1 - tear) + tear * u * 0.36);
      const width = 0.012 + 0.085 * neck * neck * (1 - 0.5 * u) + 0.011 * (1 - f);
      if (Math.abs(u - 0.52) > tear * 0.5) {
        this.strip(px, py, pz, qx, y, qz, c, s, last, width, 0x130e12, 1);
        if (i !== 5 && i !== 6)
          this.strip(
            px + c * last * 0.72,
            py + 0.003,
            pz - s * last * 0.72,
            qx + c * width * 0.72,
            y + 0.003,
            qz - s * width * 0.72,
            c,
            s,
            0.011,
            0.006,
            0xd6cac0,
            i === 2 || i === 8 ? 0.91 : 0.21,
          );
      }
      px = qx;
      py = y;
      pz = qz;
      last = width;
    }
  }
  dispose() {
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
