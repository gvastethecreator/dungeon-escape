import * as THREE from "three";
import type { WorldPoint } from "../dungeon/gridCollision";

// One texel per grain sample. Eleven walkable lanes fit on either side
// of the player. A nonzero byte records when the ink reaches that joint.
export const INK_SIZE = 1024;
export const GRAIN_SCALE = 0.21;
const scale = GRAIN_SCALE * 256;

export function mapInk() {
  const texture = new THREE.DataTexture(
    new Uint8Array(INK_SIZE * INK_SIZE),
    INK_SIZE,
    INK_SIZE,
    THREE.RedFormat,
  );
  texture.name = "Map ink arrival";
  texture.needsUpdate = true;
  return texture;
}

export function traceInk(
  ink: THREE.DataTexture,
  tile: THREE.DataTexture,
  route: readonly WorldPoint[],
) {
  const pixels = ink.image.data!;
  pixels.fill(0);
  ink.needsUpdate = true;
  if (route.length < 2) return;
  const grain = tile.image.data!;
  const joint = (x: number, z: number) => grain[4 * ((x & 255) + (z & 255) * 256) + 1]!;
  const x0 = Math.floor(route[0]!.x * scale) - INK_SIZE / 2;
  const z0 = Math.floor(route[0]!.z * scale) - INK_SIZE / 2;
  // Snap each lane centre to the nearest fissure, then flood only the
  // connected bevels of the same tile sampled by the surface shader.
  const radius = 24;
  function snap(p: WorldPoint) {
    const x = Math.floor(p.x * scale),
      z = Math.floor(p.z * scale);
    if (
      x - x0 < radius + 2 ||
      z - z0 < radius + 2 ||
      x - x0 >= INK_SIZE - radius - 2 ||
      z - z0 >= INK_SIZE - radius - 2
    )
      return -1;
    let best = Infinity,
      point = -1;
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        const d = i * i + j * j;
        if (d < best && joint(x + i, z + j) >= 70) {
          best = d;
          point = x + i - x0 + (z + j - z0) * INK_SIZE;
        }
      }
    }
    return point;
  }
  const stride = INK_SIZE;
  const steps = [1, -1, stride, -stride, stride + 1, stride - 1, 1 - stride, -1 - stride];
  // Until the flood is complete the ink buffer can store a direction back
  // to the preceding cell. Only visited cells have to be cleared per leg.
  const queue: number[] = [];
  const trail = [snap(route[0]!)];
  for (let i = 1; i < route.length; i++) {
    const start = trail[trail.length - 1]!,
      goal = snap(route[i]!);
    if (start < 0 || goal < 0) break;
    pixels[start] = 1;
    queue.length = 0;
    queue.push(start);
    for (let head = 0; head < queue.length && !pixels[goal]; head++) {
      const here = queue[head]!;
      for (let j = 0; j < steps.length; j++) {
        const next = here + steps[j]!;
        if (pixels[next]) continue;
        const x = next % stride,
          z = Math.floor(next / stride);
        if (x < 2 || x >= stride - 2 || z < 2 || z >= stride - 2 || joint(x + x0, z + z0) < 70)
          continue;
        pixels[next] = j + 1;
        queue.push(next);
      }
    }
    if (!pixels[goal]) {
      for (const cell of queue) pixels[cell] = 0;
      break;
    }
    // If a waypoint led into a side branch, keep only the through route.
    const leg: number[] = [];
    let end = goal;
    while (end !== start && !trail.includes(end)) {
      leg.push(end);
      end -= steps[pixels[end]! - 1]!;
    }
    for (const cell of queue) pixels[cell] = 0;
    trail.length = trail.indexOf(end) + 1;
    trail.push(...leg.reverse());
  }
  if (trail.length < 2) return;
  // The high bit marks wicking along the lip. At a bend allow the
  // ink into the corners of this three-texel footprint as well.
  for (let i = 0; i < trail.length; i++) {
    const cell = trail[i]!;
    const arrival = 1 + Math.floor((126 * i) / trail.length);
    const x = cell % stride,
      z = Math.floor(cell / stride);
    const a = trail[Math.max(0, i - 5)]!,
      b = trail[Math.min(i + 5, trail.length - 1)]!;
    const turn =
      Math.abs(
        (x - (a % stride)) * (Math.floor(b / stride) - z) -
          (z - Math.floor(a / stride)) * ((b % stride) - x),
      ) > 15;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const index = cell + dx + dz * stride;
        const edge = joint(x0 + x + dx, z0 + z + dz);
        if (edge >= 66) {
          if (!pixels[index] || pixels[index]! > 127) pixels[index] = arrival;
        } else if (!pixels[index] && (((!dx || !dz) && edge >= 48) || (turn && edge >= 25)))
          pixels[index] = 128 + arrival;
      }
  }
  // Stencil in the same world texels as the mortar. Leave the route intact.
  const stamp = (i: number, glyph: string[]) => {
    const cell = trail[i]!;
    const x = cell % stride,
      y = Math.floor(cell / stride);
    const mark = 1 + Math.floor((126 * i) / trail.length);
    for (const [row, line] of glyph.entries())
      for (let col = 0; col < line.length; col++) {
        const a = x + row - 4,
          b = y + col + (y > stride / 2 ? -12 : 4);
        if (a < 0 || b < 0 || a >= stride || b >= stride) continue;
        if (line[col] === "#" && !pixels[a + b * stride]) pixels[a + b * stride] = mark;
      }
  };
  if (trail.length > 26)
    stamp(Math.floor(trail.length * 0.24), [
      ".###.",
      "#...#",
      "#...#",
      ".###.",
      "..#..",
      "..###",
      "..#..",
      "..###",
    ]);
  if (trail.length > 55)
    stamp(Math.floor(trail.length * 0.84), [
      "..###..",
      ".#...#.",
      "#######",
      "#.#.#.#",
      "#.#.#.#",
      "#.#.#.#",
      "#.#.#.#",
    ]);
}
