import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";

// Narrow openings use the existing shaft emitter and compete for the same
// six local lights as every other source. They never occupy a floor cell.
export function coldOpenings(
  dungeon: DungeonData,
  ice: boolean,
  tile: number,
  height: number,
  existing: readonly THREE.Object3D[],
  add: (beam: THREE.Group) => void,
) {
  function slit(x: number, z: number, yaw: number) {
    const cell = worldToGrid(dungeon, { x, z }, tile);
    if (!dungeon.grid[cell.y]?.[cell.x]) return;
    if (existing.some(({ position: p }) => (x - p.x) ** 2 + (z - p.z) ** 2 < 3.4 ** 2)) return;
    const beam = new THREE.Group();
    beam.name = "Ceiling fissure";
    beam.position.set(x, height * 1.05, z);
    beam.rotation.y = yaw;
    beam.userData.sourceRadius = 0.22;
    beam.userData.leak = true;
    add(beam);
  }

  // The main shaft faces the exit. Trace the two side galleries from
  // the other side of the entry hall with smaller cracks over the jambs.
  for (const door of ice ? (dungeon.topology?.doorways ?? []) : []) {
    if (door.roomId !== dungeon.entranceRoomId) continue;
    const { outDx: dx, outDy: dz } = door;
    const forward =
      dx * (dungeon.exit.x - dungeon.spawn.x) + dz * (dungeon.exit.y - dungeon.spawn.y);
    if (forward !== 0) continue;
    const p = gridToWorld(dungeon, door.cell, tile);
    slit(p.x + 0.83 * dz, p.z - 0.83 * dx, Math.atan2(dx, dz) + 0.25);
  }

  // Light opposite corners of the masonry, including the back a player
  // can reach by circling the gate without the keys.
  const exit = gridToWorld(dungeon, dungeon.exit, tile);
  for (const side of [-1, 1]) {
    const offset = side * (ice ? 2.18 : 2.36);
    slit(exit.x + offset, exit.z + offset, ice ? -0.74 : 0);
  }
}

// Aim one small existing skylight at a shoulder of each connecting passage.
// Use the carved route, including bends, instead of a straight line between rooms.
export function galleryRims(
  dungeon: DungeonData,
  tile: number,
  rim: (x: number, z: number, yaw: number) => void,
) {
  const topology = dungeon.topology;
  if (!topology?.routes) return;
  for (const route of topology.routes) {
    // A midpoint in a room casts no light around a bend. Prefer the
    // nearest open corridor cell, then put the source on its shoulder.
    const middle = Math.floor(route.length / 2);
    for (let offset = 0; offset < route.length; offset++) {
      const i = middle + (offset % 2 ? -(offset + 1) / 2 : offset / 2);
      const cell = route[i],
        from = route[i - 1];
      if (!cell || !from || topology.roomIds[cell.y * dungeon.width + cell.x]! >= 0) continue;
      const p = gridToWorld(dungeon, cell, tile);
      const dx = cell.x - from.x,
        dz = cell.y - from.y;
      const side = ((cell.x + cell.y) & 1 ? 1 : -1) * tile * 0.29;
      rim(p.x + dz * side, p.z - dx * side, Math.atan2(dx, dz));
      break;
    }
  }
}
