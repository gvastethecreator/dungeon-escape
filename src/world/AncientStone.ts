import * as THREE from "three";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import type { SceneGeometry } from "./SceneGeometry";
import { HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";

export const plank = 0xffba71;

// Project along the long axis of a board. Sample just the weathered plank
// between the iron straps on the 2048 by 1536 Old oak and iron atlas.
export function timber(
  bay: HallBay,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  roll = 0,
  pitch = 0,
) {
  const g = bevelBoxGeometry([w, h, d], 0.024);
  const uv = g.getAttribute("uv"),
    normal = g.getAttribute("normal"),
    p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const u = w > h ? p.getX(i) / w : p.getY(i) / h;
    const v =
      Math.abs(normal.getZ(i)) < 0.55 ? p.getZ(i) / d : w > h ? p.getY(i) / h : p.getX(i) / w;
    uv.setXY(i, (273 + u * 184) / 2048, (1287 + v * 50) / 1536);
  }
  bay.geometry(g, plank, x, y, z, roll, pitch);
}

const ashlar = 0xbcb6ac,
  edge = 0xe8d5b7,
  bone = 0xffe5bd;
export function stoneGain(color: number) {
  if (color === ashlar || color === edge) return 11;
  if (color === bone || color === 0xddc4a6) return 15;
  return 0;
}

// The jambs, springers and arch stones all face into the room. The backing
// sits just in front of the masonry, in shadow behind the projecting sill.
function arch(bay: HallBay, y: number, r: number, rise: number, z: number) {
  const w = r * 0.26;
  bay.rail(0x292221, 0, y + rise * 0.5, z - w, r * 2, rise, w);
  bay.geometry(
    new THREE.CircleGeometry(r, 12, 0, Math.PI),
    0x292221,
    0,
    y + rise - 0.01,
    z - w * 0.56,
  );
  for (const s of [-1, 1]) {
    bay.rail(ashlar, r * s, y + rise * 0.5, z, w, rise, w * 1.5);
    for (const dy of [0, rise]) bay.rail(edge, r * s, y + dy, z, w * 1.39, w * 0.74, w * 1.8);
  }
  for (let i = -4; i <= 4; i++) {
    const a = (i * Math.PI) / 9;
    bay.rail(
      i ? ashlar : edge,
      r * Math.sin(a),
      y + rise + r * Math.cos(a),
      z,
      r * 0.39,
      i ? w : w * 1.35,
      w * 1.5,
      -a,
    );
  }
}

// Build the sockets and jaw in the skull's own frame so the stack can turn.
function skull(bay: HallBay, x: number, y: number, turn: number) {
  const head = new HallBay(
    bay.fittings,
    bay.stone,
    bay.x + x * Math.cos(bay.yaw) + 0.169 * Math.sin(bay.yaw),
    bay.z - x * Math.sin(bay.yaw) + 0.169 * Math.cos(bay.yaw),
    bay.yaw + turn,
  );
  head.geometry(
    new THREE.SphereGeometry(1, 12, 8).scale(0.133, 0.124, 0.131),
    bone,
    0,
    y + 0.167,
    0,
  );
  head.rail(0xddc4a6, 0, y + 0.091, 0.074, 0.19, 0.089, 0.095);
  for (const s of [-1, 1]) {
    head.geometry(
      new THREE.SphereGeometry(1, 9, 6).scale(0.041, 0.038, 0.025),
      0x211815,
      s * 0.054,
      y + 0.143,
      0.117,
      0,
      s * 0.18,
    );
    head.rail(bone, s * 0.054, y + 0.184, 0.111, 0.093, 0.018, 0.037, 0.17 * s);
    head.rail(bone, s * 0.086, y + 0.106, 0.095, 0.051, 0.033, 0.065);
  }
  head.geometry(new THREE.ConeGeometry(0.019, 0.047, 4), 0x291c13, 0, y + 0.094, 0.125);
  head.rail(0x795947, 0, y + 0.029, 0.085, 0.129, 0.054, 0.045);
  for (let i = -3; i <= 3; i++)
    head.rail(bone, i * 0.019, y + 0.034, 0.128 - i * i * 0.002, 0.016, 0.047, 0.024, 0.03 * i);
}

export function niche(bay: HallBay, side: number) {
  const y = 1.3;
  bay.carved("lintel", edge, 0, y - 0.13, 0.12, 1.26, 0.144, 0.39);
  arch(bay, y, 0.524, 0.711, 0.174);
  for (const s of [-1, 1]) {
    bay.rail(ashlar, s * 0.425, y - 0.235, 0.085, 0.14, 0.233, 0.236);
    skull(bay, s * 0.145, y + 0.006, s * 0.36 + side * 0.54);
    bay.rail(edge, s * 0.524, y + 0.35, 0.28, 0.066, 0.66, 0.054);
  }
  skull(bay, 0, y + 0.251, side * 0.21);
  bay.rail(edge, 0, y - 0.05, 0.296, 1.27, 0.046, 0.057);
  for (const s of [-1, 1])
    bay.geometry(
      new THREE.CylinderGeometry(0.019, 0.021, 0.309, 7),
      edge,
      s * 0.275,
      y + 0.04,
      0.314,
      1.54 + s * 0.08,
    );
}

// Keep all ground-level relief inside the controller clearance at the wall.
export function footing(bay: HallBay, floor: Floor, desk?: SceneGeometry) {
  bay.rail(0x807567, 0, 0.088, 0.087, 0.648, 0.176, 0.408);
  bay.rail(ashlar, 0, 0.456, 0.072, 0.536, 0.6, 0.324);
  bay.rail(edge, 0, 0.735, 0.098, 0.636, 0.124, 0.39);
  arch(bay, 0.201, 0.176, 0.286, 0.248);
  for (const s of [-1, 1]) {
    bay.rail(ashlar, s * 0.27, 0.436, 0.098, 0.018, 0.418, 0.189);
    for (const dz of [-0.035, 0.215]) bay.rail(edge, s * 0.283, 0.435, dz, 0.038, 0.461, 0.034);
    bay.rail(edge, s * 0.27, 0.682, 0.098, 0.036, 0.045, 0.239);
  }
  if (desk) {
    bay.rail(ashlar, 0, 0.943, 0.064, 0.535, 0.327, 0.31);
    bay.rail(edge, 0, 1.151, 0.106, 0.914, 0.126, 0.421, 0, 0.33);
    const runner = new THREE.PlaneGeometry(0.254, 1, 16, 10);
    const p = runner.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        t = 0.5 - p.getY(i),
        fall = Math.max(0, t - 0.4);
      p.setXYZ(
        i,
        x - 0.07,
        1.272 - 0.31 * Math.min(0.4, t) - fall * (0.854 + 0.116 * Math.sin(x * 107)),
        0.017 + Math.min(0.4, t) * 0.755 + 0.005 * Math.cos(64 * x),
      );
    }
    runner.computeVertexNormals();
    bay.geometry(runner, 0xf34120, 0, 0, 0, 0, 0, 0, desk);
    desk.endCell(bay.x, bay.z);
  } else {
    timber(bay, 0, 2.23, 0.102, 0.333, 2.893, 0.29);
    bay.rail(0x9a8067, 0, 1.014, 0.111, 0.39, 0.108, 0.32);
    bay.rail(plank, 0, 0.86, 0.113, 0.405, 0.153, 0.343);
    for (const s of [-1, 1])
      bay.geometry(
        new THREE.CylinderGeometry(0.026, 0.026, 0.032, 6),
        0xffc164,
        0.129 * s,
        1.016,
        0.276,
        0,
        Math.PI / 2,
      );
  }
  for (let i = 0; i < 4; i++)
    bay.carved(
      "chip",
      ashlar,
      0.2 * (i - 1.5),
      0,
      0.28 + 0.08 * Math.cos(i + bay.z),
      0.13,
      0.028 + 0.011 * i,
      0.09,
      i,
    );
  bay.finish(floor.site);
}
