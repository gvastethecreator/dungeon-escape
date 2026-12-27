import * as THREE from "three";
import type { DungeonData, GridCell } from "../dungeon/types";
import { FLOOR, WALL } from "../dungeon/generateDungeon";
import { gridToWorld } from "../dungeon/gridCollision";
import type { CellOccupancyQuery } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import { CARDINAL_NEIGHBORS, surfaceThemeForCell } from "./ResidentShell";
import type { RoomSurfaceSet, SurfaceTheme } from "./RoomSurfaceMaterials";
import { livingEyes, part, type Socket } from "./LivingEye";

const breaks = [
  { face: "wall", name: "Rift", span: 1.66, depth: 0.14, eye: 0.42 },
  { face: "ceiling", name: "Burst", span: 1.14, depth: 0.22, eye: 0.42 },
  { face: "floor", name: "Slab", span: 0.92, depth: 0.029, eye: 0.38 },
] as const;
interface Seat extends GridCell {
  dx: number;
  dy: number;
}

// Reject seats sharing a sightline from any nearby walkable cell, even if
// the cells themselves are separated by a corner.
function views(d: DungeonData, seat: GridCell) {
  const cells: number[] = [];
  for (let y = seat.y - 10; y <= seat.y + 10; y++)
    for (let x = seat.x - 10; x <= seat.x + 10; x++) {
      if (d.grid[y]?.[x] !== FLOOR) continue;
      const dx = x - seat.x,
        dy = y - seat.y,
        steps = 2 * Math.max(Math.abs(dx), Math.abs(dy));
      let clear = true;
      for (let k = 1; k < steps; k++) {
        if (
          d.grid[seat.y + Math.round((dy * k) / steps)]?.[seat.x + Math.round((dx * k) / steps)] !==
          FLOOR
        ) {
          clear = false;
          break;
        }
      }
      if (clear) cells.push(y * d.width + x);
    }
  return cells;
}

export function placeWatchers(
  d: DungeonData,
  floors: GridCell[],
  occupied: CellOccupancyQuery,
  materials: Record<SurfaceTheme, RoomSurfaceSet>,
  tile: number,
  height: number,
) {
  const group = new THREE.Group();
  group.name = "Watching stone";
  const sockets: Socket[] = [];
  const seats: Seat[] = [];
  const blocked = [d.exit];
  const seen = new Set(views(d, d.exit));
  for (const cell of floors) {
    const { x, y } = cell;
    if (
      occupied.isOccupied(x, y) ||
      isProtectedTraversalCell(d, cell) ||
      Math.hypot(x - d.spawn.x, y - d.spawn.y) < 3
    )
      continue;
    for (const [dx, dy] of CARDINAL_NEIGHBORS) {
      if (d.grid[y + dy]?.[x + dx] !== WALL || occupied.isOccupied(x + dx, y + dy)) continue;
      seats.push({ x, y, dx, dy });
    }
  }
  let seed = d.seedHash;
  for (let i = seats.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [seats[i], seats[j]] = [seats[j], seats[i]];
  }
  const count = 3 + (d.seedHash & 1);
  for (const seat of seats) {
    if (blocked.some((c) => Math.hypot(c.x - seat.x, c.y - seat.y) < 5)) continue;
    const sight = views(d, seat);
    if (sight.some((index) => seen.has(index))) continue;
    blocked.push(seat);
    for (const index of sight) seen.add(index);
    const i = sockets.length;
    const { face, name, span, depth, eye } = breaks[i % 3];
    const { dx, dy } = seat;
    const wall = face === "wall";
    const above = face === "ceiling";
    const p = gridToWorld(d, seat, tile);
    const offset = wall ? tile / 2 : above ? 0 : (tile - span) / 2 - 0.07;
    const center = new THREE.Vector3(
      p.x + offset * dx,
      wall ? (i === 0 ? 1.62 : 0.63) : above ? height - 0.01 : 0,
      p.z + offset * dy,
    );
    const orientation = wall
      ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dx, -dy))
      : new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          above ? Math.PI / 2 : -Math.PI / 2,
        );
    const { geometry } = part(name);
    geometry.scale(span, span, depth);
    const uv = geometry.getAttribute("uv"),
      pos = geometry.getAttribute("position");
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j) + (wall ? 0 : dx * offset);
      const y = pos.getY(j) + (wall ? center.y : dy * offset * (above ? 1 : -1));
      uv.setXY(j, 0.5 + x / tile, (wall ? 0 : 0.5) + y / tile);
    }
    const u = wall ? (dy ? -dy * seat.x : dx * seat.y) : seat.x;
    const v = wall ? 0 : above ? seat.y : -seat.y;
    geometry.setAttribute(
      "aTileUvOffset",
      new THREE.InstancedBufferAttribute(new Float32Array([u, v]), 2),
    );
    const stone = new THREE.InstancedMesh(
      geometry,
      materials[surfaceThemeForCell(d, seat)][face],
      1,
    );
    stone.name = name;
    stone.position.copy(center);
    stone.quaternion.copy(orientation);
    group.add(stone);
    const position = center
      .clone()
      .add(new THREE.Vector3(0, 0, depth * 0.42).applyQuaternion(orientation));
    sockets.push({
      position,
      orientation,
      width: eye,
      relief: wall ? 0.85 : above ? 0.95 : 0.16,
      seed: d.seedHash + Math.imul(i + 1, 0x9e3779b1),
    });
    if (sockets.length === count) break;
  }
  if (!sockets.length) return;
  const eyes = livingEyes(sockets);
  for (const mesh of eyes.root.children) mesh.userData.floorSightInstances = true;
  group.add(eyes.root);
  return { group, update: eyes.update };
}
