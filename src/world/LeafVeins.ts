import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  DoubleSide,
  SRGBColorSpace,
} from "three";

// One blade per UV island, with secondary veins running from the rib
// towards the tip. Share a mip chain between the wall runners and pinnae.
export function leafMaterial() {
  const n = 128;
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4,
        t = y / n,
        u = (x + 0.5) / n - 0.5;
      const r = Math.abs(u);
      const band =
        (t - 0.39 * r - 0.14 * r * r + 0.017 * Math.sin(24 * u) + 0.04 * Math.sign(u)) * 6;
      const secondary = Math.abs(band - Math.round(band));
      const stipple = Math.sin(x * 0.71 + y * 0.54) * Math.cos(y * 0.78 - x * 0.24);
      const fleck = Math.sin(x * 0.26) * Math.sin(y * 0.33 + 0.43 * Math.cos(x)) + 0.18 * stipple;
      const vein =
        r < 0.014 ||
        secondary < 0.036 ||
        (Math.abs(Math.sin(47 * u + 16 * t)) < 0.14 && secondary < 0.28);
      const light =
        (vein ? 222 : 123 + 44 * fleck + 23 * stipple) * (1 - 0.57 * r) * (0.58 + 0.69 * t);
      data[i] = light * (fleck > 0.75 ? 1.49 : 0.88);
      data[i + 1] = light * (fleck < -0.78 ? 0.43 : 1.04);
      data[i + 2] = light * 0.87;
      data[i + 3] = 255;
    }
  const map = new DataTexture(new Uint8Array(data.buffer), n, n);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.userData.environmentPropLinear = true;
  map.needsUpdate = true;
  const material = new MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.81,
    side: DoubleSide,
    emissive: 0x061306,
  });
  material.addEventListener("dispose", () => map.dispose());
  return material;
}
