/**
 * TSL / WebGPU parity sibling for `KeyBiomeFinish.ts`.
 * Loaded lazily by `TslMaterialModules` only when WebGPU is active.
 */
import * as THREE from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  abs,
  clamp,
  dot,
  float,
  floor,
  fract,
  length,
  materialColor,
  materialEmissive,
  materialRoughness,
  max,
  min,
  mix,
  normalLocal,
  normalize,
  positionLocal,
  positionView,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  Fn,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { KEY_BIOME_SHADER_FACTORY_ID, type KeyBiomeShaderParams } from "./KeyBiomeFinish";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";

const keyRelicHash = /*@__PURE__*/ Fn(([p]: [any]) =>
  fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)),
);

const keyRelicNoise = /*@__PURE__*/ Fn(([p]: [any]) => {
  const i = floor(p);
  const f = fract(p);
  const u = vec2(f.mul(f).mul(float(3).sub(f.mul(2))));
  const a = keyRelicHash(i);
  const b = keyRelicHash(i.add(vec2(1, 0)));
  const c = keyRelicHash(i.add(vec2(0, 1)));
  const d = keyRelicHash(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

export function applyKeyBiomeShaderTsl(
  source: BiomeDecorMaterial,
  params: KeyBiomeShaderParams,
): MeshStandardNodeMaterial {
  const isNode =
    "isMeshStandardNodeMaterial" in source && Boolean(source.isMeshStandardNodeMaterial);
  const material = isNode ? (source as MeshStandardNodeMaterial) : new MeshStandardNodeMaterial();
  if (!isNode) {
    THREE.MeshStandardMaterial.prototype.copy.call(material, source as THREE.MeshStandardMaterial);
  }

  const projection = uniform(params.projection);
  const uBaseTone = uniform(params.baseTone);
  const uBaseParams = uniform(params.baseParams);
  const uLedgeTone = uniform(params.ledgeTone);
  const uLedgeParams = uniform(params.ledgeParams);
  const uCreviceParams = uniform(params.creviceParams);
  const uAmbientTone = uniform(params.ambientTone);

  const rn = normalize(normalLocal);
  const ran = abs(rn);
  const rTri = select(
    ran.y.greaterThan(0.62),
    vec2(positionLocal.x, positionLocal.z),
    select(
      ran.x.greaterThan(ran.z),
      vec2(positionLocal.z, positionLocal.y),
      vec2(positionLocal.x, positionLocal.y),
    ),
  );
  const rUvA = rTri.mul(projection.y);
  const rUvB = rTri.mul(projection.y.mul(2.45)).add(vec2(0.37, 0.61));

  const rDetA = params.detailMap ? texture(params.detailMap, rUvA).r : keyRelicNoise(rUvA.mul(4.5));
  const rDetB = params.detailMap ? texture(params.detailMap, rUvB).r : keyRelicNoise(rUvB.mul(5.2));
  const rGrain = clamp(rDetA.mul(0.62).add(rDetB.mul(0.38)), float(0), float(1));
  const rGrainDelta = rGrain.sub(0.5).mul(2);

  const rFloorTex = params.floorMap ? texture(params.floorMap, rUvA.mul(0.72)).rgb : uBaseTone.rgb;
  const rFloorFine = params.floorMap ? texture(params.floorMap, rUvB.mul(1.15)).rgb : rFloorTex;
  const lumaWeights = vec3(0.2126, 0.7152, 0.0722);
  const rFloorLuma = max(dot(rFloorTex, lumaWeights), float(0.01));
  const rFineLuma = max(dot(rFloorFine, lumaWeights), float(0.01));
  const rTexGrit = clamp(
    rFineLuma.sub(rFloorLuma).div(max(rFloorLuma, float(0.14))),
    float(-0.65),
    float(0.65),
  );
  const rCombinedGrain = clamp(rGrainDelta.mul(0.65).add(rTexGrit.mul(0.85)), float(-1), float(1));
  const rFloorPat = rFloorTex.div(max(rFloorLuma, float(0.14)));
  const rBaseCol = clamp(
    uBaseTone.rgb.mul(mix(vec3(1), rFloorPat, float(0.45))).mul(rGrain.mul(0.46).add(0.76)),
    vec3(0),
    vec3(1.4),
  );
  const rLedgeCol = clamp(
    uLedgeTone.rgb.mul(mix(vec3(1), rFloorPat, float(0.34))).mul(rGrain.mul(0.36).add(0.82)),
    vec3(0),
    vec3(1.5),
  );

  const prevColor = (material.colorNode ?? materialColor) as Node<"vec4">;
  const rSrc = prevColor.rgb;
  const rChroma = max(rSrc.r, max(rSrc.g, rSrc.b)).sub(min(rSrc.r, min(rSrc.g, rSrc.b)));
  const rMotifKeep = smoothstep(float(0.14), float(0.42), rChroma).mul(uLedgeParams.w).oneMinus();
  const rLuma = dot(rSrc, lumaWeights);
  const rCrevice = smoothstep(float(0.05), float(0.34), rLuma).oneMinus();

  const rAmbMix = uLedgeParams.z.mul(rMotifKeep).mul(rCrevice.mul(0.42).add(0.58));
  const rHarmonized = rSrc
    .mul(mix(vec3(1), uAmbientTone.rgb, rAmbMix))
    .mul(rCombinedGrain.mul(uLedgeParams.y).mul(rCrevice.mul(0.55).add(0.65)).add(1));

  const rCreviceCol = mix(rBaseCol, rLedgeCol, uCreviceParams.y);
  const rCreviceMix = clamp(
    rCrevice.mul(uCreviceParams.x).mul(rMotifKeep).mul(rGrain.mul(0.55).add(0.45)),
    float(0),
    float(0.62),
  );
  const rAfterCrevice = mix(rHarmonized, rCreviceCol, rCreviceMix);

  const rUpward = smoothstep(uCreviceParams.z, float(0.78), rn.y.add(rGrainDelta.mul(0.22)));
  const rLedge = rUpward.mul(uLedgeTone.w).mul(rMotifKeep).mul(rGrain.mul(0.45).add(0.55));
  const rAfterLedge = mix(rAfterCrevice, rLedgeCol, clamp(rLedge, float(0), float(0.76)));

  const hasVertical = projection.x.greaterThanEqual(-0.5);
  const isPlinth = projection.x.greaterThan(0.5);
  const rH = select(isPlinth, positionLocal.y, positionLocal.y.add(0.42));
  const rStreak = keyRelicNoise(vec2(rTri.x.mul(5.2), float(0.37)))
    .sub(0.5)
    .mul(0.16);
  const rEdge = max(float(0.08), uBaseTone.w.add(rGrainDelta.mul(0.13)).add(rStreak));
  const rBaseMaskRaw = smoothstep(float(0.01), rEdge, rH)
    .oneMinus()
    .mul(max(float(0), rn.y).oneMinus().mul(0.38).add(0.62));
  const rBaseMask = select(hasVertical, rBaseMaskRaw, float(0));
  const rBaseMix = clamp(rBaseMask.mul(uBaseParams.x).mul(rMotifKeep), float(0), float(0.86));
  const rAfterBase = mix(rAfterLedge, rBaseCol, rBaseMix);

  const rContactPlinth = smoothstep(float(0), rGrain.mul(0.05).add(0.16), rH)
    .oneMinus()
    .mul(uBaseParams.y);
  const rContactKey = smoothstep(float(0), rGrain.mul(0.03).add(0.14), rH)
    .oneMinus()
    .mul(uBaseParams.y.mul(0.42));
  const rContactAo = select(hasVertical, select(isPlinth, rContactPlinth, rContactKey), float(0));

  const rRad = length(vec2(positionLocal.x, positionLocal.z));
  const rSocketAoRaw = smoothstep(float(0.86), float(0.96), positionLocal.y)
    .mul(smoothstep(float(0.06), float(0.23), rRad).oneMinus())
    .mul(uBaseParams.w);
  const rSocketAo = select(isPlinth, rSocketAoRaw, float(0));

  const rFinalRgb = max(rAfterBase.mul(rContactAo.oneMinus()).mul(rSocketAo.oneMinus()), vec3(0));
  material.colorNode = vec4(rFinalRgb, prevColor.a);

  const rRoughDelta = rBaseMask
    .mul(uBaseParams.z)
    .add(rLedge.mul(uLedgeParams.x))
    .add(rCreviceMix.mul(mix(uBaseParams.z, uLedgeParams.x, uCreviceParams.y)).mul(0.45))
    .add(rCombinedGrain.mul(uLedgeParams.y).mul(0.36));
  const prevRough = (material.roughnessNode ?? materialRoughness) as Node<"float">;
  material.roughnessNode = clamp(prevRough.add(rRoughDelta), float(0.24), float(1));

  const rEmissiveMask = mix(
    float(1),
    uAmbientTone.w,
    clamp(rContactAo.mul(1.45).add(rSocketAo.mul(0.8)), float(0), float(1)),
  );
  const prevEmissive = (material.emissiveNode ?? materialEmissive) as Node<"vec3">;
  // Match the local relief and bevel response in the GLSL material.
  let relief: Node<"vec3">;
  if (params.role === "plinth") {
    const panel = smoothstep(float(0.24), float(0.32), abs(positionLocal.z)).mul(
      smoothstep(float(0.21), float(0.32), abs(positionLocal.y.sub(0.5))).oneMinus(),
    );
    // Only lift the mapped relief. Preserve lightRoomPropTsl's indirect light
    // and match its range for the plinth's own emission.
    const reach = smoothstep(4.5, 10.5, positionView.length()).oneMinus();
    const raised = panel.mul(5.5).mul(smoothstep(float(0.014), float(0.11), rLuma));
    relief = prevEmissive.add(materialEmissive.mul(raised).mul(reach));
  } else {
    const bevel = ran.z.oneMinus();
    const metal = smoothstep(float(0.012), float(0.075), rLuma)
      .mul(0.2)
      .add(0.8)
      .add(bevel.mul(0.32));
    relief = prevEmissive.mul(metal.div(max(float(0), rLuma.sub(0.14)).mul(2.5).add(1)));
    if (params.role === "key") {
      const near = smoothstep(0.7, 1.22, positionView.z.negate()).oneMinus();
      relief = relief.mul(near.mul(2.35).add(1));
    }
  }
  material.emissiveNode = relief.mul(rEmissiveMask);

  const prevKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${prevKey}:key-biome-tsl-${params.role}`;
  material.needsUpdate = true;
  return material;
}

registerTslBuilder(KEY_BIOME_SHADER_FACTORY_ID, applyKeyBiomeShaderTsl);
