import { Color, Object3D, type InstancedMesh } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart, type Piece } from "./AbandonedPlaces";
import { gateApproach } from "./GatePassage";
import type { SceneGeometry } from "./SceneGeometry";

// The collapse lies between one gate jamb and its outer pillar. Respect the
// full opening and stay below the same step height as the loose room salvage.
export function gateCollapse(dungeon: DungeonData, tile: number, batch: SceneGeometry) {
  const gate = gridToWorld(dungeon, dungeon.exit, tile),
    { yaw } = gateApproach(dungeon);
  const sign = dungeon.seedHash & 1 ? 1 : -1;
  const x = gate.x + 1.28 * Math.sin(yaw) + sign * 1.96 * Math.cos(yaw),
    z = gate.z + 1.28 * Math.cos(yaw) - sign * 1.96 * Math.sin(yaw);
  const pose = new Object3D();
  function fall(part: Piece, u: number, v: number, angle: number, size: number, tint: number) {
    const g = salvagePart(part);
    pose.position.set(
      x + sign * u * Math.cos(yaw) + v * Math.sin(yaw),
      0.004,
      z - sign * u * Math.sin(yaw) + v * Math.cos(yaw),
    );
    pose.rotation.y = yaw + sign * angle;
    pose.scale.setScalar(size);
    pose.updateMatrix();
    batch.append(g, pose.matrix, tint);
  }
  fall("lintel", 0, 0, -0.43, 0.79, 0xa79a92);
  fall("rocks", 0.46, -0.21, 0.6, 0.66, 0x938780);
  fall("planks", -0.11, 0.57, 1.26, 0.77, 0x625350);
  fall("shards", -0.46, 0.1, -0.7, 0.96, 0xbbb1a5);
  batch.endCell(x, z);
  return { x, z, yaw };
}

// Leave the thick end of each broken lintel buried in the ceiling. A
// splintered course shows through between the uneven ends of the break.
export function brokenBeam(
  batch: SceneGeometry,
  x: number,
  z: number,
  yaw: number,
  height: number,
  id: number,
) {
  const frame = new Object3D(),
    pose = new Object3D();
  frame.position.set(x, height, z);
  frame.rotation.y = yaw;
  frame.updateMatrix();
  const sign = id % 2 ? 1 : -1;
  for (const side of [-1, 1]) {
    pose.position.set(side * 0.94, -0.23, 0);
    pose.rotation.set(0, Math.PI / 2, side === sign ? side * 0.19 : side * 0.06, "ZXY");
    pose.scale.set(0.74, 0.8, side === sign ? 1.08 : 0.85);
    pose.updateMatrix();
    batch.append(salvagePart("lintel"), pose.matrix.premultiply(frame.matrix), 0xb5a59b);
  }
  pose.position.set(0.31 * sign, 0.026, 0.1);
  pose.rotation.set(Math.PI, 0.31 * id, 0.18 * sign, "ZXY");
  pose.scale.setScalar(0.71);
  pose.updateMatrix();
  batch.append(salvagePart("planks"), pose.matrix.premultiply(frame.matrix), 0x897466);
  batch.endCell(x, z);
}

// Reuse the chipped contact mask. Successive stains spread and curl up the wall.
export function smokeStain(
  marks: InstancedMesh,
  x: number,
  y: number,
  z: number,
  yaw: number,
  size: number,
) {
  const pose = new Object3D(),
    color = new Color(0x0c0908);
  const drift = Math.sin(x * 13 + z * 5);
  for (let i = 0; i < 5; i++) {
    const t = i / 4,
      side = (t * t * drift * 0.41 + Math.sin(i * 4) * 0.084) * size;
    pose.position.set(x + side * Math.cos(yaw), y + t * 1.37 * size, z - side * Math.sin(yaw));
    pose.rotation.set(0, yaw, -drift * t * 0.36, "YXZ");
    pose.scale.set((0.69 + t * 0.86) * size, (1.55 - 0.61 * t) * size, 1);
    pose.updateMatrix();
    marks.setMatrixAt(marks.count, pose.matrix);
    marks.setColorAt(marks.count++, color);
  }
}
