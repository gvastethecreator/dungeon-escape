// Planks run along world Z. Keep alpha nearly constant: it also displaces
// the grain lookup at room scale, which would bend straight board edges.
export function grimBoards(grain: Uint8Array, size: number) {
  const data = new Uint8ClampedArray(grain);
  const pitch = size / 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (x + y * size);
      const chip = (grain[i + 2]! - 128) / 128;
      const wear = (grain[i + 3]! - 128) / 128;
      const u = (x % pitch) - pitch / 2 + chip * 0.57;
      const joint = Math.max(0, 1 - Math.abs(u) / 2.45);
      const cut = (y + Math.floor(x / pitch) * 97) % size;
      const end = Math.max(0, 1 - Math.min(cut, size - cut) / 1.1);
      const line = grain[4 * x + 2]! - 128;
      data[i] = 128 + (grain[i]! - 128) * 1.7 + Math.sign(u) * joint * 119;
      data[i + 1] = 128 + (grain[i + 1]! - 128) * 0.96;
      data[i + 2] =
        105 +
        chip * 44 +
        line * 0.32 +
        wear * 5 +
        23 * Math.sin(((x * 107 + y * 67) * 2 * Math.PI) / size) -
        124 * Math.max(joint, end * 0.64);
      data[i + 3] = 128 + wear * 3;
    }
  }
  return new Uint8Array(data.buffer);
}
