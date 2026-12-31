import { warmGeometry, warmWebGlMaterials } from "./WarmInstancePass";
import { currentLoadProgress, recordLoad } from "../ui/LoadRecovery";
import { mapLanguage } from "./BiomeIdentity";
import { LightVolume } from "./LightVolume";
import { surfaceResponse } from "./SurfaceResponse";
import { HurtFilm } from "./HurtFilm";
import { mapInk } from "./MapInk";
import { powerGrain } from "./PowerGrain";
import { roomAirGLSL } from "./RoomAir";
import { powerGLSL } from "./PowerSurface";
import * as THREE from "three";

import type { DungeonRenderer } from "./DungeonRenderer";
import {
  DEFAULT_DISPLAY_POST_FX_TUNING,
  normalizeDisplayPostFxTuning,
  type DisplayPostFxTuning,
} from "./DisplayPostFxTuning";
import {
  PERIPHERAL_SHADE,
  POV_CRT_RENDER_SCALE,
  POV_VIGNETTE_INNER_RADIUS,
  POV_VIGNETTE_STRENGTH,
} from "./PovPostFxShared";
import type { PovPostFxTslPipeline, PovPostFxTslUniformState } from "./PovPostFxTsl";
import { requireTslBuilder } from "./TslMaterialModules";

export {
  POV_CRT_HALATION_STRENGTH,
  POV_CRT_HISTORY_WEIGHT,
  POV_CRT_RENDER_SCALE,
  POV_VIGNETTE_INNER_RADIUS,
  POV_VIGNETTE_STRENGTH,
} from "./PovPostFxShared";

/** GLSL ShaderMaterial path (WebGL) or TSL RenderPipeline path (WebGPU / WGP-18). */
export type PovPostFxProgramMode = "glsl" | "tsl";

/** TSL builder slot for the WebGPU RenderPipeline stage. */
export const POV_POST_FX_TSL_BUILDER_ID = "pov-post-fx";

export interface PovPostFxOptions {
  readonly programMode?: PovPostFxProgramMode;
}

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function createPostTarget(depthBuffer: boolean): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer,
    stencilBuffer: false,
  });
  target.texture.generateMipmaps = false;
  target.texture.colorSpace = THREE.NoColorSpace;
  return target;
}

/**
 * Full-screen post pass: mild outward (pincushion) lens warp + radial chromatic aberration.
 * Renders the main scene into a target, then composites to the canvas.
 *
 * Dual path (expand-contract):
 * - `glsl` (default): WebGL ShaderMaterial + ping-pong CRT history
 * - `tsl`: WebGPU RenderPipeline + three/tsl composite + ping-pong CRT history
 */
export class PovPostFx {
  readonly programMode: PovPostFxProgramMode;

  private readonly sceneTarget: THREE.WebGLRenderTarget | null;
  private readonly historyTargets:
    | readonly [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
    | null;
  private readonly fsScene: THREE.Scene | null;
  private readonly copyScene: THREE.Scene | null;
  private readonly fsCamera: THREE.OrthographicCamera | null;
  private readonly material: THREE.ShaderMaterial | null;
  private entryPass?: THREE.RawShaderMaterial;
  private pickupPass?: THREE.RawShaderMaterial;
  private primePickup = false;
  private fullLink: "unavailable" | "prime" | "ready" = "ready";
  private fullFadeStart?: number;
  fullCompositeReady?: Promise<void>;
  private wavePass?: THREE.RawShaderMaterial;
  private readonly copyMaterial: THREE.ShaderMaterial | null;
  private readonly geometry: THREE.PlaneGeometry | null;
  private readonly mesh: THREE.Mesh | null;
  private readonly copyMesh: THREE.Mesh | null;

  private readonly tslUniforms: PovPostFxTslUniformState | null;
  private readonly tslPipeline: PovPostFxTslPipeline | null;

  private readonly grain = powerGrain();
  readonly grainReady = this.grain.ready;
  readonly power = {
    volume: new LightVolume(),
    hurt: new HurtFilm(),
    clock: new THREE.Vector4(-1, -1, 0, 1),
    relic: new THREE.Vector4(0, 0, 0, 0),
    eye: new THREE.Vector4(),
    blessings: new THREE.Matrix4(),
    afflictions: new THREE.Matrix4(),
    omens: new THREE.Matrix4(),
    objects: new THREE.Matrix4(),
    impacts: new THREE.Matrix4(),
    paws: new THREE.Matrix4(),
    glassVP: new THREE.Matrix4(),
    pyre: new THREE.Vector3(),
    inverseVP: new THREE.Matrix4(),
    tile: this.grain.texture,
    ink: mapInk(),
  };

  private readonly air = new THREE.Vector4(0, 0, 0, 0);
  private readonly clip = new THREE.Vector2(0.08, 120);

  setMood(mood: string): void {
    // Shadow hue, with the current exploration fog density in w.
    const response = surfaceResponse[mood as keyof typeof surfaceResponse];
    if (Object.hasOwn(surfaceResponse, mood)) this.air.set(...response.air, 1);
    else this.air.set(0, 0, 0, 0);
  }

  private width = 1;
  private height = 1;
  private enabled = true;
  private crtEnabled = true;
  private historyReadIndex = 0;
  private historyReady = false;
  private animateGrain = true;
  private displayTuning: DisplayPostFxTuning = { ...DEFAULT_DISPLAY_POST_FX_TUNING };

  constructor(options: PovPostFxOptions = {}) {
    this.programMode = options.programMode ?? "glsl";

    if (this.programMode === "tsl") {
      this.sceneTarget = null;
      this.historyTargets = null;
      this.fsScene = null;
      this.copyScene = null;
      this.fsCamera = null;
      this.material = null;
      this.copyMaterial = null;
      this.geometry = null;
      this.mesh = null;
      this.copyMesh = null;
      const build = requireTslBuilder<typeof import("./PovPostFxTsl").createPovPostFxTslStage>(
        POV_POST_FX_TSL_BUILDER_ID,
      );
      const stage = build(this.power);
      this.tslUniforms = stage.uniforms;
      this.tslUniforms.uAir.value = this.air;
      this.tslUniforms.uClip.value = this.clip;
      this.tslPipeline = stage.pipeline;
      return;
    }

    this.tslUniforms = null;
    this.tslPipeline = null;
    this.sceneTarget = createPostTarget(true);
    this.sceneTarget.depthTexture = new THREE.DepthTexture(1, 1);
    this.historyTargets = [createPostTarget(false), createPostTarget(false)] as const;
    this.fsScene = new THREE.Scene();
    this.copyScene = new THREE.Scene();
    this.fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // This pass is expensive to compile. A raw program keeps a single cache
    // key for both outputs. Only the canvas needs the game's ACES + sRGB
    // conversion. Three supplies toneMappingExposure on material refresh.
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      blendSrc: THREE.ConstantAlphaFactor,
      blendDst: THREE.OneMinusConstantAlphaFactor,
      uniforms: {
        uScreen: { value: false },
        uAir: { value: this.air },
        uFog: { value: this.power.volume.fog },
        uFogFlow: { value: this.power.volume.fogFlow },
        uVolume: { value: this.power.volume.texture },
        uFlame: { value: this.power.volume.flame },
        uThreshold: { value: this.power.volume.threshold },
        uGateTint: { value: this.power.volume.gateTint },
        uTint: { value: this.power.volume.tint },
        uRays: { value: this.power.volume.rays },
        uPorts: { value: this.power.volume.ports },
        uShaft: { value: this.power.volume.source },
        uMount: { value: this.power.volume.mount },
        uClip: { value: this.clip },
        tDiffuse: { value: this.sceneTarget.texture },
        ublessings: { value: this.power.blessings },
        uafflictions: { value: this.power.afflictions },
        uomens: { value: this.power.omens },
        uobjects: { value: this.power.objects },
        uimpacts: { value: this.power.impacts },
        upaws: { value: this.power.paws },
        uGlassVP: { value: this.power.glassVP },
        uClock: { value: this.power.clock },
        uRelic: { value: this.power.relic },
        uEye: { value: this.power.eye },
        uPyre: { value: this.power.pyre },
        uInverseVP: { value: this.power.inverseVP },
        uTile: { value: this.power.tile },
        uInk: { value: this.power.ink },
        uDepth: { value: this.sceneTarget.depthTexture },
        tHistory: { value: this.historyTargets[0].texture },
        uHistoryReady: { value: 0 },
        uCrtEnabled: { value: 1 },
        uCrtHalation: { value: DEFAULT_DISPLAY_POST_FX_TUNING.halation },
        uCrtPersistence: { value: DEFAULT_DISPLAY_POST_FX_TUNING.persistence },
        uCrtScanlines: { value: DEFAULT_DISPLAY_POST_FX_TUNING.scanlines },
        uCrtPhosphor: { value: DEFAULT_DISPLAY_POST_FX_TUNING.phosphorMask },
        uCrtBrightness: { value: DEFAULT_DISPLAY_POST_FX_TUNING.brightness },
        uCurvature: { value: 0.032 },
        uBodycamPanini: { value: 0 },
        uBodycamBarrel: { value: 0 },
        uChromatic: { value: 0 },
        uFilm: { value: this.power.hurt.texture },
        uHurt: { value: this.power.hurt.params },
        uLife: { value: this.power.hurt.life },
        uCriticalRed: { value: 0 },
        uHeatwave: { value: 0 },
        uWaterWarp: { value: 0 },
        uToxinGreen: { value: 0 },
        uIceBlue: { value: 0 },
        uSpikeEdge: { value: 0 },
        uGrain: { value: 0.007 },
        uVignette: { value: POV_VIGNETTE_STRENGTH },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: /* glsl */ `
        in vec3 position;
        in vec2 uv;
        #define varying out
        ${FULLSCREEN_VERTEX_SHADER}
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        precision highp sampler2D;
        precision highp int;
        #define texture2D texture
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        out vec4 pixel;
        uniform bool uScreen;
        ${powerGLSL}
        uniform sampler2D tDiffuse;
        uniform sampler2D tHistory;
        uniform float uHistoryReady;
        uniform float uCrtEnabled;
        uniform float uCrtHalation;
        uniform float uCrtPersistence;
        uniform float uCrtScanlines;
        uniform float uCrtPhosphor;
        uniform float uCrtBrightness;
        uniform float uCurvature;
        uniform float uBodycamPanini;
        uniform float uBodycamBarrel;
        uniform float uChromatic;
        uniform vec4 uHurt, uLife; uniform sampler2D uFilm;
        uniform float uCriticalRed;
        uniform float uHeatwave;
        uniform float uWaterWarp;
        uniform vec4 uAir, uFog;
        uniform vec2 uFogFlow;
        uniform sampler2D uVolume; uniform vec4 uShaft, uMount;
        uniform vec4 uFlame, uThreshold;uniform vec3 uTint, uGateTint;
        uniform mat4 uRays,uPorts;
        ${roomAirGLSL}
        uniform vec2 uClip;
        uniform float uToxinGreen;
        uniform float uIceBlue;
        uniform float uSpikeEdge;
        uniform float uGrain;
        uniform float uVignette;
        uniform float uTime;
        uniform vec2 uResolution;
        in vec2 vUv;

        float luma(vec3 color) {
          return dot(color, vec3(0.299, 0.587, 0.114));
        }

        float random(vec2 seed) {
          return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
        }

        vec3 crtPhosphorMask(vec2 pixel) {
          float triad = mod(floor(pixel.x), 3.0);
          vec3 mask = triad < 0.5
            ? vec3(1.08, 0.94, 0.94)
            : triad < 1.5
              ? vec3(0.94, 1.08, 0.94)
              : vec3(0.94, 0.94, 1.08);
          float grille = mix(0.97, 1.02, step(0.5, mod(floor(pixel.y), 2.0)));
          return mask * grille;
        }

        // Spread the existing four samples beyond 16:9. Scale offsets
        // in screen space and limit light leaking from hot neighbours.
        vec3 crtHalation(vec2 uv, vec3 center, float aspect, float wing) {
          vec2 stepUV = vec2(1.8, 1.5) / uResolution;
          vec2 pixel = vec2(1./aspect, 1.) / 1080.;
          vec2 a = mix(vec2(stepUV.x, 0.), pixel * vec2(6., 3.), wing);
          vec2 b = mix(vec2(0., stepUV.y), pixel * vec2(-2., 4.), wing);
          vec3 glow = center * 0.32;
          glow += texture2D(tDiffuse, uv + a).rgb * 0.17;
          glow += texture2D(tDiffuse, uv - a).rgb * 0.17;
          glow += texture2D(tDiffuse, uv + b).rgb * 0.17;
          glow += texture2D(tDiffuse, uv - b).rgb * 0.17;
          return mix(glow, min(glow, center + .08), wing);
        }

        // Pincushion warp (edges pull outward): opposite of inward barrel.
        // Optional bodycam wide-lens remap (Panini + subtle normalized barrel)
        // stays strictly inside [0, 1]^2 for a clean full-bleed frame.
        vec2 pincushion(vec2 uv, float k) {
          vec2 c = uv * 2.0 - 1.0;
          // Mild aspect correction so wide screens don't stretch the warp.
          float aspect = min(16.0 / 9.0, uResolution.x / max(uResolution.y, 1.0));
          if (uBodycamPanini + uBodycamBarrel > 0.0) {
            float x2 = c.x * c.x;
            c = vec2(
              c.x * (1.0 + uBodycamPanini * (x2 - 1.0)),
              c.y * (1.0 + uBodycamPanini * (0.55 * x2 - 1.0))
            );
            if (uBodycamBarrel > 0.0) {
              float a2 = aspect * aspect;
              float rn2 = (c.x * c.x * a2 + c.y * c.y) / (a2 + 1.0);
              c *= 1.0 + uBodycamBarrel * (rn2 - 1.0);
            }
          }
          c.x *= aspect;
          float r2 = dot(c, c);
          c *= 1.0 - k * r2;
          c.x /= aspect;
          return c * 0.5 + 0.5;
        }

        // Vertical heat shimmer: UV bend only (no extra texture samples).
        vec2 heatwaveOffset(vec2 uv, float amount) {
          if (amount < 0.001) return vec2(0.0);
          float wave =
            sin(uv.y * 34.0 + uTime * 7.2) * 0.0044 +
            sin(uv.y * 17.0 - uTime * 4.3) * 0.0026 +
            sin(uv.x * 9.0 + uTime * 2.8) * 0.0014;
          float lift =
            sin(uv.x * 26.0 + uTime * 5.5) * 0.0026 +
            cos(uv.x * 11.0 - uTime * 3.1) * 0.0014;
          return vec2(wave, lift) * amount;
        }

        // Quiet underwater pressure: slow multi-frequency noise UV warp.
        // Amplitude stays well below heatwave so it never reads as drunk-camera.
        vec2 waterWarpOffset(vec2 uv, float amount) {
          if (amount < 0.001) return vec2(0.0);
          float t = uTime * 0.55;
          float n0 = random(floor(uv * 18.0 + t * 0.35));
          float n1 = random(floor(uv * 11.0 - t * 0.22) + 3.7);
          float noise = (n0 + n1) * 0.5 - 0.5;
          float waveX =
            sin(uv.y * 9.5 + t * 1.35) * 0.00105 +
            sin(uv.y * 4.2 - t * 0.82 + noise * 2.4) * 0.00055 +
            sin(uv.x * 3.1 + t * 0.48) * 0.00032;
          float waveY =
            cos(uv.x * 8.4 - t * 1.12) * 0.00085 +
            sin(uv.x * 3.8 + t * 0.66 + noise * 1.7) * 0.00042 +
            cos(uv.y * 2.6 + t * 0.38) * 0.00028;
          return vec2(waveX, waveY) * amount;
        }

        void main() {
          float k = uCurvature;
          float crtFrame = floor(uTime * 24.0);
          float jitterGate = step(0.982, random(vec2(crtFrame, 7.0)));
          vec2 crtJitter = vec2(
            (random(vec2(crtFrame, 13.0)) - 0.5) * jitterGate * uCrtEnabled * 0.2 / max(uResolution.x, 1.0),
            0.0
          );
          float gradeWeight = step(0.01,uAir.x);
          float ca = uChromatic * (1.0-0.84*gradeWeight) + uCrtEnabled * 0.00022;
          vec2 margin=abs(vUv*2.0-1.0);
          float edge=smoothstep(0.45,1.0,max(margin.x,margin.y));
          // The hearts sit in the scene. Nothing here may bend, double or darken them.
          edge*=smoothstep(.015,.08,length(max(abs(vec2(vUv.x,1.-vUv.y)-uLife.xy)-uLife.zw,0.)));
          vec2 heat = heatwaveOffset(vUv, max(uHeatwave,uHurt.w*.5)*uHurt.y*edge);
          float swim=uHurt.z*uHurt.y*edge;
          heat+=vec2(sin(vUv.y*10.+uTime*2.1),cos(vUv.x*7.+uTime*1.9))*.006*swim;
          vec2 water = waterWarpOffset(vUv, uWaterWarp);
          vec2 sampleUv = vUv + heat + water + crtJitter;

          vec2 grid = max(floor(uResolution * 0.93),vec2(1.0));
          vec2 cell = floor(sampleUv*grid);
          sampleUv = mix(sampleUv,(cell+0.5)/grid,gradeWeight);
          vec2 uvG = pincushion(sampleUv, k);
          // Radial chromatic: R/B pull slightly along the same warp direction.
          vec2 centered = vUv * 2.0 - 1.0;
          float len = length(centered);
          vec2 radial = len > 1e-4 ? centered / len : vec2(0.0);
          vec2 uvR = pincushion(sampleUv + radial * ca, k);
          vec2 uvB = pincushion(sampleUv - radial * ca, k);

          // Soft edge clamp — avoids hard wrap seams at the frame border.
          float maskR = step(0.0, uvR.x) * step(uvR.x, 1.0) * step(0.0, uvR.y) * step(uvR.y, 1.0);
          float maskG = step(0.0, uvG.x) * step(uvG.x, 1.0) * step(0.0, uvG.y) * step(uvG.y, 1.0);
          float maskB = step(0.0, uvB.x) * step(uvB.x, 1.0) * step(0.0, uvB.y) * step(uvB.y, 1.0);

          // Bilinear colour must not borrow a bright foreground wall and
          // expose it at the depth of the room behind it. At a depth step,
          // use the same texel as the depth buffer for all three channels.
          float z = texture2D(uDepth,uvG).x;
          vec2 size = vec2(textureSize(uDepth, 0));
          vec2 center = floor(uvG * size) + 0.5;
          vec2 stepUV = sign(uvG * size - center) / size;
          vec3 adjacent = vec3(texture2D(uDepth, uvG + vec2(stepUV.x, 0.)).x,
                               texture2D(uDepth, uvG + vec2(0., stepUV.y)).x,
                               texture2D(uDepth, uvG + stepUV).x);
          vec3 jump = abs(adjacent - z);
          if (gradeWeight > 0. && max(jump.x,max(jump.y,jump.z)) > uClip.x * 0.035) {
            uvG = center / size;
            uvR = uvB = uvG;
          }
          float r = texture2D(tDiffuse, clamp(uvR, 0.0, 1.0)).r * maskR;
          vec4 sceneSample = texture2D(tDiffuse, clamp(uvG, 0.0, 1.0));
          vec3 fallback = sceneSample.rgb;
          float g = fallback.g * maskG;
          float b = texture2D(tDiffuse, clamp(uvB, 0.0, 1.0)).b * maskB;
          // When a channel samples outside, fall back to green sample (shared luminance).
          if (maskR < 0.5) r = fallback.r;
          if (maskG < 0.5) g = fallback.g;
          if (maskB < 0.5) b = fallback.b;

          vec3 baseColor = vec3(r, g, b);
          float aspect = uResolution.x / uResolution.y;
          float wing = smoothstep(0., max(.002, aspect - 16./9.), margin.x * aspect - 16./9.);
          vec3 surround = crtHalation(uvG, fallback, aspect, wing);
          vec3 crtGlow = surround * uCrtEnabled * uCrtHalation;
          if(gradeWeight>0.0) {
            // Share the four CRT taps between edge diffusion and hot highlights.
            float bright = smoothstep(0.22,0.82,max(surround.r,max(surround.g,surround.b)));
            crtGlow *= bright;
            baseColor = mix(mix(baseColor,surround,0.12),fallback,bright) + surround*bright*0.055;
          }
          else {
            crtGlow *= vec3(1.08, .91, .76) * smoothstep(.34, .92, luma(fallback));
          }
          baseColor += crtGlow;
          baseColor = mix(baseColor, surround, wing);
          vec3 gradedColor=baseColor;
          if(uHurt.z>0.0){
            vec3 ghost=texture2D(tDiffuse,clamp(uvG+vec2(.029,.009)*swim,0.,1.)).rgb;
            gradedColor=mix(gradedColor,ghost,.38*swim);
            gradedColor*=1.+vec3(-.35,.09,-.45)*max(uToxinGreen,uHurt.z*.42)*(.28+edge);
          }
          gradedColor*=1.-edge*(uCriticalRed+uIceBlue*.26+uSpikeEdge*margin.y*.28);
          gradedColor = powers(gradedColor,uvG,tDiffuse,uDepth,uTile,uInk,uClock,uRelic,uEye,uPyre,uInverseVP,ublessings,uafflictions,uomens,uobjects,uimpacts,upaws,uGlassVP);
          if(gradeWeight>0.0) {
            float distanceZ = uClip.x*uClip.y/mix(uClip.y,uClip.x,z);
            float optical = distanceZ*uAir.w;
            float veil = smoothstep(0.12,1.35,optical);
            // Transparent flame and eyes inherit the depth of the room behind them.
            // Keep the colour of luminous pixels and roll off nearby walls in RGB together.
            float peak = max(gradedColor.r,max(gradedColor.g,gradedColor.b));
            float closeUp = (1.0-smoothstep(0.86,2.28,distanceZ))*smoothstep(0.2,0.37,distanceZ);
            // Correct inverse-square falloff before compressing the highlights.
            float exposure = mix(1.0,0.08+0.145*distanceZ*distanceZ,closeUp);
            gradedColor *= mix(1.0,exposure/(1.0+closeUp*peak*exposure*1.8),smoothstep(0.1,0.94,sceneSample.a));
            float value = max(luma(gradedColor),0.0);
            float dark = 1.0-smoothstep(0.003,0.17,value);
            gradedColor = mix(gradedColor,vec3(value),0.34*veil*(1.0-smoothstep(0.025,0.21,peak)));
            gradedColor *= mix(vec3(1.0),uAir.rgb,0.32*dark) * (1.0+dark*mix(-0.12,-0.05,smoothstep(2.3,5.5,distanceZ)));
            // A lit middle distance and a cooler, thinner return beyond it.
            // Fade both back to the original fog black and leave emitters alone.
            float middle = smoothstep(0.13,0.48,optical)*(1.0-smoothstep(0.54,1.1,optical));
            float deep = veil*(1.0-smoothstep(1.34,2.1,optical));
            float scatter = dark*smoothstep(0.0007,0.023,luma(surround));
            gradedColor *= 1.0 - 0.24 * smoothstep(0.56,1.32,optical) * dark;
            gradedColor += uAir.rgb*scatter*(middle*0.004+deep*0.0016);
            // Bilinear XY and linear camera depth. Sample to the receiver,
            // never to the background behind the hands or an enemy.
            // A culled surface beyond the horizon must not change the length
            // of the illuminated column, even near the edges of a wide view.
            float reach=length((uRays*vec4(uvG*2.-1.,1.,0.)).xyz);
            float slice=clamp(min(distanceZ,16.5/reach)/.7,0.,22.999);
            vec2 q=vec2(uvG.x,(clamp(uvG.y,.014,.986)+floor(slice))/24.);
            vec3 air=mix(texture2D(uVolume,q).rgb,texture2D(uVolume,q+vec2(0.,1./24.)).rgb,fract(slice));
            float openAir=1.;
            // Fade the occlusion taps in. A binary cutoff stamps the edge
            // of the air volume onto any overlapping skylight.
            float cover=max(0.,-uShaft.w)*smoothstep(.015,.06,max(air.r,max(air.g,air.b)));
            if(cover>0.) for(int k=1;k<=5;k++){
              float t=float(k)*.16;
              float hit=textureLod(uDepth,mix(uvG,uShaft.xy,t),0.).x;
              float depth=uClip.x*uClip.y/mix(uClip.y,uClip.x,hit);
              openAir-=.196*cover*smoothstep(.025,.27,uShaft.z-depth);
            }
            vec4 room=apertures(uvG,distanceZ,openAir,uRays,uPorts,uFlame,uTint,air,uShaft,uMount,value,peak,sceneSample.a,uThreshold,uGateTint,uFog,uFogFlow,uTile,uDepth,uClip);
            gradedColor+=room.rgb-gradedColor*room.a;
            vec3 encoded = sqrt(max(gradedColor,vec3(0.0)));
            float dither = fract(dot(cell,vec2(0.75487766,0.56984029)));
            vec3 bands = floor(encoded*68.0+dither)/68.0;
            gradedColor = mix(gradedColor,bands*bands,0.44);
          }
          vec2 historyUv = mix(uvG, vUv, step(0.0005, uBodycamPanini + uBodycamBarrel));
          vec3 historyColor = texture2D(tHistory, clamp(historyUv, 0.0, 1.0)).rgb;
          vec3 decayedHistory = historyColor * vec3(0.93, 0.95, 0.92);
          float historyDelta = max(luma(decayedHistory) - luma(gradedColor), 0.0);
          float persistence = smoothstep(0.012, 0.24, historyDelta) *
            uHistoryReady * uCrtEnabled * uCrtPersistence;
          gradedColor = mix(gradedColor, max(gradedColor, decayedHistory), persistence);
          // Soft temporal film grain: dual hash (less patterned than a single
          // sin seed), bipolar, and slightly luminance-weighted so deep shadows
          // stay cleaner and highlights don't get salt-and-pepper.
          float grainFrame = floor(uTime * 18.0);
          vec2 grainCoord = floor(gl_FragCoord.xy);
          float grainA = fract(sin(dot(grainCoord + grainFrame, vec2(12.9898, 78.233))) * 43758.5453);
          float grainB = fract(sin(dot(grainCoord * 1.37 + grainFrame * 0.71, vec2(39.346, 11.135))) * 23421.631);
          float grain = (grainA * 0.62 + grainB * 0.38) - 0.5;
          float grainResponse = mix(0.52, 1.0, smoothstep(0.03, 0.42, luma(gradedColor)));
          gradedColor += grain * uGrain * grainResponse * mix(1.0,0.24,gradeWeight);
          float scanPhase = cos(gl_FragCoord.y * 1.5707963) * 0.5 + 0.5;
          float scanBeam = mix(0.88, 1.035, scanPhase) *
            mix(0.97, 1.025, smoothstep(0.08, 0.78, luma(gradedColor)));
          gradedColor *= mix(1.0, scanBeam, uCrtEnabled * uCrtScanlines);
          gradedColor *= mix(
            vec3(1.0),
            crtPhosphorMask(gl_FragCoord.xy),
            uCrtEnabled * uCrtPhosphor
          );
          gradedColor *= mix(1.0, uCrtBrightness, uCrtEnabled);
          // Soft peripheral falloff: clear center, slight black only near frame edges.
          vec2 vignetteUv = vUv * 2.0 - 1.0;
          vignetteUv.x *= 0.82;
          float vignette = smoothstep(${POV_VIGNETTE_INNER_RADIUS.toFixed(2)}, 1.18, length(vignetteUv));
          gradedColor *= 1.0 - vignette * uVignette;
          gradedColor *= 1. - wing * (${PERIPHERAL_SHADE} + grain * .012);
          if(uHurt.x>0.){
            vec4 paint=texture2D(uFilm,vec2(vUv.x,1.-vUv.y));
            gradedColor=mix(gradedColor,paint.rgb*paint.rgb,paint.a);
          }
          pixel = vec4(max(gradedColor, vec3(0.0)), 1.0);
          if (uScreen) pixel = sRGBTransferOETF(vec4(ACESFilmicToneMapping(pixel.rgb), 1.0));
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.historyTargets[0].texture } },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(tDiffuse, vUv);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.geometry = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    // Full-screen pass: the mesh is camera-locked; frustum culling would drop it.
    this.mesh.frustumCulled = false;
    this.fsScene.add(this.mesh);
    this.copyMesh = new THREE.Mesh(this.geometry, this.copyMaterial);
    // Full-screen blit companion; must stay uncullable with the primary pass.
    this.copyMesh.frustumCulled = false;
    this.copyScene.add(this.copyMesh);
  }

  setEnabled(value: boolean): void {
    if (this.enabled !== value) this.resetCrtHistory();
    this.enabled = value;
  }

  get curvature(): number {
    if (!this.enabled) return 0;
    return this.material?.uniforms.uCurvature.value ?? this.tslUniforms!.uCurvature.value;
  }

  get bodycamPanini(): number {
    if (!this.enabled) return 0;
    return this.material?.uniforms.uBodycamPanini.value ?? this.tslUniforms!.uBodycamPanini.value;
  }

  get bodycamBarrel(): number {
    if (!this.enabled) return 0;
    return this.material?.uniforms.uBodycamBarrel.value ?? this.tslUniforms!.uBodycamBarrel.value;
  }

  setBodycamLens(panini: number, barrel: number): void {
    const p = THREE.MathUtils.clamp(Number.isFinite(panini) ? panini : 0, 0, 0.45);
    const b = THREE.MathUtils.clamp(Number.isFinite(barrel) ? barrel : 0, 0, 0.25);
    const prevP =
      this.material?.uniforms.uBodycamPanini.value ?? this.tslUniforms?.uBodycamPanini.value ?? 0;
    const prevB =
      this.material?.uniforms.uBodycamBarrel.value ?? this.tslUniforms?.uBodycamBarrel.value ?? 0;
    if (this.material) {
      this.material.uniforms.uBodycamPanini.value = p;
      this.material.uniforms.uBodycamBarrel.value = b;
    }
    if (this.tslUniforms) {
      this.tslUniforms.uBodycamPanini.value = p;
      this.tslUniforms.uBodycamBarrel.value = b;
    }
    if (Math.abs(p - prevP) > 0.02 || Math.abs(b - prevB) > 0.02) {
      this.resetCrtHistory();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setCrtEnabled(value: boolean): void {
    if (this.crtEnabled === value) return;
    this.crtEnabled = value;
    if (this.material) this.material.uniforms.uCrtEnabled.value = value ? 1 : 0;
    if (this.tslUniforms) this.tslUniforms.uCrtEnabled.value = value ? 1 : 0;
    this.tslPipeline?.setCrtEnabled(value);
    this.resetCrtHistory();
  }

  /** The direct WebGPU route can skip the composite only between gameplay effects. */
  hasGameplayGrade(): boolean {
    const u = this.tslUniforms;
    return (
      !!u &&
      (this.air.x > 0 ||
        this.power.clock.x >= 0 ||
        this.power.clock.y >= 0 ||
        this.power.clock.z > 0 ||
        this.power.relic.w > 0 ||
        this.power.hurt.params.x > 0 ||
        u.uCriticalRed.value > 0 ||
        u.uHeatwave.value > 0 ||
        u.uWaterWarp.value > 0 ||
        u.uToxinGreen.value > 0 ||
        u.uIceBlue.value > 0 ||
        u.uSpikeEdge.value > 0 ||
        u.uBodycamPanini.value > 0 ||
        u.uBodycamBarrel.value > 0)
    );
  }

  isCrtEnabled(): boolean {
    return this.crtEnabled;
  }

  setDisplayTuning(value: DisplayPostFxTuning): void {
    const tuning = normalizeDisplayPostFxTuning(value);
    this.displayTuning = tuning;
    if (this.material) {
      this.material.uniforms.uCrtHalation.value = tuning.halation;
      this.material.uniforms.uCrtPersistence.value = tuning.persistence;
      this.material.uniforms.uCrtScanlines.value = tuning.scanlines;
      this.material.uniforms.uCrtPhosphor.value = tuning.phosphorMask;
      this.material.uniforms.uCrtBrightness.value = tuning.brightness;
    }
    this.tslPipeline?.applyDisplayTuning(tuning);
    this.resetCrtHistory();
  }

  getDisplayTuning(): DisplayPostFxTuning {
    return { ...this.displayTuning };
  }

  resetCrtHistory(): void {
    this.historyReady = false;
    if (this.material) this.material.uniforms.uHistoryReady.value = 0;
    if (this.tslUniforms) this.tslUniforms.uHistoryReady.value = 0;
    this.tslPipeline?.resetHistory();
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    const w = Math.max(1, Math.round(width * pixelRatio));
    const h = Math.max(1, Math.round(height * pixelRatio));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    if (this.programMode === "tsl") {
      this.tslPipeline?.setSize(w, h);
      this.resetCrtHistory();
      return;
    }
    this.sceneTarget!.setSize(w, h);
    const crtWidth = Math.max(1, Math.round(w * POV_CRT_RENDER_SCALE));
    const crtHeight = Math.max(1, Math.round(h * POV_CRT_RENDER_SCALE));
    this.historyTargets!.forEach((target) => target.setSize(crtWidth, crtHeight));
    this.material!.uniforms.uResolution.value.set(crtWidth, crtHeight);
    this.resetCrtHistory();
  }

  setParams(
    curvature: number,
    chromatic: number,
    criticalRed = 0,
    grain = 0.007,
    animateGrain = true,
  ): void {
    const curved = curvature * this.displayTuning.curvatureScale;
    const critical = THREE.MathUtils.clamp(criticalRed, 0, 1);
    // Cap stays tight: film grain should grade the image, not read as dirt.
    const grainValue = THREE.MathUtils.clamp(grain * this.displayTuning.grainScale, 0, 0.014);
    if (this.material) {
      this.material.uniforms.uCurvature.value = curved;
      this.material.uniforms.uChromatic.value = chromatic;
      this.material.uniforms.uCriticalRed.value = critical;
      this.material.uniforms.uGrain.value = grainValue;
    }
    if (this.tslUniforms) {
      this.tslUniforms.uCurvature.value = curved;
      this.tslUniforms.uChromatic.value = chromatic;
      this.tslUniforms.uCriticalRed.value = critical;
      this.tslUniforms.uGrain.value = grainValue;
    }
    this.animateGrain = animateGrain;
  }

  /** Hazard floor response: heat shimmer, poison grade, frost grade, spike edge. */
  setHazardFeel(heatwave: number, toxinGreen: number, iceBlue: number, spikeEdge = 0): void {
    const heat = THREE.MathUtils.clamp(heatwave, 0, 1);
    const toxin = THREE.MathUtils.clamp(toxinGreen, 0, 1);
    const ice = THREE.MathUtils.clamp(iceBlue, 0, 1);
    const spike = THREE.MathUtils.clamp(spikeEdge, 0, 1);
    if (this.material) {
      this.material.uniforms.uHeatwave.value = heat;
      this.material.uniforms.uToxinGreen.value = toxin;
      this.material.uniforms.uIceBlue.value = ice;
      this.material.uniforms.uSpikeEdge.value = spike;
    }
    if (this.tslUniforms) {
      this.tslUniforms.uHeatwave.value = heat;
      this.tslUniforms.uToxinGreen.value = toxin;
      this.tslUniforms.uIceBlue.value = ice;
      this.tslUniforms.uSpikeEdge.value = spike;
    }
  }

  /** Biome lens response: quiet underwater UV warp (sunken). Independent of hazard heatwave. */
  setBiomeLensFeel(waterWarp: number): void {
    const water = THREE.MathUtils.clamp(waterWarp, 0, 1);
    if (this.material) this.material.uniforms.uWaterWarp.value = water;
    if (this.tslUniforms) this.tslUniforms.uWaterWarp.value = water;
  }

  /**
   * Draw scene → RT → fullscreen warp. When disabled, falls back to a normal render.
   */
  render(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.air.x > 0) {
      this.air.w = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;
      if (camera instanceof THREE.PerspectiveCamera) {
        this.clip.set(camera.near, camera.far);
        camera.updateWorldMatrix(true, false);
        this.power.volume.integrate(camera);
      }
    }
    const { clock, relic, inverseVP, eye } = this.power;
    if (clock.x >= 0 || clock.y >= 0 || clock.z > 0 || relic.w > 0) {
      camera.updateWorldMatrix(true, false);
      inverseVP.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      if (this.power.afflictions.elements[3]! >= 0)
        this.power.glassVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const m = camera.matrixWorld.elements;
      eye.set(m[12], m[13], m[14], this.width / Math.max(this.height, 1));
    }
    if (this.programMode === "tsl") {
      this.renderTsl(renderer, scene, camera);
      return;
    }
    if (this.entryPass) {
      this.mesh!.material = this.compositeMaterial();
    }
    this.renderGlsl(renderer, scene, camera);
  }

  private compositeMaterial(): THREE.ShaderMaterial {
    const { clock, afflictions, omens, impacts, blessings, objects } = this.power;
    const wave = clock.y >= 0;
    if (clock.z !== 0) {
      // Column w is the age, negative when inactive. Keep the complete
      // surface for curses and overlapping rescue effects.
      const a = afflictions.elements;
      const hit = impacts.elements;
      if (a[3]! >= 0 || a[7]! >= 0 || a[11]! >= 0 || a[15]! >= 0 || omens.elements[3]! >= 0)
        return this.material!;
      const b = blessings.elements;
      // The rescue itself arms annihilation when its intake ends. Its pulse
      // is already shaded by the wave; only a pre-existing charge needs both.
      if (
        b[3]! >= 0 ||
        (b[7]! >= 0 && clock.y < 1) ||
        b[11]! >= 0 ||
        b[15]! >= 0 ||
        hit[7]! >= 0 ||
        hit[15]! >= 0 ||
        (!wave && hit[11]! >= 0) ||
        omens.elements[11]! >= 0 ||
        objects.elements[3]! >= 0 ||
        objects.elements[7]! >= 0
      )
        return wave ? this.material! : this.pickupPass!;
    }
    return wave ? this.wavePass! : this.entryPass!;
  }

  private renderTsl(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const prevTarget = renderer.getRenderTarget();
    if (!this.enabled) {
      try {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(prevTarget);
      }
      return;
    }

    try {
      if (this.animateGrain) this.tslUniforms!.uTime.value = performance.now() * 0.001;
      this.tslPipeline!.render(renderer, scene, camera);
    } finally {
      renderer.setRenderTarget(prevTarget);
    }
  }

  private drawComposite(renderer: DungeonRenderer): void {
    const mesh = this.mesh!;
    const selected = mesh.material;
    const full = this.material!;
    if (this.fullLink === "prime") {
      this.fullLink = "ready";
      // The selected draw overwrites this one before presentation or a history swap.
      if (selected !== full) {
        mesh.material = full;
        try {
          renderer.render(this.fsScene!, this.fsCamera!);
        } finally {
          mesh.material = selected;
        }
      }
    }

    if (selected !== full) {
      this.fullFadeStart = undefined;
    } else if (this.fullLink === "unavailable") {
      // Even the first uniform lookup can block on an unfinished program.
      mesh.material = this.partialComposite();
      this.fullFadeStart = 0;
    } else if (this.fullFadeStart !== undefined) {
      const now = performance.now();
      this.fullFadeStart ||= now;
      const mix = THREE.MathUtils.smoothstep(now - this.fullFadeStart, 0, 140);
      if (mix < 1) {
        // Blend the missing detail over the same live frame, before any history swap.
        mesh.material = this.partialComposite();
        renderer.render(this.fsScene!, this.fsCamera!);
        mesh.material = full;
        full.blending = THREE.CustomBlending;
        full.blendAlpha = mix;
        renderer.autoClear = false;
        try {
          renderer.render(this.fsScene!, this.fsCamera!);
        } finally {
          renderer.autoClear = true;
          full.blending = THREE.NormalBlending;
        }
        return;
      }
      this.fullFadeStart = undefined;
    }
    renderer.render(this.fsScene!, this.fsCamera!);
  }

  private partialComposite(): THREE.RawShaderMaterial {
    // Prioritize the rescue wave over pickup details. Both include the hurt film.
    return this.power.clock.y >= 0 ? this.wavePass! : this.pickupPass!;
  }

  private renderGlsl(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const prevTarget = renderer.getRenderTarget();
    if (!this.enabled) {
      try {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(prevTarget);
      }
      return;
    }

    const prevAutoClear = renderer.autoClear;
    try {
      if (this.animateGrain) this.material!.uniforms.uTime.value = performance.now() * 0.001;

      renderer.setRenderTarget(this.sceneTarget);
      renderer.autoClear = true;
      renderer.clear();
      renderer.render(scene, camera);

      // Keep history linear. Only the final canvas pass applies output conversion.
      renderer.autoClear = true;

      this.material!.uniforms.uScreen.value = !this.crtEnabled;
      if (this.crtEnabled) {
        const historyWriteIndex = 1 - this.historyReadIndex;
        const historyRead = this.historyTargets![this.historyReadIndex];
        const historyWrite = this.historyTargets![historyWriteIndex];
        this.material!.uniforms.tHistory.value = historyRead.texture;
        this.material!.uniforms.uHistoryReady.value = this.historyReady ? 1 : 0;

        renderer.setRenderTarget(historyWrite);
        renderer.clear();
        this.drawComposite(renderer);

        this.copyMaterial!.uniforms.tDiffuse.value = historyWrite.texture;
        renderer.setRenderTarget(null);
        renderer.render(this.copyScene!, this.fsCamera!);
        this.historyReadIndex = historyWriteIndex;
        this.historyReady = true;
      } else {
        renderer.setRenderTarget(null);
        this.drawComposite(renderer);
      }
    } finally {
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget);
    }
  }

  /** Scene compilation does not visit the two full-screen scenes. */
  async compileComposite(renderer: DungeonRenderer): Promise<void> {
    if (!renderer.compileAsync || this.programMode !== "glsl") return;
    // Warm the torch, ice and egg with the first frame. All passes share the live uniforms
    // (including CRT history) so switching passes never resets an effect.
    const active = this.material!;
    const shared = {
      glslVersion: THREE.GLSL3,
      uniforms: active.uniforms,
      vertexShader: active.vertexShader,
      fragmentShader: active.fragmentShader,
      depthTest: false,
      depthWrite: false,
    };
    this.entryPass = new THREE.RawShaderMaterial({ ...shared, defines: { PICKUPS: 1, ENTRY: 1 } });
    this.pickupPass = new THREE.RawShaderMaterial({ ...shared, defines: { PICKUPS: 1 } });
    this.wavePass = new THREE.RawShaderMaterial({
      ...shared,
      defines: { PICKUPS: 1, ENTRY: 1, WAVE: 1 },
    });
    this.mesh!.material = this.entryPass;
    // Submit every independent link now. Waiting for the first two links
    // before submitting the rest wastes the entire scene construction window.
    const entry = Promise.all([
      renderer.compileAsync(this.fsScene!, this.fsCamera!),
      renderer.compileAsync(this.copyScene!, this.fsCamera!),
      // A key can be taken immediately. Its draw must never synchronously
      // query uniforms on the still-linking full curse and rescue program.
      renderer.compileAsync(new THREE.Mesh(this.geometry!, this.pickupPass), this.fsCamera!),
      renderer.compileAsync(new THREE.Mesh(this.geometry!, this.wavePass), this.fsCamera!),
    ]);
    // Keep the first four passes usable even if the optional late link rejects.
    this.fullLink = "unavailable";
    this.fullCompositeReady = renderer
      .compileAsync(new THREE.Mesh(this.geometry!, active), this.fsCamera!)
      .then(
        () => {
          this.fullLink = "prime";
        },
        (error: unknown) => {
          const label = mapLanguage === "es" ? "Enlace de efectos" : "Effect link";
          const detail =
            error instanceof Error ? error.message : typeof error === "string" ? error : "";
          recordLoad("WebGL2 · " + label + (detail ? " · " + detail : ""));
        },
      );
    await entry;
    this.primePickup = true;
  }

  /** Warm incoming buffers in slices, using an isolated one-pixel target.
   * Never sample the live composite or alter its history during play. */
  async compileFloor(
    renderer: DungeonRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    root: THREE.Group,
    load: { current(): boolean; nextFrame(): Promise<void> },
  ) {
    const target = createPostTarget(true);
    // WebGPU caches bindings by render depth as well as attachment format.
    // The scene runs inside the output quad, and inside the history quad
    // when CRT is enabled. Mirror that stack without sampling either pass.
    const depth = this.tslPipeline && this.enabled ? (this.crtEnabled ? 2 : 1) : 0;
    const passes = Array.from({ length: depth }, () => ({
      scene: new THREE.Scene(),
      target: createPostTarget(false),
    }));
    const draw = (level: number) => {
      const pass = passes[level];
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(pass?.target ?? target);
        renderer.render(pass?.scene ?? scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
    };
    passes.forEach((pass, level) => {
      pass.scene.onBeforeRender = () => draw(level + 1);
    });
    // Leave the live light pool in the render list, but don't draw the
    // running game a second time for each small batch of incoming meshes.
    const hidden: THREE.Object3D[] = [];
    const masks: number[] = [];
    const submit = <T>(render: () => T): T => {
      const previous = renderer.getRenderTarget();
      const parent = root.parent;
      try {
        scene.traverseVisible((o) => {
          if (!(
            o instanceof THREE.Mesh ||
            o instanceof THREE.Points ||
            o instanceof THREE.Line ||
            o instanceof THREE.Sprite
          ))
            return;
          hidden.push(o);
          masks.push(o.layers.mask);
          o.layers.disableAll();
        });
        scene.add(root);
        renderer.setRenderTarget(target);
        return render();
      } finally {
        root.removeFromParent();
        parent?.add(root);
        for (let i = 0; i < hidden.length; i++) hidden[i]!.layers.mask = masks[i]!;
        hidden.length = masks.length = 0;
        renderer.setRenderTarget(previous);
      }
    };
    try {
      // GL can link ahead of the draw. WebGPU compilation shares renderer
      // state across awaits, so only submit synchronous batches there.
      if (!this.tslPipeline && renderer.compileAsync) {
        const compile = renderer.compileAsync.bind(renderer);
        await warmWebGlMaterials(
          scene,
          camera,
          (batch) => submit(() => compile(batch, camera, scene)),
          load,
          root,
        );
      }
      if (load.current())
        await warmGeometry(
          root,
          camera,
          () => submit(() => draw(0)),
          load.current,
          load.nextFrame,
          !!this.tslPipeline,
          this.tslPipeline ? 4 : 12,
        );
    } finally {
      for (const pass of passes) pass.target.dispose();
      target.dispose();
    }
  }

  /** Compile the scene for the same output target used by the live post pass. */
  async compileAsync(
    renderer: DungeonRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    load?: { current(): boolean; nextFrame(): Promise<void> },
  ): Promise<void> {
    const previousTarget = renderer.getRenderTarget();
    const culled: THREE.Object3D[] = [];
    const hidden: THREE.Object3D[] = [];
    try {
      // Canvas and offscreen targets use different color-space/tone-map shaders.
      if (this.programMode === "glsl") {
        renderer.setRenderTarget(this.enabled ? this.sceneTarget : null);
      } else {
        // WebGPU projects the camera frustum even during compilation. Include
        // the loaded batches and reward representatives outside the spawn view.
        // Dynamic batches and viewmodel layers opt out of frustum culling.
        // Their parents may be hidden until the first attack or hazard.
        const variants = new Set<string>();
        scene.traverse((object) => {
          // An ember sprite also brings its parent flame into the compile pass.
          const variant = object.userData.warmupVariant;
          if (variant) {
            if (variants.has(variant)) return;
            variants.add(variant);
          } else if (!(object instanceof THREE.Mesh) || object.frustumCulled) return;
          for (let node: THREE.Object3D | null = object; node; node = node.parent) {
            if (node.visible) continue;
            hidden.push(node);
            node.visible = true;
          }
        });
        scene.traverseVisible((object) => {
          if (!object.frustumCulled) return;
          culled.push(object);
          object.frustumCulled = false;
        });
        // With CRT off we draw directly until a power needs the depth pass.
        // Warm both targets while the whole set of representatives is visible.
        if (!this.enabled) {
          const owner = currentLoadProgress();
          await renderer.compileAsync?.(scene, camera);
          // PassNode starts a fresh compile. Never start it under a newer load.
          if (owner !== currentLoadProgress() || (load && !load.current())) return;
        }
        await this.tslPipeline!.compileAsync(renderer, scene, camera);
        return;
      }
      if (load && renderer.compileAsync) {
        await warmWebGlMaterials(scene, camera, renderer.compileAsync.bind(renderer), load);
      } else await renderer.compileAsync?.(scene, camera);
    } finally {
      for (const object of hidden) object.visible = false;
      for (const object of culled) object.frustumCulled = true;
      renderer.setRenderTarget(previousTarget);
    }
  }

  private compositePrimed = false;

  async primeGeometry(
    renderer: DungeonRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    current: () => boolean,
    nextFrame: () => Promise<void>,
  ) {
    const pipeline = this.tslPipeline;
    if (pipeline && !this.compositePrimed) return;
    await warmGeometry(
      scene,
      camera,
      () => {
        if (pipeline) return pipeline.render(renderer, scene, camera);
        const target = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(this.sceneTarget);
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(target);
        }
      },
      current,
      nextFrame,
      !!pipeline,
    );
    pipeline?.resetHistory();
  }

  /**
   * Exercises both the regular composite and CRT history/copy passes while the
   * load cover is still present. Restore the player's configured effect state
   * and discard this synthetic history before the first live frame.
   */
  warmup(renderer: DungeonRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const wasEnabled = this.enabled;
    const wasCrtEnabled = this.crtEnabled;
    try {
      this.enabled = true;
      // The composite, framebuffers and history belong to the renderer, not
      // the map. Rebuilding both TSL graphs on each descent stalls the cover.
      if (this.compositePrimed) {
        this.render(renderer, scene, camera);
        return;
      }
      if (this.programMode === "tsl") {
        // Finish on the live graph. Switching back afterwards creates a cold composite.
        this.setCrtEnabled(!wasCrtEnabled);
        this.render(renderer, scene, camera);
        this.setCrtEnabled(wasCrtEnabled);
        this.render(renderer, scene, camera);
      } else {
        this.crtEnabled = false;
        // The driver may defer work until the first actual draw.
        this.mesh!.material = this.entryPass ?? this.material!;
        this.renderGlsl(renderer, scene, camera);
        // Prime the pickup and key variant on the same framebuffer. Reuse the
        // scene and depth textures, before the covered frame is replaced.
        if (this.primePickup) {
          this.primePickup = false;
          for (const pass of [this.pickupPass!, this.wavePass!]) {
            this.mesh!.material = pass;
            renderer.render(this.fsScene!, this.fsCamera!);
          }
        }
        this.crtEnabled = true;
        this.render(renderer, scene, camera);
      }
      this.compositePrimed = true;
    } finally {
      this.enabled = wasEnabled;
      this.setCrtEnabled(wasCrtEnabled);
      this.resetCrtHistory();
    }
  }

  dispose(): void {
    this.power.hurt.texture.dispose();
    this.power.tile.dispose();
    this.power.ink.dispose();
    this.power.volume.texture.dispose();
    if (this.programMode === "tsl") {
      this.tslPipeline?.dispose();
      return;
    }
    this.sceneTarget!.dispose();
    this.historyTargets!.forEach((target) => target.dispose());
    this.entryPass?.dispose();
    this.wavePass?.dispose();
    this.pickupPass?.dispose();
    this.material!.dispose();
    this.copyMaterial!.dispose();
    this.geometry!.dispose();
    this.fsScene!.remove(this.mesh!);
    this.copyScene!.remove(this.copyMesh!);
  }
}
