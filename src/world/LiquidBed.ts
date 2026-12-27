import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import type { BiomeId } from "../systems/BiomeIdentity";

// One seamless bed. Alpha carries local silt height, not transparency.
const size = 256;
const beds = new Map<BiomeId, Uint8Array>();
function bakeBed(biome: BiomeId) {
  const ice = biome === "frost",
    slime = biome === "fungal";
  const random = createSeededRandom("sediment/" + biome);
  const data = new Uint8Array(size * size * 4);
  const noise = Array.from({ length: 64 * 64 }, () => random.next());
  function grain(x: number, y: number, n: number) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = THREE.MathUtils.smoothstep(x - i, 0, 1),
      v = THREE.MathUtils.smoothstep(y - j, 0, 1);
    const at = (a: number, b: number) => noise[(a & (n - 1)) + 64 * (b & (n - 1))]!;
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u),
      THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u),
      v,
    );
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        k = 4 * (x + y * size);
      const grit = grain(u * 64, v * 64, 64);
      const silt = grain(16 * u, 16 * v, 16);
      const cloud = grain(4 * u + silt * 0.4, 4 * v + silt * 0.4, 4);
      const h = 0.42 * cloud + 0.32 * silt + 0.2 * grit + 0.06 * random.next();
      const fleck = THREE.MathUtils.smoothstep(h, 0.6, 0.78);
      const vein = ice ? Math.max(0, 1 - Math.abs(cloud + silt * 0.06 - 0.56) * 65) : 0;
      const value = ice ? 44 + 61 * h + 46 * vein : 26 + 35 * h + 12 * grit;
      data[k] = value * (ice ? 0.74 : slime ? 0.83 : 0.41) + fleck * 23;
      data[k + 1] = value * (slime ? 1.05 : 0.93) + fleck * (slime ? 33 : 16);
      data[k + 2] = value * (ice ? 1.12 : slime ? 0.59 : 1.23);
      data[k + 3] = 255 * h;
    }
  // Veined leaves, iron flakes, spores or ash in the sediment.
  const leaves = biome === "verdant" || biome === "sunken";
  for (let i = 0; i < (leaves ? 46 : 190); i++) {
    const x = random.next() * size,
      y = random.next() * size,
      a = random.next() * 6.28;
    const len = (leaves ? 2.8 : 1.2) * (0.4 + random.next());
    for (let j = -5; j <= 5; j++)
      for (let l = -5; l <= 5; l++) {
        const along = (l * Math.cos(a) + j * Math.sin(a)) / len;
        const across = (j * Math.cos(a) - l * Math.sin(a)) / len;
        if (Math.abs(along) + Math.abs(across) * (leaves ? 2 : 1) > 1) continue;
        const k = 4 * (((Math.floor(x) + l) & 255) + size * ((Math.floor(y) + j) & 255));
        const tint = ice ? 180 : biome === "ash" ? 100 : slime ? 109 : leaves ? 91 : 70;
        data[k] = tint + (biome === "iron" ? 62 : 0);
        data[k + 1] = tint * (slime ? 1.35 : leaves ? 0.78 : 1);
        data[k + 2] = tint * (ice ? 1.13 : leaves || slime ? 0.33 : 0.83);
      }
  }
  return data;
}
export function createLiquidBed(biome: BiomeId) {
  let data = beds.get(biome);
  if (!data) {
    data = bakeBed(biome);
    beds.set(biome, data);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.name = biome + " sediment";
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}
