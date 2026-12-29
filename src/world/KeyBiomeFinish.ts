import * as THREE from "three";
import { getDungeonMood } from "../systems/DungeonMood";
import type { BiomeId } from "../systems/BiomeIdentity";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type { KeyId } from "../ui/copy";
import { biomeSurfacePalette } from "./BiomeSurfacePalettes.generated";
import { softenCloseLight } from "./CloseLight";
import { deposit } from "./SurfaceWear";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import type { LocalLightGrid } from "./LocalLightGrid";

export const KEY_BIOME_SHADER_FACTORY_ID = "key-biome-finish";

export type KeyRelicRole = "key" | "plinth" | "lock";

/**
 * Calibrate against the shared reliquary PBR atlas here. The GLB owns base
 * saturation and weathering. These weights control only the local finish.
 */
export const KEY_BIOME_TUNING = {
  /** Non-uniform environmental harmony (stronger in crevices and broad stone). */
  ambientHarmony: 0.5,
  /** Ground-contact AO and rising floor deposit on pedestal skirts and key shafts. */
  groundContact: 1.0,
  /** Upward-facing settling deposits (dust, ash, frost rime, moss, spores). */
  ledgeDeposit: 0.78,
  /** Carved-recess crevice deposits (soot, ash powder, frost, algae, moss). */
  creviceDeposit: 0.55,
  /** Tactile micro-grain / stone erosion texture modulation. */
  microGrain: 1.0,
  /** Biome roughness / wetness / matte response shift. */
  roughnessShift: 1.0,
  /** The worn atlas also drives emission. Preserve the pale skull and lift dark iron. */
  keyReadability: { bone: 0.48, eye: 0.76, crown: 0.65, iron: 1.02 },
  /** Keep the crown distinct from Ash's backlit timber and ochre brickwork. */
  ashCrownReadability: 0.76,
  /** The merged bows use a darker atlas and have no pickup light at the gate. */
  lockReadability: 3.1,
  /** Plinth subtle ambient fill (room lightGrid supplies primary bounce). */
  plinthFill: 1.0,
  /** Plinth top-well contact shadow where the key shaft meets the stone. */
  socketGrounding: 1.0,
} as const;

export interface KeyBiomeRoomContext {
  floorMap?: THREE.Texture | null;
  detailMap?: THREE.Texture | null;
  lightGrid?: LocalLightGrid;
}

export interface KeyBiomeProfile {
  /** Linear-ish RGB multiplier for subtle environmental harmony (never a flat wash). */
  readonly ambientTint: number;
  readonly ambientStrength: number;
  /** Rising ground-contact deposit (soot, frost, damp silt, moss, ash, oil). */
  readonly baseColor: number;
  readonly baseHeight: number;
  readonly baseStrength: number;
  readonly baseRoughDelta: number;
  /** Ground contact AO strength right at y = 0..0.16m. */
  readonly contactAo: number;
  /** Upward-facing settling deposit (ash drift, rime, limestone dust, spores). */
  readonly ledgeColor: number;
  readonly ledgeStrength: number;
  readonly ledgeRoughDelta: number;
  /** Recessed-carving crevice deposit strength and whether it pulls toward ledge (dust/frost) vs base (soot/damp). */
  readonly creviceStrength: number;
  readonly creviceUsesLedge: boolean;
  /** Tactile erosion/pitting grain contrast and projection scale (repeats/m). */
  readonly erosionStrength: number;
  readonly grainScale: number;
  /** Base roughness/metalness/IBL multipliers on top of the GLB PBR maps. */
  readonly plinthRoughness: number;
  readonly plinthMetalness: number;
  readonly plinthEnvMap: number;
  readonly keyRoughness: number;
  readonly keyMetalness: number;
  readonly keyEnvMap: number;
  /** Socket recess grounding on the plinth top. */
  readonly socketAo: number;
  /** Restrained biome-tinted fill scales so dark rooms stay readable without glare. */
  readonly keyEmissiveScale: number;
  readonly plinthEmissiveScale: number;
  readonly lockEmissiveScale: number;
  /** Scales the local key PointLight and socket glow to match room exposure. */
  readonly pointLightScale: number;
  readonly socketGlowOpacity: number;
}

/**
 * Per-biome surface response derived from the shipped room textures,
 * `DungeonMood`, `RoomSurfaceMaterials`, `SurfaceWear.deposit`, and `FloorWear`.
 */
export const KEY_BIOME_PROFILES: Readonly<Record<BiomeId, KeyBiomeProfile>> = Object.freeze({
  ancient: {
    ambientTint: 0xb6c2cc,
    ambientStrength: 0.34,
    baseColor: 0x5c513c,
    baseHeight: 0.32,
    baseStrength: 0.56,
    baseRoughDelta: 0.08,
    contactAo: 0.44,
    ledgeColor: 0x92856c,
    ledgeStrength: 0.34,
    ledgeRoughDelta: 0.12,
    creviceStrength: 0.24,
    creviceUsesLedge: true,
    erosionStrength: 0.26,
    grainScale: 1.35,
    plinthRoughness: 0.96,
    plinthMetalness: 0.38,
    plinthEnvMap: 0.24,
    keyRoughness: 0.88,
    keyMetalness: 0.52,
    keyEnvMap: 0.34,
    socketAo: 0.42,
    keyEmissiveScale: 1.0,
    plinthEmissiveScale: 0.92,
    lockEmissiveScale: 0.95,
    pointLightScale: 0.84,
    socketGlowOpacity: 0.46,
  },
  molten: {
    ambientTint: 0xc29e88,
    ambientStrength: 0.4,
    baseColor: 0x261d19,
    baseHeight: 0.42,
    baseStrength: 0.72,
    baseRoughDelta: 0.14,
    contactAo: 0.52,
    ledgeColor: 0x4b3f39,
    ledgeStrength: 0.44,
    ledgeRoughDelta: 0.16,
    creviceStrength: 0.4,
    creviceUsesLedge: false,
    erosionStrength: 0.3,
    grainScale: 1.45,
    plinthRoughness: 0.98,
    plinthMetalness: 0.36,
    plinthEnvMap: 0.26,
    keyRoughness: 0.9,
    keyMetalness: 0.5,
    keyEnvMap: 0.34,
    socketAo: 0.48,
    keyEmissiveScale: 0.9025,
    plinthEmissiveScale: 0.85,
    lockEmissiveScale: 0.92,
    pointLightScale: 0.82,
    socketGlowOpacity: 0.44,
  },
  frost: {
    ambientTint: 0x8fb4cc,
    ambientStrength: 0.52,
    baseColor: 0x2a3f50,
    baseHeight: 0.35,
    baseStrength: 0.64,
    baseRoughDelta: -0.26,
    contactAo: 0.46,
    ledgeColor: 0x9fc0d0,
    ledgeStrength: 0.56,
    ledgeRoughDelta: -0.08,
    creviceStrength: 0.32,
    creviceUsesLedge: true,
    erosionStrength: 0.22,
    grainScale: 1.15,
    plinthRoughness: 0.76,
    plinthMetalness: 0.32,
    plinthEnvMap: 0.38,
    keyRoughness: 0.74,
    keyMetalness: 0.48,
    keyEnvMap: 0.44,
    socketAo: 0.44,
    keyEmissiveScale: 0.7396,
    plinthEmissiveScale: 0.76,
    lockEmissiveScale: 0.82,
    pointLightScale: 0.74,
    socketGlowOpacity: 0.42,
  },
  grim: {
    ambientTint: 0xa2ab96,
    ambientStrength: 0.44,
    baseColor: 0x36392c,
    baseHeight: 0.38,
    baseStrength: 0.64,
    baseRoughDelta: 0.12,
    contactAo: 0.5,
    ledgeColor: 0x6f705c,
    ledgeStrength: 0.4,
    ledgeRoughDelta: 0.14,
    creviceStrength: 0.34,
    creviceUsesLedge: false,
    erosionStrength: 0.28,
    grainScale: 1.4,
    plinthRoughness: 0.98,
    plinthMetalness: 0.3,
    plinthEnvMap: 0.18,
    keyRoughness: 0.92,
    keyMetalness: 0.46,
    keyEnvMap: 0.26,
    socketAo: 0.46,
    keyEmissiveScale: 0.81,
    plinthEmissiveScale: 0.8,
    lockEmissiveScale: 0.86,
    pointLightScale: 0.78,
    socketGlowOpacity: 0.42,
  },
  verdant: {
    ambientTint: 0x99b38c,
    ambientStrength: 0.44,
    baseColor: 0x304224,
    baseHeight: 0.44,
    baseStrength: 0.68,
    baseRoughDelta: -0.1,
    contactAo: 0.48,
    ledgeColor: 0x556c3b,
    ledgeStrength: 0.52,
    ledgeRoughDelta: 0.06,
    creviceStrength: 0.36,
    creviceUsesLedge: false,
    erosionStrength: 0.26,
    grainScale: 1.3,
    plinthRoughness: 0.9,
    plinthMetalness: 0.3,
    plinthEnvMap: 0.22,
    keyRoughness: 0.86,
    keyMetalness: 0.46,
    keyEnvMap: 0.3,
    socketAo: 0.46,
    keyEmissiveScale: 0.7744,
    plinthEmissiveScale: 0.78,
    lockEmissiveScale: 0.85,
    pointLightScale: 0.76,
    socketGlowOpacity: 0.42,
  },
  ash: {
    ambientTint: 0xb3aca2,
    ambientStrength: 0.46,
    baseColor: 0x33302d,
    baseHeight: 0.36,
    baseStrength: 0.66,
    baseRoughDelta: 0.16,
    contactAo: 0.48,
    ledgeColor: 0x8e877c,
    ledgeStrength: 0.58,
    ledgeRoughDelta: 0.2,
    creviceStrength: 0.42,
    creviceUsesLedge: true,
    erosionStrength: 0.32,
    grainScale: 1.5,
    plinthRoughness: 1.0,
    plinthMetalness: 0.26,
    plinthEnvMap: 0.14,
    keyRoughness: 0.96,
    keyMetalness: 0.42,
    keyEnvMap: 0.22,
    socketAo: 0.46,
    keyEmissiveScale: 0.8464,
    plinthEmissiveScale: 0.82,
    lockEmissiveScale: 0.88,
    pointLightScale: 0.8,
    socketGlowOpacity: 0.44,
  },
  iron: {
    ambientTint: 0xa6b2ba,
    ambientStrength: 0.38,
    baseColor: 0x4f3222,
    baseHeight: 0.36,
    baseStrength: 0.6,
    baseRoughDelta: -0.06,
    contactAo: 0.48,
    ledgeColor: 0x6f5544,
    ledgeStrength: 0.36,
    ledgeRoughDelta: 0.1,
    creviceStrength: 0.3,
    creviceUsesLedge: false,
    erosionStrength: 0.24,
    grainScale: 1.38,
    plinthRoughness: 0.86,
    plinthMetalness: 0.46,
    plinthEnvMap: 0.34,
    keyRoughness: 0.8,
    keyMetalness: 0.58,
    keyEnvMap: 0.44,
    socketAo: 0.44,
    keyEmissiveScale: 0.8836,
    plinthEmissiveScale: 0.84,
    lockEmissiveScale: 0.9,
    pointLightScale: 0.8,
    socketGlowOpacity: 0.44,
  },
  obsidian: {
    ambientTint: 0x9b8db3,
    ambientStrength: 0.48,
    baseColor: 0x1a1724,
    baseHeight: 0.38,
    baseStrength: 0.68,
    baseRoughDelta: -0.18,
    contactAo: 0.54,
    ledgeColor: 0x5c4c70,
    ledgeStrength: 0.38,
    ledgeRoughDelta: 0.04,
    creviceStrength: 0.34,
    creviceUsesLedge: false,
    erosionStrength: 0.24,
    grainScale: 1.25,
    plinthRoughness: 0.78,
    plinthMetalness: 0.44,
    plinthEnvMap: 0.38,
    keyRoughness: 0.74,
    keyMetalness: 0.54,
    keyEnvMap: 0.44,
    socketAo: 0.48,
    keyEmissiveScale: 0.8464,
    plinthEmissiveScale: 0.78,
    lockEmissiveScale: 0.86,
    pointLightScale: 0.78,
    socketGlowOpacity: 0.42,
  },
  sunken: {
    ambientTint: 0x82aaa4,
    ambientStrength: 0.48,
    baseColor: 0x1d342e,
    baseHeight: 0.46,
    baseStrength: 0.74,
    baseRoughDelta: -0.34,
    contactAo: 0.52,
    ledgeColor: 0x3c6257,
    ledgeStrength: 0.46,
    ledgeRoughDelta: -0.14,
    creviceStrength: 0.38,
    creviceUsesLedge: false,
    erosionStrength: 0.24,
    grainScale: 1.28,
    plinthRoughness: 0.74,
    plinthMetalness: 0.34,
    plinthEnvMap: 0.36,
    keyRoughness: 0.72,
    keyMetalness: 0.48,
    keyEnvMap: 0.42,
    socketAo: 0.48,
    keyEmissiveScale: 0.81,
    plinthEmissiveScale: 0.78,
    lockEmissiveScale: 0.84,
    pointLightScale: 0.78,
    socketGlowOpacity: 0.42,
  },
  fungal: {
    ambientTint: 0xa694b0,
    ambientStrength: 0.44,
    baseColor: 0x2e2336,
    baseHeight: 0.4,
    baseStrength: 0.64,
    baseRoughDelta: -0.06,
    contactAo: 0.48,
    ledgeColor: 0x6f7344,
    ledgeStrength: 0.48,
    ledgeRoughDelta: 0.14,
    creviceStrength: 0.32,
    creviceUsesLedge: true,
    erosionStrength: 0.26,
    grainScale: 1.32,
    plinthRoughness: 0.94,
    plinthMetalness: 0.28,
    plinthEnvMap: 0.2,
    keyRoughness: 0.88,
    keyMetalness: 0.46,
    keyEnvMap: 0.28,
    socketAo: 0.46,
    keyEmissiveScale: 0.8464,
    plinthEmissiveScale: 0.8,
    lockEmissiveScale: 0.86,
    pointLightScale: 0.8,
    socketGlowOpacity: 0.44,
  },
  inferno: {
    ambientTint: 0xffafa0,
    ambientStrength: 0.28,
    baseColor: 0x58131b,
    baseHeight: 0.36,
    baseStrength: 0.64,
    baseRoughDelta: -0.16,
    contactAo: 0.46,
    ledgeColor: 0xb97f75,
    ledgeStrength: 0.32,
    ledgeRoughDelta: -0.08,
    creviceStrength: 0.38,
    creviceUsesLedge: false,
    erosionStrength: 0.18,
    grainScale: 1.35,
    plinthRoughness: 0.71,
    plinthMetalness: 0.26,
    plinthEnvMap: 0.3,
    keyRoughness: 0.78,
    keyMetalness: 0.52,
    keyEnvMap: 0.36,
    socketAo: 0.42,
    keyEmissiveScale: 0.94,
    plinthEmissiveScale: 0.82,
    lockEmissiveScale: 0.95,
    pointLightScale: 0.86,
    socketGlowOpacity: 0.46,
  },
  backrooms: {
    ambientTint: 0xc8b88c,
    ambientStrength: 0.4,
    baseColor: 0x4f432c,
    baseHeight: 0.26,
    baseStrength: 0.56,
    baseRoughDelta: 0.14,
    contactAo: 0.38,
    ledgeColor: 0x9b8e6b,
    ledgeStrength: 0.36,
    ledgeRoughDelta: 0.18,
    creviceStrength: 0.22,
    creviceUsesLedge: true,
    erosionStrength: 0.2,
    grainScale: 1.2,
    plinthRoughness: 0.99,
    plinthMetalness: 0.24,
    plinthEnvMap: 0.1,
    keyRoughness: 0.94,
    keyMetalness: 0.4,
    keyEnvMap: 0.16,
    socketAo: 0.34,
    keyEmissiveScale: 0.3844,
    plinthEmissiveScale: 0.52,
    lockEmissiveScale: 0.68,
    pointLightScale: 0.48,
    socketGlowOpacity: 0.32,
  },
});

export interface KeyBiomeShaderParams {
  readonly role: KeyRelicRole;
  readonly biome: BiomeId;
  readonly floorMap: THREE.Texture | null;
  readonly detailMap: THREE.Texture | null;
  readonly projection: THREE.Vector2;
  readonly baseTone: THREE.Vector4;
  readonly baseParams: THREE.Vector4;
  readonly ledgeTone: THREE.Vector4;
  readonly ledgeParams: THREE.Vector4;
  readonly creviceParams: THREE.Vector4;
  readonly ambientTone: THREE.Vector4;
}

function registerKeyBiomeShaderFactory(registry = getShaderProgramModeRegistry()): void {
  registry.register({
    id: KEY_BIOME_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerKeyBiomeShaderFactory();
onShaderProgramModeRegistryChange(registerKeyBiomeShaderFactory);

function buildShaderParams(
  role: KeyRelicRole,
  biome: BiomeId,
  room?: KeyBiomeRoomContext,
): KeyBiomeShaderParams {
  const profile = KEY_BIOME_PROFILES[biome];
  const isPlinth = role === "plinth";
  const isLock = role === "lock";
  const floorMap = room?.floorMap ?? null;
  const detailMap = room?.detailMap ?? null;

  // Blend profile ground/ledge tones softly with the room's own extracted palette & deposit.
  const floorPalette = biomeSurfacePalette(biome, "floor");
  const baseColor = new THREE.Color(profile.baseColor).lerp(
    new THREE.Color(floorPalette.shadow),
    0.26,
  );
  const ledgeColor = new THREE.Color(profile.ledgeColor).lerp(
    new THREE.Color(deposit[biome]),
    0.22,
  );
  const ambientColor = new THREE.Color(profile.ambientTint);

  const groundWeight = KEY_BIOME_TUNING.groundContact * (isPlinth ? 1 : isLock ? 0.2 : 0.44);
  const ledgeWeight = KEY_BIOME_TUNING.ledgeDeposit * (isPlinth ? 1 : isLock ? 0.34 : 0.42);
  const creviceWeight = KEY_BIOME_TUNING.creviceDeposit * (isPlinth ? 1 : isLock ? 0.38 : 0.45);
  const grainWeight = KEY_BIOME_TUNING.microGrain * (isPlinth ? 1 : isLock ? 0.55 : 0.62);
  const roughWeight = KEY_BIOME_TUNING.roughnessShift;
  const ambientWeight = KEY_BIOME_TUNING.ambientHarmony * (isPlinth ? 1 : isLock ? 0.72 : 0.58);
  const motifPreserve = isPlinth ? 0.48 : 0.74;

  return {
    role,
    biome,
    floorMap,
    detailMap,
    projection: new THREE.Vector2(isPlinth ? 1 : isLock ? -1 : 0, profile.grainScale),
    baseTone: new THREE.Vector4(
      baseColor.r,
      baseColor.g,
      baseColor.b,
      isPlinth ? profile.baseHeight : 0.34,
    ),
    baseParams: new THREE.Vector4(
      THREE.MathUtils.clamp(profile.baseStrength * groundWeight, 0, 0.88),
      THREE.MathUtils.clamp(profile.contactAo * groundWeight, 0, 0.72),
      profile.baseRoughDelta * roughWeight,
      isPlinth
        ? THREE.MathUtils.clamp(profile.socketAo * KEY_BIOME_TUNING.socketGrounding, 0, 0.68)
        : 0,
    ),
    ledgeTone: new THREE.Vector4(
      ledgeColor.r,
      ledgeColor.g,
      ledgeColor.b,
      THREE.MathUtils.clamp(profile.ledgeStrength * ledgeWeight, 0, 0.76),
    ),
    ledgeParams: new THREE.Vector4(
      profile.ledgeRoughDelta * roughWeight,
      THREE.MathUtils.clamp(profile.erosionStrength * grainWeight, 0, 0.44),
      THREE.MathUtils.clamp(profile.ambientStrength * ambientWeight, 0, 0.65),
      motifPreserve,
    ),
    creviceParams: new THREE.Vector4(
      THREE.MathUtils.clamp(profile.creviceStrength * creviceWeight, 0, 0.55),
      profile.creviceUsesLedge ? 1 : 0,
      biome === "frost" ? 0.16 : 0.28,
      0,
    ),
    ambientTone: new THREE.Vector4(
      ambientColor.r,
      ambientColor.g,
      ambientColor.b,
      isPlinth ? 0.12 : 0.58,
    ),
  };
}

function applyBiomeEmissiveColor(
  target: THREE.Color,
  biome: BiomeId,
  baseScalar: number,
  ironBoost: boolean,
  role: KeyRelicRole,
): void {
  const mood = getDungeonMood(biome);
  const roomTint = new THREE.Color(mood.hemiSky).lerp(new THREE.Color(mood.keyColor), 0.45);
  const luma = Math.max(roomTint.r * 0.2126 + roomTint.g * 0.7152 + roomTint.b * 0.0722, 0.15);
  // Let the room light color the metal. A second strong tint in emission
  // makes the iris and rivets disappear into red-lit lock plates.
  roomTint.multiplyScalar(1 / luma).lerp(new THREE.Color(0xffffff), role === "plinth" ? 0.52 : 0.9);
  if (ironBoost) {
    // Riveted iron key/plinth is darker in albedo; keep cool forged relief readable.
    target.setRGB(
      baseScalar * 1.24 * roomTint.r,
      baseScalar * 1.32 * roomTint.g,
      baseScalar * 1.42 * roomTint.b,
    );
  } else {
    target.setRGB(baseScalar * roomTint.r, baseScalar * roomTint.g, baseScalar * roomTint.b);
  }
}

function installKeyBiomeGlsl(
  material: THREE.MeshStandardMaterial,
  params: KeyBiomeShaderParams,
): void {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  // Compact rooms omit depth. Omit unused samplers and noise work at compile time.
  const maps = Number(!!params.floorMap) + 2 * Number(!!params.detailMap);
  material.customProgramCacheKey = () => `${previousKey}:key-biome-${params.role}-${maps}`;
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    if (params.floorMap) shader.uniforms.uKeyBiomeFloor = { value: params.floorMap };
    if (params.detailMap) shader.uniforms.uKeyBiomeDetail = { value: params.detailMap };
    shader.uniforms.uKeyProjection = { value: params.projection };
    shader.uniforms.uKeyBiomeBaseTone = { value: params.baseTone };
    shader.uniforms.uKeyBiomeBaseParams = { value: params.baseParams };
    shader.uniforms.uKeyBiomeLedgeTone = { value: params.ledgeTone };
    shader.uniforms.uKeyBiomeLedgeParams = { value: params.ledgeParams };
    shader.uniforms.uKeyBiomeCreviceParams = { value: params.creviceParams };
    shader.uniforms.uKeyBiomeAmbientTone = { value: params.ambientTone };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vRelicLocalPos;
varying vec3 vRelicLocalNormal;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vRelicLocalPos = position;
vRelicLocalNormal = normalize(objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vRelicLocalPos;
varying vec3 vRelicLocalNormal;
uniform sampler2D uKeyBiomeFloor;
uniform sampler2D uKeyBiomeDetail;
uniform vec2 uKeyProjection;
uniform vec4 uKeyBiomeBaseTone;
uniform vec4 uKeyBiomeBaseParams;
uniform vec4 uKeyBiomeLedgeTone;
uniform vec4 uKeyBiomeLedgeParams;
uniform vec4 uKeyBiomeCreviceParams;
uniform vec4 uKeyBiomeAmbientTone;

float keyRelicHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float keyRelicNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(keyRelicHash(i), keyRelicHash(i + vec2(1.0, 0.0)), u.x),
    mix(keyRelicHash(i + vec2(0.0, 1.0)), keyRelicHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float relicRoughDelta = 0.0;
float relicEmissiveMask = 1.0;
float relicRelief = 1.0;
{
  vec3 rn = normalize(vRelicLocalNormal);
  vec3 ran = abs(rn);
  vec2 rTri = ran.y > 0.62 ? vRelicLocalPos.xz : (ran.x > ran.z ? vRelicLocalPos.zy : vRelicLocalPos.xy);
  vec2 rUvA = rTri * uKeyProjection.y;
  vec2 rUvB = rTri * (uKeyProjection.y * 2.45) + vec2(0.37, 0.61);
  float rDetA = ${params.detailMap ? "texture2D(uKeyBiomeDetail, rUvA).r" : "keyRelicNoise(rUvA * 4.5)"};
  float rDetB = ${params.detailMap ? "texture2D(uKeyBiomeDetail, rUvB).r" : "keyRelicNoise(rUvB * 5.2)"};
  float rGrain = clamp(rDetA * 0.62 + rDetB * 0.38, 0.0, 1.0);
  float rGrainDelta = (rGrain - 0.5) * 2.0;

  vec3 rFloorTex = ${params.floorMap ? "texture2D(uKeyBiomeFloor, rUvA * 0.72).rgb" : "uKeyBiomeBaseTone.rgb"};
  vec3 rFloorFine = ${params.floorMap ? "texture2D(uKeyBiomeFloor, rUvB * 1.15).rgb" : "rFloorTex"};
  float rFloorLuma = max(dot(rFloorTex, vec3(0.2126, 0.7152, 0.0722)), 0.01);
  float rFineLuma = max(dot(rFloorFine, vec3(0.2126, 0.7152, 0.0722)), 0.01);
  // Mean-neutral high-frequency surface grit from the actual room texture (does not darken globally).
  float rTexGrit = clamp((rFineLuma - rFloorLuma) / max(rFloorLuma, 0.14), -0.65, 0.65);
  float rCombinedGrain = clamp(rGrainDelta * 0.65 + rTexGrit * 0.85, -1.0, 1.0);
  vec3 rFloorPat = rFloorTex / max(rFloorLuma, 0.14);
  vec3 rBaseCol = clamp(uKeyBiomeBaseTone.rgb * mix(vec3(1.0), rFloorPat, 0.45) * (0.76 + 0.46 * rGrain), 0.0, 1.4);
  vec3 rLedgeCol = clamp(uKeyBiomeLedgeTone.rgb * mix(vec3(1.0), rFloorPat, 0.34) * (0.82 + 0.36 * rGrain), 0.0, 1.5);

  vec3 rSrc = diffuseColor.rgb;
  float rChroma = max(rSrc.r, max(rSrc.g, rSrc.b)) - min(rSrc.r, min(rSrc.g, rSrc.b));
  float rMotifKeep = 1.0 - smoothstep(0.14, 0.42, rChroma) * uKeyBiomeLedgeParams.w;
  float rLuma = dot(rSrc, vec3(0.2126, 0.7152, 0.0722));
  float rCrevice = 1.0 - smoothstep(0.05, 0.34, rLuma);

  float rAmbMix = uKeyBiomeLedgeParams.z * rMotifKeep * (0.58 + 0.42 * rCrevice);
  vec3 rOut = rSrc * mix(vec3(1.0), uKeyBiomeAmbientTone.rgb, rAmbMix);
  rOut *= 1.0 + rCombinedGrain * uKeyBiomeLedgeParams.y * (0.65 + 0.55 * rCrevice);

  // Carved-recess biome deposit (ash, soot, frost, algae, moss) without washing clean relief tops.
  vec3 rCreviceCol = mix(rBaseCol, rLedgeCol, uKeyBiomeCreviceParams.y);
  float rCreviceMix = clamp(rCrevice * uKeyBiomeCreviceParams.x * rMotifKeep * (0.45 + 0.55 * rGrain), 0.0, 0.62);
  rOut = mix(rOut, rCreviceCol, rCreviceMix);

  float rUpward = smoothstep(uKeyBiomeCreviceParams.z, 0.78, rn.y + rGrainDelta * 0.22);
  float rLedge = rUpward * uKeyBiomeLedgeTone.w * rMotifKeep * (0.55 + 0.45 * rGrain);
  rOut = mix(rOut, rLedgeCol, clamp(rLedge, 0.0, 0.76));

  float rBaseMask = 0.0;
  float rContactAo = 0.0;
  float rSocketAo = 0.0;
  if (uKeyProjection.x >= -0.5) {
    float rH = uKeyProjection.x > 0.5 ? vRelicLocalPos.y : (vRelicLocalPos.y + 0.42);
    float rStreak = (keyRelicNoise(vec2(rTri.x * 5.2, 0.37)) - 0.5) * 0.16;
    float rEdge = max(0.08, uKeyBiomeBaseTone.w + rGrainDelta * 0.13 + rStreak);
    rBaseMask = (1.0 - smoothstep(0.01, rEdge, rH)) * (0.62 + 0.38 * (1.0 - max(0.0, rn.y)));
    float rBaseMix = clamp(rBaseMask * uKeyBiomeBaseParams.x * rMotifKeep, 0.0, 0.86);
    rOut = mix(rOut, rBaseCol, rBaseMix);
    rContactAo = uKeyProjection.x > 0.5
      ? (1.0 - smoothstep(0.0, 0.16 + 0.05 * rGrain, rH)) * uKeyBiomeBaseParams.y
      : (1.0 - smoothstep(0.0, 0.14 + 0.03 * rGrain, rH)) * uKeyBiomeBaseParams.y * 0.42;
    if (uKeyProjection.x > 0.5) {
      float rRad = length(vRelicLocalPos.xz);
      rSocketAo = smoothstep(0.86, 0.96, vRelicLocalPos.y)
        * (1.0 - smoothstep(0.06, 0.23, rRad))
        * uKeyBiomeBaseParams.w;
    }
    rOut *= (1.0 - rContactAo) * (1.0 - rSocketAo);
  }
  diffuseColor.rgb = max(rOut, vec3(0.0));
  relicRoughDelta = rBaseMask * uKeyBiomeBaseParams.z
    + rLedge * uKeyBiomeLedgeParams.x
    + rCreviceMix * mix(uKeyBiomeBaseParams.z, uKeyBiomeLedgeParams.x, uKeyBiomeCreviceParams.y) * 0.45
    + rCombinedGrain * uKeyBiomeLedgeParams.y * 0.36;
  relicEmissiveMask = mix(1.0, uKeyBiomeAmbientTone.w, clamp(rContactAo * 1.45 + rSocketAo * 0.8, 0.0, 1.0));
  // The relief stands proud of the stone between the foot and cap.
  // Use the atlas before deposits so ash and damp streaks never glow.
  if (uKeyProjection.x > 0.5) {
    float rPanel = smoothstep(0.24, 0.32, abs(vRelicLocalPos.z))
      * (1.0 - smoothstep(0.21, 0.32, abs(vRelicLocalPos.y - 0.5)));
    relicRelief += 5.5 * rPanel * smoothstep(0.014, 0.11, rLuma);
  } else {
    // Catch bevels on the bows and teeth, keeping dark cuts and bright inlays in range.
    float rBevel = 1.0 - ran.z;
    float rMetal = 0.8 + 0.2 * smoothstep(0.012, 0.075, rLuma) + 0.32 * rBevel;
    relicRelief = rMetal / (1.0 + 2.5 * max(0.0, rLuma - 0.14));
    // The POV pass attenuates light at arm's length. Lift only the held
    // key's mapped relief, tapering out before the inset camera's usual range.
    if (uKeyProjection.x == 0.0) {
      relicRelief *= 1.0 + 2.35 * (1.0 - smoothstep(0.7, 1.22, vViewPosition.z));
    }
  }
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + relicRoughDelta, 0.24, 1.0);`,
      )
      // Apply relief before lightRoomProp adds the room's indirect light.
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance *= relicRelief;`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `totalEmissiveRadiance *= relicEmissiveMask;
#include <lights_physical_fragment>`,
      );
  };
  material.needsUpdate = true;
}

function applyKeyBiomeShader(
  material: BiomeDecorMaterial,
  params: KeyBiomeShaderParams,
): THREE.MeshStandardMaterial {
  const mode = getShaderProgramModeRegistry().mode;
  let target: BiomeDecorMaterial = material;
  if (mode === "tsl") {
    const build = requireTslBuilder<typeof import("./KeyBiomeFinish.tsl").applyKeyBiomeShaderTsl>(
      KEY_BIOME_SHADER_FACTORY_ID,
    );
    target = build(material, params);
  } else {
    installKeyBiomeGlsl(material as THREE.MeshStandardMaterial, params);
  }
  target.userData.keyBiome = params.biome;
  target.userData.keyRelicRole = params.role;
  target.userData.keyBiomeAdapted = true;
  return target as THREE.MeshStandardMaterial;
}

/**
 * Adapt a key body's local material to the active biome while preserving its
 * four distinct motifs and shared GLB maps. Chains `softenCloseLight`.
 */
export function adaptKeyMaterial(
  source: THREE.MeshStandardMaterial,
  id: KeyId,
  biome: BiomeId,
  room?: KeyBiomeRoomContext,
): THREE.MeshStandardMaterial {
  const profile = KEY_BIOME_PROFILES[biome];
  source.roughness = profile.keyRoughness;
  source.metalness = profile.keyMetalness;
  source.envMapIntensity = profile.keyEnvMap;
  // Three multiplies color by intensity. Apply the motif gain here and the
  // calibrated per-biome gain once in the animation curves.
  const baseEmissive =
    biome === "ash" && id === "crown"
      ? KEY_BIOME_TUNING.ashCrownReadability
      : KEY_BIOME_TUNING.keyReadability[id];
  applyBiomeEmissiveColor(source.emissive, biome, baseEmissive, id === "iron", "key");
  source.emissiveIntensity = keyBiomeIdleEmissive(biome, 0);
  const adapted = applyKeyBiomeShader(source, buildShaderParams("key", biome, room));
  softenCloseLight(adapted, new THREE.Uniform(0.76));
  return adapted;
}

/**
 * Adapt a pedestal's local material to the active biome with rising floor
 * deposit, ground-contact occlusion, top-ledge settling, and socket well AO.
 * Must run AFTER `lightRoomProp` so room bounce inherits weathered albedo.
 */
export function adaptPlinthMaterial(
  source: BiomeDecorMaterial,
  id: KeyId,
  biome: BiomeId,
  room?: KeyBiomeRoomContext,
): THREE.MeshStandardMaterial {
  const profile = KEY_BIOME_PROFILES[biome];
  source.roughness = profile.plinthRoughness;
  source.metalness = profile.plinthMetalness;
  source.envMapIntensity = profile.plinthEnvMap;
  const baseEmissive = 0.044 * profile.plinthEmissiveScale * KEY_BIOME_TUNING.plinthFill;
  applyBiomeEmissiveColor(source.emissive, biome, baseEmissive, id === "iron", "plinth");
  source.emissiveIntensity = 1;
  return applyKeyBiomeShader(source, buildShaderParams("plinth", biome, room));
}

/**
 * Adapt the seated lock keys on the descent gate so they match the biome and
 * read clearly on the portcullis without flat emissive cutout glare.
 */
export function adaptGateLockMaterial(
  source: THREE.MeshStandardMaterial,
  biome: BiomeId,
  room?: KeyBiomeRoomContext,
): THREE.MeshStandardMaterial {
  const profile = KEY_BIOME_PROFILES[biome];
  source.roughness = Math.min(1, profile.keyRoughness + 0.04);
  source.metalness = Math.max(0.22, profile.keyMetalness * 0.62);
  source.envMapIntensity = profile.keyEnvMap * 0.85;
  const baseEmissive = KEY_BIOME_TUNING.lockReadability * profile.lockEmissiveScale;
  applyBiomeEmissiveColor(source.emissive, biome, baseEmissive, false, "lock");
  source.emissiveIntensity = 1;
  return applyKeyBiomeShader(source, buildShaderParams("lock", biome, room));
}

/** Idle key emissive intensity: grounded close-up, gently lifted at corridor distance. */
export function keyBiomeIdleEmissive(biome: BiomeId, far: number): number {
  const scale = KEY_BIOME_PROFILES[biome].keyEmissiveScale;
  return (1.02 + 1.08 * THREE.MathUtils.clamp(far, 0, 1)) * scale;
}

/** Pickup-in-hand emissive intensity: warm tactile catch-light without blinding glare. */
export function keyBiomeHoldEmissive(
  biome: BiomeId,
  draw: number,
  catchLight: number,
  cast: number,
  rank: number,
  reduced: boolean,
): number {
  const scale = KEY_BIOME_PROFILES[biome].keyEmissiveScale;
  const final = rank === 4;
  const beat = reduced ? 0 : (final ? 1 : 0.45 + rank * 0.1) * catchLight + cast * 0.4;
  return (1.12 + draw * 0.61 + beat) * scale;
}

/** Airborne / PIP emissive intensity: readable against dark walls without overexposing. */
export function keyBiomeFlightEmissive(biome: BiomeId, air: number, seat: number): number {
  const scale = KEY_BIOME_PROFILES[biome].keyEmissiveScale;
  return (1.53 + air * (0.77 + seat * 0.35)) * scale;
}

/** Biome-calibrated local point light intensity for a standing key reliquary. */
export function keyBiomePointLightIntensity(biome: BiomeId): number {
  return 0.91 * KEY_BIOME_PROFILES[biome].pointLightScale;
}

/** Biome-calibrated socket glow opacity so the key reads as seated in stone. */
export function keyBiomeSocketGlowOpacity(biome: BiomeId): number {
  return KEY_BIOME_PROFILES[biome].socketGlowOpacity;
}
