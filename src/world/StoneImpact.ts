import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { ShotgunRoom } from "./ShotgunSurface";

type Point = THREE.Vector3Like;

// The shell has full-size masonry faces and its ceiling is inset by 1 cm.
export const CEILING_INSET = 0.01;

// Stop at the end of a wall run, but allow a fracture across adjacent panels.
// Interiors behind the hit plane must still be solid on the far side of the seam.
export function scarSize(room: ShotgunRoom, p: Point, n: Point, size: number) {
  if (n.y) return size;
  const { dungeon, tile, floor = 0, height } = room;
  const x = (p.x - n.x * 0.01) / tile + dungeon.width / 2;
  const z = (p.z - n.z * 0.01) / tile + dungeon.height / 2;
  const u = n.x ? z : x;
  const fraction = u - Math.floor(u);
  const edge = Math.min(fraction, 1 - fraction) * tile;
  if (edge < size * 0.5) {
    const step = fraction < 0.5 ? -1 : 1;
    const i = Math.floor(x) + (n.z ? step : 0);
    const j = Math.floor(z) + (n.x ? step : 0);
    if (isFloorCell(dungeon, i, j)) size = 2 * edge;
  }
  return Math.min(size, 2 * (p.y - floor), 2 * (floor + height - CEILING_INSET - p.y));
}

interface StoneChip {
  start: THREE.Vector3;
  speed: THREE.Vector3;
  size: number;
  bounces: number;
  angle: number;
}

// Integrate only the time after the pellet arrives. Short steps keep the first
// bounce and the second, much smaller hop distinct across a frame hitch.
export function fallStone(bit: StoneChip, room: ShotgunRoom, dt: number) {
  const { start: p, speed: v, size } = bit;
  const { floor = 0, height, dungeon, tile } = room;
  const radius = size * 0.47;
  const ceiling = floor + height - CEILING_INSET - radius;
  for (let left = dt; left > 0 && bit.bounces < 3; left -= 1 / 60) {
    const h = Math.min(left, 1 / 60);
    const x = p.x + v.x * h,
      z = p.z + v.z * h;
    const i = Math.floor((x + Math.sign(v.x) * radius) / tile + dungeon.width / 2);
    const j = Math.floor((z + Math.sign(v.z) * radius) / tile + dungeon.height / 2);
    if (isFloorCell(dungeon, i, Math.floor(p.z / tile + dungeon.height / 2))) p.x = x;
    else v.x *= -0.31;
    if (isFloorCell(dungeon, Math.floor(p.x / tile + dungeon.width / 2), j)) p.z = z;
    else v.z *= -0.31;
    p.y += v.y * h - 4.905 * h * h;
    v.y -= 9.81 * h;
    bit.angle += (h * (8 + 4 * Math.abs(v.y))) / (1 + bit.bounces);
    if (p.y > ceiling) {
      p.y = ceiling;
      v.y = -Math.abs(v.y) * 0.37;
    }
    if (p.y > floor + radius || v.y > 0) continue;
    p.y = floor + radius;
    v.x *= 0.54;
    v.z *= 0.54;
    v.y *= -0.36;
    if (++bit.bounces >= 3 || v.y < 0.36) {
      bit.bounces = 3;
      p.y = floor + size * 0.24;
      v.setScalar(0);
    }
  }
}
