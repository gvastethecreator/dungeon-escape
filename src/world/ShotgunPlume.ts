import * as THREE from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";

const smooth = THREE.MathUtils.smoothstep;
function hash(x: number, y: number) {
  const n = Math.sin(73.21 * x + 149.37 * y) * 34219;
  return n - Math.floor(n);
}

// Smooth value noise at three scales keeps the edge ragged without single-pixel speckle.
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = smooth(x - i, 0, 1),
    v = smooth(y - j, 0, 1);
  const lerp = THREE.MathUtils.lerp;
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
function turbulence(x: number, y: number) {
  return 0.58 * noise(4 * x, 4 * y) + 0.28 * noise(11 * x, 11 * y) + 0.14 * noise(29 * x, 29 * y);
}

// Bake at load. Both renderers use the same RGBA pixels.
export function plumeMap(
  kind: "fire" | "smoke" | "shadow" | "glow" | "scar" | "streak",
  smoothAlpha = false,
) {
  const side =
      kind === "fire"
        ? 80
        : kind === "streak" || kind === "scar" || (kind === "smoke" && smoothAlpha)
          ? 64
          : 32,
    count = kind === "fire" ? 4 : 1;
  const bytes = new Uint8Array(side * side * count * 4);
  for (let tile = 0; tile < count; tile++) {
    const jets = (
      [
        [2.23 + 0.26 * hash(tile, 1), 0.98, 0.21],
        [0.36 + hash(tile, 2) * 0.65, 0.45 + 0.31 * hash(tile, 3), 0.115],
        [-2.97 + 0.44 * hash(tile, 4), 0.43 + 0.27 * hash(tile, 5), 0.095],
        [1.47 + 0.25 * hash(tile, 6), 0.83, 0.096],
        [-1.95 + hash(tile, 7) * 0.52, 0.71, 0.058],
        [-0.88 + hash(tile, 9) * 0.65, 0.89, 0.115],
        [2.82 + hash(tile, 10) * 0.24, 0.73, 0.064],
      ] as const
    ).map(([angle, len, width]) => ({
      c: Math.cos(angle),
      s: Math.sin(angle),
      len,
      width,
    }));
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const x = ((i + 0.5) * 2) / side - 1,
          y = ((j + 0.5) * 2) / side - 1;
        const d = Math.hypot(x, y);
        const k = ((j * count + tile) * side + i) * 4;
        if (d >= 1) continue;
        const n = turbulence(x + tile * 4, y);
        let alpha = 0;
        let r = 255,
          g = 255,
          b = 255;
        if (kind === "fire") {
          const distortion = 0.19 * (turbulence(y + tile, x) - 0.5);
          let heat = 1.86 - 6.75 * d;
          for (const { c, s, len, width } of jets) {
            const u = (x * c + y * s) / len;
            if (u <= 0 || u >= 1) continue;
            const cross = Math.abs(y * c - x * s + distortion);
            const radius = width * (0.105 + 1.28 * (1 - u) ** 0.8);
            heat = Math.max(heat, 1.46 - 0.96 * u - cross / radius);
          }
          heat += (n - 0.49) * 2.36;
          const halo = Math.exp(-5 * d * d);
          alpha = Math.max(0.12 * halo, smooth(heat, -0.18, 0.28)) * (1 - smooth(d, 0.79, 1));
          g = 53 + 202 * smooth(heat, 0.02, 1);
          b = 9 + 246 * smooth(heat, 0.44, 1.22);
        } else if (kind === "smoke") {
          alpha = smooth(n - 0.64 * d, 0.015, 0.64) * (1 - smooth(d, 0.56, 1));
        } else if (kind === "streak") {
          // A torn central pool, with smaller beads scattered along the impact vector.
          const radius = Math.hypot(x * (1 + 0.44 * y), y + 0.08);
          const pool = 1 - smooth(radius - 0.85 * (n - 0.5), 0.29, 0.61);
          const drops = smooth(noise(9 * x, 6 * y) + 0.23 * y, 0.83, 1.03);
          alpha = Math.max(pool * (0.71 + n * 0.29), drops) * (1 - smooth(d, 0.78, 1));
        } else if (kind === "scar") {
          // Concave break: shadow beneath the upper lip, exposed lower facets
          // and a handful of tapering fissures cutting into the intact stone.
          const grain = hash(i, j);
          const a = Math.atan2(y, x);
          const face = Math.floor(a * 2.86 + 0.55 * n);
          const radius = d + 0.41 * (n - 0.5) + 0.074 * Math.sin(face * 5.23);
          const bowl = 1 - smooth(radius, 0.13, 0.35);
          const bevel = smooth(radius, 0.19, 0.32) * (1 - smooth(radius, 0.36, 0.53));
          const exposed = Math.max(0, Math.cos(face * 0.35 + 1.28));
          let split = 0;
          for (const { c, s, len } of jets) {
            const u = (x * c + y * s) / len;
            if (u < 0.25 || u > 1) continue;
            const v = Math.abs(x * s - y * c + (n - 0.5) * 0.21);
            split = Math.max(split, 1 - smooth(v, 0.002, 0.009 + 0.054 * (1 - u)));
          }
          const grit = 0.72 + 0.41 * grain + 0.15 * Math.sin(17 * face);
          const value =
            (0.08 * bowl + (0.28 + 0.69 * exposed) * bevel + 0.48 * smooth(radius, 0.38, 0.54)) *
            grit;
          r = Math.min(255, Math.round(255 * value * (1 - 0.94 * split)));
          g = r * 0.94;
          b = r * 0.84;
          alpha =
            Math.max(
              split,
              1 - smooth(radius, 0.34, 0.55),
              (0.14 + 0.32 * grain) * (1 - smooth(radius, 0.46, 0.81)),
            ) *
            (1 - smooth(d, 0.8, 1));
        } else if (kind === "glow") {
          alpha = Math.exp(-5 * d * d) * (1 - smooth(d, 0.67, 1));
        } else alpha = 1 - smooth(d, 0.28, 1);
        bytes.set(
          [
            r,
            Math.floor(g / 17) * 17,
            Math.floor(b / 17) * 17,
            smoothAlpha ? Math.round(255 * alpha) : Math.round(7 * alpha) * 36,
          ],
          k,
        );
      }
  }
  const map = new THREE.DataTexture(bytes, side * count, side);
  if (kind === "streak" || smoothAlpha) map.minFilter = map.magFilter = THREE.LinearFilter;
  if (kind === "scar") {
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.anisotropy = 4;
  }
  map.needsUpdate = true;
  map.repeat.x = 1 / count;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createMuzzlePlume() {
  const map = plumeMap("fire");
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
  });
  tagOwnedMaterialTextures(material, [map]);
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(1.31, 1.31), material);
  flash.name = "Shotgun muzzle flash";
  flash.position.z = -0.025;
  // A second, foreshortened volume shoots past the sight along the barrel.
  const jet = new THREE.Mesh(flash.geometry, material);
  jet.position.set(0, 0.013, -0.115);
  jet.scale.setScalar(0.42);
  jet.rotation.z = 1.31;
  flash.add(jet);
  return flash;
}
