import * as THREE from "three";
import { salvageMaterial, salvagePart } from "./AbandonedPlaces";

export function grimPillar() {
  const root = new THREE.Group();
  function course(
    piece: "lintel" | "column",
    y: number,
    width: number,
    height: number,
    flip = false,
    yaw = 0,
  ) {
    const g = salvagePart(piece).clone();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    g.scale(width / size.x, height / size.y, width / size.z);
    if (flip) g.rotateX(Math.PI);
    g.rotateY(yaw);
    g.translate(0, flip ? y + height : y, 0);
    const stone = new THREE.Mesh(g, salvageMaterial);
    stone.castShadow = stone.receiveShadow = true;
    root.add(stone);
  }
  course("lintel", 0, 1.02, 0.36);
  course("column", 0.26, 0.74, 1.29);
  course("column", 1.3, 0.74, 1.24, true);
  // Bury both fractured ends inside a pair of matching carved collars.
  course("column", 1.41, 0.81, 0.61);
  course("column", 0.8, 0.81, 0.61, true);
  course("lintel", 2.43, 1.02, 0.36, false, Math.PI / 2);
  return root;
}
