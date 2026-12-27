import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart, wickTips } from "./AbandonedPlaces";
import { gateApproach } from "./GatePassage";
import type { SceneGeometry } from "./SceneGeometry";
import type { ScenePlace } from "./ScenePlaces";

export function grimVigils(
  dungeon: DungeonData,
  tile: number,
  props: SceneGeometry,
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
  }
}
