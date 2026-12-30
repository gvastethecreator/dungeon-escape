import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { DungeonData } from "../dungeon/types";
import { isFloorCell } from "../dungeon/generateDungeon";
import { gridToWorld, type WorldPoint } from "../dungeon/gridCollision";
import { WORLD_TILE_SIZE as tile } from "./WorldMetrics";

export function hasLowerFloor(map: DungeonData) {
  return !!map.floor && map.floor.number < map.floor.count;
}

// A one-way stair occupies the tile just behind spawn. The planes on the two
// sides of the threshold are the same width, at the same point on the flight.
const length = 1.88;
const back = 0.48;
const half = 1.12;
const rise = 0.105;
const steps = 4;
const run = 0.4;
const lipWidth = 0.055;
const lipInset = 0.026;
const overhang = lipWidth / 2 - lipInset;
export const stairDrop = steps * rise;
const jamb = { side: 1.08, depth: 1.68, width: 0.18, length: 0.32 };
const grilleDepth = 1.84;

// The stone treads are discrete. Only the player walks a smooth ramp.
const edges = [-back, ...Array.from({ length: steps }, (_, i) => (i + 1) * run + overhang)];
export const stairProfile = {
  sides: [-half, half],
  edges,
  overlaps(side: number, depth: number, radius: number) {
    return (
      Math.abs(side) < half + radius &&
      depth > -back - radius &&
      depth < steps * run + overhang + radius
    );
  },
  height(side: number, depth: number) {
    if (Math.abs(side) > half || depth < -back) return 0;
    for (let i = 1; i <= steps; i++) {
      if (depth < edges[i]) return (steps + 1 - i) * rise;
    }
    return 0;
  },
};

export function stairLanding(map: DungeonData) {
  const origin = gridToWorld(map, map.spawn, tile);
  let best = -Infinity;
  let x = 0,
    z = 0;
  for (const [u, v] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const) {
    const clear = (i: number, j = 0) =>
      isFloorCell(map, map.spawn.x + i * u + j * v, map.spawn.y + i * v - j * u);
    if (!clear(1)) continue;
    // Keep traffic off the back of the stair. Prefer a blind wall with
    // room on both sides and a straight, unobstructed walk out.
    const gun = map.shotgunSeat;
    if (gun && gun.x === map.spawn.x + u && gun.y === map.spawn.y + v) continue;
    let score = (!clear(3) ? 5 : 0) + (clear(1, 1) ? 3 : 0) + (clear(1, -1) ? 3 : 0);
    for (let i = 1; i <= 6 && clear(-i); i++) score++;
    if (score > best) {
      best = score;
      x = u;
      z = v;
    }
  }
  if (best === -Infinity) throw new Error("No clear stair beside spawn");
  const cell = { x: map.spawn.x + x, y: map.spawn.y + z };
  const yaw = Math.atan2(x, z);
  const anchor = { x: origin.x + x * (tile * 1.5 - back), z: origin.z + z * (tile * 1.5 - back) };
  function block(left: number, right: number, near: number, far: number) {
    const x1 = anchor.x + z * left - x * near,
      x2 = anchor.x + z * right - x * far;
    const z1 = anchor.z - x * left - z * near,
      z2 = anchor.z - x * right - z * far;
    return {
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minZ: Math.min(z1, z2),
      maxZ: Math.max(z1, z2),
    };
  }
  const colliders = [
    block(-tile / 2, tile / 2, -back, -back + 0.1),
    block(-tile / 2, -half, -back, length),
    block(half, tile / 2, -back, length),
  ];
  // These details narrow the visible opening without changing navigation.
  const jambs = [-1, 1].map((sign) =>
    block(
      sign * jamb.side - jamb.width / 2,
      sign * jamb.side + jamb.width / 2,
      jamb.depth - jamb.length / 2,
      jamb.depth + jamb.length / 2,
    ),
  );
  const shutter = block(-half, half, grilleDepth - 0.04, grilleDepth + 0.04);
  function depth(p: WorldPoint) {
    return (anchor.x - p.x) * x + (anchor.z - p.z) * z;
  }
  function side(p: WorldPoint) {
    return (p.x - anchor.x) * z - (p.z - anchor.z) * x;
  }
  function elevation(p: WorldPoint) {
    const d = depth(p);
    if (d < -back || d >= length || Math.abs(side(p)) > half) return 0;
    return stairDrop * (1 - THREE.MathUtils.clamp((d - 0.2) / 1.6, 0, 1));
  }
  return { anchor, yaw, cell, colliders, jambs, shutter, depth, side, elevation };
}

export type StairLanding = ReturnType<typeof stairLanding>;

// Build both the projected view through the open grille and the walkable
// side from the same local vertices. The lintel hides the rising shutter.
export function buildFloorStair(stone: THREE.Material, paving: THREE.Material, preview = false) {
  const root = new THREE.Group();
  root.name = "Floor stair";
  const walls: THREE.BufferGeometry[] = [],
    floor: THREE.BufferGeometry[] = [],
    shutter: THREE.BufferGeometry[] = [];
  function block(
    parts: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    light: number,
    tilt = 0,
  ) {
    const piece = new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z);
    const pos = piece.getAttribute("position"),
      normal = piece.getAttribute("normal"),
      uv = piece.getAttribute("uv");
    const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i),
        b = pos.getY(i),
        c = pos.getZ(i);
      uv.setXY(i, (normal.getX(i) ? c : a) / tile, (normal.getY(i) ? c : b) / tile);
      const glow = Math.max(0, 1 - Math.abs(b - 1.35) * 0.56);
      const value = light * (0.65 + 0.28 * normal.getY(i) + 0.22 * normal.getZ(i) + 0.38 * glow);
      if (parts === shutter && light > 1) colors.setXYZ(i, value * 3.4, value * 1.4, value * 0.45);
      else colors.setXYZ(i, value * 1.15, value, value * 0.83);
    }
    piece.setAttribute("color", colors);
    parts.push(piece);
  }
  const top = preview ? 0 : back;
  const mid = (top - length) / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      block(
        walls,
        side * 1.16,
        -0.25 + i * 0.44,
        mid,
        0.08,
        0.443,
        length + top,
        0.63 + 0.08 * Math.sin(i * 8),
      );
      block(
        walls,
        side * jamb.side,
        -0.25 + i * 0.44,
        -jamb.depth,
        jamb.width,
        0.431,
        jamb.length,
        0.94,
      );
    }
  }
  block(walls, 0, 3.42, mid, 2.4, 0.36, length + top, 0.48);
  block(walls, 0, 2.93, -1.7, 2.4, 0.7, 0.36, 0.64);
  if (!preview) block(walls, 0, 1.45, back - 0.05, 2.4, 3.8, 0.1, 0.63);
  for (let i = 0; i <= steps; i++) {
    const start = i === 0 ? -top : run * i;
    const end = i === steps ? length : run * (i + 1);
    block(floor, 0, -i * rise - 0.1, -(start + end) / 2, 2.25, 0.2, end - start, 0.89);
    block(floor, 0, -i * rise - 0.02, -end + lipInset, 2.25, 0.049, lipWidth, 1.26);
  }
  // A recessed, brass-inlaid portcullis marks the way down. Carry its
  // silhouette and inlay through the plane until the steps lift it clear.
  block(shutter, 0, 1.1, -grilleDepth, 2.24, 3.06, 0.08, 0.13);
  for (let i = -4; i <= 4; i++) block(shutter, i * 0.24, 1.1, -1.78, 0.19, 3.06, 0.085, 0.39);
  for (let i = 0; i < 3; i++) block(shutter, 0, -0.29 + 1.32 * i, -1.724, 2.16, 0.098, 0.06, 0.18);
  for (const side of [-1, 1]) {
    for (const h of [1.36, 1.62]) {
      block(shutter, side * 0.174, h, -1.679, 0.45, 0.14, 0.082, 0.08, side * 0.52);
      block(shutter, side * 0.174, h, -1.625, 0.405, 0.08, 0.04, 3.6, side * 0.52);
    }
    block(shutter, side * 0.68, 1.1, -1.72, 0.13, 3.08, 0.07, 0.18);
    for (let i = 0; i < 5; i++)
      block(shutter, side * 0.68, 0.04 + i * 0.54, -1.66, 0.074, 0.074, 0.05, 1.5);
  }
  function batch(parts: THREE.BufferGeometry[], material: THREE.Material) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    for (const piece of parts) piece.dispose();
    root.add(mesh);
    return mesh;
  }
  batch(walls, stone);
  batch(floor, paving);
  const door = batch(shutter, stone);
  return { root, door };
}
