import * as THREE from "three";
import { salvageMaterial, salvagePart } from "./AbandonedPlaces";

// Vary the grime on the carved cupboards without copying their shared material.
export function stainOssuaries(batch: THREE.InstancedMesh) {
  const m = new THREE.Matrix4(),
    tint = new THREE.Color();
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, m);
    const patina = Math.sin(m.elements[12] * 4 + m.elements[14] * 3);
    batch.setColorAt(i, tint.setRGB(1 + 0.31 * patina, 0.93 - 0.13 * patina, 0.82 - 0.22 * patina));
  }
}

export function grimPillar(broken: boolean) {
  const root = new THREE.Group();
  function course(
    piece: "lintel" | "column" | "bones",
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
    const p = g.getAttribute("position");
    const rgba = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4);
    const tone = new THREE.Color(
      piece === "bones"
        ? 0xffedcb
        : piece === "lintel"
          ? 0xc3c8b3
          : height < 1
            ? 0xe7bf80
            : 0xa5b5bf,
    );
    for (let i = 0; i < p.count; i++) {
      const light =
        (0.45 + THREE.MathUtils.smoothstep(p.getY(i), 0, 0.43)) *
        (1.08 + 0.3 * g.getAttribute("normal").getY(i));
      rgba.setXYZW(i, tone.r * light, tone.g * light, tone.b * light, 1);
    }
    g.setAttribute("color", rgba);
    const stone = new THREE.Mesh(g, salvageMaterial);
    stone.castShadow = stone.receiveShadow = true;
    root.add(stone);
  }
  course("lintel", 0, 1.02, 0.36);
  course("column", 0.26, 0.74, 1.29);
  if (broken) {
    course("lintel", 1.35, 0.88, 0.29, false, -0.16);
    course("bones", 1.56, 0.65, 0.24, false, 0.47);
    return root;
  }
  course("column", 1.3, 0.74, 1.24, true);
  // Bury both fractured ends inside a pair of matching carved collars.
  course("column", 1.41, 0.81, 0.61);
  course("column", 0.8, 0.81, 0.61, true);
  course("lintel", 2.43, 1.02, 0.36, false, Math.PI / 2);
  return root;
}
