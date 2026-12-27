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
    debris.trail(x, z, yaw, "remains");
    debris.endCell(x, z);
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
  }

  // A lone votive in a wall recess, visible before the gate comes into range.
  const blocked = Bit.Hazard | Bit.Objective | Bit.Solid | Bit.Object;
  for (const step of [1, 2, 3, 4, 5, 6]) {
    const x = dungeon.exit.x + s * step,
      y = dungeon.exit.y + c * step;
    if (!dungeon.grid[y]?.[x]) break;
    if (step < 4 || occupancy.hasAny(x, y, blocked) || isProtectedTraversalCell(dungeon, { x, y }))
      continue;
    for (const side of [-1, 1]) {
      if (dungeon.grid[y - side * s]?.[x + side * c]) continue;
      const p = gridToWorld(dungeon, { x, y }, tile);
      candles(p.x + side * c * 0.94, p.z - side * s * 0.94, yaw - (side * Math.PI) / 2, 0.72);
      return;
    }
  }
}
