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
      kind === "fire" ? 80 : kind === "streak" || (kind === "smoke" && smoothAlpha) ? 64 : 32,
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
        let g = 255,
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
          alpha = 1 - smooth(d + (n - 0.5) * 0.71, 0.4, 0.68);
        } else if (kind === "glow") {
          alpha = Math.exp(-5 * d * d) * (1 - smooth(d, 0.67, 1));
        } else alpha = 1 - smooth(d, 0.28, 1);
        bytes.set(
          [
            255,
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
