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
  projection: THREE.Matrix4,
): THREE.MeshBasicMaterial {
  const material = new MeshBasicNodeMaterial(params);
  // Preserve homogeneous w through the view transform, as in the GLSL pass.
  const projected = uniform(projection).mul(vec4(positionGeometry, 1));
  material.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(projected));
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
