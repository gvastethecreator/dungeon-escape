import * as THREE from "three";
import type { UncannyWallPlacement } from "./UncannyWallRuntime";

// Iris centres on a 124-unit square, by open frame. Closed lids, empty
// sockets and non-ocular frames carry zero displacement.
type Mark = [x: number, y: number, radius: number];
const pair = (x: number, y: number, h: number, r = 5): Mark[] => [
  [x - h, y, r],
  [x + h, y, r],
];
const grid = (x: number, y: number, d: number, r: number): Mark[] =>
  [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [x + i * d, y + j * d, r] as Mark));
const portraits = (x: number, y: number, h: number): Mark[][] => Array(4).fill(pair(x, y, h));
const eyes: Record<string, Mark[][]> = {
  "ancestor-portrait-eye-drift": [pair(63, 47, 6), pair(63, 47, 6), [], pair(63, 47, 6)],
  "barred-watch-slit-approach": [[], pair(62, 64, 6, 3), pair(63, 57, 7), pair(62, 60, 6, 3)],
  "masonry-eyelid-blister": [[], [], [[66, 57, 14]], [[65, 56, 6]]],
  "scorched-portrait-face": portraits(62, 50, 8),
  "charred-nest-eyes": [
    [],
    pair(61, 43, 7),
    [
      [55, 42, 5],
      [69, 42, 5],
      [52, 56, 5],
      [65, 56, 5],
      [78, 50, 5],
    ],
    [[66, 57, 5]],
  ],
  "wallpaper-face-emergence": [[], [], pair(58, 58, 11, 6)],
  "fluorescent-human-eyes": [[], pair(60, 61, 14, 8), grid(61, 64, 16, 6), [[82, 66, 6]]],
  "smiling-face-ice-core": [[], pair(64, 55, 6), pair(63, 56, 6), pair(62, 54, 6)],
  "random-gaze-frost-eye": [[], [[46, 61, 17]], [[71, 52, 18]], [[52, 68, 10]]],
  "mushroom-gill-face": [[], [], pair(62, 49, 13, 8)],
  "puffball-human-eyes": [
    [],
    [
      [64, 55, 8],
      [83, 38, 7],
    ],
    grid(63, 56, 20, 8),
    [[63, 55, 6]],
  ],
  "funerary-effigy-face": [[], pair(62, 53, 9), pair(62, 53, 9)],
  "raven-feather-eyes": [
    [],
    [
      [58, 35, 5],
      [40, 48, 4],
      [88, 72, 4],
    ],
    [
      [58, 35, 5],
      [39, 49, 4],
      [47, 44, 4],
      [70, 43, 4],
      [80, 49, 4],
      [33, 57, 4],
      [88, 58, 4],
      [60, 63, 4],
      [43, 70, 4],
      [75, 70, 4],
    ],
    [[85, 69, 4]],
  ],
  "pressure-hatch-face": [[], [], pair(61, 53, 13)],
  "inspection-lens-eyes": [
    [],
    [
      [62, 35, 9],
      [36, 60, 9],
      [87, 60, 9],
    ],
    grid(61, 59, 25, 10),
    [[62, 83, 9]],
  ],
  "cinder-sieve-visage": [[], [[74, 54, 6]], pair(63, 52, 13, 7), [[73, 54, 6]]],
  "shard-reflection-face": [[], pair(63, 53, 15, 7), pair(63, 53, 15, 7)],
  "eye-geode": [
    [],
    [
      [83, 58, 6],
      [45, 74, 6],
    ],
    [
      [51, 39, 7],
      [73, 39, 7],
      [43, 57, 7],
      [61, 61, 7],
      [82, 57, 7],
      [44, 75, 7],
      [78, 75, 7],
      [61, 84, 7],
    ],
    [[62, 61, 7]],
  ],
  "flooded-observation-slit": [[], pair(70, 61, 5), pair(65, 59, 6)],
  "barnacle-eyes": [
    [],
    [
      [76, 33, 7],
      [66, 66, 7],
      [53, 80, 7],
    ],
    [
      [41, 42, 8],
      [60, 35, 8],
      [78, 33, 8],
      [68, 51, 8],
      [83, 47, 8],
      [39, 65, 8],
      [53, 80, 8],
      [67, 66, 8],
      [79, 83, 8],
      [83, 64, 8],
      [52, 58, 8],
    ],
    [[53, 80, 8]],
  ],
  "bark-burl-face": [[], [], pair(64, 51, 10, 6)],
  "eye-seed-pods": [
    [],
    [
      [76, 46, 7],
      [89, 72, 7],
    ],
    [
      [60, 30, 7],
      [40, 41, 7],
      [76, 46, 7],
      [90, 53, 7],
      [35, 62, 7],
      [90, 72, 7],
    ],
  ],
};

// Generate once per wall batch. Sampling each side of the crossfade separately
// avoids dragging one frame's pupils through the next frame's closed lids.
export function wallEyeMask(placements: readonly UncannyWallPlacement[]) {
  const size = 124 * 4;
  const pixels = new Uint8Array(size * size);
  for (const { row, definition } of placements) {
    eyes[definition.id]?.forEach((marks, frame) => {
      for (const [cx, cy, r] of marks) {
        for (let y = cy - r; y <= cy + r; y++)
          for (let x = cx - r; x <= cx + r; x++) {
            const i = (size - 1 - row * 124 - y) * size + frame * 124 + x;
            const w = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - cx, y - cy), r * 0.3, r);
            pixels[i] = Math.max(pixels[i]!, Math.round((255 * w * r) / 18));
          }
      }
    });
  }
  const map = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
