// Two staggered courses of wet flags. Use the existing periodic pores to
// chip the corners and roll the normals over the same dark seams.
export function verdantPaving(grain: Uint8Array, size: number) {
  const out = new Uint8ClampedArray(grain);
  const cut = new Float32Array(size * size);
  const pitch = size / 2;
  for (let i = 0; i < cut.length; i++) {
    const rough = (grain[i * 4 + 2]! - 128) / 128;
    const drift = (grain[i * 4 + 3]! - 128) / 128;
    const v = Math.floor(i / size) + size + 6 * drift + rough * 2;
    const u =
      (i % size) + size + (Math.floor(v / pitch) % 2) * pitch * 0.46 + 8 * drift + rough * 2;
    const dx = Math.abs((u % pitch) - pitch / 2);
    const dy = Math.abs((v % pitch) - pitch / 2);
    const bevel = pitch / 2 - Math.max(dx, dy, (dx + dy + 12) * 0.5);
    const depth = Math.max(0, 1 - Math.max(0, bevel) / (14 + drift * 6));
    cut[i] = depth * depth;
    out[i * 4 + 3] = 128 + drift * 64;
    out[i * 4 + 2] = 117 + rough * 78 - 101 * depth + 32 * Math.sin(depth * 5 + rough * 1.6);
  }
  for (let i = 0; i < cut.length; i++) {
    const x = i % size;
    out[i * 4] =
      grain[i * 4]! +
      188 * (cut[x === size - 1 ? i - size + 1 : i + 1]! - cut[x ? i - 1 : i + size - 1]!);
    out[i * 4 + 1] =
      grain[i * 4 + 1]! +
      188 * (cut[(i + size) % cut.length]! - cut[(i + cut.length - size) % cut.length]!);
  }
  return new Uint8Array(out.buffer);
}
