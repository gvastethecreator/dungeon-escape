// Ice plates meet along two intersecting faults. The coarse sample of
// the same periodic grain displaces the finer one in both renderers.
export function blackIce(grain: Uint8Array, size: number) {
  const ice = new Uint8ClampedArray(grain.length);
  const wave = Array.from(
    { length: size },
    (_, i) =>
      size *
      (0.046 * Math.sin((i * 2 * Math.PI) / size) + 0.016 * Math.sin((i * 10 * Math.PI) / size)),
  );
  const ridge = new Float32Array(size * size);
  for (let i = 0; i < ridge.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    const chip = (grain[i * 4 + 2]! - 128) / 128;
    const snow = (grain[i * 4 + 3]! - 128) / 128;
    const u = (x + y + size + wave[x]! + chip * 2 + snow * 5) % size;
    const v = (x - y + wave[y]! + size * 2 + size * 0.28 + chip * 1.4 - snow * 4) % size;
    const distance = Math.min(u, size - u, v * 2.75, (size - v) * 2.75);
    const lip = Math.max(0, 1 - distance / Math.max(3, 19 + snow * 15 + chip * 6)) ** 2;
    ridge[i] = lip;
    ice[4 * i + 2] = 27 + chip * 27 + lip * (97 + snow * 67 + chip * 36);
    ice[4 * i + 3] = 125 + snow * 15 + lip * 9;
  }
  for (let i = 0; i < ridge.length; i++) {
    const x = i % size,
      left = x ? i - 1 : i + size - 1,
      right = x === size - 1 ? i + 1 - size : i + 1;
    ice[4 * i] = 128 + (grain[i * 4]! - 128) * 0.53 + 81 * (ridge[left]! - ridge[right]!);
    ice[4 * i + 1] =
      128 +
      (grain[i * 4 + 1]! - 128) * 0.53 +
      81 * (ridge[(i + ridge.length - size) % ridge.length]! - ridge[(i + size) % ridge.length]!);
  }
  return new Uint8Array(ice.buffer);
}
