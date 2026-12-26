import * as THREE from "three";

// One tile for all scales. Red carries turbulent density, green a fractured
// bevel, blue the height of the individual slab, alpha fine grain.
const size = 256;

export function powerGrain() {
  const data = new Uint8Array(size * size * 4);
  const texture = new THREE.DataTexture(data, size, size);
  texture.name = "Fissures and convection";
  const ready = paint(data).then(() => {
    texture.needsUpdate = true;
  });
  return { texture, ready };
}

async function paint(data: Uint8Array) {
  let seed = 87871;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296;
  const grid = Float32Array.from({ length: size * size }, rand);
  function noise(x: number, y: number, n: number) {
    const a = x * n,
      b = y * n;
    const i = Math.floor(a),
      j = Math.floor(b);
    const u = THREE.MathUtils.smoothstep(a - i, 0, 1),
      v = THREE.MathUtils.smoothstep(b - j, 0, 1);
    const mask = n - 1;
    const x0 = i & mask,
      x1 = (i + 1) & mask;
    const y0 = (j & mask) * size,
      y1 = ((j + 1) & mask) * size;
    const blend = THREE.MathUtils.lerp;
    return blend(
      blend(grid[y0 + x0]!, grid[y0 + x1]!, u),
      blend(grid[y1 + x0]!, grid[y1 + x1]!, u),
      v,
    );
  }
  for (let y = 0; y < size; y++) {
    // Keep RNG order across chunks so both backends see the same grain.
    if (y && y % 32 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const fine = noise(u, v, 64) * 0.65 + rand() * 0.35;
      const cloud =
        noise(u, v, 4) * 0.42 +
        noise(u, v, 8) * 0.26 +
        noise(u, v, 16) * 0.16 +
        noise(u, v, 32) * 0.09 +
        fine * 0.07;
      const a = 8 * u + cloud * 0.5 + fine * 0.065,
        b = 8 * v + noise(v, u, 16) * 0.16;
      let first = 10,
        second = 10,
        height = 0;
      for (let j = Math.floor(b) - 1; j <= Math.floor(b) + 1; j++) {
        for (let i = Math.floor(a) - 1; i <= Math.floor(a) + 1; i++) {
          const key = (i & 7) + 8 * (j & 7);
          const d = (a - i - grid[key]!) ** 2 + (b - j - grid[key + 64]!) ** 2;
          if (d < first) {
            second = first;
            first = d;
            height = grid[key + 128]!;
          } else if (d < second) second = d;
        }
      }
      const gap = Math.sqrt(second) - Math.sqrt(first);
      const edge = Math.exp(-gap * 32) * 0.75 + Math.exp(-gap * 6) * 0.25;
      const pixel = 4 * (y * size + x);
      data[pixel] = cloud * 255;
      data[pixel + 1] = edge * 255;
      data[pixel + 2] = height * 255;
      data[pixel + 3] = fine * 255;
    }
  }
}
