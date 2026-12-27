import type * as THREE from "three";
import { cameraProjectionMatrix, modelViewMatrix, positionGeometry, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function passageMaterialTsl(
  params: THREE.MeshBasicMaterialParameters,
): THREE.MeshBasicMaterial {
  const material = new MeshBasicNodeMaterial(params);
  // The stair is compressed into the recess by a projective model matrix.
  // The standard view-position node discards w, putting the back wall in front.
  material.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry, 1)));
  return material as unknown as THREE.MeshBasicMaterial;
}

registerTslBuilder("gate-passage", passageMaterialTsl);
