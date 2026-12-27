type Mark = (x: number, z: number, w: number, d: number, yaw: number, color: number) => void;

// Worn paths drift towards corners. Leave gaps between successive marks
// and use the floor's broken contact edge to avoid a straight seam.
export function carpetWear(mark: Mark, p: { x: number; z: number }, dx: number, dz: number) {
  const wear = Math.sin(p.x * 1.75 + p.z * 3.62);
  const angle = Math.atan2(dx, dz);
  if (wear < -0.67) return;
  mark(
    p.x + 0.17 * dx,
    p.z + 0.17 * dz,
    2.58 + wear * 0.35,
    0.83 + 0.19 * wear,
    angle + wear * 0.19,
    0x664729,
  );
  mark(
    p.x + 0.48 * dx + 0.34 * dz,
    p.z + 0.48 * dz - 0.34 * dx,
    1.43,
    0.34,
    angle - 0.12,
    0x49321c,
  );
}
