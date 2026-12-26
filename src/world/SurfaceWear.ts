import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";

// One related wall slot for each hanging atlas slot (20–27). Pulleys over
// hoists, a vent below its duct, a leak above a collapsed hull patch, etc.
export const wallBelow: Record<DungeonMoodId, readonly number[]> = {
  ancient: [4, 4, 9, 4, 0, 2, 3, 8],
  frost: [8, 4, 6, 1, 2, 3, 6, 4],
  backrooms: [9, 0, 7, 0, 8, 5, 0, 1],
  molten: [1, 8, 4, 1, 9, 6, 5, 2],
  grim: [8, 1, 2, 3, 1, 7, 9, 4],
  verdant: [3, 5, 5, 5, 1, 4, 3, 3],
  ash: [7, 2, 0, 0, 5, 9, 4, 6],
  iron: [1, 6, 4, 4, 0, 2, 7, 3],
  obsidian: [8, 9, 0, 5, 4, 1, 2, 7],
  sunken: [4, 6, 2, 7, 4, 9, 6, 4],
  fungal: [0, 3, 2, 4, 0, 1, 5, 9],
};

// Powder, oxides and lichen on the broken edges of the contact shadow.
export const deposit: Record<DungeonMoodId, number> = {
  ancient: 0x948154,
  frost: 0xa4c6cb,
  backrooms: 0x927843,
  molten: 0x834422,
  grim: 0x888065,
  verdant: 0x678340,
  ash: 0x9e9585,
  iron: 0x995a36,
  obsidian: 0x765592,
  sunken: 0x417565,
  fungal: 0x82854a,
};

/** Bake one shared mask at scene creation. Leave the original dark core
 * in contact with the object, and break up the rim along short fractures. */
export function weatherContact(texture: THREE.Texture): void {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  const pixels = ctx.getImageData(0, 0, size, size);
  const data = pixels.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (x + size * y) * 4;
      const u = x / size - 0.5,
        v = y / size - 0.5;
      const grit = THREE.MathUtils.euclideanModulo(Math.sin(x * 117 + y * 43) * 9873, 1);
      const r =
        Math.hypot(u, v) + 0.026 * Math.sin(29 * u + 7 * v) + 0.018 * Math.cos(49 * v - 4 * u);
      const lip = 1 - THREE.MathUtils.smoothstep(Math.abs(r - 0.31), 0.035, 0.14);
      const crack = Math.sin(5 * Math.atan2(v, u) + r * 6 + 0.28 * Math.sin(r * 63));
      const chipped = Math.abs(crack) < 0.07 + grit * 0.16;
      const sediment = chipped ? 0 : lip * Math.max(0, grit - 0.39);
      const tone = Math.round(255 * sediment);
      data[k] = data[k + 1] = data[k + 2] = tone;
      data[k + 3] = Math.round(
        Math.min(255, (data[k + 3] ?? 0) * 1.38 + lip * (chipped ? 153 : 70 * grit)),
      );
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
