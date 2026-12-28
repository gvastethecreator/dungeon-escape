import * as THREE from "three";
import { salvagePart, type Piece } from "./AbandonedPlaces";
import { SceneGeometry } from "./SceneGeometry";
import { stairElevation } from "../player/GateWalk";
import type { BiomeId } from "../systems/BiomeIdentity";

// Batch in local gate coordinates. SceneGeometry keeps the Weathered
// atlas UVs, contact shading and inverse-transpose normals of each piece.
export function furnishings(id: BiomeId, material: THREE.Material) {
  const batch = new SceneGeometry();
  const pose = new THREE.Object3D();
  for (const side of [-1, 1]) {
    for (const depth of [1.48, 3.73, 6.14, 8.45, 10.68]) {
      if (
        (depth === 3.73 && side > 0) ||
        (depth === 6.14 && side < 0) ||
        (depth === 10.68 && side > 0)
      )
        continue;
      const d = depth + side * 0.21;
      const variation = Math.sin(2.3 * d);
      function add(
        piece: Piece,
        x: number,
        y: number,
        width: number,
        height: number,
        length: number,
        tint: number,
        turn = 0,
        wall = false,
      ) {
        pose.rotation.set(0, turn, wall ? (side * Math.PI) / 2 : 0, "ZXY");
        pose.position.set(side * x, stairElevation(d) + y, -d);
        pose.scale.set(width, height, length);
        pose.updateMatrix();
        batch.append(salvagePart(piece), pose.matrix, tint);
      }
      if (id === "fungal") {
        add("roots", 1.19, 1.2 + 0.79 * variation, 1.69, 0.71, 1.3, 0xab6585, d, true);
        add("rocks", 1.05, -0.08, 0.86, 0.6 + 0.19 * variation, 1.38, 0x9b7896, d);
      } else {
        const altar = variation > -0.2;
        const h = (altar ? 1.06 : 0.66) + 0.27 * variation;
        add(
          altar ? "altar" : "column",
          1,
          -0.08,
          altar ? 0.61 : 0.83,
          (h + 0.08) / (altar ? 1.31 : 1.1),
          0.84,
          0xb9a7a1,
          -side * 1.5,
        );
        add("lintel", 1, h - 0.13, 0.88, 0.36, 0.67, 0xbaa18a);
        add("candles", 0.885, h + 0.02, 1.12, 1.12 + 0.22 * variation, 1.16, 0xffedb7, variation);
        if (altar) add("bones", 0.94, 0.015, 0.69, 0.85, 0.96, 0xd9c49a, d);
      }
    }
  }
  const pages = batch.build(material, "Passage furnishings");
  let page = pages.next();
  while (!page.done) page = pages.next();
  return page.value!.mesh.geometry;
}
