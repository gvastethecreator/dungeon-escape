import * as THREE from "three";

// Local -Y follows the runner. A creased blade twists away from each node,
// with a narrow midrib and two shorter lobes either side of the tip.
export function trailingIvy(detailed = false) {
  const { cos, sin } = Math;
  const nodes = Array.from(
    { length: 11 },
    (_, i) =>
      new THREE.Vector3(
        0.037 * sin(i * 0.85) + 0.014 * sin(i * 2.6),
        -i / 10,
        i === 0 ? -0.027 : 0.026 + 0.012 * cos(i * 1.4),
      ),
  );
  const stem = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(nodes), 20, 0.009, 4, false);
  const positions = [...stem.attributes.position.array];
  const indices = [...stem.index!.array];
  const tint = new THREE.Color();
  const colors: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < stem.attributes.position.count; i++) {
    uv.push(0.5, 0.24);
    tint.setHex(0x716432).multiplyScalar(0.64 + 0.22 * cos(i * 1.57));
    colors.push(tint.r, tint.g, tint.b);
  }
  stem.dispose();
  for (let i = 1; i < nodes.length; i++) {
    const side = i % 2 ? 1 : -1;
    const a = side * (0.97 + 0.37 * cos(i * 7.79));
    const size = (0.28 - i * 0.013) * (1 + 0.16 * sin(i * 4));
    const node = nodes[i]!;
    const base = positions.length / 3;
    const widths = [0.025, 0.34, 0.29, 0.45, 0.21, 0.23, 0.09, 0];
    for (const [j, w] of widths.entries()) {
      const t = j / 7;
      for (const [k, v] of [-1, -0.055, 0, 0.055, 1].entries()) {
        const u = v * w * (detailed ? 1 + 0.13 * sin(i * 7 + j * 3 + v) : 1);
        uv.push(0.5 + v * 0.49, t);
        const along = t + (j === 1 ? -0.11 : 0) * Math.abs(v);
        const bend =
          0.21 * sin(t * 2.6) + 0.19 * t + u * (0.22 * sin(i) - 0.4 * t) - Math.abs(u) * 0.26;
        positions.push(
          node.x + size * (sin(a) * along + cos(a) * u),
          node.y + size * (-cos(a) * along + sin(a) * u - 0.26 * t * t),
          node.z + size * (bend + (detailed ? u * 0.58 * cos(i * 6.9) : 0)),
        );
        tint
          .setHex(k === 2 ? 0xb8c451 : k === 0 || k === 4 ? 0x719833 : 0x3c742c)
          .multiplyScalar((0.53 + t * 0.51) * (0.82 + 0.28 * cos(i * 5.7) + 0.14 * v));
        colors.push(tint.r, tint.g, tint.b);
        if (j && k) {
          const p = base + j * 5 + k;
          indices.push(p - 6, p - 1, p, p, p - 5, p - 6);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  if (detailed) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
