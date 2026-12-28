// The grain sampler repeats every 1/.51 metres. Keep its alpha constant
// so the macro colour variation cannot bend the rolled plate joints.
export function ironPaving(grit: Uint8Array, size: number) {
  const out = new Uint8ClampedArray(grit);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const pit = (grit[k + 2]! - grit[k + 3]!) / 128;
      const u = x + 0.5 - size * 0.575,
        v = y + 0.5 - size * 0.575;
      const a = Math.abs(u),
        b = Math.abs(v);
      const edge = Math.min(a, b);
      const line = Math.max(0, 1 - edge / 4.2);
      const bevel = Math.max(0, 1 - Math.abs(edge - 3.1) / 2);
      const dx = a - 10,
        dy = b - 10;
      const r = Math.hypot(dx, dy);
      const bolt = Math.max(0, 1 - Math.abs(r - 3) / 2);
      const socket = Math.max(0, 1 - Math.abs(r - 4.7) / 1.8);
      const slope = 84 * (bevel - socket);
      out[k] = grit[k]! + Math.sign(u) * (dx * bolt * 39 - (a < b ? slope : 0));
      out[k + 1] = grit[k + 1]! + Math.sign(v) * (dy * bolt * 39 - (b <= a ? slope : 0));
      out[k + 2] =
        119 + pit * 72 - line * 223 + bevel * (69 + pit * 58) - socket * 125 + (r < 3 ? 85 : 0);
      out[k + 3] = 128;
    }
  return new Uint8Array(out.buffer);
}
