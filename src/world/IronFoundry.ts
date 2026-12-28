import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import type { Floor } from "./FloorScenes";
import { projectBoxUvs, studGeometry } from "./ObjectGeometryKit";
import { FireJoinery } from "./FireJoinery";
import type { RoomLife } from "./RoomLife";
import type { WallBays } from "./WallBays";

// The mill scale survives in the web. Corners worn by the chains and
// boots catch more of the furnace light. Bake that distinction once.
export class RolledIron extends FireJoinery {
  override finishSurface = (g: THREE.BufferGeometry, start: number, end: number) => {
    const color = g.getAttribute("color");
    const normal = g.getAttribute("normal");
    for (let i = start; i < end; i++) {
      const face = Math.max(
        Math.abs(normal.getX(i)),
        Math.abs(normal.getY(i)),
        Math.abs(normal.getZ(i)),
      );
      const edge = (1 - face) * 26;
      const gain = 2.95 + edge + Math.max(0, normal.getY(i)) * 3.2;
      color.setXYZ(
        i,
        Math.max(0.07, color.getX(i)) * gain,
        Math.max(0.054, color.getY(i)) * gain,
        Math.max(0.046, color.getZ(i)) * gain,
      );
    }
  };
}

const plate = 0xbf9474,
  lip = 0xffd7ad,
  rust = 0x896153;
export const coal = projectBoxUvs(new THREE.IcosahedronGeometry(0.105).scale(1.3, 1, 0.84), "x");

// The coals that roll furthest from the mouth have already gone black.
const clinker = coal.clone().scale(0.55, 0.4, 0.52);
export function spillCoals(b: WallBays, side: number, reach: number) {
  const phase = b.frame.elements[12] * 1.17 + b.frame.elements[14];
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const hot = i % 3 !== 1 && t < 0.74;
    const x = side * (0.11 + 0.58 * t) + 0.167 * Math.cos(i * 2.37 + phase);
    b.part(
      clinker,
      hot ? (i % 2 ? 0xb22a08 : 0xff7115) : 0x503026,
      x,
      0.019,
      reach + t * t * 0.66 + 0.064 * Math.sin(i * 4 + phase),
      0.24 * Math.sin(i),
      0,
      i,
      hot,
    );
  }
}

const pin = studGeometry(0.043);
const link = new THREE.TorusGeometry(0.042, 0.016, 4, 8).scale(1, 1.52, 1);
const cuff = new THREE.TorusGeometry(0.15, 0.033, 6, 16).scale(1, 1.13, 1.68);
const rim = new THREE.TorusGeometry(0.157, 0.009, 3, 16).scale(1, 1.13, 1);
const eye = new THREE.TorusGeometry(0.068, 0.022, 5, 10);
const hook = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.15, 0),
    new THREE.Vector3(0.106, -0.39, 0),
    new THREE.Vector3(0.033, -0.53, 0),
    new THREE.Vector3(-0.11, -0.51, 0),
    new THREE.Vector3(-0.156, -0.355, 0),
  ]),
  18,
  0.042,
  6,
);
const points = hook.getAttribute("position");
for (let i = 0; i < points.count; i++) {
  const taper = Math.max(0.025, 1 - (hook.getAttribute("uv").getX(i) - 0.78) * 4.5);
  if (taper < 1) {
    const center = hook.parameters.path.getPointAt(hook.getAttribute("uv").getX(i));
    points.setXYZ(
      i,
      center.x + (points.getX(i) - center.x) * taper,
      center.y + (points.getY(i) - center.y) * taper,
      points.getZ(i) * taper,
    );
  }
}
hook.computeVertexNormals();
// Keep the foot of the hook at zero for the same baked contact gradient
// as the links. Negative local heights used to black out the whole barb.
hook.translate(0, 0.58, 0);

export function hoist(b: WallBays, h: number, x: number) {
  b.block(plate, x, h - 0.55, 0, 0.29, 0.117, 0.41);
  b.part(eye, lip, x, h - 0.64, 0);
  for (let i = 0; i < 9; i++)
    b.part(
      link,
      i % 2 ? 0xd07d33 : 0xffba69,
      x,
      h - 0.745 - i * 0.107,
      0,
      0,
      0,
      i % 2 ? -0.48 : 1.09,
      true,
    );
  b.part(eye, plate, x, h - 1.71, 0, 0, 0, 2.92);
  b.part(hook, 0xd78342, x, h - 2.336, 0, 0, 0, 2.92, true);
}

// A slack span hanging off the near rail. Sample at equal arc lengths
// so the links stay joined on the steep flanks. The hook hangs outside
// the walking line and catches the orange reflection from the vents.
export function gantry(b: WallBays, h: number, side: number, z: number) {
  const y = h - 0.15;
  const sag = 0.68;
  for (const x of [-0.91, 0.91]) b.part(eye, 0xb07544, x, y, z, 0, 0, 0, true);
  const arc = (t: number) => {
    const k = (2 * sag) / 0.91;
    return 0.455 * (t * Math.hypot(1, k * t) + Math.asinh(k * t) / k);
  };
  const length = arc(1);
  for (let i = -10; i <= 10; i++) {
    const goal = (i * length) / 10.5;
    let t = goal / length;
    for (let j = 0; j < 3; j++) t -= (arc(t) - goal) / Math.hypot(0.91, 2 * sag * t);
    b.part(
      link,
      i % 2 ? 0xffc786 : 0xc46326,
      0.91 * t,
      y - sag * (1 - t * t),
      z,
      Math.atan((2 * sag * t) / 0.91) - Math.PI / 2,
      0,
      i % 2 ? 0.35 : 1.92,
      true,
    );
  }
  const x = 0.91 * side;
  const n = Math.max(1, Math.floor((y - 2.84) / 0.107));
  for (let i = 0; i < n; i++)
    b.part(
      link,
      i % 2 ? 0x965332 : 0xf4a364,
      x,
      y - 0.094 - i * 0.107,
      z,
      0,
      0,
      i % 2 ? 0.42 : 1.99,
      true,
    );
  const end = y - n * 0.107;
  b.part(eye, 0x963c1b, x, end - 0.094, z, 0, 0, side * 0.72, true);
  b.part(hook, 0xc35d20, x, end - 0.723, z, 0, 0, side * 0.72, true);
}

// Radiant heat lives in the gaps between two layers of clinker. The
// outer skin is torch-lit and sits back from the front of the grate.
const ember = coal.clone().scale(0.9, 0.8, 0.62).translate(0, 0.085, 0);
const crust = coal.clone().scale(0.91, 0.64, 0.51).translate(0, 0.06, 0);
export function fireBed(b: WallBays, width: number, y: number, z: number, rows: number) {
  const n = Math.ceil(width / 0.16);
  const seed = b.frame.elements[12] + b.frame.elements[14] * 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const a = seed + i * 3.73 + j * 2.33;
      const x = width * ((i + 0.5) / n - 0.5);
      const base = y + 0.105 * j + 0.032 * Math.cos(a);
      b.part(
        ember,
        j === 0 ? 0xffdf73 : j === rows - 1 ? 0xa32e0c : 0xff8a18,
        x,
        base,
        z,
        0.27 * Math.sin(a),
        0,
        a,
        true,
      );
      if (j === rows - 1 || Math.cos(a * 3) > -0.32)
        b.part(
          crust,
          j === rows - 1 ? 0x39201c : 0x713323,
          x + 0.031 * Math.sin(a),
          base + 0.062,
          z + 0.063,
          0.37 * Math.cos(a),
          0,
          a,
        );
    }
  }
}

export function coalBasket(b: WallBays, h: number, panel: number) {
  b.block(0x39272a, 0, h - 0.613, 0, panel + 0.134, 0.302, 0.45);
  b.block(plate, 0, h - 0.993, 0, panel + 0.025, 0.143, 0.563);
  for (const side of [-1, 1]) {
    for (let i = -4; i <= 4; i++)
      b.part(
        ember,
        i % 3 ? 0xff701a : 0xffc650,
        (i * panel) / 9,
        h - 0.933 + 0.025 * Math.cos(i * 3),
        side * 0.125,
        0.23 * i,
        0,
        i,
        true,
      );
    for (let i = -3; i <= 3; i++)
      b.block(lip, (i * panel) / 6, h - 0.801, side * 0.24, 0.066, 0.397, 0.083, 0, 0.74);
  }
}

function hearth(b: WallBays, width: number) {
  b.block(0x312125, 0, 0.49, 0.061, width + 0.1, 0.77, 0.141);
  b.block(0x71402c, 0, 0.22, 0.151, width + 0.13, 0.21, 0.337);
  fireBed(b, width - 0.13, 0.287, 0.161, 4);
  for (const sign of [-1, 1]) b.block(rust, (sign * width) / 2, 0.53, 0.14, 0.118, 0.75, 0.331);
  for (let i = -3; i <= 3; i++)
    b.block(plate, (i * width) / 8, 0.541, 0.294, 0.044, 0.54, 0.046, i * 0.017);
  b.block(0x50302a, 0, 0.349, 0.278, width, 0.11, 0.086);
  b.block(0x463128, 0, 0.834, 0.133, width + 0.13, 0.145, 0.394, 0, 0.95);
}

function shackles(b: WallBays) {
  for (const s of [-1, 1]) {
    const x = s * 0.55;
    b.block(plate, x, 2.32, 0.032, 0.315, 0.295, 0.092);
    for (const a of [-0.11, 0.11]) for (const y of [2.224, 2.416]) b.part(pin, lip, x + a, y, 0.08);
    b.part(eye, lip, x, 2.32, 0.114, 0, 0, Math.PI / 2);
    for (let i = 0; i < 8; i++)
      b.part(link, i % 2 ? lip : plate, x, 2.254 - i * 0.104, 0.143, 0, 0, i % 2 ? 1.73 : 0.16);
    b.part(cuff, 0xffebd5, x, 1.304, 0.137);
    b.part(rim, 0xb87543, x, 1.304, 0.19, 0, 0, 0, true);
    for (const a of [-0.151, 0.151]) {
      b.block(plate, x + a, 1.304, 0.137, 0.099, 0.063, 0.14);
      b.part(pin, 0xc27f47, x + a, 1.304, 0.207, 0, 0, 0, true);
    }
    b.block(rust, x, 1.113, 0.137, 0.084, 0.121, 0.104);
    b.part(pin, lip, x, 1.11, 0.188);
  }
  for (let i = -6; i <= 6; i++) {
    const t = i / 6.5;
    b.part(
      link,
      i % 2 ? plate : lip,
      0.55 * t,
      1.865 + 0.455 * t * t,
      0.155,
      Math.atan(1.65 * t) - Math.PI / 2,
      0,
      i % 2 ? 1.88 : 0.31,
    );
  }
}

// Sweep the full section from shoe to knee. The back stays buried in
// the wall while the outer flange curves in under the ceiling.
function rib(h: number) {
  const vertices: number[] = [],
    indices: number[] = [];
  for (const [y, w, d] of [
    [0, 0.276, 0.257],
    [0.26, 0.276, 0.257],
    [0.32, 0.223, 0.208],
    [0.58, 0.206, 0.189],
    [0.661, 0.15, 0.144],
    [h - 1.12, 0.15, 0.144],
    [h - 0.78, 0.15, 0.213],
    [h - 0.44, 0.15, 0.393],
    [h - 0.16, 0.15, 0.664],
    [h, 0.15, 0.92],
  ] as const) {
    const offset = vertices.length / 3;
    for (const [x, z] of [
      [-w, -0.035],
      [-w, d - 0.035],
      [-w, d - 0.035],
      [0.031 - w, d],
      [0.031 - w, d],
      [w - 0.031, d],
      [w - 0.031, d],
      [w, d - 0.035],
      [w, d - 0.035],
      [w, -0.035],
    ] as const) {
      const n = vertices.length / 3;
      vertices.push(x, y, z);
      // Split the sections at each bevel to keep their normals sharp.
      if (offset && n % 2) indices.push(n - 11, n - 10, n, n - 11, n, n - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return projectBoxUvs(g, "y");
}

// The vent mask is 0.58 by 0.66 metres. Its six slots follow cos(12u).
// Seat the solid bars between them so the existing embers still show through.
export function ventFrames(b: WallBays, life: RoomLife) {
  const rail = projectBoxUvs(new THREE.BoxGeometry(0.029, 0.022, 0.51), "y");
  for (const {
    site: { x, z, yaw },
    wall,
    overhead,
    passage,
  } of life.corners) {
    if (wall || overhead || !passage) continue;
    b.frame.makeRotationY(yaw).setPosition(x, 0, z);
    for (const side of [-1, 1]) {
      b.block(0x5d4234, side * 0.253, 0.009, 0, 0.036, 0.029, 0.582);
      b.block(0x5d4234, 0, 0.009, side * 0.27, 0.478, 0.029, 0.041);
    }
    // Pack the hot clinker just below the bars of the surviving grate.
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        b.part(
          clinker,
          (i + j) % 3 ? 0xff6d18 : 0xffd65a,
          i * 0.091,
          -0.033 + 0.006 * Math.cos(j + x),
          j * 0.096,
          0,
          0,
          i + j,
          true,
        );
    for (let i = -2; i <= 2; i++) b.part(rail, rust, (0.29 * Math.PI * i) / 12, 0.016, 0);
    spillCoals(b, Math.cos(x + z) < 0 ? -1 : 1, 0.31);
    b.block(0x644b3e, 0, 0.022, 0, 0.48, 0.017, 0.024);
    b.finish(x, z);
  }
}

export function* lineFoundry(b: WallBays, floor: Floor) {
  const { cells, dungeon, tile, height, occupancy } = floor;
  const brace = rib(height);
  const half = tile / 2;
  const band = projectBoxUvs(new THREE.BoxGeometry(0.344, 0.138, 0.228), "x");
  const sill = projectBoxUvs(new THREE.BoxGeometry(tile, 0.242, 0.133), "x");
  const shoe = projectBoxUvs(new THREE.BoxGeometry(0.493, 0.08, 0.253), "x");
  const blocked = Bit.Solid | Bit.WallDecoration | Bit.Objective | Bit.Hazard;
  const flange = projectBoxUvs(new THREE.BoxGeometry(0.422, 0.067, 0.228), "x");
  const rail = projectBoxUvs(new THREE.BoxGeometry(tile, 0.092, 0.118), "x");
  const seam = new THREE.BoxGeometry(0.419, 0.013, 0.016);
  const hem = new THREE.BoxGeometry(tile, 0.018, 0.019);
  const vents: { x: number; z: number; yaw: number; jamb: boolean; rank: number }[] = [];
  for (const cell of cells) {
    yield;
    const { x, y } = cell;
    const hall = dungeon.topology?.corridors[y * dungeon.width + x];
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (dungeon.grid[y - dz]?.[x - dx]) continue;
      const p = gridToWorld(dungeon, cell, tile);
      const wx = p.x - half * dx,
        wz = p.z - half * dz;
      b.frame.makeRotationY(Math.atan2(dx, dz)).setPosition(wx, 0, wz);
      b.part(sill, rust, 0, 0.121, -0.018);
      b.part(rail, plate, 0, height - 0.046, 0.82);
      b.part(rail, plate, 0, height - 0.046, half + 0.52);
      b.part(hem, 0x754422, 0, height - 0.09, half + 0.465, 0, 0, 0, true);
      const along = x * dz - y * dx;
      // One column at each shared seam. Stop before an opening.
      if (
        dungeon.grid[y - dx]?.[x + dz] &&
        !dungeon.grid[y - dx - dz]?.[x + dz - dx] &&
        (hall || along % 2 === 0)
      ) {
        b.part(brace, 0xd9b289, half, 0, 0);
        b.part(band, lip, half, height - 1.1, 0.072);
        b.part(shoe, plate, half, 0.349, 0.108);
        b.part(flange, lip, half, 0.568, 0.093);
        b.part(seam, 0x82411b, half, 0.598, 0.207, 0, 0, 0, true);
        for (const s of [-1, 1]) {
          b.part(pin, lip, half + s * 0.096, height - 1.1, 0.19);
          b.part(pin, lip, half + s * 0.145, 0.349, 0.232);
        }
      }
      if (
        hall &&
        dx + dz < 0 &&
        Math.abs(along) % 4 === 1 &&
        !occupancy.hasAny(x, y, blocked | Bit.CeilingDecoration)
      )
        gantry(b, height, along > 0 ? 1 : -1, 0.82);
      // The cold cuffs stand out against a banked fire beneath them.
      // Break up long runs at the jambs, leaving a cool bay between fires.
      const jamb = !dungeon.grid[y - dx]?.[x + dz] || !!dungeon.grid[y - dx - dz]?.[x + dz - dx];
      const hot = hall ? (along + dx + dz) % 3 !== 0 : jamb || along % 4 === 0;
      if (hot && !occupancy.hasAny(x, y, blocked | Bit.Object)) {
        const distance = dungeon.distances[y * dungeon.width + x]!;
        vents.push({
          x: wx,
          z: wz,
          yaw: Math.atan2(dx, dz),
          jamb,
          rank: distance + (hall ? 0 : 3) + Math.sin(11 * along),
        });
      }
      // Hangers also set Object, but their wall is still free.
      if (
        !occupancy.hasAny(x, y, blocked) &&
        (!occupancy.hasAny(x, y, Bit.Object) || occupancy.hasAny(x, y, Bit.CeilingDecoration)) &&
        (hall ? dx + dz > 0 : (along + dungeon.seedHash) % 7 === 0)
      )
        shackles(b);
      b.finish(wx, wz);
    }
  }
  const fired: typeof vents = [];
  for (const vent of vents.sort((a, b) => a.rank - b.rank)) {
    const { x, z, yaw, jamb } = vent;
    if (fired.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 4.3 ** 2)) continue;
    yield;
    b.frame.makeRotationY(yaw).setPosition(x, 0, z);
    hearth(b, jamb ? 1.14 : 1.68);
    spillCoals(b, fired.length % 2 ? 1 : -1, 0.32);
    b.finish(x, z);
    fired.push(vent);
    if (fired.length >= 18) break;
  }
}
