import type { PlaneGeometry } from "three";
import { createSeededRandom } from "../core/random";

// Wear through the metallic embroidery to the darker linen below it.
// The two cloth cells also dress books and table runners. Keep the paper,
// stone, oak and iron cells intact and upload the atlas only once.
export function fadeBrocade(source: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, 512, 256);
  const data = pixels.data;
  const rng = createSeededRandom("threadbare");
  // Abraded patches cross the warp. Individual loose threads break up
  // the remaining stitches, especially near the outer seams and hem.
  for (let x = 0; x < 512; x++) {
    const u = x % 256;
    const warp = rng.next();
    const seam = Math.abs(128 - u) > 100;
    const stain = Math.sin(x * 0.107) + 0.6 * Math.sin(x * 0.32);
    for (let y = 0; y < 256; y++) {
      const i = (y * 512 + x) * 4;
      const luma = data[i]! * 0.3 + data[i + 1]! * 0.58 + data[i + 2]! * 0.12;
      const loss =
        0.21 * warp +
        0.33 * rng.next() +
        0.12 * stain +
        0.11 * Math.sin(0.092 * y + 0.052 * x) +
        0.13 * Math.cos(0.08 * y - 0.18 * x) +
        0.22 * (y / 256) ** 3 +
        (seam ? 0.1 : 0);
      const thread = Math.max(0, Math.min(1, (luma - 94) / 55));
      const remaining = Math.max(0.04, Math.min(1, 1.48 - loss * 1.92));
      const dye = luma * 0.72 + 7;
      const flax = (54 + 90 * remaining + 17 * warp) * thread;
      for (let k = 0; k < 3; k++) {
        const base = dye + 0.32 * (data[i + k]! - luma);
        const dust = k === 0 ? 1.12 : k === 1 ? 0.99 : 0.81;
        data[i + k] = (base * (1 - thread) + dust * flax) * (1 - 0.26 * loss);
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

// Remove whole patches from the folded mesh. Tears follow the warp,
// leaving longer strips on either side. Keep the top row on its rings.
export function unravel(sheet: PlaneGeometry, seed: number) {
  const { widthSegments: cols, heightSegments: rows } = sheet.parameters;
  const rng = createSeededRandom("rag/" + seed);
  const index = sheet.index!,
    p = sheet.getAttribute("position");
  const keep: number[] = [];
  const side = seed & 1;
  const split = 0.19 + 0.18 * rng.next();
  const hole = 0.58 + 0.21 * rng.next();
  const notch = 0.22 + 0.18 * rng.next();
  for (let col = 0; col < cols; col++) {
    const u = side ? (col + 0.5) / cols : 1 - (col + 0.5) / cols;
    const cut = Math.max(
      0,
      0.37 - 3.8 * Math.abs(u - split),
      0.24 - 2.2 * Math.abs(u - 0.83),
      0.33 - 1.72 * u,
    );
    const hem = Math.floor(rows * (0.98 - cut - rng.next() * 0.135));
    for (let row = 0; row < hem; row++) {
      const v = (row + 0.5) / rows;
      if (
        u + 1.45 * Math.abs(v - notch) < 0.16 ||
        1 - u + 1.2 * Math.abs(v - 0.57) < 0.15 ||
        Math.abs(u - hole) + 0.34 * Math.abs(v - 0.31) < 0.039 ||
        Math.abs(u - split - 0.1) + 0.46 * Math.abs(v - 0.51) < 0.033
      )
        continue;
      const first = (row * cols + col) * 6;
      const torn = row === hem - 1 && rng.next() < 0.73;
      for (let j = 0; j < (torn ? 3 : 6); j++) keep.push(index.getX(first + j));
    }
    for (let row = 2; row <= hem; row++) {
      const i = row * (cols + 1) + col;
      const end = row === hem;
      p.setXYZ(
        i,
        p.getX(i) + (rng.next() - 0.5) * 0.016,
        p.getY(i) - (end ? 0.12 : 0.025) * rng.next(),
        p.getZ(i) + (rng.next() - 0.5) * (end ? 0.058 : 0.015),
      );
    }
  }
  sheet.setIndex(keep);
}
