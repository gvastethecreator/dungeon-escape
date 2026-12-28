import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import type { Floor } from "./FloorScenes";
import { projectBoxUvs, studGeometry } from "./ObjectGeometryKit";
import { SceneGeometry } from "./SceneGeometry";
import type { WallBays } from "./WallBays";

// The mill scale survives in the web. Corners worn by the chains and
// boots catch more of the furnace light. Bake that distinction once.
export class RolledIron extends SceneGeometry {
  override build(material: THREE.Material, name: string) {
    const batch = super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry;
    const color = g.getAttribute("color");
    const normal = g.getAttribute("normal");
    for (let i = 0; i < color.count; i++) {
      const face = Math.max(
        Math.abs(normal.getX(i)),
        Math.abs(normal.getY(i)),
        Math.abs(normal.getZ(i)),
      );
      const edge = (1 - face) * 13;
      const gain = 1.7 + edge;
      color.setXYZ(
        i,
        Math.max(0.07, color.getX(i)) * gain,
        Math.max(0.054, color.getY(i)) * gain,
        Math.max(0.046, color.getZ(i)) * gain,
      );
    }
    return batch;
  }
}

const plate = 0xb39883,
  lip = 0xffd7ad,
  rust = 0x896153;
const pin = studGeometry(0.043);
const link = new THREE.TorusGeometry(0.042, 0.016, 4, 8).scale(1, 1.52, 1);
const cuff = new THREE.TorusGeometry(0.15, 0.033, 6, 16).scale(1, 1.13, 1.68);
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

export function hoist(b: WallBays, h: number, x: number) {
  b.block(plate, x, h - 0.55, 0, 0.29, 0.117, 0.41);
  b.part(eye, lip, x, h - 0.64, 0);
  for (let i = 0; i < 9; i++)
    b.part(link, i % 2 ? plate : lip, x, h - 0.745 - i * 0.107, 0, 0, 0, i % 2 ? 0.34 : 1.91);
  b.part(eye, plate, x, h - 1.71, 0, 0, 0, 0.34);
  b.part(hook, lip, x, h - 1.756, 0, 0, 0, 0.34);
}

function shackles(b: WallBays) {
  for (const s of [-1, 1]) {
    const x = s * 0.55;
    b.block(plate, x, 2.32, 0.032, 0.315, 0.295, 0.092);
    for (const a of [-0.11, 0.11]) for (const y of [2.224, 2.416]) b.part(pin, lip, x + a, y, 0.08);
    b.part(eye, lip, x, 2.32, 0.114, 0, 0, Math.PI / 2);
    for (let i = 0; i < 8; i++)
      b.part(link, i % 2 ? lip : plate, x, 2.254 - i * 0.104, 0.143, 0, 0, i % 2 ? 1.73 : 0.16);
    b.part(cuff, lip, x, 1.304, 0.137);
    for (const a of [-0.151, 0.151]) {
      b.block(plate, x + a, 1.304, 0.137, 0.099, 0.063, 0.14);
      b.part(pin, lip, x + a, 1.304, 0.207);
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
      [0.031 - w, d],
      [w - 0.031, d],
      [w, d - 0.035],
      [w, -0.035],
    ] as const) {
      const n = vertices.length / 3;
      vertices.push(x, y, z);
      if (offset && n > offset) indices.push(n - 7, n - 6, n, n - 7, n, n - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return projectBoxUvs(g, "y");
}

export function lineFoundry(b: WallBays, floor: Floor) {
  const { cells, dungeon, tile, height, occupancy } = floor;
  const brace = rib(height);
  const half = tile / 2;
  const band = projectBoxUvs(new THREE.BoxGeometry(0.344, 0.138, 0.228), "x");
  const sill = projectBoxUvs(new THREE.BoxGeometry(tile, 0.242, 0.133), "x");
  const shoe = projectBoxUvs(new THREE.BoxGeometry(0.493, 0.08, 0.253), "x");
  const blocked = Bit.Object | Bit.Solid | Bit.WallDecoration | Bit.Objective | Bit.Hazard;
  for (const cell of cells) {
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
      const along = x * dz - y * dx;
      // One column at each shared seam. Stop before an opening.
      if (
        dungeon.grid[y - dx]?.[x + dz] &&
        !dungeon.grid[y - dx - dz]?.[x + dz - dx] &&
        (hall || along % 2 === 0)
      ) {
        b.part(brace, plate, half, 0, 0);
        b.part(band, lip, half, height - 1.1, 0.072);
        b.part(shoe, plate, half, 0.349, 0.108);
        for (const s of [-1, 1]) {
          b.part(pin, lip, half + s * 0.096, height - 1.1, 0.19);
          b.part(pin, lip, half + s * 0.145, 0.349, 0.232);
        }
      }
      if (
        !occupancy.hasAny(x, y, blocked) &&
        (hall ? dx + dz > 0 && along % 3 !== 0 : (along + dungeon.seedHash) % 7 === 0)
      )
        shackles(b);
      b.finish(wx, wz);
    }
  }
}
