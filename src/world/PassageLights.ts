import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import type { RoomLife } from "./RoomLife";

// Floor-bound sources share the room mote atlas and the six pooled prop lights.
// Unlike distant room bounce, these remain visible when stepped over.
export function addPassageLights(
  life: RoomLife,
  dungeon: DungeonData,
  tile: number,
  occupancy: FloorOccupancyGrid,
) {
  function seam(x: number, z: number, yaw: number, power: number) {
    life.corners.push({
      site: { x, z, yaw },
      position: new THREE.Vector3(x, 0.54, z),
      passage: power,
      overhead: false,
      fracture: true,
      gain: 0,
    });
  }

  const topology = dungeon.topology;
  if (!topology?.routes) return;
  for (const [index, route] of topology.routes.entries()) {
    const run = route.filter(({ x, y }) => topology.corridors[y * dungeon.width + x]);
    if (run.length < 2) continue;
    const cell = run[Math.floor(run.length / 2)]!;
    if (occupancy.hasAny(cell.x, cell.y, Bit.Hazard | Bit.Objective | Bit.Object | Bit.Solid))
      continue;
    const p = gridToWorld(dungeon, cell, tile);
    const prev = run[Math.floor(run.length / 2) - 1]!;
    const yaw = Math.atan2(cell.x - prev.x, cell.y - prev.y);
    const side = (index + dungeon.seedHash) % 2 ? 1 : -1;
    seam(
      p.x + side * 0.68 * Math.cos(yaw),
      p.z - side * 0.68 * Math.sin(yaw),
      yaw + Math.PI / 2,
      8,
    );
  }
}
