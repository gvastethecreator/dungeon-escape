import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";

// Narrow openings use the existing shaft emitter and compete for the same
// six local lights as every other source. They never occupy a floor cell.
export function coldOpenings(
  dungeon: DungeonData,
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
  for (const door of dungeon.topology?.doorways ?? []) {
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
  for (const side of [-1, 1]) slit(exit.x + side * 2.18, exit.z + side * 2.18, -0.74);
}
