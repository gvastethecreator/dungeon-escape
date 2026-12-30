/**
 * WGP-18: TSL / RenderPipeline path for PovPostFx (WebGPU).
 * WGP-19: CRT history ping-pong for the WebGPU path.
 */
import { roomAirWGSL } from "./RoomAir";
import { powerWGSL } from "./PowerSurface";
import type { PovPostFx } from "./PovPostFx";
import * as THREE from "three";
import { POV_POST_FX_TSL_BUILDER_ID } from "./PovPostFx";
import { registerTslBuilder } from "./TslMaterialModules";
import {
  NodeMaterial,
  NodeUpdateType,
  QuadMesh,
  RendererUtils,
  RenderPipeline,
  RenderTarget,
  Node,
} from "three/webgpu";
import {
  Fn,
  abs,
  sign,
  If,
  wgslFn,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  mod,
  passTexture,
  pass,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  viewportCoordinate,
} from "three/tsl";

import type { DungeonRenderer } from "./DungeonRenderer";
import { DEFAULT_DISPLAY_POST_FX_TUNING, type DisplayPostFxTuning } from "./DisplayPostFxTuning";
import {
  PERIPHERAL_SHADE,
  POV_CRT_RENDER_SCALE,
  POV_VIGNETTE_INNER_RADIUS,
  POV_VIGNETTE_STRENGTH,
} from "./PovPostFxShared";

const scatterRoom = wgslFn(roomAirWGSL);
const shadePower = wgslFn(powerWGSL);

/**
 * Uniform bag for the TSL composite.
 * Node field types are intentionally `any`: @types/three TSL ProxiedTuple /
 * UniformNode inference rejects valid runtime graphs (same approach as
 * TextureTreatment dungeon-surface TSL).
 */
export interface PovPostFxTslUniformState {
  power: any[];
  film: any;
  hurt: any;
  life: any;
  depth?: any;
  uAir: any;
  uClip: any;
  threshold: any;
  gateTint: any;
  flame: any;
  tint: any;
  rays: any;
  ports: any;
  volume: any;
  fog: any;
  fogFlow: any;
  shaft: any;
  mount: any;
  uCrtEnabled: any;
  uCrtHalation: any;
  uCrtPersistence: any;
  uCrtScanlines: any;
  uCrtPhosphor: any;
  uCrtBrightness: any;
  uCurvature: any;
  uBodycamPanini: any;
  uBodycamBarrel: any;
  uChromatic: any;
  uCriticalRed: any;
  uHeatwave: any;
  uWaterWarp: any;
  uToxinGreen: any;
  uIceBlue: any;
  uSpikeEdge: any;
  uGrain: any;
  uVignette: any;
  uTime: any;
  uResolution: any;
  uHistoryReady: any;
}

export function createPovPostFxTslUniforms(p: PovPostFx["power"]): PovPostFxTslUniformState {
  return {
    film: texture(p.hurt.texture),
    hurt: uniform(p.hurt.params),
    life: uniform(p.hurt.life),
    power: [
      texture(p.tile),
      texture(p.ink),
      uniform(p.clock),
      uniform(p.relic),
      uniform(p.eye),
      uniform(p.pyre),
      uniform(p.inverseVP),
      uniform(p.blessings),
      uniform(p.afflictions),
      uniform(p.omens),
      uniform(p.objects),
      uniform(p.impacts),
      uniform(p.paws),
      uniform(p.glassVP),
    ],
    uAir: uniform(new THREE.Vector4(0, 0, 0, 0)),
    uClip: uniform(new THREE.Vector2()),
    threshold: uniform(p.volume.threshold),
    gateTint: uniform(p.volume.gateTint),
    flame: uniform(p.volume.flame),
    tint: uniform(p.volume.tint),
    rays: uniform(p.volume.rays),
    ports: uniform(p.volume.ports),
    volume: texture(p.volume.texture),
    fog: uniform(p.volume.fog),
    fogFlow: uniform(p.volume.fogFlow),
    shaft: uniform(p.volume.source),
    mount: uniform(p.volume.mount),
    uCrtEnabled: uniform(1),
    uCrtHalation: uniform(DEFAULT_DISPLAY_POST_FX_TUNING.halation),
    uCrtPersistence: uniform(DEFAULT_DISPLAY_POST_FX_TUNING.persistence),
    uCrtScanlines: uniform(DEFAULT_DISPLAY_POST_FX_TUNING.scanlines),
    uCrtPhosphor: uniform(DEFAULT_DISPLAY_POST_FX_TUNING.phosphorMask),
    uCrtBrightness: uniform(DEFAULT_DISPLAY_POST_FX_TUNING.brightness),
    uCurvature: uniform(0.032),
    uBodycamPanini: uniform(0),
    uBodycamBarrel: uniform(0),
    uChromatic: uniform(0),
    uCriticalRed: uniform(0),
    uHeatwave: uniform(0),
    uWaterWarp: uniform(0),
    uToxinGreen: uniform(0),
    uIceBlue: uniform(0),
    uSpikeEdge: uniform(0),
    uGrain: uniform(0.007),
    uVignette: uniform(POV_VIGNETTE_STRENGTH),
    uTime: uniform(0),
    uResolution: uniform(new THREE.Vector2(1, 1)),
    uHistoryReady: uniform(0),
  };
}

/** Rec.601 luma — do not use the TSL Rec.709 luminance helper. */
const rec601Luma = /*@__PURE__*/ Fn(([color]: [any]) => {
  return dot(color, vec3(0.299, 0.587, 0.114));
});

const random21 = /*@__PURE__*/ Fn(([seed]: [any]) => {
  return fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453));
});

/**
 * Pincushion warp (edges pull outward): opposite of three/addons barrel distortion.
 * Aspect-corrected so wide screens don't stretch the warp.
 * Do not import barrel helpers from three/addons/tsl/display/CRT.js.
 */
const pincushion = /*@__PURE__*/ Fn(
  ([uvCoord, k, panini, barrel, resolution]: [any, any, any, any, any]) => {
    const c = uvCoord.mul(2).sub(1).toVar();
    const aspect = min(float(16 / 9), resolution.x.div(max(resolution.y, float(1))));
    If(panini.add(barrel).greaterThan(0), () => {
      const x2 = c.x.mul(c.x);
      const qx = c.x.mul(float(1).add(panini.mul(x2.sub(1))));
      const qy = c.y.mul(float(1).add(panini.mul(x2.mul(0.55).sub(1))));
      c.assign(vec2(qx, qy));
      If(barrel.greaterThan(0), () => {
        const a2 = aspect.mul(aspect);
        const rn2 = c.x.mul(c.x).mul(a2).add(c.y.mul(c.y)).div(a2.add(1));
        c.mulAssign(float(1).add(barrel.mul(rn2.sub(1))));
      });
    });
    c.x.mulAssign(aspect);
    const r2 = dot(c, c);
    c.mulAssign(float(1).sub(k.mul(r2)));
    c.x.divAssign(aspect);
    return c.mul(0.5).add(0.5);
  },
);

const heatwaveOffset = /*@__PURE__*/ Fn(([uvCoord, amount, time]: [any, any, any]) => {
  const wave = sin(uvCoord.y.mul(34).add(time.mul(7.2)))
    .mul(0.0044)
    .add(sin(uvCoord.y.mul(17).sub(time.mul(4.3))).mul(0.0026))
    .add(sin(uvCoord.x.mul(9).add(time.mul(2.8))).mul(0.0014));
  const lift = sin(uvCoord.x.mul(26).add(time.mul(5.5)))
    .mul(0.0026)
    .add(cos(uvCoord.x.mul(11).sub(time.mul(3.1))).mul(0.0014));
  return select(amount.lessThan(0.001), vec2(0, 0), vec2(wave, lift).mul(amount));
});

function periphery(v: any, u: PovPostFxTslUniformState) {
  const m = v.mul(2).sub(1).abs();
  // The hearts sit in the scene. Nothing here may bend, double or darken them.
  const away = max(v.sub(u.life.xy).abs().sub(u.life.zw), 0).length();
  return smoothstep(0.45, 1, max(m.x, m.y)).mul(smoothstep(0.015, 0.08, away));
}
function hurtWarp(v: any, u: PovPostFxTslUniformState) {
  const edge = periphery(v, u);
  const heat = heatwaveOffset(
    v,
    max(u.uHeatwave, u.hurt.w.mul(0.5)).mul(u.hurt.y).mul(edge),
    u.uTime,
  );
  const swim = u.hurt.z.mul(u.hurt.y).mul(edge);
  return heat.add(
    vec2(sin(v.y.mul(10).add(u.uTime.mul(2.1))), cos(v.x.mul(7).add(u.uTime.mul(1.9))))
      .mul(0.006)
      .mul(swim),
  );
}
function hurtGrade(c: any, v: any, sample: any, scene: any, u: PovPostFxTslUniformState) {
  const edge = periphery(v, u);
  If(u.hurt.z.greaterThan(0), () => {
    const swim = u.hurt.z.mul(u.hurt.y).mul(edge);
    const ghost = scene.sample(clamp(sample.add(vec2(0.029, 0.009).mul(swim)), 0, 1)).rgb;
    c.assign(mix(c, ghost, swim.mul(0.38)));
    c.mulAssign(
      vec3(-0.35, 0.09, -0.45)
        .mul(max(u.uToxinGreen, u.hurt.z.mul(0.42)))
        .mul(edge.add(0.28))
        .add(1),
    );
  });
  c.mulAssign(
    float(1).sub(
      edge.mul(
        u.uCriticalRed
          .add(u.uIceBlue.mul(0.26))
          .add(u.uSpikeEdge.mul(v.y.mul(2).sub(1).abs()).mul(0.28)),
      ),
    ),
  );
}
function coat(c: any, v: any, u: PovPostFxTslUniformState) {
  If(u.hurt.x.greaterThan(0), () => {
    // The WebGPU screen quad and the CPU damage mask both start at the top.
    const paint = u.film.sample(v);
    c.assign(mix(c, paint.rgb.mul(paint.rgb), paint.a));
  });
}

const waterWarpOffset = /*@__PURE__*/ Fn(([uvCoord, amount, time]: [any, any, any]) => {
  const t = time.mul(0.55);
  const n0 = random21(floor(uvCoord.mul(18).add(t.mul(0.35))));
  const n1 = random21(floor(uvCoord.mul(11).sub(t.mul(0.22))).add(3.7));
  const noise = n0.add(n1).mul(0.5).sub(0.5);
  const waveX = sin(uvCoord.y.mul(9.5).add(t.mul(1.35)))
    .mul(0.00105)
    .add(sin(uvCoord.y.mul(4.2).sub(t.mul(0.82)).add(noise.mul(2.4))).mul(0.00055))
    .add(sin(uvCoord.x.mul(3.1).add(t.mul(0.48))).mul(0.00032));
  const waveY = cos(uvCoord.x.mul(8.4).sub(t.mul(1.12)))
    .mul(0.00085)
    .add(sin(uvCoord.x.mul(3.8).add(t.mul(0.66)).add(noise.mul(1.7))).mul(0.00042))
    .add(cos(uvCoord.y.mul(2.6).add(t.mul(0.38))).mul(0.00028));
  return select(amount.lessThan(0.001), vec2(0, 0), vec2(waveX, waveY).mul(amount));
});

const crtPhosphorMask = /*@__PURE__*/ Fn(([pixel]: [any]) => {
  const triad = mod(floor(pixel.x), 3);
  const mask = select(
    triad.lessThan(0.5),
    vec3(1.08, 0.94, 0.94),
    select(triad.lessThan(1.5), vec3(0.94, 1.08, 0.94), vec3(0.94, 0.94, 1.08)),
  );
  const grille = mix(float(0.97), float(1.02), step(0.5, mod(floor(pixel.y), 2)));
  return mask.mul(grille);
});

function buildCompositeNode(
  inputTexture: any,
  historyTexture: any | null,
  u: PovPostFxTslUniformState,
): any {
  // Composite body uses loose node typing — @types/three TSL overloads collapse
  // valid graphs to `never` (same expand pattern as TextureTreatment TSL helpers).
  return Fn((): any => {
    const vUv: any = uv();
    const k: any = u.uCurvature;
    const crtFrame: any = floor(u.uTime.mul(24));
    const jitterGate: any = step(0.982, random21(vec2(crtFrame, 7)));
    const jitterX: any = random21(vec2(crtFrame, 13))
      .sub(0.5)
      .mul(jitterGate)
      .mul(u.uCrtEnabled)
      .mul(0.2)
      .div(max(u.uResolution.x, float(1)));
    const crtJitter: any = vec2(jitterX as any, float(0));
    const gradeWeight = step(0.01, u.uAir.x);
    const ca: any = u.uChromatic
      .mul(gradeWeight.mul(0.84).oneMinus())
      .add(u.uCrtEnabled.mul(0.00022));
    const heat = hurtWarp(vUv, u);
    const water: any = waterWarpOffset(vUv, u.uWaterWarp, u.uTime);
    // heat + water (biome lens independent of hazard heatwave)
    const warped: any = vUv.add(heat).add(water).add(crtJitter);
    const grid = max(floor(u.uResolution.mul(0.93)), vec2(1));
    const cell = floor(vec2(warped.mul(grid)));
    const sampleUv: any = mix(warped, cell.add(0.5).div(grid), gradeWeight);

    const uvG = pincushion(sampleUv, k, u.uBodycamPanini, u.uBodycamBarrel, u.uResolution).toVar();
    const centered = vUv.mul(2).sub(1).toVar();
    const len = length(centered);
    const radial = select(len.greaterThan(1e-4), centered.div(len), vec2(0, 0));
    const uvR = pincushion(
      sampleUv.add(radial.mul(ca)),
      k,
      u.uBodycamPanini,
      u.uBodycamBarrel,
      u.uResolution,
    );
    const uvB = pincushion(
      sampleUv.sub(radial.mul(ca)),
      k,
      u.uBodycamPanini,
      u.uBodycamBarrel,
      u.uResolution,
    );

    const maskR = step(0, uvR.x).mul(step(uvR.x, 1)).mul(step(0, uvR.y)).mul(step(uvR.y, 1));
    const maskG = step(0, uvG.x).mul(step(uvG.x, 1)).mul(step(0, uvG.y)).mul(step(uvG.y, 1));
    const maskB = step(0, uvB.x).mul(step(uvB.x, 1)).mul(step(0, uvB.y)).mul(step(uvB.y, 1));

    // Match the depth texel at silhouettes, as in the WebGL composite.
    const z = u.depth.sample(uvG).x.toVar();
    const size = vec2(u.depth.size()).toVar();
    const center = floor(uvG.mul(size)).add(0.5);
    const zStep = sign(uvG.mul(size).sub(center)).div(size);
    const jump = (offset: any) => abs(u.depth.sample(uvG.add(offset)).x.sub(z));
    const delta = max(jump(zStep), max(jump(vec2(zStep.x, 0)), jump(vec2(0, zStep.y))));
    const edge = delta.greaterThan(u.uClip.x.mul(0.035)).and(gradeWeight.greaterThan(0)).toVar();
    uvG.assign(select(edge, center.div(size), uvG));
    const r = inputTexture
      .sample(clamp(select(edge, uvG, uvR), 0, 1))
      .r.mul(maskR)
      .toVar();
    const sceneSample = inputTexture.sample(clamp(uvG, 0, 1)).toVar();
    const fallback = sceneSample.rgb;
    const g = fallback.g.mul(maskG).toVar();
    const b = inputTexture
      .sample(clamp(select(edge, uvG, uvB), 0, 1))
      .b.mul(maskB)
      .toVar();
    r.assign(select(maskR.lessThan(0.5), fallback.r, r));
    g.assign(select(maskG.lessThan(0.5), fallback.g, g));
    b.assign(select(maskB.lessThan(0.5), fallback.b, b));

    const baseColor = vec3(r, g, b).toVar();

    const aspect = u.uResolution.x.div(u.uResolution.y);
    const wing = smoothstep(
      0,
      max(float(0.002), aspect.sub(16 / 9)),
      centered.x
        .abs()
        .mul(aspect)
        .sub(16 / 9),
    ).toVar();

    // Same four samples for halation and peripheral diffusion as in GLSL.
    const stepUV = vec2(1.8, 1.5).div(u.uResolution);
    const pixel = vec2(float(1).div(aspect), 1).div(1080);
    const axisX = mix(vec2(stepUV.x, 0), pixel.mul(vec2(6, 3)), wing);
    const axisY = mix(vec2(0, stepUV.y), pixel.mul(vec2(-2, 4)), wing);
    const disc = fallback
      .mul(0.32)
      .add(inputTexture.sample(uvG.add(axisX)).rgb.mul(0.17))
      .add(inputTexture.sample(uvG.sub(axisX)).rgb.mul(0.17))
      .add(inputTexture.sample(uvG.add(axisY)).rgb.mul(0.17))
      .add(inputTexture.sample(uvG.sub(axisY)).rgb.mul(0.17));
    const glow: any = mix(disc, min(disc, fallback.add(0.08)), wing);
    const highlight = smoothstep(0.34, 0.92, rec601Luma(fallback));
    const crtGlow = glow
      .mul(vec3(1.08, 0.91, 0.76))
      .mul(highlight)
      .mul(u.uCrtEnabled)
      .mul(u.uCrtHalation);
    const bright = smoothstep(0.22, 0.82, max(glow.r, max(glow.g, glow.b)));
    const diffuse = mix(mix(baseColor, glow, 0.12), fallback, bright).add(
      glow.mul(bright).mul(u.uCrtEnabled.mul(u.uCrtHalation).add(0.055)),
    );
    baseColor.assign(mix(baseColor.add(crtGlow), diffuse, gradeWeight));

    baseColor.assign(mix(baseColor, glow, wing));

    const gradedColor = baseColor.toVar();
    hurtGrade(gradedColor, vUv, uvG, inputTexture, u);
    gradedColor.assign(shadePower(gradedColor, uvG, inputTexture, u.depth, ...u.power));
    const distanceZ = u.uClip.x.mul(u.uClip.y).div(mix(u.uClip.y, u.uClip.x, z));
    const optical = distanceZ.mul(u.uAir.w);
    const veil = smoothstep(0.12, 1.35, optical);
    const middle = smoothstep(0.13, 0.48, optical).mul(smoothstep(0.54, 1.1, optical).oneMinus());
    const deep = veil.mul(smoothstep(1.34, 2.1, optical).oneMinus());
    const peak = max(gradedColor.r, max(gradedColor.g, gradedColor.b));
    const closeUp = smoothstep(0.86, 2.28, distanceZ)
      .oneMinus()
      .mul(smoothstep(0.2, 0.37, distanceZ));
    const exposure = mix(float(1), distanceZ.mul(distanceZ).mul(0.145).add(0.08), closeUp);
    const limited = gradedColor.mul(
      mix(
        float(1),
        exposure.div(closeUp.mul(peak).mul(exposure).mul(1.8).add(1)),
        smoothstep(0.1, 0.94, sceneSample.a),
      ),
    );
    const value = max(rec601Luma(limited), float(0));
    const dark = smoothstep(0.003, 0.17, value).oneMinus();
    const scatter = dark.mul(smoothstep(0.0007, 0.023, rec601Luma(glow)));
    const roomUV = vec2(uvG.x, uvG.y.oneMinus());
    const reach = length(u.rays.mul(vec4(roomUV.mul(2).sub(1), 1, 0)).xyz);
    const slice = clamp(min(distanceZ, float(16.5).div(reach)).div(0.7), 0, 22.999).toVar();
    const q = vec2(uvG.x, clamp(uvG.y.oneMinus(), 0.014, 0.986).add(floor(slice)).div(24));
    const air: any = mix(
      u.volume.sample(q).rgb,
      u.volume.sample(q.add(vec2(0, 1 / 24))).rgb,
      fract(slice),
    );
    const openAir = float(1).toVar();
    const cover = max(0, u.shaft.w.negate()).mul(
      smoothstep(0.015, 0.06, max(air.r, max(air.g, air.b))),
    );
    If(cover.greaterThan(0), () => {
      for (let k = 1; k <= 5; k++) {
        const hit = u.depth
          .sample(mix(uvG, vec2(u.shaft.x, u.shaft.y.oneMinus()), float(k * 0.16)))
          .level(0).x;
        const depth = u.uClip.x.mul(u.uClip.y).div(mix(u.uClip.y, u.uClip.x, hit));
        openAir.subAssign(cover.mul(0.196).mul(smoothstep(0.025, 0.27, u.shaft.z.sub(depth))));
      }
    });
    const integratedAir: any = scatterRoom(
      roomUV,
      distanceZ,
      openAir,
      u.rays,
      u.ports,
      u.flame,
      u.tint,
      air,
      u.shaft,
      u.mount,
      value,
      peak,
      sceneSample.a,
      u.threshold,
      u.gateTint,
      u.fog,
      u.fogFlow,
      u.power[0],
      u.depth,
      u.uClip,
    );
    const toned = mix(
      limited,
      vec3(value),
      veil.mul(0.34).mul(smoothstep(0.025, 0.21, peak).oneMinus()),
    )
      .mul(mix(vec3(1), u.uAir.rgb, dark.mul(0.32)))
      .mul(dark.mul(mix(float(-0.12), float(-0.05), smoothstep(2.3, 5.5, distanceZ))).add(1))
      .mul(smoothstep(0.56, 1.32, optical).mul(dark).mul(0.24).oneMinus())
      .add(u.uAir.rgb.mul(scatter).mul(middle.mul(0.004).add(deep.mul(0.0016))));
    const dither = fract(dot(cell, vec2(0.75487766, 0.56984029)));
    const fogged = toned.add(integratedAir.rgb.sub(toned.mul(integratedAir.a)));
    const bands = floor(max(fogged, vec3(0)).sqrt().mul(68).add(dither)).div(68);
    gradedColor.assign(mix(gradedColor, mix(fogged, bands.mul(bands), 0.44), gradeWeight));
    if (historyTexture) {
      const historyUv = mix(uvG, vUv, step(0.0005, u.uBodycamPanini.add(u.uBodycamBarrel)));
      const historyColor = historyTexture.sample(clamp(historyUv, 0, 1)).rgb;
      const decayedHistory = historyColor.mul(vec3(0.93, 0.95, 0.92));
      const historyDelta = max(rec601Luma(decayedHistory).sub(rec601Luma(gradedColor)), 0);
      const persistence = smoothstep(0.012, 0.24, historyDelta)
        .mul(u.uHistoryReady)
        .mul(u.uCrtEnabled)
        .mul(u.uCrtPersistence);
      // Loose cast: vec3 max/mix overloads collapse under @types/three TSL.
      gradedColor.assign(
        (mix as any)(gradedColor, (max as any)(gradedColor, decayedHistory), persistence),
      );
    }

    const grainFrame = floor(u.uTime.mul(18));
    const grainCoord = floor(viewportCoordinate.xy);
    const grainA = fract(
      sin(dot(grainCoord.add(grainFrame), vec2(12.9898, 78.233))).mul(43758.5453),
    );
    const grainB = fract(
      sin(dot(grainCoord.mul(1.37).add(grainFrame.mul(0.71)), vec2(39.346, 11.135))).mul(23421.631),
    );
    const grain = grainA.mul(0.62).add(grainB.mul(0.38)).sub(0.5);
    const grainResponse = mix(
      float(0.52),
      float(1),
      smoothstep(0.03, 0.42, rec601Luma(gradedColor)),
    );
    gradedColor.addAssign(
      grain
        .mul(u.uGrain)
        .mul(grainResponse)
        .mul(mix(float(1), float(0.24), gradeWeight)),
    );

    const scanPhase = cos(viewportCoordinate.y.mul(1.5707963)).mul(0.5).add(0.5);
    const scanBeam = mix(float(0.88), float(1.035), scanPhase).mul(
      mix(float(0.97), float(1.025), smoothstep(0.08, 0.78, rec601Luma(gradedColor))),
    );
    gradedColor.mulAssign(mix(float(1), scanBeam, u.uCrtEnabled.mul(u.uCrtScanlines)));
    gradedColor.mulAssign(
      mix(vec3(1, 1, 1), crtPhosphorMask(viewportCoordinate.xy), u.uCrtEnabled.mul(u.uCrtPhosphor)),
    );
    gradedColor.mulAssign(mix(float(1), u.uCrtBrightness, u.uCrtEnabled));

    const vignetteUv = vUv.mul(2).sub(1).toVar();
    vignetteUv.x.mulAssign(0.82);
    const vignette = smoothstep(float(POV_VIGNETTE_INNER_RADIUS), float(1.18), length(vignetteUv));
    gradedColor.mulAssign(float(1).sub(vignette.mul(u.uVignette)));

    gradedColor.mulAssign(wing.mul(grain.mul(0.012).add(PERIPHERAL_SHADE)).oneMinus());

    coat(gradedColor, vUv, u);
    return vec4(max(gradedColor, vec3(0)), 1);
  })();
}

const rendererState = { current: undefined as unknown };
const historyQuad = /*@__PURE__*/ new QuadMesh(new NodeMaterial());
const HistoryNode = Node as unknown as { new (type: string): any };

class PovCrtHistoryNode extends HistoryNode {
  readonly textureNode: any;
  private readonly uniforms: PovPostFxTslUniformState;
  private compTarget: RenderTarget;
  private oldTarget: RenderTarget;
  private readonly outputTextureNode: any;
  private readonly oldTextureNode: any;
  private materialComposed: NodeMaterial | null = null;
  private historyReady = false;
  private clearPending = true;

  constructor(textureNode: any, uniforms: PovPostFxTslUniformState) {
    super("vec4");
    this.textureNode = textureNode;
    this.uniforms = uniforms;
    this.compTarget = this.createHistoryTarget("PovPostFxTsl.history.comp");
    this.oldTarget = this.createHistoryTarget("PovPostFxTsl.history.old");
    this.outputTextureNode = (passTexture as any)(this, this.compTarget.texture);
    this.oldTextureNode = texture(this.oldTarget.texture);
    this.updateBeforeType = NodeUpdateType.FRAME;
  }

  getTextureNode(): any {
    return this.outputTextureNode;
  }

  getHistoryTargets(): readonly [RenderTarget, RenderTarget] {
    return [this.compTarget, this.oldTarget] as const;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.compTarget.setSize(w, h);
    this.oldTarget.setSize(w, h);
    this.reset();
  }

  reset(): void {
    this.historyReady = false;
    this.clearPending = true;
    this.uniforms.uHistoryReady.value = 0;
  }

  updateBefore(frame: any): void {
    const renderer = frame.renderer;
    rendererState.current = (RendererUtils.resetRendererState as any)(
      renderer,
      rendererState.current,
    );

    try {
      this.syncTextureNodes();
      if (this.clearPending) {
        this.clearTarget(renderer, this.compTarget);
        this.clearTarget(renderer, this.oldTarget);
        this.clearPending = false;
      }

      this.uniforms.uHistoryReady.value = this.historyReady ? 1 : 0;
      historyQuad.material = this.materialComposed!;
      historyQuad.name = "PovPostFxTsl CRT history";

      renderer.setRenderTarget(this.compTarget);
      renderer.clear();
      historyQuad.render(renderer);

      const renderedTarget = this.compTarget;
      this.compTarget = this.oldTarget;
      this.oldTarget = renderedTarget;
      this.historyReady = this.uniforms.uCrtEnabled.value > 0;
    } finally {
      (RendererUtils.restoreRendererState as any)(renderer, rendererState.current);
    }
  }

  setup(builder: any): any {
    this.oldTextureNode.uvNode = this.textureNode.uvNode || uv();
    const material = this.materialComposed || (this.materialComposed = new NodeMaterial());
    material.name = "PovPostFxTsl CRT history";
    material.fragmentNode = buildCompositeNode(
      this.textureNode,
      this.oldTextureNode,
      this.uniforms,
    );

    const properties = builder.getNodeProperties(this);
    properties.textureNode = this.textureNode;

    return this.outputTextureNode;
  }

  dispose(): void {
    this.compTarget.dispose();
    this.oldTarget.dispose();
    this.materialComposed?.dispose();
    this.materialComposed = null;
  }

  private createHistoryTarget(name: string): RenderTarget {
    const target = new RenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    target.texture.name = name;
    target.texture.generateMipmaps = false;
    target.texture.colorSpace = THREE.NoColorSpace;
    return target;
  }

  private syncTextureNodes(): void {
    this.outputTextureNode.value = this.compTarget.texture;
    this.oldTextureNode.value = this.oldTarget.texture;
  }

  private clearTarget(renderer: any, target: RenderTarget): void {
    renderer.setRenderTarget(target);
    renderer.clear(true, true, true);
  }
}

/**
 * Owns the WebGPU RenderPipeline + scene pass for PovPostFx.
 */
export class PovPostFxTslPipeline {
  private readonly uniforms: PovPostFxTslUniformState;
  private pipeline: RenderPipeline | null = null;
  private scenePass: ReturnType<typeof pass> | null = null;
  private historyNode: PovCrtHistoryNode | null = null;
  private crtEnabled = true;
  private historyWidth = 1;
  private historyHeight = 1;

  constructor(uniforms: PovPostFxTslUniformState) {
    this.uniforms = uniforms;
  }

  ensure(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.scenePass) {
      this.scenePass.scene = scene;
      this.scenePass.camera = camera;
      return;
    }
    this.scenePass = pass(scene, camera);
    this.uniforms.depth = this.scenePass.getTextureNode("depth");
    this.pipeline = new RenderPipeline(renderer as never);
    // Composite in linear space, then let RenderPipeline apply the canvas transform once.
    this.pipeline.outputColorTransform = true;
    const beauty = this.scenePass.getTextureNode("output");
    this.historyNode = new PovCrtHistoryNode(beauty, this.uniforms);
    this.historyNode.setSize(this.historyWidth, this.historyHeight);
    this.updateOutputNode();
  }

  async compileAsync(
    renderer: DungeonRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ): Promise<void> {
    this.ensure(renderer, scene, camera);
    await this.scenePass!.compileAsync(renderer as never);
  }

  setCrtEnabled(value: boolean): void {
    if (this.crtEnabled === value) return;
    this.crtEnabled = value;
    this.resetHistory();
    this.updateOutputNode();
  }

  resetHistory(): void {
    this.historyNode?.reset();
    this.uniforms.uHistoryReady.value = 0;
  }

  private updateOutputNode(): void {
    if (!this.pipeline || !this.scenePass) return;
    const beauty = this.scenePass.getTextureNode("output");
    this.pipeline.outputNode = this.crtEnabled
      ? this.historyNode!.getTextureNode()
      : buildCompositeNode(beauty, null, this.uniforms);
    this.pipeline.needsUpdate = true;
  }

  setSize(width: number, height: number): void {
    this.historyWidth = Math.max(1, Math.round(width * POV_CRT_RENDER_SCALE));
    this.historyHeight = Math.max(1, Math.round(height * POV_CRT_RENDER_SCALE));
    (this.uniforms.uResolution.value as THREE.Vector2).set(this.historyWidth, this.historyHeight);
    this.historyNode?.setSize(this.historyWidth, this.historyHeight);
  }

  applyDisplayTuning(tuning: DisplayPostFxTuning): void {
    this.uniforms.uCrtHalation.value = tuning.halation;
    this.uniforms.uCrtPersistence.value = tuning.persistence;
    this.uniforms.uCrtScanlines.value = tuning.scanlines;
    this.uniforms.uCrtPhosphor.value = tuning.phosphorMask;
    this.uniforms.uCrtBrightness.value = tuning.brightness;
  }

  render(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.ensure(renderer, scene, camera);
    this.pipeline!.render();
  }

  dispose(): void {
    this.pipeline?.dispose();
    this.scenePass?.dispose();
    this.historyNode?.dispose();
    this.pipeline = null;
    this.scenePass = null;
    this.historyNode = null;
  }
}

export interface PovPostFxTslStage {
  readonly uniforms: PovPostFxTslUniformState;
  readonly pipeline: PovPostFxTslPipeline;
}

export function createPovPostFxTslStage(p: PovPostFx["power"]): PovPostFxTslStage {
  const uniforms = createPovPostFxTslUniforms(p);
  return { uniforms, pipeline: new PovPostFxTslPipeline(uniforms) };
}

registerTslBuilder(POV_POST_FX_TSL_BUILDER_ID, createPovPostFxTslStage);
