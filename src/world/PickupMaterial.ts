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

// Let the room light the surface. Fade in the inspection light only as the
// model reaches the camera, with the same shader on the floor and in hand.
// Both atlases pack occlusion, roughness and metalness in the same texture.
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
       float held = 1.-smoothstep(1.,1.65,length(vViewPosition));
       vec3 key = normalize(vec3(-0.78,0.69,0.48));
       float direct = max(0.,dot(normal,key));
       float edge = pow(1.-saturate(dot(nonPerturbedNormal,view)), 2.4 + 1.6*held);
       float cavity = max(0.32, 1.-3.*(1.-ambientOcclusion));
       vec3 paint = diffuseColor.rgb;
       vec3 pigment = max(vec3(0.), mix(vec3(dot(paint,vec3(.22,.7,.08))),paint,1.21));
       // Limit the peak across RGB together to retain the torch hue.
       vec3 light = max(outgoingLight-totalEmissiveRadiance,vec3(0.))/(paint+0.04);
       float peak = max(max(light.r,light.g),light.b);
       vec3 room = light/(1.+0.22*peak);
       float metal = smoothstep(.008,.105,metalnessFactor);
       float shine = pow(max(0.,dot(normal,normalize(view+key))),mix(72.,30.,roughnessFactor));
       float lift = mix(.29,1.,held);
       vec3 lit = pigment * (lift * (vec3(.34,.39,.48)+vec3(2.38,2.13,1.88)*direct)
                  + vec3(.14,.17,.21)*(1.-held) + room*mix(.84,.68,held));
       lit += (0.012 + .48*metal)*shine*(lift+.23*room);
       lit += totalEmissiveRadiance*(edge*.74+.11*(1.-held)) + edge*vec3(.034,.06,.102);
       lit *= cavity;
       outgoingLight = lit/(1.+.76*lit);
       #include <opaque_fragment>`,
    );
  }
}
