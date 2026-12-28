import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import { salvagePart } from "./AbandonedPlaces";
import type { FloorLitter } from "./FloorLitter";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import type { SceneGeometry } from "./SceneGeometry";

// Leave stranded timber on the dry side only. Stay below ankle height and
// inside the shoulder of one unoccupied tile, clear of chests and traps.
export function* strandDebris(
  dungeon: DungeonData,
  tile: number,
  occupancy: FloorOccupancyGrid,
  props: SceneGeometry,
  litter: FloorLitter,
) {
  const wet = new Set<number>();
  const key = ({ x, y }: GridCell) => y * dungeon.width + x;
  for (const d of dungeon.decoration ?? [])
    if (d.kind === "pool" || d.kind === "lake") wet.add(key(d));
  const occupied = Bit.Solid | Bit.Object | Bit.Hazard | Bit.Objective;
  const used = new Set<number>();
  const pose = new THREE.Matrix4();
  function strand(c: GridCell, dx: number, dz: number) {
    if (
      !dungeon.grid[c.y]?.[c.x] ||
      wet.has(key(c)) ||
      used.has(key(c)) ||
      occupancy.hasAny(c.x, c.y, occupied) ||
      isProtectedTraversalCell(dungeon, c)
    )
      return false;
    const p = gridToWorld(dungeon, c, tile);
    const shift = Math.sin(c.x * 6.7 + c.y * 3.1);
    const x = p.x + dx * tile * 0.32 + dz * 0.27 * shift;
    const z = p.z + dz * tile * 0.32 - dx * 0.27 * shift;
    const yaw = Math.atan2(dx, dz);
    pose
      .makeRotationY(yaw + 0.32 * shift)
      .scale(new THREE.Vector3(0.91, 0.49, 0.44))
      .setPosition(x, 0.006, z);
    props.append(salvagePart(shift > 0 ? "planks" : "shards"), pose, 0xb6b890);
    props.endCell(x, z);
    litter.patch(x - 0.38 * dz, z + 0.38 * dx, yaw, 1.13);
    litter.patch(x + 0.45 * dz, z - 0.45 * dx, yaw, 0.78);
    litter.endCell(x, z);
    used.add(key(c));
    return true;
  }

  // Leave the landing clear. The current catches loose boards just inside
  // the first turn, against one shoulder of each opening.
  for (const door of dungeon.topology?.doorways ?? []) {
    if (door.roomId !== dungeon.entranceRoomId) continue;
    const { cell, outDx: dx, outDy: dz } = door;
    for (const side of [-1, 1]) {
      const c = { x: cell.x - dx + side * dz, y: cell.y - dz - side * dx };
      if (strand(c, side * dz, -side * dx)) break;
    }
  }

  for (const index of wet) {
    yield;
    const u = index % dungeon.width,
      v = Math.floor(index / dungeon.width);
    for (let i = 0; i < 4; i++) {
      const side = (index + i) % 4;
      const dx = side === 0 ? 1 : side === 2 ? -1 : 0;
      const dz = side === 1 ? 1 : side === 3 ? -1 : 0;
      const bank = { x: u - dx, y: v - dz };
      if (!strand(bank, dx, dz)) continue;
      // Break the straight water line where two exposed edges meet.
      // The little stones stay inside the occupied bank, below a step.
      const p = gridToWorld(dungeon, bank, tile);
      for (const side of [-1, 1]) {
        if (wet.has(key({ x: u + side * dz, y: v - side * dx }))) continue;
        const along = side * (0.52 + 0.31 * Math.cos(index + side));
        const x = p.x + dx * tile * 0.46 + dz * along;
        const z = p.z + dz * tile * 0.46 - dx * along;
        pose
          .makeRotationY(index * 0.83 + side)
          .scale(new THREE.Vector3(0.62, 0.23, 0.47))
          .setPosition(x, 0.004, z);
        props.append(salvagePart("rocks"), pose, 0x99a787);
        props.endCell(x, z);
      }
      break;
    }
  }
}
