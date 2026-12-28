// Four irregular slabs repeat across the existing two-metre grain tile.
// The distance to the second closest centre gives a continuous bevel across
// the wrap. Vary the normal slightly on either side to split reflections.
const centres = [
  [0.15, 0.16],
  [0.61, 0.36],
  [0.29, 0.61],
  [0.94, 0.83],
] as const;

export function obsidianPaving(grain: Uint8Array, size: number) {
  const out = new Uint8ClampedArray(grain.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const pit = (grain[i + 2]! - 128) / 128;
      const wear = (grain[i + 3]! - 128) / 128;
      let near = Infinity,
        next = Infinity,
        dx = 0,
        dy = 0;
      for (const [u, v] of centres) {
        const a = (x + pit * 0.8) / size - u;
        const b = (y + wear * 2) / size - v;
        const rx = a - Math.round(a),
          ry = b - Math.round(b);
        const d = rx * rx + ry * ry;
        if (d < near) {
          next = near;
          near = d;
          dx = rx;
          dy = ry;
        } else if (d < next) next = d;
      }
      const seam = Math.max(0, 1 - (next - near) * 34);
      const tilt = 39 + 268 * seam * seam;
      out[i] = 128 + (grain[i]! - 128) * 0.89 + dx * tilt;
      out[i + 1] = 128 + (grain[i + 1]! - 128) * 0.89 + dy * tilt;
      out[i + 2] = 52 + pit * 48 - seam * 150 + 80 * seam * (1 - seam);
      out[i + 3] = 128 + wear * 26;
    }
  }
  return new Uint8Array(out.buffer);
}
