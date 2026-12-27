// bun scripts/grade-biome-covers.ts originals.json output-dir [biome]
// The manifest maps biome IDs to ungraded local images, outside public/.
import sharp from "sharp";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Small RGB gains applied to midtones, fading to neutral at the light sources.
const grades: Record<string, [number, number, number]> = {
  ancient: [0.97, 1, 1.04],
  molten: [1.06, 0.94, 0.9],
  frost: [0.93, 1.04, 1.16],
  grim: [0.98, 1.03, 0.86],
  verdant: [0.88, 1.05, 0.84],
  ash: [1.02, 1, 0.96],
  iron: [0.98, 1, 1.04],
  obsidian: [1.03, 0.96, 1.06],
  sunken: [0.81, 1.09, 1.05],
  fungal: [1.05, 0.97, 1.06],
  backrooms: [1.04, 1, 0.91],
};

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

async function finish(input: string, gain: number[]) {
  const {
    data,
    info: { width, height },
  } = await sharp(input)
    .resize(1920, 1080)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { width, height, channels: 3 as const };
  const highlights = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const strength = smooth(136, 228, Math.max(data[i], data[i + 1], data[i + 2]));
    for (let k = 0; k < 3; k++) highlights[i + k] = Math.round(data[i + k] * strength);
  }
  const glow = await sharp(highlights, { raw }).blur(16).raw().toBuffer();
  let seed = 17;
  function grain() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  }
  for (let i = 0; i < data.length; i += 3) {
    const x = ((i / 3) % width) / width - 0.5,
      y = Math.floor(i / 3 / width) / height - 0.5;
    const vignette = 1 - 0.165 * smooth(0.11, 0.47, x * x + y * y);
    const light = Math.max(data[i], data[i + 1], data[i + 2]);
    const tint = 1 - smooth(105, 238, light);
    const noise = (grain() + grain()) * 2.5;
    for (let k = 0; k < 3; k++) {
      const color = data[i + k] * (1 + (gain[k] - 1) * tint);
      const value = (color + glow[i + k] * 0.19) * vignette + noise;
      data[i + k] = Math.round(Math.max(2, Math.min(255, value)));
    }
  }
  for (let quality = 88; quality >= 60; quality -= 4) {
    const image = await sharp(data, { raw })
      .webp({ quality, effort: 5, smartSubsample: true })
      .toBuffer();
    if (image.length < 300_000) return image;
  }
  throw new Error("Cover exceeds 300 KB: " + input);
}

const [manifest, dir, only] = process.argv.slice(2);
const files: Record<string, string> = JSON.parse(await readFile(manifest, "utf8"));
await mkdir(dir, { recursive: true });
for (const [id, gain] of Object.entries(grades)) {
  if (only && id !== only) continue;
  const cover = await finish(files[id], gain);
  await writeFile(join(dir, id + "-main.webp"), cover);
  console.log(id, cover.length);
}
