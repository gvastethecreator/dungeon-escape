import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A pair of buckled leather boots, batched once in the same near layer as the hands.
export function createSlideBoots() {
  const parts: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function piece(g: THREE.BufferGeometry, x: number, y: number, z: number, hex: number, angle = 0) {
    g.rotateX(angle).translate(x, y, z);
    const part = g.index ? g.toNonIndexed() : g;
    if (part !== g) g.dispose();
    const normal = part.getAttribute("normal"),
      rgb = [];
    for (let i = 0; i < normal.count; i++) {
      const shade =
        0.77 +
        0.26 * normal.getY(i) +
        0.14 * normal.getX(i) +
        0.06 * Math.sin(Math.floor(i / 6) * 16);
      tint.setHex(hex).multiplyScalar(shade);
      rgb.push(tint.r, tint.g, tint.b);
    }
    part.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
    parts.push(part);
  }
  for (const side of [-1, 1]) {
    const x = side * 0.188 - 0.051,
      z = side * 0.084 - 0.93;
    const shaft = (r: number, l: number, offset: number, color: number, end = r) => {
      piece(
        new THREE.CylinderGeometry(r, end, l, 10),
        x,
        -0.54 + offset * 0.09,
        z + offset,
        color,
        -1.48,
      );
    };
    shaft(0.105, 0.52, 0.51, 0x514138, 0.136);
    for (let j = 0; j < 4; j++)
      shaft(0.119 + j * 0.004, 0.024, 0.417 + j * 0.055, 0x392e26, 0.122 + j * 0.004);
    shaft(0.084, 0.38, 0.198, 0x58321f, 0.114);
    shaft(0.12, 0.054, 0.365, 0x281712);
    shaft(0.119, 0.013, 0.34, 0x915b34);
    piece(
      new THREE.CylinderGeometry(0.076, 0.088, 0.264, 10).scale(1, 1, 0.86),
      x,
      -0.448,
      z,
      0x63361e,
      0.22,
    );
    piece(
      new THREE.SphereGeometry(0.079, 10, 6).scale(1, 0.88, 0.91),
      x,
      -0.343,
      z + 0.038,
      0x75462c,
    );
    piece(new THREE.BoxGeometry(0.127, 0.2, 0.026), x, -0.451, z - 0.071, 0x241714, 0.22);
    for (let j = 0; j < 4; j++) {
      const h = -0.396 - j * 0.031;
      piece(
        new THREE.BoxGeometry(0.099, 0.012, 0.021),
        x,
        h,
        z + 0.103 - j * 0.007,
        0x985f39,
        0.21,
      );
      for (const edge of [-1, 1])
        piece(
          new THREE.BoxGeometry(0.011, 0.011, 0.024),
          x + edge * 0.052,
          h,
          z + 0.093 - j * 0.007,
          0xae8659,
          0.21,
        );
    }
    for (const k of [0, 1]) {
      const t = 0.119 + 0.136 * k;
      shaft(0.101 + k * 0.01, 0.046, t, 0x2c1913);
      const y = -0.432 + k * 0.021;
      piece(new THREE.BoxGeometry(0.059, 0.018, 0.048), x, y, z + t, 0xd49855);
      piece(new THREE.BoxGeometry(0.04, 0.02, 0.029), x, y + 0.002, z + t, 0x482719);
      piece(new THREE.BoxGeometry(0.032, 0.023, 0.007), x - 0.01, y + 0.004, z + t, 0xe2b678);
    }
  }
  const grain = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < grain.length; i += 4) {
    const n = 197 + Math.sin(i * 8.321) * 24 + Math.sin(i * 0.09) * 19;
    grain[i] = grain[i + 1] = grain[i + 2] = n;
    grain[i + 3] = 255;
  }
  const leather = new THREE.DataTexture(grain, 32, 32);
  leather.needsUpdate = true;
  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ vertexColors: true, map: leather }),
  );
  for (const g of parts) g.dispose();
  mesh.name = "Slide boots";
  mesh.visible = false;
  mesh.scale.setScalar(0.31);
  return mesh;
}
