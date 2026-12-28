import * as THREE from "three";
import type { Floor } from "./FloorScenes";
import { officeTubes } from "./OfficeFittings";
import { HallBay } from "./HallBay";
import type { SceneGeometry } from "./SceneGeometry";

// The paper has pulled away along a vertical seam. A narrow strip of
// exposed paste sits behind the curling lip, just proud of the wallpaper.
export function tornSeam(bay: HallBay, center: number, low: number, high: number, seed: number) {
  const rows = 38;
  const h = high - low;
  for (let layer = 0; layer < 3; layer++) {
    const g = new THREE.PlaneGeometry(1, h, 1, rows);
    const p = g.getAttribute("position");
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const spread = Math.sin(Math.PI * t);
      const noise = Math.sin(i * 45.3 + seed);
      const bend = Math.sin(7 * t + seed) * 0.13 + Math.sin(t * 26) * 0.033;
      const seam = (bend + noise * 0.026) * spread;
      const gap = (0.134 + 0.071 * Math.sin(12 * t) + noise * 0.021) * spread;
      const roll = (0.033 + 0.017 * Math.cos(24 * t) + 0.008 * noise) * spread;
      const y = h * (0.5 - t);
      if (layer === 0) {
        p.setXYZ(2 * i, seam - gap, y, 0.006);
        p.setXYZ(2 * i + 1, seam + 0.01, y, 0.006);
      } else if (layer === 1) {
        p.setXYZ(2 * i, seam - gap * 1.25, y, 0.009);
        p.setXYZ(2 * i + 1, seam - gap * 0.46, y, 0.01 + roll);
      } else {
        p.setXYZ(2 * i, seam - gap * 0.46, y, 0.01 + roll);
        p.setXYZ(2 * i + 1, seam - gap * 0.38, y, 0.009 + roll * 0.73);
      }
    }
    g.computeVertexNormals();
    bay.geometry(
      g,
      layer === 0 ? 0x563116 : layer === 1 ? 0xd29f53 : 0xffdc8a,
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
  profile.computeVertexNormals();
  bay.geometry(profile, 0x94613b, 0, 0, 0);
  const seed = Math.sin(bx * 3.9 + bz * 7.03);
  if (seed > 0.78)
    tornSeam(bay, 0.7 - seed * 1.5, 0.2 + 3 * (1 - seed), floor.height - 0.03, seed * 42);
  groups.endCell(bx, bz);
}

export function officeCeiling(floor: Floor, groups: SceneGeometry) {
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
    const u = loose ? 0.94 : 0.37,
      v = -0.96;
    // The acoustic tile is gone. The dark backing stays behind the T bars.
    bay.geometry(new THREE.BoxGeometry(0.74, 0.03, 0.77), 0x170f0b, u, h - 0.036, v);
    for (const side of [-1, 1]) {
      bay.rail(0x99714b, u + side * 0.37, h - 0.075, v, 0.038, 0.11, 0.81);
      bay.rail(0xb48753, u, h - 0.078, v + side * 0.385, 0.74, 0.115, 0.038);
      const cable = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.34, 0, side * 0.26),
        new THREE.Vector3(-0.14, -0.16, side * 0.15),
        new THREE.Vector3(0.16, -0.116, side * 0.07),
        new THREE.Vector3(0.35, 0, side * 0.09),
      ]);
      bay.geometry(new THREE.TubeGeometry(cable, 10, 0.017, 5), 0x674734, u, h - 0.078, v);
    }
    bay.rail(0xcdad7a, u + 0.23, h - 0.17, v, 0.24, 0.045, 0.71, -0.35, 0.12);
    bay.rail(0x6d4933, u - 0.37, h - 0.054, v * 0.5, 0.042, 0.083, Math.abs(v));
    groups.endCell(x, z);
  }
}

// Wood is the shared atlas for this batch, including paper and metal.
// Bake the stronger return on the bevels without changing the material.
export function officeBounce(g: THREE.BufferGeometry) {
  const color = g.getAttribute("color"),
    n = g.getAttribute("normal"),
    p = g.getAttribute("position");
  for (let i = 0; i < color.count; i++) {
    const bevel = Math.max(0, n.getY(i));
    const grain = Math.sin(p.getX(i) * 23.6 + p.getZ(i) * 71.3 + p.getY(i) * 16.3);
    const gain = 2.45 + bevel * 1.5 + grain * 0.4;
    color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain * 0.92, color.getZ(i) * gain * 0.72);
  }
}
