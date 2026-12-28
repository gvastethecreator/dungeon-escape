import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { Floor } from "./FloorScenes";
import type { SceneGeometry } from "./SceneGeometry";
import { crossing, HallBay } from "./HallBay";

const bronze = 0xf5b773,
  iron = 0x8b8074;

// A funeral crown suspended by three converging chains. The wax bowls and
// skulls sit on the annulus, leaving the middle open from below.
function crown(bay: HallBay, floor: Floor) {
  const y = 2.61,
    r = 0.78;
  for (const dh of [-0.065, 0.065]) {
    bay.geometry(new THREE.TorusGeometry(r, 0.047, 6, 32), bronze, 0, y + dh, 0, 0, Math.PI / 2);
  }
  bay.geometry(new THREE.CylinderGeometry(r, r, 0.13, 32, 1, true), iron, 0, y, 0);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 3,
      x = r * Math.sin(a),
      z = r * Math.cos(a);
    bay.geometry(new THREE.CylinderGeometry(0.195, 0.103, 0.09, 10), bronze, x, y + 0.125, z);
    if (i % 2 === 0) {
      bay.carved("candles", 0xffecd1, x, y + 0.16, z, 0.36, 0.43, 0.27, a);
    } else {
      bay.carved("bones", 0xffefca, x, y + 0.15, z, 0.46, 0.245, 0.38, a);
      const top = floor.height - y - 0.12;
      const line = new THREE.LineCurve3(
        new THREE.Vector3(x, y + 0.08, z),
        new THREE.Vector3(0, floor.height - 0.04, 0),
      );
      bay.geometry(new THREE.TubeGeometry(line, 1, 0.021, 6), iron, 0, 0, 0);
      for (let j = 0; j < 9; j++) {
        const f = (j + 0.5) / 9;
        bay.geometry(
          new THREE.TorusGeometry(0.048, 0.013, 4, 8).scale(1, 2.16, 1),
          bronze,
          x * (1 - f),
          y + 0.08 + f * top,
          z * (1 - f),
          -0.44,
          0,
          a + Math.PI / 2,
        );
      }
    }
  }
  bay.geometry(
    new THREE.CylinderGeometry(0.19, 0.115, 0.19, 10),
    bronze,
    0,
    floor.height - 0.055,
    0,
  );
  bay.finish(floor.site);
}

export function ossuary(bay: HallBay, floor: Floor) {
  // Shallow relief is keyed into the wall directly behind the altar.
  for (const side of [-1, 1]) {
    bay.carved("column", 0xe2cfb1, side * 0.77, 0, -0.365, 0.42, 2.12, 0.24);
    bay.carved("lintel", 0xd6bc96, side * 0.77, 1.89, -0.333, 0.51, 0.23, 0.31);
    bay.carved("lintel", 0xb5a388, side * 0.77, 0, -0.36, 0.49, 0.31, 0.28);
    bay.carved("candles", 0xffebcd, side * 0.75, 2.095, -0.29, 0.31, 0.39, 0.2);
  }
  bay.carved("lintel", 0xebc69b, 0, 1.29, -0.28, 1.39, 0.17, 0.36);
  bay.carved("watch", 0xe2d7bf, 0, 1.405, -0.271, 1.05, 1.19, 0.29);
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.36;
    bay.carved(
      "lintel",
      i === 0 ? 0xffd292 : 0xe0c6a1,
      0.88 * Math.sin(a),
      1.96 + 0.88 * Math.cos(a),
      -0.356,
      0.43,
      i === 0 ? 0.43 : 0.27,
      0.37,
      0,
      -a,
    );
  }
  bay.finish(floor.site);
}

export function grimChapel(floor: Floor, groups: SceneGeometry, props: SceneGeometry) {
  const { dungeon: d, tile } = floor;
  const dx = Math.sign(d.exit.x - d.spawn.x),
    dz = Math.sign(d.exit.y - d.spawn.y);
  const p = gridToWorld(d, d.spawn, tile);
  const vault = crossing(floor, groups, props, 5);
  if (vault) {
    const { span, bay } = vault;
    const h = floor.height;
    for (const side of [-1, 1]) {
      bay.carved("lintel", 0xb7b6a4, side * (span * 0.5 - 0.22), h - 1.87, 0, 0.65, 0.34, 0.69);
      const run = span * 0.5 - 0.15;
      const angle = Math.atan2(1.17, run);
      const length = Math.hypot(run, 1.17);
      bay.rail(
        iron,
        side * (run / 2 + 0.053),
        h - 0.878,
        0,
        length + 0.33,
        0.263,
        0.37,
        -side * angle,
      );
      const shelf = new HallBay(
        groups,
        props,
        bay.x + side * (run - 0.32) * Math.cos(bay.yaw) + 0.38 * Math.sin(bay.yaw),
        bay.z - side * (run - 0.32) * Math.sin(bay.yaw) + 0.38 * Math.cos(bay.yaw),
        bay.yaw,
      );
      shelf.carved("lintel", 0xb8a589, 0, 2.45, -0.145, 0.838, 0.27, 0.866);
      shelf.carved("candles", 0xffebb9, 0, 2.684, 0.051, 0.49, 0.582, 0.376);
      shelf.finish(floor.site);
      const count = Math.ceil(run / 0.78);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        bay.carved(
          "lintel",
          i % 2 ? 0xd3c6b4 : 0xc4ae98,
          side * run * (1 - t),
          h - 1.62 + t * 1.17,
          0,
          length / count + 0.158,
          0.39,
          0.54,
          0,
          -side * angle,
        );
      }
    }
    bay.carved("altar", 0xe4cbab, 0, h - 0.65, 0, 0.59, 0.71, 0.72);
    bay.carved("bones", 0xf5dab6, 0, h - 0.57, 0.33, 0.46, 0.31, 0.34);
    bay.finish(floor.site);
  }
  if (d.grid[d.spawn.y + 4 * dz]?.[d.spawn.x + 4 * dx])
    crown(
      new HallBay(groups, props, p.x + dx * tile * 4, p.z + dz * tile * 4, Math.atan2(-dx, -dz)),
      floor,
    );
}

export function burialShelf(bay: HallBay, floor: Floor, variant: number) {
  const y = 2.27 + 0.17 * (variant % 3);
  for (const side of [-1, 1]) {
    bay.carved("column", 0xb09d87, side * 0.62, y - 0.48, -0.33, 0.29, 0.57, 0.32);
  }
  bay.carved("lintel", 0xc9b198, 0, y, -0.2, 1.84, 0.22, 0.5);
  const sign = variant % 2 ? 1 : -1;
  bay.carved("bones", 0xffedc7, 0.33 * sign, y + 0.18, -0.18, 0.87, 0.47, 0.52, sign * 0.29);
  bay.carved("candles", 0xffdfaf, -0.46 * sign, y + 0.198, -0.05, 0.43, 0.52, 0.33);
  bay.finish(floor.site);
}
