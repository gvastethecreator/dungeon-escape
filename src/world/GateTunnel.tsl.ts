import type * as THREE from "three";
import {
  cameraProjectionMatrix,
  diffuseColor,
  normalView,
  materialAO,
  materialRoughness,
  modelViewMatrix,
  positionGeometry,
  uniform,
  varying,
  vec3,
  vec4,
  max,
} from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function passageMaterialTsl(
  params: THREE.MeshBasicMaterialParameters,
  aperture: THREE.Vector4,
  projection: THREE.Matrix4,
  weathered?: THREE.MeshStandardMaterial,
): THREE.MeshBasicMaterial | THREE.MeshStandardMaterial {
  const material = weathered
    ? new MeshStandardNodeMaterial({
        ...params,
        map: weathered.map,
        normalMap: weathered.normalMap,
        normalScale: weathered.normalScale,
        aoMap: weathered.aoMap,
        roughnessMap: weathered.roughnessMap,
        roughness: weathered.roughness,
      })
    : new MeshBasicNodeMaterial(params);
  if (weathered) {
    const key = max(0, normalView.dot(vec3(-0.32, 0.54, 0.78)));
    const sheen = max(0, normalView.z).pow(12).mul(materialRoughness.oneMinus());
    material.outputNode = vec4(
      diffuseColor.rgb.mul(materialAO).mul(key.mul(2.4).add(0.48).add(sheen)),
      1,
    );
  }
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
  return material as unknown as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
}

registerTslBuilder("gate-passage", passageMaterialTsl);
