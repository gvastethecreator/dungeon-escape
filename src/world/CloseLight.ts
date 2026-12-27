import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import * as THREE from "three";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

// The lantern has a room-sized throw, but its point and cone sit centimetres
// from the viewmodel. Treat bright sources as finite emitters on these surfaces.
// Roll off incident light before the BRDF, keeping its direction and colour.
// Below the knee ordinary room light and the unlit lantern are unchanged.
export const LIGHT_KNEE = 3;

export function softenCloseLight(
  material: BiomeDecorMaterial,
  softness = new THREE.Uniform(1 / 6),
) {
  if (getShaderProgramModeRegistry().mode === "tsl") {
    requireTslBuilder<typeof import("./CloseLight.tsl").softenCloseLightTsl>("close-light")(
      material,
      softness,
    );
    return;
  }
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + ":close-light";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.closeLightSoftness = softness;
    const lights = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
      "RE_Direct( directLight,",
      `directLight.color /= 1.0 + closeLightSoftness * max(0.0, max3(directLight.color) - ${LIGHT_KNEE.toFixed(1)});
       RE_Direct( directLight,`,
    );
    shader.fragmentShader =
      "uniform float closeLightSoftness;\n" +
      shader.fragmentShader.replace("#include <lights_fragment_begin>", lights);
  };
}

// Material.clone() drops onBeforeCompile. Install it on each item instance,
// including independently animated fragments and opacity-owned copies.
export class CloseLightMaterial extends THREE.MeshStandardMaterial {
  constructor(params?: THREE.MeshStandardMaterialParameters) {
    super(params);
    // Allow small painted details to catch more firelight than the broad
    // planes of a chest, particularly on dark oil jars and shell cases.
    softenCloseLight(this, new THREE.Uniform(1 / 10));
  }
}
