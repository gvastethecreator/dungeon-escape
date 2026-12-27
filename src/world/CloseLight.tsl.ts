import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import type * as THREE from "three";
import { PhysicalLightingModel, type Node } from "three/webgpu";
import { reference } from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { LIGHT_KNEE } from "./CloseLight";

export function softenCloseLightTsl(material: BiomeDecorMaterial, softness: THREE.Uniform<number>) {
  const strength = reference("value", "float", softness);
  class CloseLightModel extends PhysicalLightingModel {
    override direct(...[light, builder]: Parameters<PhysicalLightingModel["direct"]>) {
      const rgb = light.lightColor as Node<"vec3">;
      const peak = rgb.r.max(rgb.g).max(rgb.b);
      const divisor = peak.sub(LIGHT_KNEE).max(0).mul(strength).add(1);
      super.direct({ ...light, lightColor: rgb.div(divisor) }, builder);
    }
  }
  // WebGPU copies the standard material's own properties onto its node material.
  Object.assign(material, { setupLightingModel: () => new CloseLightModel() });
}

registerTslBuilder("close-light", softenCloseLightTsl);
