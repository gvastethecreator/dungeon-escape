// Oak joints now come from the floor bake. Run the finer abrasion along
// the boards without bending those joints through the alpha lookup.
export function grimBoards(grain: Uint8Array, size: number) {
  const data = new Uint8ClampedArray(grain.length);
  for (let i = 0; i < data.length; i += 4) {
    const line = grain[(i % (size * 4)) + 2]! - 128;
    data[i] = 128 + (grain[i]! - 128) * 0.72;
    data[i + 1] = 128 + (grain[i + 1]! - 128) * 0.34;
    data[i + 2] = 128 + line * 0.36 + (grain[i + 2]! - 128) * 0.46;
    data[i + 3] = 128;
  }
  return new Uint8Array(data.buffer);
}
