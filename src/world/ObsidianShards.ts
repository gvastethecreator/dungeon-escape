import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart } from "./AbandonedPlaces";
import type { SceneGeometry } from "./SceneGeometry";

// Keep chips below the step height, inside the occupied cell. Share the
// existing salvage draw and end the cluster at the column for culling.
export function chippedFeet(batch: SceneGeometry, dungeon: DungeonData, tile: number) {
  const shards = salvagePart("shards");
  const pose = new THREE.Matrix4();
  for (const cell of dungeon.decoration ?? []) {
    if (cell.kind !== "pillar") continue;
    const { x, z } = gridToWorld(dungeon, cell, tile);
    const angle = cell.rot + Math.sin(cell.x * 7 + cell.y);
    for (const turn of [angle, angle + 0.65]) {
      pose.makeRotationY(turn + 1.1);
      pose.setPosition(x + 0.68 * Math.sin(turn), 0.003, z + 0.68 * Math.cos(turn));
      batch.append(shards, pose, 0xba91d6);
    }
    batch.endCell(x, z);
  }
}
