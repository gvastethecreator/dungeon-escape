import type * as THREE from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  materialEmissive,
  metalness,
  normalViewGeometry,
  positionViewDirection,
  vec3,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { STEEL_RIM } from "./ShotgunHands";

export function heldGunMaterialTsl(
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const material = new MeshStandardNodeMaterial(params);
  const grazing = normalViewGeometry.dot(positionViewDirection).saturate().oneMinus();
  material.emissiveNode = vec3(...STEEL_RIM)
    .mul(metalness)
    .mul(grazing.pow(3))
    .add(materialEmissive);
  return material as unknown as THREE.MeshStandardMaterial;
}

registerTslBuilder("shotgun-steel", heldGunMaterialTsl);
