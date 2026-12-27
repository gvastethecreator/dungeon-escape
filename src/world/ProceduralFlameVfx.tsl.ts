/**
 * TSL / WebGPU port of ProceduralFlameVfx (WGP-11).
 * Literal graph port of the GLSL flame card; embers use instanced sprites because
 * WebGPU point primitives are capped at 1px (gl_PointSize > 1 is unsupported).
 */

import { torchWGSL } from "./TorchFire";
import * as THREE from "three";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { NOISE_FLAME_SHADER_FACTORY_ID } from "./ProceduralFlameVfx";
import { MeshBasicNodeMaterial, PointsNodeMaterial } from "three/webgpu";
import {
  Fn,
  wgslFn,
  abs,
  cos,
  dot,
  float,
  floor,
  fract,
  instancedBufferAttribute,
  length,
  max,
  mix,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

import type {
  NoiseFlameAssembly,
  NoiseFlameEmberUniformHandles,
  NoiseFlameOptions,
  NoiseFlamePalette,
  NoiseFlameUniformHandles,
} from "./ProceduralFlameVfxShared";

const flameHash = /*@__PURE__*/ Fn(([pointIn]: [any]) => {
  const point = vec2(pointIn).toVar();
  point.assign(fract(point.mul(vec2(123.34, 345.45))));
  point.addAssign(dot(point, point.add(34.345)));
  return fract(point.x.mul(point.y));
});

const flameNoise = /*@__PURE__*/ Fn(([pointIn]: [any]) => {
  const point = vec2(pointIn);
  const cell = floor(point);
  const local = fract(point).toVar();
  local.assign(local.mul(local).mul(float(3).sub(local.mul(2))));
  const a = flameHash(cell);
  const b = flameHash(cell.add(vec2(1.0, 0.0)));
  const c = flameHash(cell.add(vec2(0.0, 1.0)));
  const d = flameHash(cell.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
});

const flameFbm = /*@__PURE__*/ Fn(([pointIn]: [any]) => {
  const point = vec2(pointIn);
  const value = flameNoise(point).mul(0.58).toVar();
  value.addAssign(flameNoise(point.mul(2.03).add(17.13)).mul(0.29));
  value.addAssign(flameNoise(point.mul(4.11).sub(8.27)).mul(0.13));
  return value;
});

function createNoiseFlameGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1.16, 1, 1);
  geometry.translate(0, 0.5, 0);
  geometry.name = "Procedural teardrop noise flame card";
  geometry.userData.sourceGeometry = "createNoiseFlameGeometry";
  geometry.userData.referenceTechnique = "teardrop-noise-offset-threshold-palette";
  geometry.userData.edgePadding = { bottom: 0.08, top: 0.08 };
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function emberSeed(index: number, phase: number): number {
  return THREE.MathUtils.euclideanModulo(
    Math.sin((index + 1) * 91.17 + phase * 17.31) * 43758.5453,
    1,
  );
}

function createNoiseFlameEmbersTsl(
  options: NoiseFlameOptions,
  emberColor: THREE.Color,
  baseOpacity: number,
): {
  embers: THREE.Sprite;
  material: PointsNodeMaterial;
  handles: NoiseFlameEmberUniformHandles;
} {
  const count = Math.max(4, Math.min(options.emberCount ?? 7, 10));
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const seed = emberSeed(index, options.phase);
    const lateral = emberSeed(index + count, options.phase + 0.7);
    seeds[index] = seed;
    positions[index * 3] = (lateral * 2 - 1) * 0.22;
    positions[index * 3 + 1] = 0.34 + seed * 0.22;
    positions[index * 3 + 2] = (seed * 2 - 1) * 0.06;
    sizes[index] = 0.015 + lateral * 0.018;
  }

  const positionAttr = new THREE.InstancedBufferAttribute(positions, 3);
  const seedAttr = new THREE.InstancedBufferAttribute(seeds, 1);
  const sizeAttr = new THREE.InstancedBufferAttribute(sizes, 1);

  const uTime = uniform(0);
  const uPhase = uniform(options.phase);
  const uOpacity = uniform(baseOpacity);
  const uColor = uniform(emberColor.clone());
  const uWind = uniform(new THREE.Vector2(0, 0));

  const aBasePosition = instancedBufferAttribute<"vec3">(positionAttr, "vec3");
  const aSeed = instancedBufferAttribute<"float">(seedAttr, "float");
  const aSize = instancedBufferAttribute<"float">(sizeAttr, "float");

  const emberMotion = Fn(() => {
    const cycle = fract(
      uTime
        .mul(float(0.66).add(aSeed.mul(0.41)))
        .add(aSeed.mul(1.73))
        .add(uPhase.mul(0.11)),
    );
    const rise = cycle.mul(float(0.42).add(aSeed.mul(0.2)));
    const drift = sin(
      uTime
        .mul(float(1.05).add(aSeed.mul(0.9)))
        .add(aSeed.mul(19.0))
        .add(uPhase),
    )
      .mul(float(0.035).add(aSeed.mul(0.035)))
      .mul(float(0.35).add(cycle));
    const windScale = float(0.55).add(cycle);
    const emberPosition = vec3(aBasePosition).toVar();
    emberPosition.y.addAssign(rise);
    emberPosition.x.addAssign(
      drift.add(sin(cycle.mul(5.8).add(aSeed.mul(11.0))).mul(0.018)).add(uWind.x.mul(windScale)),
    );
    emberPosition.z.addAssign(
      cos(uTime.mul(0.84).add(aSeed.mul(13.0)).add(uPhase))
        .mul(float(0.018).add(aSeed.mul(0.022)))
        .mul(cycle)
        .add(uWind.y.mul(windScale)),
    );
    const emberLife = smoothstep(0.0, 0.08, cycle).mul(float(1).sub(smoothstep(0.72, 1.0, cycle)));
    return vec4(emberPosition, emberLife);
  });

  const motion = emberMotion();
  const emberLife = motion.w;

  const material = new PointsNodeMaterial();
  material.name = "Procedural flame ember particle material (TSL sprites)";
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.AdditiveBlending;
  material.toneMapped = true;
  material.fog = true;
  material.sizeAttenuation = true;
  material.positionNode = motion.xyz;
  // World-ish size: GLSL used aSize * 150 / viewZ pixels; sprites honor size via
  // PointsNodeMaterial size attenuation instead of gl_PointSize.
  material.sizeNode = max(float(0.012), aSize.mul(float(0.72).add(emberLife.mul(0.42))));
  material.colorNode = Fn(() => {
    const distanceToCenter = length(uv().sub(vec2(0.5)));
    const spark = float(1).sub(smoothstep(0.18, 0.5, distanceToCenter));
    return uColor.mul(float(1.35).add(spark.mul(1.4)));
  })();
  material.opacityNode = Fn(() => {
    const distanceToCenter = length(uv().sub(vec2(0.5)));
    const spark = float(1).sub(smoothstep(0.18, 0.5, distanceToCenter));
    return spark.mul(emberLife).mul(uOpacity);
  })();
  material.alphaTest = 0.01;

  const handles: NoiseFlameEmberUniformHandles = {
    uTime,
    uPhase,
    uOpacity,
    uColor,
    uWind,
  };
  material.userData.noiseFlameEmber = true;
  material.userData.noiseFlameEmberHandles = handles;
  material.userData.shaderProgramMode = "tsl";
  material.userData.emberPrimitive = "sprite";

  const embers = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
  embers.name = "Floating flame embers";
  embers.count = count;
  embers.frustumCulled = false;
  embers.renderOrder = 5;
  embers.userData.vfxOnly = true;
  embers.userData.warmupVariant = "flame-embers";
  embers.userData.emberPrimitive = "sprite";
  return { embers, material, handles };
}

export interface CreateNoiseFlameTslInput {
  readonly options: NoiseFlameOptions;
  readonly palette: NoiseFlamePalette;
}

/**
 * Build the TSL noise-flame card + instanced ember sprites.
 * Public assembly shape matches the GLSL factory (setters/tick via userData handles).
 */
export function createNoiseFlameTsl(input: CreateNoiseFlameTslInput): NoiseFlameAssembly {
  const { options, palette } = input;
  const baseOpacity = options.opacity ?? 0.9;

  const uTime = uniform(0);
  const uPhase = uniform(options.phase);
  const uOpacity = uniform(baseOpacity);
  const uTurbulence = uniform(options.turbulence ?? 1);
  const uLean = uniform(options.lean ?? 0);
  const uIntensity = uniform(options.intensity ?? 1.28);
  const uOuterColor = uniform(new THREE.Color(palette.outer));
  const uMidColor = uniform(new THREE.Color(palette.mid));
  const uCoreColor = uniform(new THREE.Color(palette.core));
  const uGlowColor = uniform(new THREE.Color(palette.glow));

  const flameSample = Fn(() => {
    const cells = vec2(58, 88);
    const flameUv = floor(uv().mul(cells)).add(0.5).div(cells);
    const y = flameUv.y;
    const x = flameUv.x.sub(0.5).mul(2);
    const clock = uTime.add(uPhase);
    const baseFade = smoothstep(0.015, 0.14, y);
    const tipFade = smoothstep(0.965, 1, y).oneMinus();
    const flow = flameFbm(vec2(x.mul(1.4).add(uPhase), y.mul(4).sub(clock.mul(2.8)))).sub(0.5);
    const axis = x.sub(y.mul(flow.mul(1.1).mul(uTurbulence).add(uLean.mul(y))));
    const eddy = flameFbm(vec2(axis.mul(4.6).add(uPhase), y.mul(7).sub(clock.mul(4.8)))).sub(0.5);
    const baseWidth = smoothstep(0.03, 0.17, y).mul(0.14).add(0.46);
    const heat = baseWidth.sub(abs(axis).mul(0.81)).sub(y.mul(0.85)).toVar();
    heat.addAssign(
      flow
        .mul(0.32)
        .add(eddy.mul(y.mul(0.58).add(0.58)))
        .mul(uTurbulence),
    );
    heat.addAssign(
      sin(axis.mul(16).add(flow.mul(4)).add(clock.mul(1.8)))
        .mul(0.13)
        .mul(smoothstep(0.1, 0.49, y)),
    );
    heat.subAssign(smoothstep(0.72, 1, y).mul(0.24));
    const flame = smoothstep(-0.07, 0.09, heat);
    const halo = smoothstep(-0.31, 0.06, heat);
    const smoke = smoothstep(0.43, 0.76, y)
      .mul(smoothstep(-0.02, 0.26, eddy))
      .mul(smoothstep(0.08, 0.64, abs(axis)).oneMinus());
    const color = mix(uGlowColor, uOuterColor, flame).toVar();
    color.assign(mix(color, uMidColor, smoothstep(0.06, 0.42, heat)));
    color.assign(mix(color, uCoreColor, smoothstep(0.44, 0.63, heat)));
    color.assign(mix(vec3(0.26, 0.22, 0.19), color.mul(uIntensity), halo));
    const alpha = max(smoke.mul(0.26), max(flame, halo.mul(0.32)))
      .mul(uOpacity)
      .mul(baseFade)
      .mul(tipFade)
      .mul(smoothstep(0.81, 1, abs(x)).oneMinus());
    return vec4(color, alpha);
  });

  const sample = (
    options.torch
      ? wgslFn(torchWGSL)(
          uv(),
          uTime,
          uPhase,
          uOpacity,
          uTurbulence,
          uLean,
          uIntensity,
          uOuterColor,
          uMidColor,
          uCoreColor,
          uGlowColor,
        )
      : flameSample()
  ) as ReturnType<typeof flameSample>;

  const material = new MeshBasicNodeMaterial();
  material.name = "Procedural layered noise flame material (TSL)";
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.blending = THREE.NormalBlending;
  material.toneMapped = true;
  material.fog = true;
  material.colorNode = sample.rgb;
  material.opacityNode = sample.a;
  // Mirrors GLSL `if (alpha < 0.008) discard`.
  if (!options.torch) material.alphaTest = 0.008;

  const handles: NoiseFlameUniformHandles = {
    uTime,
    uPhase,
    uOpacity,
    uTurbulence,
    uLean,
    uIntensity,
    uOuterColor,
    uMidColor,
    uCoreColor,
    uGlowColor,
  };
  material.userData.noiseFlame = true;
  material.userData.noiseFlameHandles = handles;
  material.userData.baseOpacity = baseOpacity;
  material.userData.shaderProgramMode = "tsl";
  material.userData.sourceTechnique =
    "teardrop + animated noise offset/map + soft tip cap + palette/glow + floating embers (TSL sprites)";

  const {
    embers,
    material: emberMaterial,
    handles: emberHandles,
  } = createNoiseFlameEmbersTsl(options, new THREE.Color(palette.mid), baseOpacity);
  material.userData.emberMaterial = emberMaterial;
  material.userData.emberHandles = emberHandles;

  const geometry = createNoiseFlameGeometry();
  const flame = new THREE.Mesh(geometry, material as unknown as THREE.Material);
  flame.name = options.name;
  flame.scale.set(options.width, options.height / 1.16, 1);
  flame.renderOrder = 4;
  flame.userData.vfxOnly = true;
  flame.userData.noiseFlame = true;
  flame.add(embers);

  return {
    flame: flame as NoiseFlameAssembly["flame"],
    details: [embers],
    material: material as NoiseFlameAssembly["material"],
  };
}

registerTslBuilder(NOISE_FLAME_SHADER_FACTORY_ID, createNoiseFlameTsl);
