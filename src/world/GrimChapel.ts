import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { Floor } from "./FloorScenes";
import { grimVigils } from "./GrimVigils";
import { wickTips } from "./AbandonedPlaces";
import type { FloorLitter } from "./FloorLitter";
import { Candlelight, kindle, niche, quatrefoil, runs, wax } from "./GrimVotives";
import type { SceneGeometry } from "./SceneGeometry";
import { gateApproach } from "./GatePassage";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { crossing, HallBay } from "./HallBay";

const bronze = 0xf5b773,
  iron = 0x8b8074;

// A funeral crown suspended by three converging chains. The wax bowls and
// tapers sit on the annulus, leaving the middle open from below.
function crown(bay: HallBay, floor: Floor, hot: Candlelight) {
  const tips: THREE.Vector3[] = [];
  const y = 2.61,
    r = 0.78;
  for (const dh of [-0.065, 0.065]) {
    bay.geometry(
      new THREE.TorusGeometry(r, 0.032, 8, 48),
      0x824121,
      0,
      y + dh,
      0,
      0,
      Math.PI / 2,
      0,
      hot,
    );
  }
  for (const dh of [-0.048, 0.088]) {
    bay.geometry(
      new THREE.TorusGeometry(r + 0.027, 0.008, 4, 48),
      0xdd8542,
      0,
      y + dh,
      0,
      0,
      Math.PI / 2,
      0,
      hot,
    );
  }
  bay.geometry(new THREE.CylinderGeometry(r, r, 0.13, 32, 1, true), iron, 0, y, 0);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 3,
      x = r * Math.sin(a),
      z = r * Math.cos(a);
    bay.geometry(new THREE.CylinderGeometry(0.195, 0.103, 0.09, 10), bronze, x, y + 0.125, z);
    bay.geometry(
      new THREE.TorusGeometry(0.185, 0.012, 5, 14),
      0xc47835,
      x,
      y + 0.163,
      z,
      0,
      Math.PI / 2,
      0,
      hot,
    );
    tips.push(
      wax(bay, hot, x, y + 0.16, z, 0.185 + 0.047 * Math.cos(i * 4), 0.062),
      wax(bay, hot, x + 0.115 * Math.cos(a), y + 0.16, z - 0.115 * Math.sin(a), 0.117, 0.045),
    );
    if (i % 2 !== 0) {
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
  for (const side of [-1, 1]) {
    bay.geometry(
      new THREE.CylinderGeometry(0.144, 0.144, 0.052, 8).rotateX(Math.PI / 2),
      iron,
      0,
      y,
      side * (r + 0.048),
    );
    quatrefoil(bay, hot, 0, y, side * (r + 0.08));
    runs(bay, hot, side * 0.6, y + 0.112, 0.541);
  }
  kindle(bay, floor, hot, tips, true);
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

export function* grimChapel(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  debris: FloorLitter,
) {
  const hot = new Candlelight();
  const { dungeon: d, tile } = floor;
  // Dress the exact stubs selected by the gate planner, including the one
  // on the approach. Keep its protected cells, light and flame sockets.
  grimVigils(d, tile, props, floor.occupancy, debris, (place, anchor) => {
    const { x, z, yaw } = place;
    const bay = new HallBay(groups, props, x, z, yaw);
    const scale = anchor.scale.x;
    for (const tip of wickTips) {
      bay.geometry(
        new THREE.CylinderGeometry(0.051 * scale, 0.065 * scale, 0.16 * scale, 8, 3),
        0xc07129,
        tip.x * scale,
        anchor.position.y + (tip.y - 0.075) * scale,
        tip.z * scale,
        0,
        0,
        0,
        hot,
      );
    }
    bay.geometry(
      new THREE.CylinderGeometry(0.23 * scale, 0.29 * scale, 0.019, 11),
      0xc58641,
      0,
      0.011,
      0,
      0,
      0,
      0,
      hot,
    );
    hot.fixture(
      x,
      z,
      wickTips.map((tip) => tip.clone().applyMatrix4(anchor.matrix)),
    );
    floor.site(place, anchor);
  });
  yield;
  const dx = Math.sign(d.exit.x - d.spawn.x),
    dz = Math.sign(d.exit.y - d.spawn.y);
  const p = gridToWorld(d, d.spawn, tile);
  const vault = crossing(floor, groups, props, 5);
  if (vault) {
    const { span, bay } = vault;
    const h = floor.height;
    for (const side of [-1, 1]) {
      yield;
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
      for (const [offset, height] of [
        [0.33, 2.68],
        [1.66, 1.65],
        [-1.69, 1.57],
      ] as const) {
        const x = bay.x + side * span * 0.5 * Math.cos(bay.yaw) + offset * Math.sin(bay.yaw);
        const z = bay.z - side * span * 0.5 * Math.sin(bay.yaw) + offset * Math.cos(bay.yaw);
        const yaw = bay.yaw - (side * Math.PI) / 2;
        const open = (t: number, along: number) =>
          d.grid[
            Math.floor((z + Math.cos(yaw) * t - Math.sin(yaw) * along) / tile + d.height / 2)
          ]?.[Math.floor((x + Math.sin(yaw) * t + Math.cos(yaw) * along) / tile + d.width / 2)];
        const half = height > 2 ? 0.58 : 0.39;
        if ([-half, half].every((a) => open(0.1, a) && !open(-0.1, a)))
          niche(
            new HallBay(groups, props, x, z, yaw),
            floor,
            hot,
            height,
            height > 2 ? "high" : "wall",
          );
      }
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
  yield;
  if (d.grid[d.spawn.y + 4 * dz]?.[d.spawn.x + 4 * dx])
    crown(
      new HallBay(groups, props, p.x + dx * tile * 4, p.z + dz * tile * 4, Math.atan2(-dx, -dz)),
      floor,
      hot,
    );
  const gate = gridToWorld(d, d.exit, tile);
  const { yaw } = gateApproach(d);
  for (const side of [-1, 1]) {
    yield;
    // Seat the shelf on the projecting course at 1.96 m, above the locks.
    const x = gate.x + 0.596 * Math.sin(yaw) + side * 1.53 * Math.cos(yaw);
    const z = gate.z + 0.596 * Math.cos(yaw) - side * 1.53 * Math.sin(yaw);
    const jamb = new HallBay(groups, props, x, z, yaw);
    jamb.rail(0x84684b, 0, 2.53, -0.113, 0.705, 1.013, 0.248);
    niche(jamb, floor, hot, 2.047, "gate");
  }
  const blocked = Bit.Objective | Bit.Hazard | Bit.Object | Bit.Solid | Bit.WallDecoration;
  const directions = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  const base = new THREE.BoxGeometry(tile - 0.004, 0.194, 0.113).translate(0, 0.097, 0.023);
  const lip = new THREE.BoxGeometry(tile - 0.016, 0.045, 0.148).translate(0, 0.216, 0.035);
  base.computeBoundingBox();
  lip.computeBoundingBox();
  const matrix = new THREE.Matrix4();
  let count = 0;
  for (const cell of floor.cells) {
    if (++count % 8 === 0) yield;
    const { x, y } = cell;
    const pos = gridToWorld(d, cell, tile);
    for (const [u, v] of directions) {
      if (d.grid[y + v]?.[x + u]) continue;
      const bay = new HallBay(
        groups,
        props,
        pos.x + u * tile * 0.5,
        pos.z + v * tile * 0.5,
        Math.atan2(-u, -v),
      );
      const age = Math.sin(13 * x + 47 * y + u + v * 7);
      matrix.makeRotationY(bay.yaw).setPosition(bay.x, 0, bay.z);
      groups.append(base, matrix, 0x9d937c);
      groups.append(lip, matrix, 0xb59c81);
      if (age > -0.13)
        for (let j = 0; j < 4; j++) {
          bay.carved(
            "chip",
            j % 2 ? 0xb1977f : 0xd0b895,
            age * 0.72 - 0.43 + j * 0.166,
            0.004,
            0.222 + 0.105 * Math.sin(j * 7.8 + age),
            0.32 - j * 0.047,
            0.053 + 0.022 * Math.cos(j),
            0.126,
            age * j,
          );
        }
      if (
        (x * 7 + y * 13 + u + 3 * v) % 17 === 0 &&
        !floor.occupancy.hasAny(x, y, blocked) &&
        Math.hypot(pos.x - p.x, pos.z - p.z) > tile * 7 &&
        Math.hypot(pos.x - gate.x, pos.z - gate.z) > tile * 2
      ) {
        niche(bay, floor, hot, 1.43 + age * 0.16);
      } else bay.finish(floor.site);
    }
  }
  base.dispose();
  lip.dispose();
  return hot;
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
