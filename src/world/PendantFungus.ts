import * as THREE from "three";

const { sin, cos } = Math;

// The stalk runs into the ceiling. The cap curls back under its rim
// and the radial folds deepen towards the throat.
export function pendantFungus() {
  const vertices: number[] = [],
    shades: number[] = [],
    faces: number[] = [];
  const profile = [
    [0.34, 1.14, 0x281921],
    [0.21, 0.87, 0x50343a],
    [0.128, 0.55, 0x886853],
    [0.18, 0.39, 0x452134],
    [0.36, 0.33, 0x6a2742],
    [0.59, 0.24, 0x912f54],
    [0.64, 0.23, 0x55223c],
    [0.84, 0.14, 0x7c3343],
    [0.94, 0.105, 0xc56e49],
    [1, 0.079, 0xe6d575],
    [0.985, 0.043, 0xcdff89],
    [0.91, 0.022, 0x86ac48],
    [0.74, 0.015, 0xdffe88],
    [0.33, 0.086, 0x94c745],
    [0.19, 0.125, 0x53642b],
    [0, 0.15, 0x28111c],
  ];
  const tint = new THREE.Color();
  const sides = 72;
  for (let i = 0; i <= sides; i++) {
    const a = (2 * Math.PI * i) / sides;
    const lobe = 0.091 * sin(5 * a) + 0.055 * cos(9 * a) + 0.033 * sin(16 * a);
    const flare = 0.066 * cos(3 * a) + 0.026 * sin(10 * a) + 0.018 * cos(14 * a);
    for (const [j, [radius, h, color]] of profile.entries()) {
      const ridge = j >= 11 && radius > 0 && i % 2 === 1;
      const r = radius * (1 + lobe + (j < 4 ? 0.07 * cos(a * 12) : 0));
      const bend = Math.max(0, h - 0.3);
      const y = h + radius * flare + (ridge ? 0.026 : 0);
      vertices.push(r * cos(a) + 0.29 * bend, y, r * sin(a) - 0.13 * bend);
      const grain = 0.83 + 0.14 * sin(a * 23 + j) + 0.07 * cos(19 * a - j);
      const light =
        j < 9
          ? 0.58 + 0.23 * cos(a * 4 + j * 0.3)
          : ridge
            ? 0.047
            : j <= 10
              ? 0.63
              : 0.24 + 0.11 * cos(5 * a);
      tint.setHex(color).multiplyScalar(grain * light);
      shades.push(tint.r, tint.g, tint.b);
      if (i && j) {
        const p = i * profile.length + j,
          q = p - profile.length;
        faces.push(q - 1, q, p, p, p - 1, q - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3));
  g.setIndex(faces);
  return g;
}
