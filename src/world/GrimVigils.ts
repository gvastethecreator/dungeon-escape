import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart, wickTips } from "./AbandonedPlaces";
import { gateApproach } from "./GatePassage";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import type { SceneGeometry } from "./SceneGeometry";
import type { FloorLitter } from "./FloorLitter";
import type { ScenePlace } from "./ScenePlaces";

export function grimVigils(
  dungeon: DungeonData,
  tile: number,
  props: SceneGeometry,
  occupancy: FloorOccupancyGrid,
  debris: FloorLitter,
  site: (place: ScenePlace, anchor: THREE.Object3D) => void,
) {
  function candles(x: number, z: number, yaw: number, size: number) {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, 0.006, z);
    anchor.rotation.y = yaw;
    anchor.scale.setScalar(size);
    anchor.updateMatrix();
    props.append(salvagePart("candles"), anchor.matrix, 0xffefce);
    props.endCell(x, z);
    anchor.userData.wicks = wickTips;
    site({ kind: "vigil", x, z, yaw }, anchor);
  }

  // Below step height, outside the opening and just in front of the jamb.
  const gate = gridToWorld(dungeon, dungeon.exit, tile);
  const { yaw } = gateApproach(dungeon);
  const s = Math.round(Math.sin(yaw)),
    c = Math.round(Math.cos(yaw));
  for (const side of [-1, 1]) {
    const x = gate.x + 0.78 * s + side * 1.45 * c;
    const z = gate.z + 0.78 * c - side * 1.45 * s;
    candles(x, z, yaw + side * 0.42, side === 1 ? 0.87 : 0.61);
    // A single drift at each jamb keeps the transparent patches off the threshold.
    debris.patch(x + 0.3 * s, z + 0.3 * c, yaw + side * 0.42, 1.16);
    debris.endCell(x, z);
  }

  // Keep the votive on the shoulder even where the approach widens into a hall.
  const blocked = Bit.Hazard | Bit.Objective | Bit.Solid | Bit.Object;
  for (const step of [1, 2, 3, 4, 5, 6]) {
    const x = dungeon.exit.x + s * step,
      y = dungeon.exit.y + c * step;
    if (!dungeon.grid[y]?.[x]) break;
    if (step < 4) continue;
    for (const side of [-1, 1]) {
      const dx = side * c,
        dy = -side * s;
      const open = dungeon.grid[y + dy]?.[x + dx];
      const seat = open ? { x: x + dx, y: y + dy } : { x, y };
      if (occupancy.hasAny(seat.x, seat.y, blocked) || isProtectedTraversalCell(dungeon, seat))
        continue;
      const p = gridToWorld(dungeon, seat, tile);
      const edge = open ? -0.73 : 0.94;
      const facing = yaw - (side * Math.PI) / 2;
      p.x += dx * edge;
      p.z += dy * edge;
      candles(p.x, p.z, facing, 0.72);
      debris.trail(p.x, p.z, facing, "remains");
      debris.endCell(p.x, p.z);
      return;
    }
  }
}
