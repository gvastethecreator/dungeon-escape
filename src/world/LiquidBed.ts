import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import type { BiomeId } from "../systems/BiomeIdentity";

const size = 256;
const beds = new Map<string, Uint8Array>();
// RG are signed ripple slopes. B and A hold separate depth layers in ice.
export function* prepareLiquidBed(ice: boolean) {
  const key = ice ? "ice" : "waves";
  const cached = beds.get(key);
  if (cached) return cached;
  const random = createSeededRandom("capillary-waves");
  const data = new Uint8ClampedArray(size * size * 4);
  const pixel = (x: number, y: number) =>
    4 * ((Math.floor(x) & 255) + size * (Math.floor(y) & 255));
  const waves = [
    [3, 7],
    [1, 14],
    [-6, 12],
    [4, 21],
    [7, 28],
    [-8, 34],
    [13, 42],
    [-5, 56],
  ];
  for (let y = 0; y < size; y++) {
    if (y % 8 === 0) yield;
    for (let x = 0; x < size; x++) {
      const k = pixel(x, y),
        u = (x * Math.PI * 2) / size,
        v = (y * Math.PI * 2) / size;
      let dx = 0,
        dy = 0;
      for (const [i, [a, b]] of waves.entries()) {
        const phase =
          u * a! +
          v * b! +
          1.9 * Math.sin(u * ((i % 3) + 1) + v * 2 + i) +
          0.7 * Math.sin(u * 6 - v * 3);
        const slope = Math.sin(phase) * (31 - 2.3 * i);
        dy += slope;
        dx += (slope * a!) / b!;
      }
      data[k] = 128 + dx * 2;
      data[k + 1] = 128 + dy;
      data[k + 2] =
        128 +
        60 * Math.sin(3 * u + Math.sin(v * 5)) +
        42 * Math.sin(9 * v + Math.sin(8 * u) * 2) +
        random.next() * 25;
    }
  }
  if (ice) {
    function score(x: number, y: number, a: number, n: number, layer: number, strength: number) {
      for (let i = 0; i < n; i++) {
        if (layer === 2 && i > 3 && random.next() < 0.024) score(x, y, a + 1, 12, layer + 1, 90);
        a += (random.next() - 0.5) * (layer === 2 ? 0.54 : 0.012);
        x += Math.cos(a) * 0.49;
        y += Math.sin(a) * 0.49;
        const k = pixel(x, y) + layer;
        data[k] = Math.max(data[k]!, strength * (1 - i / n) * (0.58 + 0.42 * random.next()));
      }
    }
    for (let i = 2; i < data.length; i += 4) data[i] = 0;
    for (let i = 0; i < 48; i++)
      score(
        random.next() * size,
        random.next() * size,
        random.next() * 6.28,
        i < 7 ? 200 : 54,
        i < 7 ? 2 : 3,
        i < 7 ? 255 : 110,
      );
    for (let group = 0; group < 12; group++) {
      const cx = random.next() * size,
        cy = random.next() * size;
      for (let i = 0; i < 9; i++) {
        const x = cx + random.next() * 20,
          y = cy + random.next() * 14,
          r = 0.65 + random.next() ** 3 * 2.8;
        for (let j = -4; j <= 4; j++)
          for (let l = -4; l <= 4; l++) {
            const d = Math.hypot(j, l) / r;
            if (d <= 1) data[pixel(x + j, y + l) + 2] = d > 0.62 ? (j + l < 0 ? 245 : 115) : 54;
          }
      }
    }
  }
  const pixels = new Uint8Array(data.buffer);
  beds.set(key, pixels);
  return pixels;
}
export function createLiquidBed(biome: BiomeId) {
  const key = biome === "frost" ? "ice" : "waves";
  const steps = prepareLiquidBed(key === "ice");
  let result = steps.next();
  while (!result.done) result = steps.next();
  const data = result.value;
  const map = new THREE.DataTexture(data, size, size);
  map.name = key;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
