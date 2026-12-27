import * as THREE from "three";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

// Prevent the wall exposure correction from being applied to camera-local geometry.
export function preserveItemExposure(material: THREE.MeshStandardMaterial) {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.ZeroFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.ZeroFactor;
}

// A softbox and bounce in view space. Keep the atlas and normal map in the
// same light from the floor to the hand. Only the rim uses the item's hue.
// Install on construction so opacity-owned clones keep the warmed shader.
export class PickupMaterial extends THREE.MeshStandardMaterial {
  constructor(params?: THREE.MeshStandardMaterialParameters) {
    super(params);
    if (getShaderProgramModeRegistry().mode === "tsl") {
      requireTslBuilder<typeof import("./PickupMaterial.tsl").lightPickup>("pickup-finish")(this);
    }
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `vec3 view = normalize(vViewPosition);
       vec3 key = normalize(vec3(-0.62,0.75,0.63));
       float direct = max(0.,dot(normal,key));
       float fill = max(0.,dot(normal,vec3(0.74,-0.24,0.62)));
       float edge = pow(1.-saturate(dot(nonPerturbedNormal,view)),4.);
       float shine = pow(max(0.,dot(normal,normalize(view+key))),mix(54.,9.,roughnessFactor));
       vec3 paint = diffuseColor.rgb;
       vec3 base = paint*(vec3(1.04,1.08,1.14)+vec3(2.18,2.04,1.86)*direct+fill*0.86);
       vec3 room = max(outgoingLight-totalEmissiveRadiance,vec3(0.));
       vec3 lit = base + paint*room/(1.+1.7*room) + totalEmissiveRadiance*edge
                  + (0.04+0.5*metalnessFactor)*shine;
       outgoingLight = lit/(1.+0.91*lit);
       #include <opaque_fragment>`,
    );
  }
}
