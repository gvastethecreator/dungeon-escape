import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Supply } from "../game/ItemRules";

// A single draw per rigid part. Exchange these stand-ins at the model boundary.
function carving() {
  const parts: THREE.BufferGeometry[] = [];
  function piece(shape: THREE.BufferGeometry, tint: number, x: number, y: number, z: number) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    const c = new THREE.Color(tint);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    const normals = geo.attributes.normal;
    for (let i = 0; i < colors.length; i += 3) {
      const l = 0.72 + 0.24 * normals.getY(i / 3) - 0.13 * normals.getX(i / 3);
      colors[i] = c.r * l;
      colors[i + 1] = c.g * l;
      colors[i + 2] = c.b * l;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geo.translate(x, y, z));
  }
  function mesh(name: string) {
    const geometry = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    const result = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    result.name = name;
    return result;
  }
  return { piece, mesh };
}
const gold = 0xffbc50,
  brass = 0x98602d,
  ebony = 0x251617;
export function supplyModel(kind: Supply) {
  const { piece, mesh } = carving();
  const box = (t: number, x: number, y: number, z: number, a: number, b: number, c: number) =>
    piece(new THREE.BoxGeometry(a, b, c), t, x, y, z);
  const ring = (t: number, y: number, r: number, h: number) =>
    piece(new THREE.CylinderGeometry(r, r, h, 12), t, 0, y, 0);
  if (kind === "shell") {
    ring(0xce2111, 0, 0.067, 0.31);
    ring(0x7a1712, 0.149, 0.069, 0.012);
    ring(ebony, 0.157, 0.048, 0.006);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      box(
        i % 2 ? 0xf75923 : 0x8b1513,
        0.065 * Math.sin(a),
        0.015,
        0.065 * Math.cos(a),
        0.006,
        0.24,
        0.006,
      );
    }
    ring(gold, -0.146, 0.071, 0.084);
    ring(brass, -0.166, 0.072, 0.007);
    ring(gold, -0.192, 0.079, 0.011);
  } else if (kind === "shell-box") {
    box(0x487535, 0, 0, 0, 0.46, 0.27, 0.24);
    box(0x223d19, 0, 0.1, 0, 0.465, 0.013, 0.246);
    box(0x7a9f40, 0, 0.13, 0, 0.472, 0.05, 0.25);
    for (const side of [-1, 1]) {
      box(0xede3ae, 0.232 * side, -0.018, 0, 0.006, 0.13, 0.206);
      box(0x233d1e, 0.236 * side, -0.018, 0, 0.005, 0.081, 0.18);
      box(0xf9d79b, 0, -0.018, 0.121 * side, 0.45, 0.132, 0.006);
      box(0x20421a, 0, -0.018, 0.125 * side, 0.336, 0.11, 0.006);
      for (const x of [-0.096, -0.032, 0.032, 0.096]) {
        box(0xe24224, x, -0.009, 0.131 * side, 0.037, 0.066, 0.006);
        box(gold, x, -0.054, 0.132 * side, 0.042, 0.019, 0.008);
      }
    }
  } else {
    piece(new THREE.SphereGeometry(0.147, 12, 9).scale(1, 1.12, 1), 0xcb6818, 0, -0.03, 0);
    ring(ebony, -0.144, 0.116, 0.012);
    ring(brass, -0.174, 0.093, 0.043);
    ring(0x83401c, 0.14, 0.058, 0.12);
    ring(gold, 0.183, 0.074, 0.023);
    ring(0xb8723a, 0.216, 0.044, 0.041);
    ring(ebony, 0.094, 0.108, 0.018);
    piece(new THREE.TorusGeometry(0.082, 0.017, 5, 12), gold, 0.109, 0.048, 0);
    for (const s of [-1, 1]) {
      piece(new THREE.SphereGeometry(0.062, 8, 6).scale(1, 1.27, 0.28), ebony, 0, -0.037, s * 0.14);
      piece(
        new THREE.SphereGeometry(0.037, 8, 6).scale(1, 1.26, 0.41),
        0xffdc75,
        0,
        -0.052,
        s * 0.161,
      );
      piece(new THREE.ConeGeometry(0.034, 0.07, 6), 0xffdc75, 0, 0, s * 0.162);
    }
  }
  return mesh(kind);
}
export function biteDrop() {
  const { piece, mesh } = carving();
  piece(new THREE.SphereGeometry(0.036, 12, 8).scale(1, 1.45, 1), 0xe3191f, 0, 0, 0);
  piece(new THREE.ConeGeometry(0.031, 0.085, 6), 0xf2251a, 0, 0.061, 0);
  piece(new THREE.SphereGeometry(0.011, 8, 6), 0xff9683, -0.016, 0.012, 0.03);
  const drop = mesh("Bite blood");
  drop.visible = false;
  drop.userData.vfxOnly = true;
  return drop;
}
