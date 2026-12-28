// Bake the joints, bevel and contact stain into the existing grain texture.
// Both renderers use this same height field. Keep opposite borders periodic.
export function kilnPaving(grain: Uint8Array, size: number) {
  const out = new Uint8ClampedArray(grain);
  const depth = new Float32Array(size * size);
  const pitch = size / 3;
  const row = size / 4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const chip = (grain[i * 4 + 2]! - 128) / 128;
      const wear = (grain[i * 4 + 3]! - 128) / 128;
      const u = x + size + wear * 3 + chip * 1.2;
      const v = y + size + wear * 2 + chip * 0.95;
      const r = Math.floor(v / row) % 4;
      const mortar = Math.min(v % row, row - (v % row));
      const joint = (u + pitch * (r % 2) * 0.43 + Math.sin((v * Math.PI * 8) / size) * 3) % pitch;
      const bevel = Math.min(mortar, joint, pitch - joint);
      depth[i] = Math.max(0, 1 - bevel / (6 + wear * 2)) ** 2;
      // Slight variations within the stone break up the reflected torch pool.
      out[4 * i + 3] = 128 + wear * 24;
    }
  for (let i = 0; i < depth.length; i++) {
    const x = i % size,
      left = x ? i - 1 : i + size - 1,
      right = x === size - 1 ? i + 1 - size : i + 1;
    const edge = depth[i]!;
    out[i * 4] = 128 + (grain[i * 4]! - 128) * 0.78 + 155 * (depth[right]! - depth[left]!);
    out[i * 4 + 1] =
      128 +
      (grain[i * 4 + 1]! - 128) * 0.78 +
      155 * (depth[(i + size) % depth.length]! - depth[(i + depth.length - size) % depth.length]!);
    out[i * 4 + 2] = 138 + (grain[i * 4 + 2]! - 128) * 0.68 - 218 * edge;
  }
  return new Uint8Array(out.buffer);
}
