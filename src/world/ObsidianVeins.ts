import * as THREE from "three";
import { SceneGeometry } from "./SceneGeometry";
import { mergePlaced, projectBoxUvs } from "./ObjectGeometryKit";
import type { Floor } from "./FloorScenes";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { gridToWorld } from "../dungeon/gridCollision";
import type { WallBays } from "./WallBays";

// Broken basalt has broad cleavage faces, a narrow glancing edge and
// an oblique cap. Keep the narrower internal splinters luminous.
function blade(radius: number, length: number) {
  const heel = [],
    shoulder = [],
    positions: number[] = [];
  const tip = [radius * 0.44, length, radius * 0.31];
  // A pair of close cuts leaves a thin polished arris along larger blades.
  const bevel = radius >= 0.12 && length >= 0.7;
  const facets = bevel ? 14 : 7;
  for (let i = 0; i < facets; i++) {
    const angle = bevel
      ? (2 * Math.PI * Math.floor(i / 2)) / 7 + (i % 2) * 0.088
      : (2 * Math.PI * i) / 7;
    const x = Math.cos(angle) * radius,
      z = Math.sin(angle) * radius;
    heel.push([x, 0, z]);
    shoulder.push([x * 0.79, length - (1.55 + Math.sin(angle + 0.7) * 0.42) * radius, z * 0.77]);
  }
  for (let i = 0; i < facets; i++) {
    const next = (i + 1) % facets;
    const a = heel[i]!,
      b = heel[next]!,
      c = shoulder[i]!,
      d = shoulder[next]!;
    positions.push(...a, ...c, ...d, ...a, ...d, ...b, ...c, ...tip, ...d, ...a, ...b, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  return projectBoxUvs(g, "y");
}

const basalt = blade(0.285, 1.36),
  talus = blade(0.21, 0.63),
  lance = blade(0.137, 1.09),
  sliver = blade(0.064, 0.71);
const black = 0x625672,
  ash = 0xa199b8,
  iris = 0x9d57f2;

const chip = blade(0.091, 0.223);
// Broken wall arrises. The shallow roots stay inside the player's clearance
// and follow the same seam at the crown and foot of the masonry.
function wallFracture(batch: SceneGeometry, x: number, z: number, yaw: number, h: number) {
  const phase = x * 3.7 + z * 7.1 + yaw;
  if (Math.cos(phase) < -0.77) return;
  const offset = 0.87 * Math.sin(phase);
  const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const part = new THREE.Object3D();
  for (let i = -2; i <= 2; i++) {
    const u = Math.sin(i * 2.34 + phase);
    const scale = (1.34 - Math.abs(i) * 0.39) * (0.91 + u * 0.31);
    part.position.set(offset + i * 0.126, -0.038, 0.075 + u * 0.052);
    part.rotation.set(0.18, i, u * 0.55);
    part.scale.set(scale, scale, scale);
    part.updateMatrix();
    batch.append(chip, part.matrix.premultiply(frame), i === 0 ? 0x3b214b : 0x331e42);
  }
  if (Math.sin(phase) > 0.12) {
    const side = offset > 0 ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const r = 1 - i * 0.22;
      part.position.set(offset + side * 0.19 * i, -0.052, 0.067 + 0.025 * i);
      part.rotation.set(0.12, 0.9 * i, -side * (0.13 + 0.23 * i));
      part.scale.set(0.79 * r, r * (0.6 + 0.39 * Math.sin(phase)), 0.73 * r);
      part.updateMatrix();
      batch.append(
        i === 0 ? basalt : lance,
        part.matrix.premultiply(frame),
        i === 1 ? 0x8f52da : 0x63398d,
      );
    }
  }
  if (Math.cos(phase) > 0) {
    part.position.set(offset, h + 0.095, -0.024);
    part.rotation.set(0, 0, Math.PI + 0.12 * Math.sin(phase));
    part.scale.set(0.73, 0.62 + 0.46 * Math.cos(phase), 0.44);
    part.updateMatrix();
    batch.append(basalt, part.matrix.premultiply(frame), 0x59317e);
  }
  batch.endCell(x, z);
}

// Most of the fan is opaque even looking straight into the light.
const spine = blade(0.342, 2.39);
export function geode(b: WallBays, flip: number, tall: boolean) {
  // Grow from one tilted fault. Break up the regular fan with a
  // darker overlapping shoulder and a trail of cold chips at its foot.
  const phase = b.frame.elements[12] * 0.83 + b.frame.elements[14] * 0.29;
  const lean = flip * (0.22 + 0.19 * Math.sin(phase));
  b.part(spine, black, -flip * 0.78, -0.17, -0.009, -lean, 0.02, phase);
  b.part(basalt, 0x55309c, -flip * 0.76, -0.17, 0.123, -lean - 0.13 * flip, 0.05, phase, true);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    b.part(
      chip,
      i % 3 ? 0x523084 : 0x9061da,
      flip * (t * 1.57 - 0.9),
      -0.055,
      0.42 + 0.25 * Math.sin(t * 3.14) + 0.07 * Math.cos(i + phase),
      i * 0.9,
      0.68,
      i + phase,
      true,
    );
  }
  if (tall) {
    b.part(spine, black, -0.47 * flip, 0.82, -0.018, -0.042 * flip, 0.035, 1.4);
    b.part(tooth, ash, 0.414 * flip, 0.82, -0.055, 0.118 * flip, 0.045, 0.54);
    b.part(tooth, 0x9041c4, -0.264 * flip, 1.39, -0.035, -0.189 * flip, 0.049, 1.2, true);
    b.part(lance, iris, -0.39 * flip, 1.76, 0.203, -0.22 * flip, 0.069, 1.3, true);
    b.part(lance, 0xd298ff, 0.126 * flip, 1.29, 0.183, -0.29 * flip, 0.082, 1.84, true);
  }
  for (let i = -2; i <= 2; i++) {
    b.part(basalt, i % 2 ? black : ash, i * 0.317, -0.14, 0.043, -i * 0.106, 0.061, i);
    if (i) {
      const split = Math.sin(i * 2.39 + flip);
      b.part(
        talus,
        0x301c3b,
        i * 0.329,
        -0.17 + split * 0.14,
        0.214,
        split * 0.46,
        0.054,
        2 * i,
        true,
      );
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side * (0.48 + i * 0.144);
      b.part(
        chip,
        i % 2 ? black : ash,
        x,
        -0.057,
        0.36 + 0.07 * Math.sin(i * 4),
        side * (i * 0.42 - 0.82),
        0.21,
        i,
      );
    }
    b.part(chip, 0x572d72, side * 0.93, -0.03, 0.19, side * 0.17, 0.21, 0.33, true);
  }
  b.part(basalt, black, -0.16, 1.1, 0, 0.34, 0.022, 0.38);
  b.part(basalt, black, 0.17, 1.11, 0, -0.39, 0.056, 1.37);
  b.part(lance, iris, 0.04, 1.04, 0.194, lean, 0.039, 1, true);
  b.part(lance, 0x7237b1, -0.08, 1.03, 0.12, 0.48 + lean, 0.123, 2.19, true);
  b.part(lance, 0x7b42ce, 0.071, 1.06, 0.115, -0.52 + lean, 0.086, 0.83, true);
  for (let i = -3; i <= 3; i++) {
    const light = i % 3 !== 0;
    b.part(sliver, light ? 0xf7baff : ash, i * 0.111, 0.89, 0.31, -i * 0.189, 0.19, i, light);
  }
}

// The crossing follows the break in the rock. Leave a high saddle over
// the middle of the path, with a longer tooth at one end of the fault.
const tooth = blade(0.29, 2.04);
export function fault(b: WallBays, h: number, width: number, phase: number) {
  const steps = Math.ceil(width / 0.36);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps,
      x = width * (u - 0.5),
      edge = Math.abs(2 * u - 1);
    const lean = 0.18 * Math.sin(i * 3.83 + phase) + 0.28 * (2 * u - 1);
    const tilt = Math.sin(i * 9 + phase) * 0.135;
    const inset = 0.49 * (1 - edge) + 0.19 * Math.cos(i * 7.1 + phase);
    b.part(basalt, i % 2 ? black : ash, x, h + 0.19 + inset, 0, Math.PI - lean, tilt, i);
    if (i % 2 === 0)
      b.part(talus, 0x412956, x, h + 0.03, -0.268, Math.PI + lean, 0.18, phase + i, true);
    if (i % 3 === 1 || edge < 0.17) {
      b.part(
        lance,
        i % 2 ? 0xc877ff : 0x8653e3,
        x,
        h + 0.25 * inset,
        0.21,
        Math.PI + lean,
        -0.11,
        i,
        true,
      );
      b.part(sliver, 0xf5bbff, x - 0.065, h + 0.01, 0.316, Math.PI - 0.23, -0.16, i, true);
    }
  }
  const side = phase % 2 ? 1 : -1;
  b.part(
    tooth,
    black,
    side * (width / 2 - 0.123),
    h + 0.17,
    -0.115,
    Math.PI - side * 0.33,
    0.063,
    phase,
  );
}

// Bake the luminous core, dark side faces and narrow glints into the
// individual triangles. Each blade has separate vertices at every cut.
function facetLight(g: THREE.BufferGeometry, start = 0, end = g.getAttribute("normal").count) {
  const n = g.getAttribute("normal");
  const p = g.getAttribute("position");
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  let bevel = false;
  const colors = g.getAttribute("color");
  for (let i = start; i < end; i++) {
    const nx = n.getX(i),
      nz = n.getZ(i),
      ny = n.getY(i);
    const edge = Math.pow(Math.abs(0.84 * nx + 0.54 * nz), 12);
    const face = 0.061 + 0.51 * Math.abs(0.44 * nx - 0.9 * nz) ** 3;
    const cap = Math.min(1, Math.abs(ny) * 1.6);
    // The facets fan out from an inclusion at the root to cold white edges.
    const cut = i % 12;
    if (!cut) {
      // The two heel vertices span less than 3 cm only on polished cuts.
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 5);
      bevel = a.distanceToSquared(b) < 0.03 ** 2;
    }
    const base = cut === 0 || cut === 3 || cut === 5 || cut >= 9;
    const tip = cut === 7;
    const gain =
      (base ? 0.12 : tip ? 4.6 : 1.28) * (face + edge * 2.8 + cap * 1.75 + (bevel ? 2.65 : 0));
    const ridge = cut === 1 || cut === 6;
    const sparkle = Math.min(1, colors.getZ(i) * 1.8);
    const white =
      sparkle * (base ? 0 : tip ? 0.74 : ridge ? 0.32 : 0.09) * (edge + cap + (bevel ? 1.05 : 0));
    colors.setXYZ(
      i,
      colors.getX(i) * gain + white * 0.83,
      colors.getY(i) * gain + white * 0.69,
      colors.getZ(i) * gain + white,
    );
  }
}
export class CrystalFaces extends SceneGeometry {
  *wallFractures({ dungeon, tile, cells, occupancy, height }: Floor) {
    const sides = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const;
    for (const cell of cells) {
      yield;
      if (occupancy.hasAny(cell.x, cell.y, Bit.Objective | Bit.Hazard | Bit.Solid)) continue;
      for (const [dx, dz] of sides) {
        if (dungeon.grid[cell.y + dz]?.[cell.x + dx]) continue;
        const { x, z } = gridToWorld(dungeon, cell, tile);
        wallFracture(this, x + (dx * tile) / 2, z + (dz * tile) / 2, Math.atan2(-dx, -dz), height);
      }
    }
  }

  override finishSurface = facetLight;
}

// Grow through the broken capital, within its footprint. Bake with the
// carved shaft so its height, yaw, shadow and collision all agree.
export function mineralCrown(stone: THREE.MeshStandardMaterial) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, map: stone.roughnessMap });
  material.name = "Amethyst capital";
  const g = mergePlaced([
    {
      geometry: blade(0.189, 1.18),
      position: [-0.077, 2.42, -0.093],
      rotation: [-0.053, 0.73, 0.094],
    },
    { geometry: blade(0.148, 0.86), position: [0.117, 2.46, -0.053], rotation: [0.14, 1.8, -0.31] },
    { geometry: blade(0.105, 0.72), position: [-0.094, 2.47, 0.129], rotation: [0.33, 0.71, 0.19] },
    { geometry: blade(0.096, 0.55), position: [0.116, 2.51, 0.153], rotation: [0.36, 2.1, -0.29] },
    { geometry: blade(0.085, 0.42), position: [-0.23, 2.51, 0.049], rotation: [0.089, 1, 0.31] },
  ]);
  const colors = new THREE.BufferAttribute(
    new Float32Array(g.getAttribute("position").count * 4),
    4,
  );
  for (let i = 0; i < colors.count; i++) colors.setXYZW(i, 0.24, 0.073, 0.56, 1);
  g.setAttribute("color", colors);
  facetLight(g);
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
