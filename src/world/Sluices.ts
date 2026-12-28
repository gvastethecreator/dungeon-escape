import * as THREE from "three";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import type { ColdVault } from "./ColdVault";

const oak = 0xf3bb7c,
  wet = 0x826c51,
  band = 0x494744,
  bolt = 0xf2d394;

export function sluices(v: ColdVault) {
  // Beam sections are built once per floor. Rest each one on its local
  // bottom edge so the batch contact gradient follows the grain.
  const stock = new Map<string, THREE.BufferGeometry>();
  function timber(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    angle = 0,
  ) {
    const key = [w, h, d].join("/");
    let g = stock.get(key);
    if (!g) {
      g = bevelBoxGeometry([w, h, d], Math.min(0.031, w * 0.13, h * 0.13, d * 0.14));
      g.translate(0, h * 0.5, 0);
      g.computeBoundingBox();
      stock.set(key, g);
    }
    v.piece(
      g,
      tint,
      x + Math.sin(angle) * h * 0.5,
      y - Math.cos(angle) * h * 0.5,
      z,
      1,
      1,
      1,
      angle,
    );
  }
  const stud = new THREE.CylinderGeometry(0.79, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 1, 0);
  stud.computeBoundingBox();
  function pin(x: number, y: number, z: number, r = 0.058, d = 0.052, tint = bolt) {
    v.piece(stud, tint, x, y - r, z, r, r, d);
  }
  v.mouths((entry, phase) => {
    const side = Math.cos(phase) > 0 ? 1 : -1;
    const top = entry ? 3.16 : 3.49;
    // A raised stop gate. The boards are captured behind two rails, with
    // the lift-side shoe left slightly lower where the rack has slipped.
    timber(0, top, 0.11, 3.42, 0.31, 0.39, oak);
    timber(0, 4.18, 0.075, 3.3, 0.26, 0.34, wet);
    if (entry || side > 0) {
      for (let i = -4; i <= 4; i++) {
        const h = entry ? 1.64 : 1.19;
        timber(
          i * 0.269,
          4.49 - h * 0.5 + 0.066 * Math.sin(i + phase),
          -0.064,
          0.225,
          h,
          0.15,
          i % 3 ? oak : wet,
        );
      }
    }
    for (const s of [-1, 1]) {
      timber(s * 1.38, 3.57, 0.081, 0.29, 1.81, 0.36, wet);
      timber(s * 1.36, top, 0.18, 0.33, 0.43, 0.32, band);
      timber(s * 1.06, top - 0.37, 0.21, 0.162, 1.01, 0.17, oak, -s * 0.84);
      pin(s * 1.36, top, 0.35, 0.093);
      pin(s * 0.78, top, 0.321);
      if (entry) {
        timber(s * 0.78, 3.69, 0.14, 0.112, 1.42, 0.14, band);
        pin(s * 0.78, 3.83, 0.23);
      }
    }
    v.light(0.49 * side, top - 0.24, 0.28, entry ? 14 : 9);
  });
  for (const g of stock.values()) g.dispose();
  stud.dispose();
}
