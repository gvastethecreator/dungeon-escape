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
      const slope = 65 * (bevel - socket);
      out[k] = grit[k]! + Math.sign(u) * (dx * bolt * 39 - (a < b ? slope : 0));
      out[k + 1] = grit[k + 1]! + Math.sign(v) * (dy * bolt * 39 - (b <= a ? slope : 0));
      out[k + 2] =
        112 + pit * 91 - line * 223 + bevel * (45 + pit * 66) - socket * 125 + (r < 3 ? 85 : 0);
      // The raised tread dies away before the rolled joint. Dark pits
      // collect on the trailing edge, the boot side is burnished.
      const z = ((y + 0.5) % 32) - 16;
      const t = ((x + (y % 64 >= 32 ? 16 : 0) + 0.5) % 32) - 16;
      const across = z - Math.abs(t) * 0.76 + 5;
      const cut = Math.min(1, Math.max(0, (edge - 13) / 7), Math.max(0, (13 - Math.abs(t)) / 5));
      const grip = Math.max(0, 1 - Math.abs(across) / 5.2) * cut;
      const slopeY = Math.sign(across) * grip * 168;
      out[k] = out[k]! - slopeY * Math.sign(t) * 0.76;
      out[k + 1] = out[k + 1]! + slopeY;
      out[k + 2] = out[k + 2]! + grip * (across < 0 ? 145 : -115);
      out[k + 3] = 128;
    }
  return new Uint8Array(out.buffer);
}
