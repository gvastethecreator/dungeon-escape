// Stagger three unequal courses around the repeating grain. Offset each
// chipped lip by the same wear that erodes its edges, including at the wrap.
export function ashPaving(grit: Uint8Array, size: number) {
  const pixels = new Uint8ClampedArray(grit.length);
  const depth = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const p = 4 * i;
      const stone = (grit[p + 3]! - 128) / 128;
      const chip = (grit[p + 2]! - 128) / 128;
      const u = (y + size + stone * 9 + chip * 2.6) % size;
      const v = (x + size - stone * 7 + chip * 2.7) % size;
      const first = size * 0.404,
        last = size * 0.694;
      const row = v < first ? 0 : v < last ? 1 : 2;
      const seam = Math.min(v, Math.abs(v - first), Math.abs(v - last), size - v);
      const offset = row === 0 ? 0 : row === 1 ? 0.28 : 0.09;
      const span = size * (row === 1 ? 0.55 : 0.44);
      const s = (u + offset * size) % size;
      const end = Math.min(s, Math.abs(s - span), size - s);
      const edge = Math.min(end, seam) - Math.max(0, 13 - seam - end) * 0.64;
      const joint = Math.max(0, 1 - Math.max(0, edge - 0.45) / (6 + stone * 3));
      // A diagonal fracture branches from one corner into a single flag.
      const split =
        row === 1 && s < span
          ? Math.max(0, 1 - Math.abs(s * 0.73 + v - last - 39 + chip * 5) / 2.8)
          : 0;
      const lip = Math.max(joint * joint, split * 0.85);
      depth[i] = lip;
      const tone = (s < span ? 1 : -1) * (row === 1 ? -17 : 13);
      pixels[p + 2] = 139 + tone + 78 * chip - 148 * lip + 170 * joint * (1 - joint);
      pixels[p + 3] = 128 + 32 * stone;
    }
  // Tangent slopes share the same height field in both renderers.
  for (let i = 0; i < depth.length; i++) {
    const x = i % size;
    const dx = depth[x === size - 1 ? i + 1 - size : i + 1]! - depth[x ? i - 1 : i + size - 1]!;
    const dy = depth[(i + size) % depth.length]! - depth[(i + depth.length - size) % depth.length]!;
    pixels[i * 4] = grit[i * 4]! + dx * 190;
    pixels[i * 4 + 1] = grit[i * 4 + 1]! + dy * 190;
  }
  return new Uint8Array(pixels.buffer);
}
