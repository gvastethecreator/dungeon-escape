// Bake the joints, bevel and contact stain into the existing grain texture.
// Both renderers use this same height field. Keep opposite borders periodic.
export function kilnPaving(grain: Uint8Array, size: number) {
  const out = new Uint8ClampedArray(grain);
  const depth = new Float32Array(size * size);
  // These fracture centers repeat across the edges. The two closest centers
  // define the chipped edge between slabs, even at a texture seam.
  const centers = [
    [0.14, 0.12],
    [0.38, 0.18],
    [0.69, 0.09],
    [0.93, 0.13],
    [0.04, 0.37],
    [0.27, 0.33],
    [0.63, 0.42],
    [0.85, 0.35],
    [0.17, 0.66],
    [0.46, 0.6],
    [0.72, 0.68],
    [0.94, 0.59],
    [0.29, 0.86],
    [0.49, 0.93],
    [0.81, 0.87],
  ] as const;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const chip = (grain[i * 4 + 2]! - 128) / 128;
      const wear = (grain[i * 4 + 3]! - 128) / 128;
      const u = (x + wear * 6 + chip * 1.75) / size;
      const v = (y - wear * 4.5 + chip * 1.4) / size;
      let first = 1,
        second = 1,
        tint = 0;
      for (const [cx, cy] of centers) {
        const dx = u - cx - Math.round(u - cx);
        const dy = v - cy - Math.round(v - cy);
        const d = dx * dx + dy * dy;
        if (d < first) {
          second = first;
          first = d;
          tint = cy - cx;
        } else if (d < second) second = d;
      }
      const gap = (Math.sqrt(second) - Math.sqrt(first)) * size;
      const seam = Math.max(0, 1 - gap / (9 + chip * 5));
      const lip = Math.max(0, 1 - gap / 20);
      depth[i] = seam * seam * 0.86 + lip * 0.28 + tint * 0.1;
      out[4 * i + 3] = 128 + wear * 32 + tint * 12;
    }
  }
  for (let i = 0; i < depth.length; i++) {
    const x = i % size,
      left = x ? i - 1 : i + size - 1,
      right = x === size - 1 ? i + 1 - size : i + 1;
    const edge = depth[i]!;
    out[i * 4] = 128 + (grain[i * 4]! - 128) * 1.02 + 180 * (depth[right]! - depth[left]!);
    out[i * 4 + 1] =
      128 +
      (grain[i * 4 + 1]! - 128) * 1.02 +
      180 * (depth[(i + size) % depth.length]! - depth[(i + depth.length - size) % depth.length]!);
    out[i * 4 + 2] = 136 + (grain[i * 4 + 2]! - 128) * 0.87 - 151 * edge;
  }
  return new Uint8Array(out.buffer);
}
