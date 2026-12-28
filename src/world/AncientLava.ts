import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";

// Match the Ancient floor's 256 texels per tile. Reuse the pixels across
// resident floors, but let each floor own its texture transforms and lifetime.
const size = 256;
let pixels: { stone: Uint8Array; heat: Uint8Array } | undefined;

export function* prepareLava() {
  if (pixels) return pixels;
  const random = createSeededRandom("ancient basalt");
  const stone = new Uint8Array(size * size * 4);
  const heat = new Uint8Array(stone.length);
  const period = 6;
  const seeds = Array.from({ length: period * period }, () => ({
    x: 0.1 + random.next() * 0.8,
    y: 0.1 + random.next() * 0.8,
    shade: random.next(),
  }));
  const wrap = (i: number) => (i + period) % period;
  const tau = (2 * Math.PI) / size;
  for (let y = 0; y < size; y++) {
    if (y % 8 === 0) yield;
    for (let x = 0; x < size; x++) {
      const u = x * tau,
        v = y * tau;
      // Warp the plate boundaries at two scales so the fissures branch and
      // pinch out. Wrap the seed grid so adjoining tiles share every seam.
      const grit = random.next() - 0.5;
      const a =
        ((x + 3 * Math.sin(3 * v + Math.sin(u * 4)) + 0.9 * Math.sin(13 * v + 5 * u) + grit) *
          period) /
        size;
      const b =
        ((y + 4 * Math.sin(2 * u - Math.sin(v * 6)) + 0.8 * Math.cos(17 * u - 9 * v) - grit) *
          period) /
        size;
      const col = Math.floor(a),
        row = Math.floor(b);
      let first = Infinity,
        second = Infinity,
        shade = 0,
        slope = 0;
      for (let j = row - 1; j <= row + 1; j++) {
        for (let i = col - 1; i <= col + 1; i++) {
          const seed = seeds[wrap(i) + period * wrap(j)]!;
          const dx = a - i - seed.x,
            dy = b - j - seed.y;
          const d = dx * dx + dy * dy;
          if (d < first) {
            second = first;
            first = d;
            shade = seed.shade;
            slope = dx - dy;
          } else if (d < second) second = d;
        }
      }
      const gap = ((Math.sqrt(second) - Math.sqrt(first)) * size) / period;
      const flow =
        0.53 + 0.24 * Math.sin(3 * u + 2 * v) + 0.21 * Math.sin(5 * v - 4 * u + Math.cos(3 * u));
      const hot = 1 - THREE.MathUtils.smoothstep(gap, 0.32, 0.9 + flow * 3.1);
      const bevel = 1 - THREE.MathUtils.smoothstep(gap, 1, 6);
      const rock = Math.max(
        9,
        38 +
          22 * shade +
          21 * grit +
          6 * Math.sin(18 * u + 9 * v + 3 * Math.sin(5 * v)) +
          bevel * (slope * 48 - 14),
      );
      const k = (y * size + x) * 4;
      stone[k] = rock * 0.87 + 60 * hot;
      stone[k + 1] = rock * 0.96 + 12 * hot;
      stone[k + 2] = rock * 1.07;
      stone[k + 3] = heat[k + 3] = 255;
      heat[k] = hot * (116 + 139 * flow);
      heat[k + 1] = hot * hot * (34 + 103 * flow);
      heat[k + 2] = hot * hot * flow * 28;
    }
  }
  pixels = { stone, heat };
  return pixels;
}

export function createLavaMaps(sink?: SceneTextureSink) {
  const steps = prepareLava();
  let result = steps.next();
  while (!result.done) result = steps.next();
  const { stone, heat } = result.value;
  function texture(data: Uint8Array, name: string) {
    const map = new THREE.DataTexture(data, size, size);
    map.name = name;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    sink?.register(map);
    return map;
  }
  return { map: texture(stone, "Basalt"), emissiveMap: texture(heat, "Fissures") };
}
