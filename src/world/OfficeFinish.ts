import * as THREE from "three";
import type { Floor } from "./FloorScenes";
import type { BlindLight } from "./OfficeLight";
import { officeTubes } from "./OfficeFittings";
import { HallBay } from "./HallBay";
import type { SceneGeometry } from "./SceneGeometry";

// The paper has pulled away along a vertical seam. A narrow strip of
// exposed paste sits behind the curling lip, just proud of the wallpaper.
export function tornSeam(bay: HallBay, center: number, low: number, high: number, seed: number) {
  const rows = 30;
  const h = high - low;
  const peeled = h > 2 && Math.abs(center) < 0.89 && Math.cos(seed) > -0.35;
  for (let layer = 0; layer < 3; layer++) {
    const g = new THREE.PlaneGeometry(1, h, 1, rows);
    const p = g.getAttribute("position");
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const spread = Math.sin(Math.PI * t);
      const noise = Math.sin(i * 45.3 + seed);
      const bend = Math.sin(7 * t + seed) * 0.13 + Math.sin(t * 26) * 0.033;
      const seam = (bend + noise * 0.026) * spread;
      const curl = peeled ? Math.sin(Math.PI * t * t) ** 3 : 0;
      const gap = (0.16 + 0.086 * Math.sin(12 * t) + noise * 0.038) * spread + curl * 0.51;
      const roll = (0.052 + 0.019 * Math.cos(24 * t) + 0.008 * noise) * spread + curl * 0.114;
      const y = h * (0.5 - t);
      if (layer === 0) {
        p.setXYZ(2 * i, seam - gap, y, 0.006);
        p.setXYZ(2 * i + 1, seam + 0.01, y, 0.006);
      } else if (layer === 1) {
        p.setXYZ(2 * i, seam - gap * 1.07, y, 0.009);
        p.setXYZ(2 * i + 1, seam - gap * 0.69, y, 0.01 + roll);
      } else {
        p.setXYZ(2 * i, seam - gap * 0.69, y, 0.01 + roll);
        p.setXYZ(2 * i + 1, seam - gap * 0.56, y, 0.009 + roll * 0.73);
      }
    }
    g.computeVertexNormals();
    bay.geometry(
      g,
      layer === 0 ? 0x382518 : layer === 1 ? 0xf0bb6e : 0xffdc8a,
      center,
      low + h / 2,
      0,
    );
  }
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
