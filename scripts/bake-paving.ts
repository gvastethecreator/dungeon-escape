// bun scripts/bake-paving.ts <unfilled biome directory> <output biome directory>
// Use the original four floor maps per biome. Bake the courses in stone UV
// space so colour, occlusion, roughness and the tangent slopes turn together.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

const [input, output] = process.argv.slice(2);
if (!input || !output || resolve(input) === resolve(output))
  throw Error("Choose separate source and destination directories");
const n = 512;
const offset = (x: number, y: number) => 3 * (((y + n) % n) * n + ((x + n) % n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function ramp(a: number, b: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Bring opposite edges to their average, only in a narrow strip. The
// derivatives below wrap to the next repeat, even across a chipped edge.
function wrap(data: Uint8Array) {
  for (let k = 0; k < 8; k++) {
    const w = 0.5 * (1 - ramp(0, 8, k));
    for (let i = 0; i < n; i++)
      for (const [a, b] of [
        [offset(i, k), offset(i, n - 1 - k)],
        [offset(k, i), offset(n - 1 - k, i)],
      ]) {
        for (let c = 0; c < 3; c++) {
          const delta = (data[b + c]! - data[a + c]!) * w;
          data[a + c] = Math.round(data[a + c]! + delta);
          data[b + c] = Math.round(data[b + c]! - delta);
        }
      }
  }
}

// Three unequal courses. Cut a short diagonal split in the middle course.
// A whole course wraps before staggering so adjacent repeats share endpoints.
function stone(u: number, v: number) {
  const row = v < 196 ? 0 : v < 351 ? 1 : 2;
  const seam = Math.min(v, Math.abs(v - 196), Math.abs(v - 351), n - v);
  const x = (u + [0, 137, 46][row]!) % n;
  const end = Math.min(x, Math.abs(x - 214), Math.abs(x - 372), n - x);
  const edge = Math.min(end, seam) - 0.48 * Math.max(0, 21 - end - seam);
  const crack = row === 1 && x < 214 ? Math.abs(x * 0.73 + v - 388) * 2.8 : Infinity;
  return {
    border: Math.min(edge, crack),
    tone: Math.sin(row * 9 + (x < 214 ? 2 : x < 372 ? 7 : 1)),
  };
}

for (const mood of ["verdant", "ash"]) {
  const green = mood === "verdant";
  const names = ["floor", "floor-depth", "floor-rough", "floor-normal"];
  const [color, depth, rough, normal] = await Promise.all(
    names.map(async (name) => {
      const { data, info } = await sharp(join(input, mood, name + ".webp"))
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (info.width !== n || info.height !== n || info.channels !== 3)
        throw Error("Expected 512px RGB maps");
      wrap(data);
      return new Uint8ClampedArray(data);
    }),
  );
  const height = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = offset(x, y);
      const a = (2 * Math.PI * x) / n,
        b = (2 * Math.PI * y) / n;
      const drift =
        0.47 * Math.sin(5 * a + 3 * b) +
        0.34 * Math.cos(7 * b - 2 * a) +
        0.19 * Math.sin(13 * a + 8 * b);
      const grit = (rough[k]! - 232) / 30;
      const pits = (depth[k]! - (green ? 207 : 239)) / (green ? 17 : 32);
      const grain = (color[k + 1]! - (green ? 116 : 119)) / 35;
      const u = (x + n + 5 * drift + 1.7 * grit) % n,
        v = (y + n + 3 * Math.sin(4 * a + 2 * b) + 1.8 * pits) % n;
      const { border, tone } = stone(u, v);
      const lip = 1 - ramp(0, 12, border);
      const hollow = 1 - ramp(0, 29, border);
      const stoneHeight =
        0.76 + 0.22 * pits + 0.08 * grit + 0.045 * tone - 0.63 * lip - 0.42 * hollow;
      const bank = green
        ? 0
        : 0.23 * Math.sin(2 * a - 3 * b) + 0.11 * Math.cos(4 * b + a) + 0.09 * grit;
      const fill = 1 - ramp(0.06, 0.53, stoneHeight - 0.28 * drift + 0.11 * grain - bank);
      const moss = ramp(-0.32, 0.4, drift + 0.33 * grit - 0.39 * pits);
      const fleck = green ? 1 + 0.25 * grain + 0.19 * grit : 1 + 0.13 * grain + 0.18 * grit;
      const layer = green
        ? [mix(99, 112, moss), mix(70, 131, moss), mix(45, 55, moss)]
        : [184, 179, 172];
      const shade = 1 + 0.08 * tone - (green ? 0.21 : 0.16) * lip + 0.12 * (hollow - lip);
      const h = mix(stoneHeight, 0.41 + 0.14 * grit + 0.08 * grain - 0.32 * lip, fill);
      height[k / 3] = h;
      for (let c = 0; c < 3; c++) {
        const face = green
          ? mix(color[k + c]!, 124 + 27 * grain, 0.49)
          : mix(color[k + c]!, 129 - 10 * c + 13 * grain + grit * 16, 0.79);
        color[k + c] = mix(face, layer[c]! * fleck, fill) * shade;
        // A settled bank catches more light than bare mortar. Keep a
        // narrow contact line at its foot instead of a black trench.
        depth[k + c] = green ? 182 + h * 34 : 213 + h * 34 + fill * (16 - 11 * lip);
        rough[k + c] = mix(rough[k + c]! - 11, 242 + grit * 11, fill);
      }
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = offset(x, y);
      const dx = height[offset(x - 1, y) / 3]! - height[offset(x + 1, y) / 3]!;
      const dy = height[offset(x, y + 1) / 3]! - height[offset(x, y - 1) / 3]!;
      const nx = normal[k]! - 128 + dx * 58,
        ny = normal[k + 1]! - 128 + dy * 58;
      const gain = 127 / Math.hypot(127, nx, ny);
      normal[k] = 128 + nx * gain;
      normal[k + 1] = 128 + ny * gain;
      normal[k + 2] = 128 + 127 * gain;
    }
  await mkdir(join(output, mood), { recursive: true });
  for (const [i, data] of [color, depth, rough, normal].entries()) {
    wrap(new Uint8Array(data.buffer));
    await sharp(data, { raw: { width: n, height: n, channels: 3 } })
      .webp({ quality: 92, smartSubsample: true })
      .toFile(join(output, mood, names[i] + ".webp"));
  }
}
