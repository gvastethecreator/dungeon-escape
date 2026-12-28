import * as THREE from "three";
import type { Floor } from "./FloorScenes";
import type { BlindLight } from "./OfficeLight";
import { ballast, officeTubes } from "./OfficeFittings";
import { HallBay } from "./HallBay";
import type { SceneGeometry } from "./SceneGeometry";

// A damaged seam opens onto grey plaster. The return under the window
// has lost a whole sheet. Its paper folds back on itself, exposing the
// gummed side and a ragged edge instead of a single bright stripe.
export function tornSeam(
  bay: HallBay,
  center: number,
  low: number,
  high: number,
  seed: number,
  loose = false,
) {
  const rows = loose ? 32 : 15;
  const h = high - low;
  const plaster = new THREE.PlaneGeometry(1, h, 3, rows);
  const p = plaster.getAttribute("position");
  const paper = new THREE.PlaneGeometry(1, h, 6, rows);
  const flap = paper.getAttribute("position");
  const back = paper.clone();
  const inside = back.getAttribute("position");
  for (let i = 0; i <= rows; i++) {
    const t = i / rows,
      y = h * (0.5 - t),
      spread = Math.sin(Math.PI * t);
    const tooth = Math.sin(17.36 * i + seed);
    const seam = spread * (0.081 * Math.sin(12 * t + seed) + 0.033 * tooth);
    const pull = loose ? Math.sin(Math.PI * t * t) ** 2 : 0;
    const gap = spread * (0.091 + tooth * 0.027) + pull * (0.54 + 0.084 * tooth);
    const glued = seam - gap * 0.43;
    for (let j = 0; j <= 3; j++)
      p.setXYZ(i * 4 + j, glued + (gap * j) / 3, y, 0.009 + 0.004 * Math.sin(i * 6.62 + j));
    // Sample the roll through more than half a turn so the back is visible.
    const bend = 1.6 * spread + 2.41 * pull;
    const r = (0.046 + 0.124 * pull) * (1 + 0.11 * tooth);
    for (let j = 0; j <= 6; j++) {
      const u = j / 6,
        a = bend * u;
      const x = glued + r * Math.sin(a);
      const z = 0.016 + r * (1 - Math.cos(a));
      const drop = pull * u * u * (0.142 + 0.075 * tooth);
      flap.setXYZ(i * 7 + j, x, y - drop, z);
      inside.setXYZ(i * 7 + 6 - j, x + 0.006 * Math.sin(a), y - drop, z - 0.006 * Math.cos(a));
    }
  }
  for (const [piece, color] of [
    [plaster, 0x756e68],
    [paper, 0xb8aa7f],
    [back, 0xffebbc],
  ] as const) {
    piece.computeVertexNormals();
    bay.geometry(piece, color, center, low + h / 2, 0);
  }
}

// A short fluorescent fitting above the service return. Use the same
// ballast and light pool as the ceiling. The lower rail has pulled free.
export function damagedReturn(
  bay: HallBay,
  floor: Floor,
  glass: SceneGeometry,
  side: number,
  seed: number,
) {
  const x = 0.26 * side;
  tornSeam(bay, x, 0.18, 2.47, seed, true);
  serviceLight(bay, floor, glass, seed);
  bay.rail(0x987d54, x, 0.134, 0.083, 1.34, 0.124, 0.045, side * 0.071, -0.19);
  for (let i = 0; i < 8; i++) {
    const a = seed + i * 2.49;
    const length = 0.18 + 0.155 * Math.sin(a) ** 2;
    const scrap = new THREE.PlaneGeometry(0.146, length, 2, 6).rotateX(-Math.PI / 2);
    const p = scrap.getAttribute("position");
    for (let k = 0; k < p.count; k++) {
      const t = p.getZ(k) / length + 0.5;
      p.setY(k, 0.004 + 0.036 * (1 + Math.cos(a)) * t ** 3 + 0.005 * Math.sin(k + a));
      p.setX(k, p.getX(k) + 0.02 * Math.sin(k * 1.8 + a));
    }
    scrap.computeVertexNormals();
    bay.geometry(
      scrap,
      i % 2 ? 0xffeed1 : 0xd5ba80,
      x + 0.63 * Math.sin(a),
      0.003,
      0.21 + i * 0.054,
      0,
      0,
      a,
    );
  }
  bay.carved("shards", 0xd0bca4, x, 0.004, 0.31, 0.77, 0.074, 0.42, seed);
}

// Extrude one short profile per wall face. The top edge catches the
// tubes and turns the corner all the way to the next doorway.
export function officeEdges(
  floor: Floor,
  groups: SceneGeometry,
  cell: { x: number; y: number },
  x: number,
  z: number,
  dx: number,
  dz: number,
) {
  const yaw = Math.atan2(-dx, -dz);
  const bx = x + (dx * floor.tile) / 2,
    bz = z + (dz * floor.tile) / 2;
  const bay = new HallBay(groups, groups, bx, bz, yaw);
  const profile = new THREE.PlaneGeometry(floor.tile, 0.21, 1, 3);
  const p = profile.getAttribute("position");
  for (let i = 0; i < 8; i++) {
    p.setY(i, i < 2 ? 0.21 : i < 4 ? 0.181 : i < 6 ? 0.038 : 0);
    p.setZ(i, i < 2 ? 0.003 : i < 6 ? 0.049 : 0.058);
  }
  // Miter only at a convex corner. Flat runs share an endpoint.
  for (const side of [-1, 1]) {
    const gx = cell.x + dx - side * dz;
    const gy = cell.y + dz + side * dx;
    if (floor.dungeon.grid[gy]?.[gx]) {
      for (let i = side < 0 ? 0 : 1; i < 8; i += 2) p.setX(i, p.getX(i) + side * p.getZ(i));
    }
  }
  profile.computeVertexNormals();
  bay.geometry(profile, 0x684425, 0, 0, 0);
  const seed = Math.sin(bx * 3.9 + bz * 7.03);
  if (seed > 0.78)
    tornSeam(bay, 0.7 - seed * 1.5, 0.2 + 3 * (1 - seed), floor.height - 0.03, seed * 42);
  groups.endCell(bx, bz);
}

export function officeCeiling(floor: Floor, groups: SceneGeometry, spill: BlindLight) {
  const h = floor.height;
  for (const [i, { root }] of floor.fires.entries()) {
    officeTubes(root);
    const { x, y, z } = root.position;
    const loose = y < h - 0.5;
    if (!loose && i % 3 !== 1) continue;
    const bay = new HallBay(
      groups,
      groups,
      x,
      z,
      (Math.round(root.rotation.y / (Math.PI / 2)) * Math.PI) / 2,
    );
    if (loose) spill.wash(bay, 4.7, 5.6, h - 0.021, 0.48, true);
    const u = loose ? 1.3 : 0.37,
      v = -1.51;
    // The acoustic tile is gone. The dark backing stays behind the T bars.
    bay.geometry(new THREE.BoxGeometry(0.74, 0.03, 0.77), 0x170f0b, u, h - 0.036, v);
    for (const side of [-1, 1]) {
      bay.rail(0x715738, u + side * 0.37, h - 0.075, v, 0.033, 0.061, 0.81);
      bay.rail(0x876439, u, h - 0.078, v + side * 0.385, 0.74, 0.063, 0.033);
      const cable = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.34, 0, side * 0.26),
        new THREE.Vector3(-0.14, -0.16, side * 0.15),
        new THREE.Vector3(0.16, -0.116, side * 0.07),
        new THREE.Vector3(0.35, 0, side * 0.09),
      ]);
      bay.geometry(new THREE.TubeGeometry(cable, 10, 0.018, 5), 0xc4a363, u, h - 0.078, v);
    }
    bay.rail(0xad8a5d, u + 0.27, h - 0.126, v, 0.18, 0.045, 0.69, 0.42, 0.08);
    bay.rail(0x6d4933, u - 0.37, h - 0.054, v * 0.5, 0.042, 0.083, Math.abs(v));
    groups.endCell(x, z);
  }
}

// Wood is the shared atlas for this batch, including paper and metal.
// Bake the stronger return on the bevels without changing the material.
export function officeBounce(g: THREE.BufferGeometry, start: number, end: number) {
  const color = g.getAttribute("color"),
    n = g.getAttribute("normal"),
    p = g.getAttribute("position");
  for (let i = start; i < end; i++) {
    const bevel = Math.max(0, n.getY(i));
    const grain = Math.sin(p.getX(i) * 23.6 + p.getZ(i) * 71.3 + p.getY(i) * 16.3);
    const gain = 2.85 + bevel * 1.85 + grain * 0.56;
    color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain * 0.92, color.getZ(i) * gain * 0.72);
  }
}

export function serviceLight(bay: HallBay, floor: Floor, glass: SceneGeometry, seed: number) {
  bay.geometry(ballast(seed), 0xb9ad92, 0, 2.62, 0.066, 0, Math.PI / 2);
  bay.rail(0x77664c, 0, 2.72, 0.116, 1.63, 0.047, 0.235);
  for (const h of [2.59, 2.676])
    bay.geometry(
      new THREE.CylinderGeometry(0.027, 0.027, 1.41, 10).rotateZ(Math.PI / 2),
      h > 2.62 ? 0xffdf85 : 0xceac66,
      0,
      h,
      0.151,
      0,
      0,
      0,
      glass,
    );
  glass.endCell(bay.x, bay.z);
  const position = new THREE.Vector3(0, 2.42, 0.58).applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    bay.yaw,
  );
  position.x += bay.x;
  position.z += bay.z;
  floor.office?.corners.push({
    position,
    site: { x: bay.x, z: bay.z, yaw: bay.yaw },
    passage: 14,
    overhead: true,
    fracture: false,
    gain: 0,
  });
}
