import { unravel } from "./WornCloth";
import { footing, niche, timber, plank, stoneGain } from "./AncientStone";
import { RoomGroups } from "./RoomGroups";
import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { crossing, HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";
import type { ScenePlace } from "./ScenePlaces";
import type { SceneGeometry } from "./SceneGeometry";

const oak = 0xffb16e,
  strap = 0x9a8067,
  brass = 0xffc164;

const glass = 0xff9024;
// Linear multipliers compensate for the dark oak base. Only glass surrounds
// a light source, so it can stay bright when the lantern is seen from below.
const reflectance = new Map([
  [glass, 570],
  [plank, 13],
  [oak, 15],
  [brass, 10],
  [strap, 9],
]);

// Retain the normal room batch and its visibility ranges. Bake reflected light
// only into the new joinery, leaving the atlas colours on furniture intact.
export class AncientFittings extends RoomGroups {
  camp?: { x: number; z: number };
  private vertices = 0;
  private readonly finishes: { start: number; end: number; gain: number }[] = [];
  override append(g: THREE.BufferGeometry, m: THREE.Matrix4, color: number) {
    const start = this.vertices;
    super.append(g, m, color);
    this.vertices += g.getAttribute("position").count;
    const gain = reflectance.get(color) ?? stoneGain(color);
    if (gain) this.finishes.push({ start, end: this.vertices, gain });
  }
  override *build(material: THREE.Material, name: string) {
    const batch = yield* super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry,
      colors = g.getAttribute("color");
    const normals = g.getAttribute("normal"),
      p = g.getAttribute("position");
    for (const { start, end, gain } of this.finishes) {
      yield;
      for (let i = start; i < end; i++) {
        const top = Math.max(0, normals.getY(i)),
          foot = Math.min(1, p.getY(i) * 3);
        const light = gain * (0.58 + 0.42 * foot) * (1 + 1.25 * top);
        colors.setXYZ(
          i,
          colors.getX(i) * light,
          colors.getY(i) * light,
          colors.getZ(i) * light * 0.9,
        );
      }
    }
    return batch;
  }
}

function truss(bay: HallBay, span: number, h: number) {
  const half = span / 2;
  timber(bay, 0, h - 0.61, 0, span + 0.08, 0.315, 0.345);
  bay.rail(strap, 0, h - 0.77, 0, span, 0.045, 0.36);
  for (const side of [-1, 1]) {
    const x = side * half;
    timber(bay, x - side * 0.135, h - 0.91, 0, 0.304, 1.52, 0.351);
    timber(bay, x - side * 0.678, h - 1.062, 0, 1.524, 0.23, 0.249, -side * 0.707);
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
  if (bay.fittings instanceof AncientFittings) bay.fittings.camp = { x: bay.x, z: bay.z };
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
  const canopy = new THREE.PlaneGeometry(2, 1, 60, 12);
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
        0.28 * fall * (1 + 0.39 * Math.cos(x * 8) + 0.2 * Math.sin(x * 57)),
      0.06 + 1.29 * f + fall * fold,
    );
  }
  canopy.computeVertexNormals();
  bay.geometry(canopy, red, 0, 0, 0, 0, 0, 0, cloth);
  cloth.endCell(bay.x, bay.z);
  for (const s of [-1, 1]) {
    timber(bay, 0.915 * s, 1.42, 0.021, 0.099, 2.84, 0.125);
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
  bay.geometry(new THREE.CylinderGeometry(0.188, 0.175, 0.422, 8), glass, 0, y + 0.3, 0);
  // Three suspension chains carry a crown of six candle cups.
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      x = Math.sin(a),
      z = Math.cos(a);
    const arm = (radius: number, dy: number) => new THREE.Vector3(x * radius, dy, z * radius);
    bay.geometry(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          arm(0.22, 0.08),
          arm(0.48, -0.025),
          arm(0.68, 0.075),
          arm(0.71, 0.19),
        ]),
        10,
        0.033,
        6,
      ),
      brass,
      0,
      y,
      0,
    );
    bay.geometry(
      new THREE.CylinderGeometry(0.131, 0.066, 0.112, 10),
      brass,
      x * 0.71,
      y + 0.225,
      z * 0.71,
    );
    bay.geometry(
      new THREE.CylinderGeometry(0.053, 0.061, 0.157, 8),
      0xffe5bd,
      x * 0.71,
      y + 0.35,
      z * 0.71,
    );
    bay.geometry(
      new THREE.ConeGeometry(0.047, 0.145, 7),
      glass,
      x * 0.71,
      y + 0.496,
      z * 0.71,
      -x * 0.17,
    );
    if (i % 2 === 0)
      for (let j = 0; j < 14; j++) {
        const t = j / 13;
        bay.geometry(
          new THREE.TorusGeometry(0.041, 0.012, 4, 8).scale(1, 1.57, 1),
          strap,
          x * (0.61 - 0.45 * t),
          y + 0.09 + 1.64 * t,
          z * (0.61 - 0.45 * t),
          x * 0.26,
          -z * 0.26,
          a + (j % 2) * 1.4,
        );
      }
  }
  bay.carved("candles", 0xffedc3, 0, y + 0.022, 0, 0.39, 0.45, 0.28, 0.4);
}

// Cut the border and sun into the same folded cloth surface as the field.
function standard(bay: HallBay, cloth: SceneGeometry, top: number, seed: number) {
  bay.rail(oak, 0, top, 0.0, 1.59, 0.074, 0.084);
  for (const side of [-1, 1]) {
    bay.rail(strap, side * 0.58, top + 0.16, 0, 0.048, 0.37, 0.054);
    bay.geometry(new THREE.SphereGeometry(0.084, 8, 6), brass, side * 0.804, top, 0);
  }
  for (const x of [-0.56, -0.28, 0, 0.28, 0.56])
    bay.geometry(
      new THREE.TorusGeometry(0.065, 0.017, 5, 10),
      brass,
      x,
      top - 0.012,
      0,
      0,
      0,
      Math.PI / 2,
    );
  const width = 1.25,
    height = 1.92;
  const sheet = new THREE.PlaneGeometry(width, height, 42, 36);
  const p = sheet.getAttribute("position");
  unravel(sheet, seed);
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
      (sun || Math.abs(Math.abs(x) - 0.51) < 0.034 || Math.abs(y + 0.856) < 0.04) &&
      Math.sin(v * 9 + seed) < 0.83
        ? gold
        : field;
    part.push(v, sheet.index!.getX(i + 1), sheet.index!.getX(i + 2));
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      v = 0.5 - p.getY(i) / height;
    const tear =
      0.088 * (1 + Math.sin(x * 78 + seed)) +
      0.114 * Math.abs(Math.sin(x * 133)) +
      0.36 * Math.abs(x);
    p.setXYZ(
      i,
      x,
      -height * v + tear * v ** 6 - 0.04 * (1 - v) * Math.cos(x * 3),
      0.069 * Math.cos(15 * x + v * 2) + v * 0.044 * Math.sin(21 * x + seed),
    );
  }
  sheet.computeVertexNormals();
  bay.geometry(sheet.clone().setIndex(field), 0x844f42, 0, top, 0, 0, 0, 0, cloth);
  bay.geometry(sheet.setIndex(gold), 0xbc9869, 0, top, 0, 0, 0, 0, cloth);
  cloth.endCell(bay.x, bay.z);
}

// Let the existing camp emitter animate tongues of fire between the coals.
export function campWicks(wicks: THREE.Vector3[]) {
  for (const side of [-1, 0, 1]) {
    const count = side === 0 ? 7 : side === 1 ? 4 : 3;
    for (let i = 0; i < count; i++)
      wicks.push(
        new THREE.Vector3(
          side * 0.047 + 0.012 * Math.sin(i * 1.3),
          0.115 + 0.024 * i,
          side * 0.016 + 0.008 * Math.sin(i),
        ),
      );
  }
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

// Smaller timber frames repeat at straight passage bays. Leave turns, doors,
// occupied wall sockets and the approach to the gate open.
function passages(floor: Floor, groups: SceneGeometry, props: SceneGeometry) {
  const { dungeon: d, tile, height: h } = floor;
  for (const cell of floor.cells) {
    const { x, y } = cell;
    if ((x + y) % 4 !== 0 || floor.occupancy.isOccupied(x, y)) continue;
    const vertical = !d.grid[y]?.[x - 1] && !d.grid[y]?.[x + 1];
    const horizontal = !d.grid[y - 1]?.[x] && !d.grid[y + 1]?.[x];
    if (vertical === horizontal) continue;
    const dx = horizontal ? 1 : 0,
      dz = vertical ? 1 : 0;
    if (!d.grid[y + dz]?.[x + dx] || !d.grid[y - dz]?.[x - dx]) continue;
    const p = gridToWorld(d, cell, tile);
    const bay = new HallBay(groups, props, p.x, p.z, horizontal ? Math.PI / 2 : 0);
    timber(bay, 0, h - 0.33, 0, tile + 0.05, 0.256, 0.235);
    for (const s of [-1, 1]) {
      timber(bay, s * (tile / 2 - 0.067), h - 0.79, 0, 0.171, 1.41, 0.233);
      timber(bay, s * (tile / 2 - 0.369), h - 0.713, 0, 0.96, 0.149, 0.194, -s * 0.77);
      bay.rail(strap, s * (tile / 2 - 0.081), h - 1.393, 0, 0.204, 0.097, 0.264);
    }
    bay.finish(floor.site);
  }
  // Carry the low carved bases into each room, between its doorways.
  for (const room of d.rooms) {
    if (room.role === "entrance") continue;
    for (const s of [-1, 1]) {
      const dx = room.id % 2 ? s : 0,
        dz = room.id % 2 ? 0 : s;
      const cell = {
        x: room.center.x + dx * Math.floor(room.width / 2) - dz,
        y: room.center.y + dz * Math.floor(room.height / 2) + dx,
      };
      const { x, y } = cell;
      if (
        !d.grid[y]?.[x] ||
        d.grid[y + dz]?.[x + dx] ||
        floor.occupancy.hasAny(
          x,
          y,
          Bit.Hazard | Bit.Solid | Bit.WallDecoration | Bit.Objective | Bit.Object,
        )
      )
        continue;
      const p = gridToWorld(d, cell, tile);
      const bay = new HallBay(
        groups,
        props,
        p.x + (dx * tile) / 2,
        p.z + (dz * tile) / 2,
        Math.atan2(-dx, -dz),
      );
      timber(bay, 0, h - 0.42, 0.106, 0.349, 0.86, 0.299);
      timber(bay, 0, h - 0.358, 0.382, 0.314, 0.233, 0.857);
      timber(bay, 0, h - 0.742, 0.421, 0.186, 0.996, 0.183, 0, 0.74);
      footing(bay, floor);
    }
  }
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
  passages(floor, groups, props);
  // Late pickup placement can displace the camp from its planned side.
  // Choose the free wall using the actual shelter, even in mirrored halls.
  const camp = groups instanceof AncientFittings ? groups.camp : undefined;
  const spawn = gridToWorld(d, d.spawn, tile);
  const openingSide = camp && (camp.x - spawn.x) * dz - (camp.z - spawn.z) * dx > 0 ? -1 : 1;
  for (const step of [2, 3, 4, 5, 6]) {
    if (step >= Math.hypot(d.exit.x - d.spawn.x, d.exit.y - d.spawn.y) - 1) break;
    const hall = crossing(floor, groups, props, step);
    if (!hall || hall.span < 4) continue;
    const { bay, span } = hall;
    truss(bay, span, floor.height);
    for (const s of [-1, 1]) {
      const x = bay.x + dz * s * span * 0.5,
        z = bay.z - dx * s * span * 0.5;
      const yaw = bay.yaw - (s * Math.PI) / 2;
      if (
        floor.fires.some(({ root }) => Math.hypot(x - root.position.x, z - root.position.z) < 0.8)
      )
        continue;
      if (s === openingSide && step === 2) {
        niche(new HallBay(groups, props, x + dx * 0.89, z + dz * 0.89, yaw), s);
        footing(new HallBay(groups, props, x - dx * 0.72, z - dz * 0.72, yaw), floor, cloth);
      } else footing(new HallBay(groups, props, x, z, yaw), floor);
    }
    if (step === 5) lantern(bay, floor.height);
    else if (step === 2) {
      // The camp takes one wall. The opposite end of the beam carries the
      // company colours across the cold shaft seen from the starting tile.
      // Leave the takeable torch and the flame visible below the beam.
      const wallX = bay.x + openingSide * dz * span * 0.5;
      const wallZ = bay.z - openingSide * dx * span * 0.5;
      const torch = floor.fires.some(
        ({ root }) =>
          root.userData.wallTorchTakeable &&
          Math.hypot(root.position.x - wallX, root.position.z - wallZ) < 1,
      );
      const side = openingSide * (span * 0.5 - (torch ? 1.67 : 0.965));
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
