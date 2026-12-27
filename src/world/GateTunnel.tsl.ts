import type * as THREE from "three";
import {
  cameraProjectionMatrix,
  modelViewMatrix,
  positionGeometry,
  uniform,
  varying,
  vec3,
  vec4,
  max,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function passageMaterialTsl(
  params: THREE.MeshBasicMaterialParameters,
  aperture: THREE.Vector4,
): THREE.MeshBasicMaterial {
  const material = new MeshBasicNodeMaterial(params);
  // The stair is compressed into the recess by a projective model matrix.
  // The standard view-position node discards w, putting the back wall in front.
  material.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry, 1)));
  const eye = uniform(aperture);
  const p = positionGeometry;
  const gate = varying(vec3(p.xy.mul(eye.z).sub(eye.xy.mul(p.z)), eye.z.sub(p.z)));
  const arch = max(0, gate.y.sub(gate.z.mul(2)));
  material.maskNode = eye.w
    .greaterThan(0)
    .and(gate.y.greaterThanEqual(0))
    .and(gate.y.lessThanEqual(eye.w.mul(gate.z)))
    .and(
      gate.x
        .mul(gate.x)
        .add(arch.mul(arch))
        .lessThanEqual(gate.z.mul(gate.z).mul(1.14 * 1.14)),
    );
  return material as unknown as THREE.MeshBasicMaterial;
}

registerTslBuilder("gate-passage", passageMaterialTsl);
