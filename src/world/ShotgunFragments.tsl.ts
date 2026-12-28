import type * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { attribute, texture, vec4 } from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";

export function tornMaterialTsl(
  params: THREE.MeshBasicMaterialParameters & { map: THREE.Texture },
) {
  const material = new MeshBasicNodeMaterial(params);
  const texel = texture(params.map);
  const light = attribute("aCatch", "vec2");
  material.colorNode = vec4(texel.rgb.add(texel.rgb.sqrt().mul(light.x)).add(light.y), texel.a);
  return material;
}

registerTslBuilder("shotgun-torn", tornMaterialTsl);
