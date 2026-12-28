import { shotSurface, type ShotgunRoom } from "./ShotgunSurface";
import * as THREE from "three";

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
    new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      vertexColors: true,
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  constructor() {
    this.mesh.geometry.setAttribute("position", this.pos);
    this.mesh.geometry.setAttribute("color", this.rgb);
    this.mesh.name = "Claw cuts and wet prints";
    this.mesh.material.forceSinglePass = true;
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
  // Five bright lips give a fraction of a beat before the needles break through.
  socket(x: number, z: number, heat: number, angle: number, fade: number) {
    for (let j = 0; j < 3; j++) {
      const a = angle + j * 2.19,
        c = Math.cos(a),
        s = Math.sin(a);
      const y = 0.192;
      const r = 0.055 + heat * 0.034;
      this.strip(
        x + c * r,
        y,
        z - s * r,
        x + c * (r + 0.028) + s * 0.064,
        y + heat * 0.034,
        z - s * (r + 0.028) + c * 0.064,
        c,
        s,
        0.024,
        0.004,
        0xff4814,
        0.36 * fade + heat * 2.5,
      );
      this.strip(
        x + c * r,
        y + 0.001,
        z - s * r,
        x + c * r - s * 0.046,
        y + heat * 0.114,
        z - s * r - c * 0.046,
        c,
        s,
        0.012,
        0.001,
        0xffca73,
        0.16 * fade + heat * heat * 2.25,
      );
    }
  }

  vent(x: number, z: number, kind: "fire" | "ice" | "toxin", time: number, visibility: number) {
    const ice = kind === "ice",
      fire = kind === "fire";
    const color = ice ? 0x98e2ff : fire ? 0xff5914 : 0xa5cf42;
    const core = ice ? 0xcefaff : fire ? 0xffcf68 : 0xe6ff9f;
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4 + x * 1.49 + z,
        c = Math.cos(a),
        s = Math.sin(a);
      const seed = 0.5 + 0.5 * Math.sin(32.4 * j + x);
      const t = time * (0.81 + seed * 0.42) + j * 2.71;
      const pulse = 0.5 + 0.5 * Math.sin(t * (fire ? 7 : ice ? 2 : 4));
      const glow = (0.37 + 0.36 * pulse) * visibility;
      // Branching fissures are static even when the vent sputters.
      let px = x,
        pz = z,
        w = 0;
      for (let k = 1; k <= 5; k++) {
        const r = k * (0.094 + 0.057 * seed),
          lateral = Math.sin(j * 18 + k * 3.8) * 0.084;
        const qx = x + s * r + c * lateral,
          qz = z + c * r - s * lateral;
        const edge = k === 5 ? 0 : 0.009 + 0.019 * seed;
        this.strip(
          px,
          0.021,
          pz,
          qx,
          0.021,
          qz,
          c,
          s,
          w,
          edge,
          color,
          glow * (k % 2 ? 0.54 : 0.96),
        );
        px = qx;
        pz = qz;
        w = edge;
        if (k !== 3) continue;
        const foot = 0.031 + 0.036 * seed;
        if (ice) {
          this.strip(
            px,
            0.022,
            pz,
            px + s * 0.115,
            0.063 + 0.13 * seed,
            pz + c * 0.115,
            c,
            s,
            foot,
            0,
            core,
            glow,
          );
          this.strip(
            px,
            0.023,
            pz,
            px + s * 0.062 - c * 0.09,
            0.05 + 0.052 * seed,
            pz + c * 0.062 + s * 0.09,
            c,
            s,
            foot * 0.69,
            0,
            color,
            glow * 2,
          );
        } else if (fire) {
          const h = 0.061 + (0.12 + 0.14 * seed) * pulse;
          const turn = 0.067 * Math.cos(t * 5);
          this.strip(
            px,
            0.022,
            pz,
            px + c * turn,
            h * 0.62,
            pz - s * turn,
            c,
            s,
            foot,
            foot * 0.6,
            color,
            glow * 3,
          );
          this.strip(
            px + c * turn,
            h * 0.62,
            pz - s * turn,
            px - c * turn * 0.54,
            h,
            pz + s * turn * 0.54,
            c,
            s,
            foot * 0.6,
            0,
            color,
            glow * 2,
          );
          this.strip(
            px,
            0.022,
            pz,
            px + c * turn * 0.8,
            h * 0.52,
            pz - s * turn * 0.8,
            c,
            s,
            foot * 0.46,
            0,
            core,
            glow * 2.5,
          );
        } else {
          const phase = t - Math.floor(t),
            froth = Math.sin(phase * Math.PI);
          const h = 0.025 + phase * phase * 0.31;
          const b = foot * froth;
          this.strip(px, h - b, pz, px, h, pz, c, s, 0, b, color, glow);
          this.strip(px, h, pz, px, h + b, pz, c, s, b, 0, core, glow * 1.56);
        }
      }
    }
  }

  private readonly toe = new THREE.Vector3();
  private readonly ray = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();

  // At eye level the bottom of the frame cuts off the attacker's feet.
  // Let the reflection rake back over the visible paving, closing the
  // fan as the player looks down. Clip the cuts at the first wall.
  strike(
    x: number,
    z: number,
    yaw: number,
    scale: number,
    side: number,
    t: number,
    pitch: number,
    room?: ShotgunRoom,
  ) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const span = THREE.MathUtils.clamp(scale * 0.38, 0.37, 0.56);
    const shallow = 1 - THREE.MathUtils.smoothstep(-pitch, 0.06, 0.53);
    const draw = THREE.MathUtils.smoothstep(t, 0, 0.115);
    const heat = draw * (1 - THREE.MathUtils.smoothstep(t, 0.13, 0.91));
    if (!heat) return;
    this.toe.set(x, (room?.floor ?? 0) + 0.03, z);
    for (let j = -1; j <= 1; j++) {
      const length =
        (1.38 + 1.48 * shallow) * (1 - 0.095 * Math.abs(j) + 0.058 * j) * (0.78 + 0.22 * draw);
      let px = x,
        pz = z,
        last = 0;
      for (let i = 1; i <= 9; i++) {
        const u = i / 9;
        const across =
          side *
          (span +
            j * (0.09 + u * 0.105) +
            u * (1.22 + 0.44 * shallow - 0.86 * u) +
            0.019 * Math.sin(7.8 * i + 3 * j));
        const qx = x + across * c - length * u * s,
          qz = z - across * s - length * u * c;
        if (room) {
          this.ray.set(qx - x, 0, qz - z);
          const distance = this.ray.length() + 0.09;
          if (shotSurface(room, this.toe, this.ray.normalize(), distance, this.normal) <= distance)
            break;
        }
        const width = Math.sin(Math.PI * u) * (0.038 + 0.011 * Math.sin(2.4 * i + j)) * heat;
        const flare = heat * (0.8 + 2.5 * u) * (1 + 0.25 * Math.cos(18 * u + 7 * j));
        this.strip(px, 0.018, pz, qx, 0.018, qz, c, s, last * 1.85, width * 1.85, 0x9e220b, flare);
        this.strip(px, 0.021, pz, qx, 0.021, qz, c, s, last, width, 0xff601b, flare);
        this.strip(px, 0.024, pz, qx, 0.024, qz, c, s, last * 0.48, width * 0.48, 0xffcf74, flare);
        if (i === 6 + j) {
          const h = heat * (0.17 - j * 0.048);
          this.strip(
            qx,
            0.028,
            qz,
            qx + side * c * h * 0.59,
            h,
            qz - side * s * h * 0.59,
            c,
            s,
            h * 0.17,
            0,
            0xff8a28,
            flare,
          );
        }
        last = width;
        px = qx;
        pz = qz;
      }
    }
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
    const tear = THREE.MathUtils.smoothstep(f, 0.53, 0.94);
    const bow = 0.065 * Math.sin(11 * x + 5 * z);
    // The lower bead slumps back onto the print. The upper end recoils with the paw.
    for (let strand = -1; strand <= 1; strand++) {
      let px = x,
        pz = z,
        py = 0.014,
        last = 0.1;
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const sag = Math.sin(u * Math.PI);
        const spread =
          bow * sag + strand * (0.132 - 0.109 * u + 0.023 * sag + 0.029 * Math.sin(sag * 4.1 + x));
        const qx = x + u * dx + c * spread,
          qz = z + u * dz - s * spread;
        const curve = u * (0.33 + 0.67 * u) - 0.087 * sag;
        const y = 0.014 - 0.031 * (1 - u) ** 7 + top * (curve + tear * ((u > 0.5 ? 1 : 0) - curve));
        const width =
          (0.034 + 0.151 * (1 - sag) ** 2 * (1 - 0.5 * u)) *
          (1 - 0.72 * Math.abs(strand)) *
          (1 - tear * u);
        if (i && Math.abs(u - 0.525) > tear * 0.41 && (u <= 0.5 || tear < 0.94)) {
          this.strip(px, py, pz, qx, y, qz, c, s, last, width, strand ? 0x392c27 : 0x100c0a, 1);
          if (!strand)
            this.strip(
              px + c * last * 0.36,
              py + 0.002,
              pz - s * last * 0.36,
              qx + c * width * 0.36,
              y + 0.002,
              qz - s * width * 0.36,
              c,
              s,
              last * 0.46,
              width * 0.46,
              0x5c493e,
              0.78,
            );
        }
        px = qx;
        py = y;
        pz = qz;
        last = width;
      }
    }
  }
  dispose() {
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
