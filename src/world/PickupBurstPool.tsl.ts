/**
 * TSL / WebGPU half of the pickup spark burst (WGP-16).
 * Loaded lazily by TslMaterialModules; the WebGL boot never imports it.
 */
import * as THREE from "three";
import { PointsNodeMaterial } from "three/webgpu";
import {
  Fn,
  clamp,
  float,
  instancedBufferAttribute,
  length,
  max,
  mix,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import {
  BURST_COLORS,
  BURST_PROFILES,
  PICKUP_BURST_SPARKS_SHADER_FACTORY_ID,
  SPARK_SHAPE_ID,
  SPARK_SHAPES,
  type PickupSparkMaterial,
  type PickupSparkUniforms,
} from "./PickupBurstPool";

export function createSparkMaterialTsl(
  atlas: THREE.DataTexture,
  positionAttribute: THREE.InstancedBufferAttribute,
  seedAttribute: THREE.InstancedBufferAttribute,
): PickupSparkMaterial {
  const uColor = uniform(new THREE.Color(BURST_COLORS.key));
  const uCoreColor = uniform(new THREE.Color(0xffffff));
  const uOpacity = uniform(0);
  const uPointSize = uniform(BURST_PROFILES.key.pointSize);
  const uShape = uniform(SPARK_SHAPE_ID.diamond);
  const uTime = uniform(0);
  const uIntensity = uniform(1.18);
  const aPosition = instancedBufferAttribute<"vec3">(positionAttribute, "vec3");
  const aSeed = instancedBufferAttribute<"float">(seedAttribute, "float");

  const material = new PointsNodeMaterial();
  material.name = "Pickup spark burst material (TSL sprites)";
  material.transparent = true;
  material.depthWrite = false;
  material.depthTest = true;
  material.blending = THREE.AdditiveBlending;
  material.toneMapped = true;
  material.fog = true;
  material.sizeAttenuation = true;
  material.positionNode = aPosition as any;
  material.sizeNode = max(
    float(0.018),
    (uPointSize as any)
      .mul(float(0.58).add((aSeed as any).mul(0.22)))
      .mul(float(1.0).sub((uOpacity as any).mul(0.04))),
  );

  const sample = Fn(() => {
    const local = uv().sub(vec2(0.5));
    const angle = aSeed.mul(6.2831853);
    const pulse = float(0.84).add(
      sin(uTime.mul(float(1.2).add(aSeed.mul(0.8))).add(angle)).mul(0.16),
    );
    const d = length(local);
    const edge = texture(
      atlas,
      vec2(uShape.add(uv().x).div(SPARK_SHAPES.length), float(1).sub(uv().y)),
    ).r;
    const core = float(1).sub(smoothstep(0.02, 0.2, d));
    const halo = float(1).sub(smoothstep(0.12, 0.5, d));
    const color = mix(uColor, uCoreColor, core.mul(0.82))
      .add(uCoreColor.mul(halo).mul(float(0.08).add(pulse.mul(0.12))))
      .mul(uIntensity);
    const alpha = edge.mul(uOpacity).mul(float(0.84).add(pulse.mul(0.16)));
    return vec4(vec3(color), clamp(alpha, 0.0, 1.0));
  })();
  material.colorNode = sample.rgb;
  material.opacityNode = sample.a;
  material.alphaTest = 0.015;
  const typed = material as unknown as PickupSparkMaterial;
  typed.uniforms = {
    uColor,
    uCoreColor,
    uOpacity,
    uPointSize,
    uShape,
    uTime,
    uIntensity,
  } as PickupSparkUniforms;
  typed.userData.shaderProgramMode = "tsl";
  typed.userData.pickupBurstSparks = true;
  typed.userData.sparkPrimitive = "sprite";
  return typed;
}

registerTslBuilder(PICKUP_BURST_SPARKS_SHADER_FACTORY_ID, createSparkMaterialTsl);
