import * as THREE from "three";
import type { DungeonData, GridCell } from "../dungeon/types";
import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld } from "../dungeon/gridCollision";
import type { CellOccupancyQuery } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import { CARDINAL_NEIGHBORS, surfaceThemeForCell } from "./ResidentShell";
import type { RoomSurfaceSet, SurfaceTheme } from "./RoomSurfaceMaterials";
import { hasGridLineOfSight } from "./LightOcclusion";
import { livingEyes, part, type Socket } from "./LivingEye";

const breaks = [
  { face: "wall", name: "Rift", span: 1.66, depth: 0.14, eye: 0.42 },
  { face: "ceiling", name: "Burst", span: 1.14, depth: 0.22, eye: 0.42 },
  { face: "floor", name: "Slab", span: 1.08, depth: 0.036, eye: 0.38 },
] as const;
interface Seat extends GridCell {
  dx: number;
  dy: number;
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
  // Cast from all walkable cells, including both ends of long corridors.
  // Reject an eye as soon as it shares a viewpoint with the gate or a peer.
  const viewpoints = floors.map((cell) => gridToWorld(d, cell, tile));
  const exit = gridToWorld(d, d.exit, tile);
  const seen = viewpoints.filter((from) => hasGridLineOfSight(d, from, exit, tile));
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
  const recessMatrices: THREE.Matrix4[] = [];
  for (const seat of seats) {
    if (blocked.some((c) => Math.hypot(c.x - seat.x, c.y - seat.y) < 5)) continue;
    const i = sockets.length;
    const { face, name, span, depth, eye } = breaks[i % 3];
    const { dx, dy } = seat;
    const wall = face === "wall";
    const above = face === "ceiling";
    const p = gridToWorld(d, seat, tile);
    const offset = wall ? tile / 2 : above ? 0 : (tile - span) / 2 - 0.07;
    if (seen.some((from) => hasGridLineOfSight(d, from, p, tile))) continue;
    blocked.push(seat);
    for (const from of viewpoints) if (hasGridLineOfSight(d, from, p, tile)) seen.push(from);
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
    const twist = face === "floor" ? -0.67 : 0;
    const socketRotation = orientation
      .clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), twist));
    recessMatrices.push(
      new THREE.Matrix4().compose(
        center,
        socketRotation,
        new THREE.Vector3(
          span * (wall ? 1 : above ? 0.68 : 1.02),
          span * (wall ? 0.28 : above ? 0.65 : 0.52),
          depth * 0.45,
        ),
      ),
    );
    const position = center
      .clone()
      .add(
        new THREE.Vector3(0, 0, depth * (wall ? 0.45 : above ? 0.52 : 0.78)).applyQuaternion(
          orientation,
        ),
      );
    sockets.push({
      position,
      orientation: socketRotation,
      width: eye,
      relief: wall ? 0.85 : above ? 0.95 : 0.16,
      seed: d.seedHash + Math.imul(i + 1, 0x9e3779b1),
    });
    if (sockets.length === count) break;
  }
  if (!sockets.length) return;
  const eyes = livingEyes(sockets);
  for (const mesh of eyes.root.children) mesh.userData.floorSightInstances = true;
  // The masonry behind the opening would otherwise run straight across
  // the wound. A dark, flattened instance of the same globe fills its back.
  const { geometry: hollow } = part("Globe");
  // Sample the folds above the opening as the shadowed skin inside the fracture.
  const inner = hollow.getAttribute("uv");
  for (let j = 0; j < inner.count; j++) inner.setY(j, 0.12 + 0.27 * inner.getY(j));
  hollow.morphAttributes = {};
  const recesses = new THREE.InstancedMesh(
    hollow,
    new THREE.MeshLambertMaterial({ map: eyes.skin, color: 0x523134 }),
    sockets.length,
  );
  recesses.name = "Recess shadows";
  recesses.userData.floorSightInstances = true;
  recessMatrices.forEach((matrix, i) => recesses.setMatrixAt(i, matrix));
  group.add(eyes.root, recesses);
  return { group, update: eyes.update, positions: sockets.map((s) => s.position) };
}
