import * as THREE from "three";

const { sin, cos } = Math;

// One clump, reused at different angles along the foot of the masonry.
// Fold the pinnae on either side of the rib so they catch the overhead light.
export function fernBed(detailed = false) {
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tint = new THREE.Color();
  const uv: number[] = [];
  for (let frond = 0; frond < 9; frond++) {
    const a = frond * 2.4;
    const reach = 0.73 - 0.038 * frond + 0.09 * sin(a);
    const arch = 0.22 + frond * 0.076;
    function vertex(t: number, width: number, lift: number, light: number) {
      const d = reach * (0.36 * t + 0.64 * t * t);
      const h = arch * t * (2.7 - 1.92 * t);
      points.push(d * sin(a) + width * cos(a), h + lift, d * cos(a) - width * sin(a));

      tint
        .setHex(detailed ? (frond % 3 === 0 ? 0x92b444 : 0x62a956) : 0xbad55e)
        .multiplyScalar(light * (0.46 + 2.13 * t) * (0.72 + 0.28 * sin(frond * 7)));
      colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const b = points.length / 3;
      const r = 0.009 - 0.006 * t;
      if (detailed) uv.push(0.5, t, 0.5, t);
      vertex(t, -r, -0.012, 0.61);
      vertex(t, r, -0.012, 1.16);
      if (i) indices.push(b - 2, b - 1, b, b, b - 1, b + 1);
    }
    for (let i = 0; i < 8; i++) {
      for (const side of [-1, 1]) {
        const t = 0.17 + i * 0.1 + side * 0.012;
        const w = side * (0.05 + 0.115 * sin(t * 3.38)) * (1 - 0.025 * frond);
        const tip = 0.114 + 0.029 * cos(i + a);
        const fold = detailed ? 0.034 * sin(i * 3.72 + a + side) : 0;
        const b = points.length / 3;
        vertex(t, 0, -0.009, 0.44);
        vertex(t + 0.007, w * 0.51, 0.009 + fold, 0.65);
        vertex(t + 0.044, w * 0.55, 0.026, 1.54);
        vertex(t + 0.076, w * 0.42, 0.007 - fold, 0.48);
        vertex(t + tip, w, -0.032 + 0.023 * sin(a + i), 1.07);
        if (detailed) uv.push(0.5, 0, 0, 0.43, 0.5, 0.54, 1, 0.38, 0.5, 1);
        indices.push(b, b + 1, b + 2, b + 2, b + 1, b + 4, b, b + 2, b + 3, b + 3, b + 2, b + 4);
      }
    }
  }
  // Shorter, spreading leaves cover the soil beneath the open crowns.
  for (let i = 0; i < 27; i++) {
    const angle = i * 2.4,
      r = 0.11 + (0.38 * ((i * 17) % 53)) / 53;
    const x = r * sin(angle),
      z = r * cos(angle),
      h = 0.08 + 0.05 * cos(i * 4);
    const b = points.length / 3;
    for (const [u, v, y, gain] of [
      [0, 0, -0.013, 0.1],
      [0.37, -0.4, 0.59, 0.48],
      [0.55, 0, 0.88, 1.4],
      [0.46, 0.32, 0.52, 0.71],
      [1, 0, 0.78, 0.84],
    ] as const) {
      points.push(
        x + h * (u * sin(angle) + v * cos(angle)),
        y * h,
        z + h * (u * cos(angle) - v * sin(angle)),
      );
      tint.setHex(0x86983a).multiplyScalar(gain * (0.82 + 0.43 * sin(i)));
      colors.push(tint.r, tint.g, tint.b);
    }
    if (detailed) uv.push(0.5, 0, 0, 0.43, 0.5, 0.54, 1, 0.38, 0.5, 1);
    indices.push(b, b + 1, b + 2, b + 2, b + 1, b + 4, b, b + 2, b + 3, b + 3, b + 2, b + 4);
  }
  const bed = new THREE.BufferGeometry();
  bed.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  bed.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  if (detailed) bed.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  bed.setIndex(indices);
  bed.computeVertexNormals();
  return bed;
}
