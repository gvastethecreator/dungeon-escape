import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { crossing, HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";
import type { ScenePlace } from "./ScenePlaces";
import type { SceneGeometry } from "./SceneGeometry";

const oak = 0xeb9961,
  strap = 0x9a8067,
  brass = 0xffc164;

function truss(bay: HallBay, span: number, h: number) {
  const half = span / 2;
  bay.rail(oak, 0, h - 0.61, 0, span + 0.08, 0.315, 0.345);
  bay.rail(strap, 0, h - 0.77, 0, span, 0.045, 0.36);
  for (const side of [-1, 1]) {
    const x = side * half;
    bay.rail(oak, x * 0.52, h - 0.28, 0, span * 0.51, 0.17, 0.21, side * 0.111);
    bay.rail(oak, x - side * 0.135, h - 0.91, 0, 0.304, 1.52, 0.351);
    bay.rail(oak, x - side * 0.678, h - 1.062, 0, 1.524, 0.23, 0.249, -side * 0.707);
    bay.carved("lintel", 0xccbb9f, x - side * 0.123, h - 1.849, 0, 0.534, 0.307, 0.504);
    for (const q of [0.3, 1.18]) {
      const bx = side * (half - q);
      bay.rail(strap, bx, h - 0.602, 0, 0.14, 0.383, 0.398);
      for (const face of [-1, 1])
        bay.geometry(
          new THREE.CylinderGeometry(0.037, 0.037, 0.049, 6),
          brass,
          bx,
          h - 0.62,
          0.205 * face,
          0,
          Math.PI / 2,
        );
    }
  }
}
// The shelter pitches down from the wall to a pair of ceiling ropes.
function shelter(bay: HallBay, floor: Floor, cloth: SceneGeometry) {
  const red = 0xdd4429;
  bay.rail(oak, 0, 2.83, 0.04, 2.08, 0.121, 0.132);
  bay.rail(oak, 0, 2.39, 1.25, 2.13, 0.09, 0.094);
  for (const s of [-1, 1]) {
    bay.rail(
      strap,
      s * 0.895,
      (floor.height + 2.39) * 0.5,
      1.25,
      0.038,
      floor.height - 2.35,
      0.036,
    );
    bay.rail(oak, s * 0.93, 2.609, 0.64, 0.079, 0.084, 1.367, 0, 0.364);
    bay.geometry(
      new THREE.TorusGeometry(0.087, 0.019, 6, 12),
      brass,
      s * 0.897,
      2.405,
      1.25,
      0,
      0,
      Math.PI / 2,
    );
  }
  const canopy = new THREE.PlaneGeometry(2, 1, 24, 12);
  const p = canopy.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      v = 0.5 - p.getY(i),
      f = Math.min(1, v * 1.2),
      fall = Math.max(0, 6 * v - 5);
    const fold = 0.032 * Math.sin(19 * x + v) + 0.019 * Math.cos(31 * x + v * 2);
    p.setXYZ(
      i,
      x,
      2.942 -
        0.462 * f -
        0.127 * Math.sin(Math.PI * f) +
        fold -
        0.28 * fall * (1 + 0.39 * Math.cos(x * 8)),
      0.06 + 1.29 * f + fall * fold,
    );
  }
  canopy.computeVertexNormals();
  bay.geometry(canopy, red, 0, 0, 0, 0, 0, 0, cloth);
  cloth.endCell(bay.x, bay.z);
  for (const s of [-1, 1]) {
    bay.rail(oak, 0.915 * s, 1.42, 0.021, 0.099, 2.84, 0.125);
    bay.rail(strap, 0.915 * s, 0.337, 0.035, 0.128, 0.114, 0.144);
  }
  bay.finish(floor.site);
}

function lantern(bay: HallBay, h: number) {
  const y = h - 1.77;
  for (const dh of [0, 0.605]) {
    bay.geometry(new THREE.CylinderGeometry(0.307, 0.276, 0.083, 8), brass, 0, y + dh, 0);
    bay.geometry(
      new THREE.TorusGeometry(0.273, 0.026, 6, 16),
      brass,
      0,
      y + dh + 0.032,
      0,
      0,
      Math.PI / 2,
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    bay.rail(strap, 0.25 * Math.sin(a), y + 0.298, 0.25 * Math.cos(a), 0.028, 0.55, 0.028);
  }
  bay.geometry(new THREE.CylinderGeometry(0.069, 0.355, 0.22, 8), oak, 0, y + 0.749, 0);
  bay.geometry(new THREE.TorusGeometry(0.099, 0.021, 6, 14), brass, 0, y + 0.923, 0);
  bay.carved("candles", 0xffedc3, 0, y + 0.022, 0, 0.39, 0.45, 0.28, 0.4);
}

// Cut the border and sun into the same folded cloth surface as the field.
function standard(bay: HallBay, cloth: SceneGeometry, top: number, seed: number) {
  bay.rail(oak, 0, top, 0.0, 1.59, 0.074, 0.084);
  for (const side of [-1, 1]) {
    bay.rail(strap, side * 0.58, top + 0.16, 0, 0.048, 0.37, 0.054);
    bay.geometry(new THREE.SphereGeometry(0.084, 8, 6), brass, side * 0.804, top, 0);
  }
  const width = 1.25,
    height = 1.85;
  const sheet = new THREE.PlaneGeometry(width, height, 24, 36);
  const p = sheet.getAttribute("position");
  const field: number[] = [],
    gold: number[] = [];
  for (let i = 0; i < sheet.index!.count; i += 3) {
    const v = sheet.index!.getX(i);
    const x = p.getX(v),
      y = p.getY(v) - 0.14;
    const r = Math.hypot(x, y),
      angle = Math.atan2(x, y);
    const sun =
      r < 0.145 ||
      Math.abs(r - 0.215) < 0.031 ||
      (r < 0.385 && r > 0.24 && Math.cos(8 * angle) > 0.55);
    const part =
      sun || Math.abs(Math.abs(x) - 0.51) < 0.034 || Math.abs(y + 0.856) < 0.04 ? gold : field;
    part.push(v, sheet.index!.getX(i + 1), sheet.index!.getX(i + 2));
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      v = 0.5 - p.getY(i) / height;
    const tear = 0.08 * (1 + Math.sin(x * 53 + seed)) + 0.36 * Math.abs(x);
    p.setXYZ(
      i,
      x,
      -height * v + tear * v ** 6,
      0.071 * Math.cos(14 * x + v * 2) + v * 0.044 * Math.sin(21 * x + seed),
    );
  }
  sheet.computeVertexNormals();
  bay.geometry(sheet.clone().setIndex(field), 0xd72515, 0, top, 0, 0, 0, 0, cloth);
  bay.geometry(sheet.setIndex(gold), 0xffe191, 0, top, 0, 0, 0, 0, cloth);
  cloth.endCell(bay.x, bay.z);
}

export function campWall(
  bay: HallBay,
  floor: Floor,
  cloth: SceneGeometry,
  kind: ScenePlace["kind"],
  id: number,
) {
  if (kind === "camp") return shelter(bay, floor, cloth);
  if (kind === "altar" || kind === "vigil") {
    standard(
      new HallBay(
        bay.fittings,
        bay.stone,
        bay.x + 0.16 * Math.sin(bay.yaw),
        bay.z + 0.16 * Math.cos(bay.yaw),
        bay.yaw,
      ),
      cloth,
      floor.height - 0.29,
      id,
    );
  } else {
    const y = 2.36 + 0.12 * (id % 3);
    bay.rail(oak, 0, y, 0.22, 1.98, 0.135, 0.49);
    for (const s of [-1, 1]) {
      bay.rail(oak, 0.77 * s, y - 0.31, 0.04, 0.129, 0.686, 0.18);
      bay.rail(strap, 0.77 * s, y - 0.224, 0.228, 0.102, 0.555, 0.103, 0, 0.85);
    }
    bay.carved(
      id % 2 ? "bag" : "bones",
      0xe3ba94,
      -0.49,
      y + 0.056,
      0.223,
      0.58,
      0.42,
      0.447,
      0.42,
    );
    bay.carved("bowl", 0xfbd89e, 0.052, y + 0.052, 0.207, 0.37, 0.157, 0.343);
    bay.carved("candles", 0xffebca, 0.59, y + 0.053, 0.26, 0.455, 0.481, 0.319);
  }
  bay.finish(floor.site);
}

export function ancientHall(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  cloth: SceneGeometry,
) {
  const { dungeon: d, tile, height } = floor;
  const dx = Math.sign(d.spawn.x - d.exit.x),
    dz = Math.sign(d.spawn.y - d.exit.y);
  for (const cell of d.decoration ?? []) {
    if (
      cell.kind !== "pillar" ||
      (cell.x - d.exit.x) * dx + (cell.y - d.exit.y) * dz !== 1 ||
      Math.abs((cell.x - d.exit.x) * dz - (cell.y - d.exit.y) * dx) !== 1
    )
      continue;
    const p = gridToWorld(d, cell, tile);
    const bay = new HallBay(groups, props, p.x + dx * 0.77, p.z + dz * 0.77, Math.atan2(dx, dz));
    standard(bay, cloth, height - 0.29, cell.x + cell.y);
    bay.finish(floor.site);
    floor.rim(p.x + dx * 1.4, p.z + dz * 1.4, bay.yaw);
  }
  for (const step of [2, 5]) {
    const hall = crossing(floor, groups, props, step);
    if (!hall || hall.span < 4) continue;
    const { bay, span } = hall;
    truss(bay, span, floor.height);
    if (step === 5) lantern(bay, floor.height);
    else {
      // The camp takes one wall. The opposite end of the beam carries the
      // company colours across the cold shaft seen from the starting tile.
      // Leave the takeable torch and the flame visible below the beam.
      const wallX = bay.x + dz * span * 0.5;
      const wallZ = bay.z - dx * span * 0.5;
      const torch = floor.fires.some(
        ({ root }) =>
          root.userData.wallTorchTakeable &&
          Math.hypot(root.position.x - wallX, root.position.z - wallZ) < 1,
      );
      const side = span * 0.5 - (torch ? 1.67 : 0.965);
      const flag = new HallBay(
        groups,
        props,
        bay.x + side * dz + dx * 0.18,
        bay.z - side * dx + dz * 0.18,
        bay.yaw,
      );
      standard(flag, cloth, floor.height - 0.77, d.seedHash);
      flag.finish(floor.site);
    }
    bay.finish(floor.site);
  }
}
