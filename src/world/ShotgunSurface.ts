import { breachHit } from "../dungeon/Breach";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import type { DungeonData } from "../dungeon/types";
import { isFloorCell } from "../dungeon/generateDungeon";
import * as THREE from "three";
type Point = THREE.Vector3Like;
export interface ShotgunRoom {
  dungeon: DungeonData;
  tile: number;
  height: number;
  floor?: number;
  props?: ResidentFloorRuntime;
  metal?: boolean;
  mood?: import("../systems/DungeonMood").DungeonMoodId;
}
const ray = new THREE.Ray(),
  bounds = new THREE.Box3(),
  hit = new THREE.Vector3();

// Test physical scenery on the short pellet path. All extents are in floor coordinates.
export function shotScenery(
  room: ShotgunRoom,
  origin: Point,
  d: Point,
  max: number,
  n: THREE.Vector3,
  material?: { wood: boolean },
) {
  if (material) material.wood = false;
  const props = room.props;
  if (!props) return max;
  ray.origin.copy(origin);
  ray.origin.y -= room.floor ?? 0;
  ray.direction.copy(d);
  // Skip objects outside the ray's reachable quadrant before the slab test.
  // max is a distance, and may be infinite where there is no wall.
  const minX = d.x < 0 ? origin.x - max : origin.x;
  const maxX = d.x > 0 ? origin.x + max : origin.x;
  const minZ = d.z < 0 ? origin.z - max : origin.z;
  const maxZ = d.z > 0 ? origin.z + max : origin.z;
  let best = max;
  for (const box of props.colliders) {
    if (box.maxX < minX || box.minX > maxX || box.maxZ < minZ || box.minZ > maxZ) continue;
    bounds.min.set(box.minX, box.minY ?? 0, box.minZ);
    bounds.max.set(box.maxX, box.maxY ?? room.height, box.maxZ);
    if (!ray.intersectBox(bounds, hit)) continue;
    const t = hit.distanceTo(ray.origin);
    if (t >= best) continue;
    best = t;
    if (material) material.wood = !!box.doorLeaf;
    if (Math.abs(hit.x - box.minX) < 1e-4 || Math.abs(hit.x - box.maxX) < 1e-4)
      n.set(-Math.sign(d.x), 0, 0);
    else if (Math.abs(hit.z - box.minZ) < 1e-4 || Math.abs(hit.z - box.maxZ) < 1e-4)
      n.set(0, 0, -Math.sign(d.z));
    else n.set(0, -Math.sign(d.y), 0);
  }
  for (const door of props.doors) {
    if (door.openness > 0.25) continue;
    const { x, z } = door.root.position;
    const cross = Math.abs(Math.cos(door.root.rotation.y)) > 0.7;
    const w = cross ? room.tile * 0.5 : 0.08,
      h = cross ? 0.08 : room.tile * 0.5;
    if (x + w < minX || x - w > maxX || z + h < minZ || z - h > maxZ) continue;
    bounds.min.set(x - w, 0, z - h);
    bounds.max.set(x + w, 2.7, z + h);
    if (!ray.intersectBox(bounds, hit)) continue;
    const t = hit.distanceTo(ray.origin);
    if (t >= best) continue;
    best = t;
    if (material) material.wood = true;
    if (cross) n.set(0, 0, -Math.sign(d.z));
    else n.set(-Math.sign(d.x), 0, 0);
  }
  if (material && best < max && !material.wood) {
    ray.at(best, hit);
    for (const chest of props.chests)
      if (
        Math.hypot(hit.x - chest.root.position.x, hit.z - chest.root.position.z) < 1.32 &&
        hit.y < 1.45
      ) {
        material.wood = true;
        break;
      }
  }
  return best;
}
// Walk exact grid boundaries rather than putting a decal at maximum range.
export function shotSurface(
  room: ShotgunRoom,
  o: Point,
  d: Point,
  limit: number,
  n: THREE.Vector3,
) {
  const dist = gridSurface(room, o, d, limit, n);
  const hole = room.dungeon.hiddenRoom;
  if (!hole) return dist;
  return Math.min(
    dist,
    breachHit(
      room.dungeon,
      hole,
      room.tile,
      o.x,
      o.y - (room.floor ?? 0),
      o.z,
      d.x,
      d.y,
      d.z,
      Math.min(limit, dist),
      n,
    ),
  );
}
function gridSurface(room: ShotgunRoom, o: Point, d: Point, limit: number, n: THREE.Vector3) {
  const { dungeon: map, tile, height } = room;
  const x = o.x / tile + map.width / 2,
    z = o.z / tile + map.height / 2;
  let i = Math.floor(x),
    j = Math.floor(z);
  const sx = Math.sign(d.x),
    sz = Math.sign(d.z);
  const stepX = tile / Math.abs(d.x),
    stepZ = tile / Math.abs(d.z);
  let tx = sx === 0 ? Infinity : stepX * (sx > 0 ? 1 + i - x : x - i);
  let tz = sz === 0 ? Infinity : stepZ * (sz > 0 ? 1 + j - z : z - j);
  const plane = d.y === 0 ? Infinity : ((room.floor ?? 0) + (d.y > 0 ? height : 0) - o.y) / d.y;
  while (Math.min(tx, tz) <= Math.min(plane, limit)) {
    const t = Math.min(tx, tz);
    if (tx < tz) {
      i += sx;
      tx += stepX;
      n.set(-sx, 0, 0);
    } else {
      j += sz;
      tz += stepZ;
      n.set(0, 0, -sz);
    }
    if (!isFloorCell(map, i, j)) return t;
  }
  if (plane >= 0 && plane <= limit) {
    n.set(0, -Math.sign(d.y), 0);
    return plane;
  }
  return Infinity;
}
