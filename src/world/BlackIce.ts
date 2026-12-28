// Ice plates meet along two intersecting faults. The coarse sample of
// the same periodic grain displaces the finer one in both renderers.
export function blackIce(grain: Uint8Array, size: number) {
  const ice = new Uint8ClampedArray(grain.length);
  const ridge = new Float32Array(size * size);
  for (let i = 0; i < ridge.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    const chip = (grain[i * 4 + 2]! - 128) / 128;
    const snow = (grain[i * 4 + 3]! - 128) / 128;
    const u = (x + y + size + chip * 2 + snow * 5) % size;
    const v = (x - y + size * 2 + size * 0.28 + chip * 1.4 - snow * 4) % size;
    const distance = Math.min(u, size - u, v, size - v);
    const lip = Math.max(0, 1 - distance / (7 + snow * 4)) ** 2;
    ridge[i] = lip;
    ice[4 * i + 2] = 73 + chip * 21 + lip * (225 + snow * 68);
    ice[4 * i + 3] = 125 + snow * 15 + lip * 19;
  }
  for (let i = 0; i < ridge.length; i++) {
    const x = i % size,
      left = x ? i - 1 : i + size - 1,
      right = x === size - 1 ? i + 1 - size : i + 1;
    ice[4 * i] = 128 + (grain[i * 4]! - 128) * 0.24 + 152 * (ridge[left]! - ridge[right]!);
    ice[4 * i + 1] =
      128 +
      (grain[i * 4 + 1]! - 128) * 0.24 +
      152 * (ridge[(i + ridge.length - size) % ridge.length]! - ridge[(i + size) % ridge.length]!);
  }
  return new Uint8Array(ice.buffer);
}
