/**
 * TSL / WebGPU port of soft ground fog (WGP-13).
 * Local dual-layer volume using the shared mask and biome density.
 */

import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn,
  dot,
  float,
  floor,
  fract,
  length,
  mix,
  Loop,
  abs,
  cameraPosition,
  clamp,
  exp,
  max,
  min,
  normalize,
  positionWorld,
  sign,
  vec3,
  viewportCoordinate,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec4,
} from "three/tsl";

import type {
  SoftGroundFogMaterialInput,
  SoftGroundFogUniformHandles,
} from "./AtmosphereMaterialsShared";
import { SOFT_GROUND_FOG_SHADER_FACTORY_ID } from "./SoftGroundFogMaterial";
import { registerTslBuilder } from "./TslMaterialModules";
import {
  SOFT_FOG_DIST_FALLOFF,
  SOFT_FOG_HEIGHT_FALLOFF_AIR,
  SOFT_FOG_HEIGHT_FALLOFF_GROUND,
  SOFT_FOG_LOCAL_HALF,
  SOFT_FOG_MAX_ALPHA,
  SOFT_FOG_MAX_DIST,
} from "./SoftGroundFogMaterial";

const hash21 = /*@__PURE__*/ Fn(([pIn]: [any]) => {
  const p = vec2(pIn);
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
});

const valueNoise = /*@__PURE__*/ Fn(([pIn]: [any]) => {
  const p = vec2(pIn);
  const cell = floor(p);
  const local = fract(p).toVar();
  local.assign(local.mul(local).mul(float(3).sub(local.mul(2))));
  const a = hash21(cell);
  const b = hash21(cell.add(vec2(1.0, 0.0)));
  const c = hash21(cell.add(vec2(0.0, 1.0)));
  const d = hash21(cell.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
});

const fbm = /*@__PURE__*/ Fn(([pIn]: [any]) => {
  const p = vec2(pIn).toVar();
  const v = float(0).toVar();
  const a = float(0.5).toVar();
  for (let i = 0; i < 4; i += 1) {
    v.addAssign(a.mul(valueNoise(p)));
    const px = p.x.mul(0.8).add(p.y.mul(0.6));
    const py = p.y.mul(0.8).sub(p.x.mul(0.6));
    p.assign(vec2(px, py).mul(2.03));
    a.mulAssign(0.5);
  }
  return v;
});

const floorMaskAt = /*@__PURE__*/ Fn(
  ([worldXZIn, uWorldMin, uWorldSize, uFloorMask]: [any, any, any, any]) => {
    const worldXZ = vec2(worldXZIn);
    const uv = worldXZ.sub(uWorldMin).div(uWorldSize);
    const inBounds = uv.x
      .greaterThanEqual(0.0)
      .and(uv.y.greaterThanEqual(0.0))
      .and(uv.x.lessThanEqual(1.0))
      .and(uv.y.lessThanEqual(1.0));
    return select(inBounds, uFloorMask.sample(uv).level(0).r, float(0));
  },
);

const localWindow = /*@__PURE__*/ Fn(([worldXZIn, uBoxCenter, uHalfExtent]: [any, any, any]) => {
  const d = vec2(worldXZIn).sub(uBoxCenter).div(uHalfExtent);
  const r = length(d);
  return float(1).sub(smoothstep(0.55, 1.0, r));
});

export function createSoftGroundFogMaterialTsl(
  input: SoftGroundFogMaterialInput,
): MeshBasicNodeMaterial {
  const { color, density, mask, worldMin, worldSize, wallHeight } = input;

  const uColor = uniform(color.clone());
  const uDensity = uniform(density);
  const uHeight = uniform(wallHeight);
  const uTime = uniform(0);
  const uBetaGround = uniform(SOFT_FOG_HEIGHT_FALLOFF_GROUND);
  const uBetaAir = uniform(SOFT_FOG_HEIGHT_FALLOFF_AIR);
  const uDistFalloff = uniform(SOFT_FOG_DIST_FALLOFF);
  const uMaxDist = uniform(SOFT_FOG_MAX_DIST);
  const uMaxAlpha = uniform(SOFT_FOG_MAX_ALPHA);
  const uHalfExtent = uniform(SOFT_FOG_LOCAL_HALF);
  const uFloorMask = texture(mask);
  const uWorldMin = uniform(worldMin.clone());
  const uWorldSize = uniform(worldSize.clone());
  const uBoxCenter = uniform(new THREE.Vector2(0, 0));

  const handles = {
    uColor,
    uDensity,
    uHeight,
    uTime,
    uBetaGround,
    uBetaAir,
    uDistFalloff,
    uMaxDist,
    uMaxAlpha,
    uHalfExtent,
    uFloorMask,
    uWorldMin,
    uWorldSize,
    uBoxCenter,
  } as unknown as SoftGroundFogUniformHandles;

  const material = new MeshBasicNodeMaterial();
  material.name = "Soft volumetric ground fog (TSL)";
  material.transparent = true;
  material.depthWrite = false;
  // Use the same back faces and dual height integral as the GLSL volume.
  // A depth-tested floor plane cannot put haze between the camera and walls.
  material.depthTest = false;
  material.side = THREE.BackSide;
  material.fog = false;
  material.toneMapped = false;
  material.blending = THREE.NormalBlending;

  material.fragmentNode = Fn(() => {
    const ro = cameraPosition;
    const rd = normalize(positionWorld.sub(ro)).toVar();
    const extent = vec3(uHalfExtent, uHeight.mul(0.5), uHalfExtent);
    const center = vec3(uBoxCenter.x, extent.y, uBoxCenter.y);
    const inv = sign(rd.add(1e-7)).div(max(abs(rd), vec3(1e-6)));
    const a = center.sub(extent).sub(ro).mul(inv);
    const b = center.add(extent).sub(ro).mul(inv);
    const lo = min(a, b);
    const hi = max(a, b);
    const start = max(0, max(lo.x, max(lo.y, lo.z))).toVar();
    const span = min(uMaxDist, min(hi.x, min(hi.y, hi.z)))
      .sub(start)
      .toVar();
    span.lessThanEqual(0.02).discard();

    const drift = vec2(uTime.mul(0.01), uTime.mul(-0.0075));
    const n = fbm(ro.xz.mul(0.038).add(rd.xz.mul(1.25)).add(drift));
    const n2 = fbm(ro.xz.mul(0.09).sub(rd.xz.mul(0.6)).add(drift.yx.mul(1.3)).add(4));
    const density = uDensity.mul(n.mul(0.28).add(n2.mul(0.12)).add(0.78));
    const integrate = (beta: typeof uBetaGround) => {
      const decay = beta.mul(rd.y).add(uDistFalloff);
      const base = exp(beta.mul(max(0, ro.y)).add(decay.mul(start)).negate());
      return base.mul(
        select(
          abs(decay).lessThan(0.0001),
          span,
          float(1)
            .sub(exp(decay.mul(span).negate()))
            .div(decay),
        ),
      );
    };
    const optical = density
      .mul(integrate(uBetaGround).mul(0.52).add(integrate(uBetaAir).mul(0.48)))
      .toVar();
    const coverage = float(0).toVar();
    const window = float(0).toVar();
    const detail = float(0).toVar();
    Loop(8, ({ i }) => {
      const t = float(i).add(0.5).div(8);
      const p = ro.add(rd.mul(start.add(span.mul(smoothstep(0, 1, t))))).toVar();
      coverage.addAssign(floorMaskAt(p.xz, uWorldMin, uWorldSize, uFloorMask));
      window.addAssign(localWindow(p.xz, uBoxCenter, uHalfExtent));
      const height = max(0, p.y);
      const layers = exp(uBetaGround.mul(height).negate())
        .mul(0.52)
        .add(exp(uBetaAir.mul(height).negate()).mul(0.48));
      // Match the GLSL ray samples, including the mean of the finer octaves.
      const noise = valueNoise(p.xz.mul(0.24).add(vec2(p.y.mul(0.2), uTime.mul(0.02))))
        .mul(0.5)
        .add(0.21875);
      const bank = smoothstep(0.04, 0.93, p.y.add(float(0.47).sub(noise).mul(1.35))).oneMinus();
      detail.addAssign(
        bank
          .mul(1.84)
          .mul(smoothstep(0.28, 0.58, noise))
          .add(0.14)
          .mul(layers)
          .mul(smoothstep(0.9, 2.85, start.add(span.mul(smoothstep(0, 1, t))))),
      );
    });
    const weight = coverage.mul(window).div(64);
    weight.lessThan(0.018).discard();
    optical.mulAssign(weight.mul(smoothstep(0.2, 1.4, start.add(span.mul(0.35)))));
    optical.mulAssign(clamp(detail.mul(1.85 / 8), 0, 1.2));
    optical.mulAssign(float(1).sub(clamp(rd.y, 0, 1).mul(0.22)));
    const absorbed = float(1).sub(exp(max(0, optical).negate()));
    const alpha = uMaxAlpha.mul(float(1).sub(exp(absorbed.mul(-1.35)))).toVar();
    const dither = fract(sin(dot(viewportCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
    alpha.addAssign(dither.sub(0.5).mul(0.004));
    alpha.lessThan(0.005).discard();
    return vec4(uColor.mul(mix(1.06, 0.88, clamp(alpha.div(uMaxAlpha), 0, 1))), alpha);
  })();

  material.userData.softGroundFog = true;
  material.userData.softGroundFogHandles = handles;
  material.userData.shaderProgramMode = "tsl";
  (material as any).uniforms = handles;

  return material;
}

registerTslBuilder(SOFT_GROUND_FOG_SHADER_FACTORY_ID, createSoftGroundFogMaterialTsl);
