import { torchGLSL } from "./TorchFire";
import * as THREE from "three";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type {
  NoiseFlameAssembly,
  NoiseFlameEmberUniformHandles,
  NoiseFlameMaterial,
  NoiseFlameOptions,
  NoiseFlamePalette,
  NoiseFlameUniformHandles,
} from "./ProceduralFlameVfxShared";

export type {
  NoiseFlameAssembly,
  NoiseFlameEmberUniformHandles,
  NoiseFlameMaterial,
  NoiseFlameOptions,
  NoiseFlamePalette,
  NoiseFlameUniformHandles,
} from "./ProceduralFlameVfxShared";

/** ShaderProgramMode factory id for procedural noise flames. */
export const NOISE_FLAME_SHADER_FACTORY_ID = "noise-flame";

export const WARM_NOISE_FLAME_PALETTE: NoiseFlamePalette = {
  outer: 0xff5718,
  mid: 0xffa21c,
  core: 0xfff1a0,
  glow: 0xff2e08,
};

export const FROST_NOISE_FLAME_PALETTE: NoiseFlamePalette = {
  outer: 0x287ed8,
  mid: 0x56ccff,
  core: 0xd8f8ff,
  glow: 0x174da8,
};

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerNoiseFlameShaderFactory(registry = getShaderProgramModeRegistry()): void {
  registry.register({
    id: NOISE_FLAME_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerNoiseFlameShaderFactory();
onShaderProgramModeRegistryChange(registerNoiseFlameShaderFactory);

const FLAME_VERTEX_SHADER = /* glsl */ `
  varying vec2 vFlameUv;
  #include <fog_pars_vertex>

  void main() {
    vFlameUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FLAME_UNIFORMS = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform float uTurbulence;
  uniform float uLean;
  uniform float uIntensity;
  uniform vec3 uOuterColor;
  uniform vec3 uMidColor;
  uniform vec3 uCoreColor;
  uniform vec3 uGlowColor;

  varying vec2 vFlameUv;
  #include <fog_pars_fragment>

`;
const TORCH_FRAGMENT_SHADER = /* glsl */ `
  ${FLAME_UNIFORMS}
  ${torchGLSL}
  void main() {
    gl_FragColor = torchFire(vFlameUv, uTime, uPhase, uOpacity, uTurbulence, uLean, uIntensity,
      uOuterColor, uMidColor, uCoreColor, uGlowColor);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;
const FLAME_FRAGMENT_SHADER = /* glsl */ `
  ${FLAME_UNIFORMS}
  float flameHash(vec2 point) {
    point = fract(point * vec2(123.34, 345.45));
    point += dot(point, point + 34.345);
    return fract(point.x * point.y);
  }

  float flameNoise(vec2 point) {
    vec2 cell = floor(point);
    vec2 local = fract(point);
    local = local * local * (3.0 - 2.0 * local);
    float a = flameHash(cell);
    float b = flameHash(cell + vec2(1.0, 0.0));
    float c = flameHash(cell + vec2(0.0, 1.0));
    float d = flameHash(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
  }

  float flameFbm(vec2 point) {
    float value = flameNoise(point) * 0.58;
    value += flameNoise(point * 2.03 + 17.13) * 0.29;
    value += flameNoise(point * 4.11 - 8.27) * 0.13;
    return value;
  }

  void main() {
    // Sample heat on a small pixel grid. Both turbulence bands travel upwards.
    vec2 cells = vec2(58.0, 88.0);
    vec2 uv = (floor(vFlameUv * cells) + 0.5) / cells;
    float y = uv.y;
    float x = (uv.x - 0.5) * 2.0;
    float clock = uTime + uPhase;
    float baseFade = smoothstep(0.015, 0.14, y);
    float tipFade = 1.0 - smoothstep(0.965, 1.0, y);
    float flow = flameFbm(vec2(x * 1.4 + uPhase, y * 4.0 - clock * 2.8)) - 0.5;
    float axis = x - y * (flow * 1.1 * uTurbulence + uLean * y);
    float eddy = flameFbm(vec2(axis * 4.6 + uPhase, y * 7.0 - clock * 4.8)) - 0.5;
    float baseWidth = 0.46 + 0.14 * smoothstep(0.03, 0.17, y);
    // Narrow streams of hot gas separate as they cool. Turbulence can
    // detach the tips completely, leaving translucent smoke behind.
    float heat = baseWidth - abs(axis) * 0.81 - y * 0.85;
    heat += (flow * 0.32 + eddy * (0.58 + y * 0.58)) * uTurbulence;
    heat += 0.13 * sin(axis * 16.0 + flow * 4.0 + clock * 1.8) * smoothstep(0.1, 0.49, y);
    heat -= 0.24 * smoothstep(0.72, 1.0, y);
    float flame = smoothstep(-0.07, 0.09, heat);
    float halo = smoothstep(-0.31, 0.06, heat);
    float smoke = smoothstep(0.43, 0.76, y) * smoothstep(-0.02, 0.26, eddy)
      * (1.0 - smoothstep(0.08, 0.64, abs(axis)));
    vec3 color = mix(uGlowColor, uOuterColor, flame);
    color = mix(color, uMidColor, smoothstep(0.06, 0.42, heat));
    color = mix(color, uCoreColor, smoothstep(0.44, 0.63, heat));
    color = mix(vec3(0.26, 0.22, 0.19), color * uIntensity, halo);
    float alpha = max(smoke * 0.26, max(flame, halo * 0.32)) * uOpacity * baseFade * tipFade;
    alpha *= 1.0 - smoothstep(0.81, 1.0, abs(x));
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;

const EMBER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec2 uWind;
  attribute float aSeed;
  attribute float aSize;
  varying float vEmberLife;
  #include <fog_pars_vertex>

  void main() {
    float cycle = fract(uTime * (0.66 + aSeed * 0.41) + aSeed * 1.73 + uPhase * 0.11);
    float rise = cycle * (0.42 + aSeed * 0.2);
    float drift = sin(uTime * (1.05 + aSeed * 0.9) + aSeed * 19.0 + uPhase) *
      (0.035 + aSeed * 0.035) * (0.35 + cycle);
    vec3 emberPosition = position;
    emberPosition.y += rise;
    emberPosition.x += drift + sin(cycle * 5.8 + aSeed * 11.0) * 0.018 + uWind.x * (0.55 + cycle);
    emberPosition.z += cos(uTime * 0.84 + aSeed * 13.0 + uPhase) *
      (0.018 + aSeed * 0.022) * cycle + uWind.y * (0.55 + cycle);
    vEmberLife = smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.72, 1.0, cycle));

    vec4 mvPosition = modelViewMatrix * vec4(emberPosition, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = max(1.5, aSize * (150.0 / max(-mvPosition.z, 1.0))) *
      (0.72 + vEmberLife * 0.42);
    #include <fog_vertex>
  }
`;

const EMBER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vEmberLife;
  #include <fog_pars_fragment>

  void main() {
    float distanceToCenter = length(gl_PointCoord - vec2(0.5));
    float spark = 1.0 - smoothstep(0.18, 0.5, distanceToCenter);
    float alpha = spark * vEmberLife * uOpacity;
    if (alpha < 0.01) discard;
    vec3 color = uColor * (1.35 + spark * 1.4);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;

function createNoiseFlameGeometry(): THREE.PlaneGeometry {
  // Keep a small transparent margin on both ends so the shader can fade into
  // the socket and finish the tip without intersecting the card boundary.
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

function colorUniform(value: number): { value: THREE.Color } {
  return { value: new THREE.Color(value) };
}

function emberSeed(index: number, phase: number): number {
  return THREE.MathUtils.euclideanModulo(
    Math.sin((index + 1) * 91.17 + phase * 17.31) * 43758.5453,
    1,
  );
}

function createNoiseFlameEmbersGlsl(
  options: NoiseFlameOptions,
  emberColor: THREE.Color,
): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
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
  const geometry = new THREE.BufferGeometry();
  geometry.name = "Procedural flame ember particles";
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    name: "Procedural flame ember particle material",
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uPhase: { value: options.phase },
        uOpacity: { value: options.opacity ?? 0.9 },
        uColor: { value: emberColor.clone() },
        uWind: { value: new THREE.Vector2(0, 0) },
      },
    ]),
    vertexShader: EMBER_VERTEX_SHADER,
    fragmentShader: EMBER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
    fog: true,
  });
  const emberHandles: NoiseFlameEmberUniformHandles = {
    uTime: material.uniforms.uTime!,
    uPhase: material.uniforms.uPhase!,
    uOpacity: material.uniforms.uOpacity!,
    uColor: material.uniforms.uColor!,
    uWind: material.uniforms.uWind!,
  };
  material.userData.noiseFlameEmber = true;
  material.userData.noiseFlameEmberHandles = emberHandles;
  material.userData.shaderProgramMode = "glsl";
  material.userData.emberPrimitive = "points";

  const embers = new THREE.Points(geometry, material);
  embers.name = "Floating flame embers";
  // Embers rise around dynamic fire lights; keep them drawable near the camera.
  embers.frustumCulled = false;
  embers.renderOrder = 5;
  embers.userData.vfxOnly = true;
  embers.userData.emberPrimitive = "points";
  return embers;
}

function createNoiseFlameGlsl(options: NoiseFlameOptions): NoiseFlameAssembly {
  const palette = options.palette ?? WARM_NOISE_FLAME_PALETTE;
  const baseOpacity = options.opacity ?? 0.9;
  const geometry = createNoiseFlameGeometry();
  const material = new THREE.ShaderMaterial({
    name: "Procedural layered noise flame material",
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uPhase: { value: options.phase },
        uOpacity: { value: baseOpacity },
        uTurbulence: { value: options.turbulence ?? 1 },
        uLean: { value: options.lean ?? 0 },
        uIntensity: { value: options.intensity ?? 1.28 },
        uOuterColor: colorUniform(palette.outer),
        uMidColor: colorUniform(palette.mid),
        uCoreColor: colorUniform(palette.core),
        uGlowColor: colorUniform(palette.glow),
      },
    ]),
    vertexShader: FLAME_VERTEX_SHADER,
    fragmentShader: options.torch ? TORCH_FRAGMENT_SHADER : FLAME_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: true,
    fog: true,
  });
  const handles: NoiseFlameUniformHandles = {
    uTime: material.uniforms.uTime!,
    uPhase: material.uniforms.uPhase!,
    uOpacity: material.uniforms.uOpacity!,
    uTurbulence: material.uniforms.uTurbulence!,
    uLean: material.uniforms.uLean!,
    uIntensity: material.uniforms.uIntensity!,
    uOuterColor: material.uniforms.uOuterColor!,
    uMidColor: material.uniforms.uMidColor!,
    uCoreColor: material.uniforms.uCoreColor!,
    uGlowColor: material.uniforms.uGlowColor!,
  };
  material.userData.noiseFlame = true;
  material.userData.noiseFlameHandles = handles;
  material.userData.baseOpacity = baseOpacity;
  material.userData.shaderProgramMode = "glsl";
  const embers = createNoiseFlameEmbersGlsl(options, new THREE.Color(palette.mid));
  material.userData.emberMaterial = embers.material;
  material.userData.emberHandles = embers.material.userData
    .noiseFlameEmberHandles as NoiseFlameEmberUniformHandles;
  material.userData.sourceTechnique =
    "teardrop + animated noise offset/map + soft tip cap + palette/glow + floating embers";

  const flame = new THREE.Mesh(geometry, material);
  flame.name = options.name;
  flame.scale.set(options.width, options.height / 1.16, 1);
  flame.renderOrder = 4;
  flame.userData.vfxOnly = true;
  flame.userData.noiseFlame = true;
  flame.add(embers);

  const details: THREE.Object3D[] = [embers];
  return { flame, details, material };
}

export function createNoiseFlame(
  options: NoiseFlameOptions,
  mode?: ShaderProgramMode,
): NoiseFlameAssembly {
  registerNoiseFlameShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(NOISE_FLAME_SHADER_FACTORY_ID, resolved);

  if (resolved === "tsl") {
    const build = requireTslBuilder<typeof import("./ProceduralFlameVfx.tsl").createNoiseFlameTsl>(
      NOISE_FLAME_SHADER_FACTORY_ID,
    );
    return build({
      options,
      palette: options.palette ?? WARM_NOISE_FLAME_PALETTE,
    });
  }
  return createNoiseFlameGlsl(options);
}

export function noiseFlameHandles(material: THREE.Material): NoiseFlameUniformHandles | null {
  if (material.userData.noiseFlame !== true) return null;
  const handles = material.userData.noiseFlameHandles as NoiseFlameUniformHandles | undefined;
  return handles ?? null;
}

export function isNoiseFlameMaterial(material: THREE.Material): material is NoiseFlameMaterial {
  return material.userData.noiseFlame === true && noiseFlameHandles(material) !== null;
}

// Fire cards do not write depth. Keep normal RGB blending. Negative alpha
// identifies fire coverage in the floating-point scene target. Items and
// stairs write zero to skip near exposure but must still disappear in fog.
export function preserveFlameCoverage(layer: THREE.Material): void {
  layer.blending = THREE.CustomBlending;
  layer.blendSrc = THREE.SrcAlphaFactor;
  layer.blendDst = THREE.OneMinusSrcAlphaFactor;
  layer.blendEquationAlpha = THREE.ReverseSubtractEquation;
  layer.blendSrcAlpha = THREE.OneFactor;
  // Keep the receiver intact where the card is transparent. Over a wall
  // the result is (1 - opacity) - opacity, continuous from +1 to -1.
  layer.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
}

export function setNoiseFlameMoodPalette(
  material: THREE.Material,
  outer: THREE.Color,
  core: THREE.Color,
): boolean {
  const handles = noiseFlameHandles(material);
  if (!handles) return false;
  const fire = outer.r > outer.g && outer.g > outer.b;
  const vividOuter = fire ? new THREE.Color(0xff4809) : outer.clone().offsetHSL(0, 0.22, 0.07);
  const brightCore = fire
    ? new THREE.Color(0xfff1c8)
    : core.clone().offsetHSL(0, 0.1, 0.08).lerp(new THREE.Color(0xffffff), 0.22);
  handles.uOuterColor.value.copy(vividOuter);
  if (fire) handles.uMidColor.value.setHex(0xffb921);
  else handles.uMidColor.value.copy(vividOuter).lerp(brightCore, 0.48);
  handles.uCoreColor.value.copy(brightCore);
  handles.uGlowColor.value.copy(vividOuter).multiplyScalar(0.62);
  const emberHandles = material.userData.emberHandles as NoiseFlameEmberUniformHandles | undefined;
  if (emberHandles) {
    emberHandles.uColor.value.copy(vividOuter).lerp(brightCore, 0.22);
  }
  return true;
}

/** Lateral shader lean for the teardrop card (positive tips the tongue to +X). */
export function setNoiseFlameLean(material: THREE.Material, lean: number): boolean {
  const handles = noiseFlameHandles(material);
  if (!handles) return false;
  handles.uLean.value = THREE.MathUtils.clamp(lean, -1.5, 1.5);
  return true;
}

/** Extra ember drift in local flame space (x lateral, y depth/forward). */
export function setNoiseFlameWind(material: THREE.Material, windX: number, windZ: number): boolean {
  const emberHandles = material.userData.emberHandles as NoiseFlameEmberUniformHandles | undefined;
  if (!emberHandles?.uWind) return false;
  const x = THREE.MathUtils.clamp(windX, -0.45, 0.45);
  const y = THREE.MathUtils.clamp(windZ, -0.45, 0.45);
  const value = emberHandles.uWind.value as THREE.Vector2 | { x: number; y: number } | undefined;
  if (!value) return false;
  if (typeof (value as THREE.Vector2).set === "function") {
    (value as THREE.Vector2).set(x, y);
    return true;
  }
  if ("x" in value && "y" in value) {
    value.x = x;
    value.y = y;
    return true;
  }
  return false;
}

export function tickNoiseFlame(
  material: THREE.Material,
  elapsed: number,
  visibility: number,
): boolean {
  const handles = noiseFlameHandles(material);
  if (!handles) return false;
  const opacity =
    (material.userData.baseOpacity as number) * THREE.MathUtils.clamp(visibility, 0, 1);
  handles.uTime.value = elapsed;
  handles.uOpacity.value = opacity;
  const emberHandles = material.userData.emberHandles as NoiseFlameEmberUniformHandles | undefined;
  if (emberHandles) {
    emberHandles.uTime.value = elapsed;
    emberHandles.uOpacity.value = opacity;
  }
  return true;
}
