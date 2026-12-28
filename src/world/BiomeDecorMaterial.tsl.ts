/**
 * TSL / WebGPU half of the biome decor treatments (WGP-16).
 * Loaded lazily by TslMaterialModules; the WebGL boot never imports it.
 */
import { surfaceResponse } from "../systems/SurfaceResponse";
import * as THREE from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  clamp,
  dot,
  float,
  materialColor,
  materialEmissive,
  diffuseColor,
  output,
  densityFogFactor,
  normalWorld,
  positionWorld,
  positionView,
  sqrt,
  max,
  mix,
  smoothstep,
  texture,
  uniform,
  vec3,
  vec4,
  vec2,
  uv,
  select,
} from "three/tsl";
import type { DungeonMood } from "../systems/DungeonMood";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import { spriteRelief } from "./AssetLibrary";
import type { WallSpriteTextures } from "./AssetLibrary";
import {
  PROP_BOUNCE_ID,
  type BiomeDecorMaterial,
  BIOME_CEILING_DECOR_BLEND,
  BIOME_DECOR_BLEND,
  biomeCeilingDecorTint,
  biomeDecorTint,
  BIOME_INTEGRATED_DECOR_FLOOR_TSL_BUILDER_ID,
  BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID,
  BIOME_MUTED_PROP_SHADER_FACTORY_ID,
  BIOME_WALL_DECOR_EMISSIVE_INTENSITY,
} from "./BiomeDecorMaterial";
import type { BiomeSpriteDecorPlacement } from "./BiomeSpriteDecorContract";
import {
  biomeSurfacePalette,
  type BiomeSurfacePaletteRole,
} from "./BiomeSurfacePalettes.generated";

// Apply coverage to the fogged output, after the cut-out has passed alphaTest.
function fadeDecorCoverage(material: MeshStandardNodeMaterial): void {
  const density = uniform(0).onRenderUpdate(({ scene }) =>
    scene?.fog instanceof THREE.FogExp2 ? scene.fog.density : 0,
  );
  const visibility = smoothstep(0.24, 0.62, densityFogFactor(density)).oneMinus();
  const coverage = smoothstep(4.5, 11, positionView.z.negate()).oneMinus();
  material.outputNode = vec4(output.rgb, output.a.mul(visibility).mul(coverage));
}

/** Rec.601 — mute path matches the historical GLSL wall-sprite treatment. */
const REC601_LUMA = vec3(0.299, 0.587, 0.114);
/** Rec.709 — integrate path matches the authored-tone GLSL remap. */
const REC709_LUMA = vec3(0.2126, 0.7152, 0.0722);

/**
 * `colorNode` replaces the whole diffuseColor, alpha included. These sprites are
 * alpha-tested cut-outs, so the map alpha has to be carried through or every
 * decal renders as an opaque quad.
 */
function applyMutedPropTslColor(material: MeshStandardNodeMaterial, map: THREE.Texture): void {
  fadeDecorCoverage(material);
  const baseRgb = vec3(materialColor);
  const luma = dot(baseRgb, REC601_LUMA);
  const muted = mix(vec3(luma), baseRgb, float(0.38)).mul(0.78);
  material.colorNode = vec4(muted, texture(map).a);
}

function applyIntegratedDecorTslColor(
  material: MeshStandardNodeMaterial,
  map: THREE.Texture,
  mood: DungeonMood,
  wall: boolean,
  blend: { weight: number; value: number; saturation: number } = BIOME_DECOR_BLEND,
): void {
  fadeDecorCoverage(material);
  // materialColor already includes map × material.color (palette tint = GLSL `diffuse`).
  const sampled = vec3(materialColor);
  const tint = uniform(material.color) as any;
  const decorLuma = dot(sampled, REC709_LUMA);
  const tintLuma = max(dot(tint, REC709_LUMA), float(0.001));
  const relative = clamp(decorLuma.div(tintLuma), float(0), float(1));
  const surfaceValue = mix(
    float(0.32),
    float(0.82),
    smoothstep(float(0.08), float(0.92), relative),
  );
  const surfaceTone = tint.mul(surfaceValue);
  const authored = mix(vec3(decorLuma), sampled, float(blend.saturation));
  const integrated = mix(surfaceTone, authored, float(blend.weight)).mul(blend.value);
  if (material.normalMap) {
    const height = texture(material.normalMap).a;
    if (wall) {
      material.emissive.setHex(0xe4e7ef);
      material.emissiveIntensity = 0.29;
      material.normalScale.setScalar(1.95);
      material.color.multiplyScalar(0.92);
    } else material.emissiveIntensity *= 0.18;
    const finish = surfaceResponse[mood.id].roughness;
    material.roughness = wall || mood.id === "frost" ? finish : Math.min(0.82, finish + 0.21);
    const alpha = texture(map).a;
    const painted = vec4(integrated.mul(height.mul(0.61).add(0.55)), alpha);
    const contact = texture(map, uv().add(vec2(-0.0023, 0.006))).a;
    material.colorNode = wall
      ? select(
          alpha.lessThan(0.08).and(contact.greaterThan(0.35)),
          vec4(vec3(0), contact.mul(0.58)),
          painted,
        )
      : painted;
  } else material.colorNode = vec4(integrated, texture(map).a) as any;
}

export function createWallSpriteMaterialTsl(
  textures: WallSpriteTextures,
  mood: DungeonMood,
  roughness: number,
  opacity: number,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    map: textures.albedo,
    normalMap: textures.normal,
    roughnessMap: textures.rough,
    color: new THREE.Color(mood.surfaceTint).lerp(new THREE.Color(0xffffff), 0.72),
    transparent: true,
    opacity: Math.min(opacity, 0.9),
    alphaTest: opacity < 1 ? 0.16 : 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    roughness: THREE.MathUtils.clamp(roughness, 0.78, 1),
    metalness: 0,
    envMapIntensity: THREE.MathUtils.clamp(mood.environmentIntensity * 1.1, 0.08, 0.32),
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.normalScale.set(0.24, 0.24);
  applyMutedPropTslColor(material, textures.albedo);
  material.customProgramCacheKey = () => "environment-sprite-muted-tsl-v1";
  material.userData.depthTexture = textures.depth;
  material.userData.wallSpritePbr = true;
  material.userData.environmentSpriteTreatment = "muted-biome-fog-v4";
  material.userData.shaderProgramMode = "tsl";
  material.needsUpdate = true;
  return material;
}

export function createBiomeWallDecalMaterialTsl(
  texture: THREE.Texture,
  mood: DungeonMood,
  alphaTest: number,
): MeshStandardNodeMaterial {
  const palette = biomeSurfacePalette(mood.id, "wall");
  const material = new MeshStandardNodeMaterial({
    map: texture,
    normalMap: spriteRelief(texture),
    color: biomeDecorTint(mood, "wall"),
    emissive: new THREE.Color(mood.surfaceTint).multiplyScalar(0.09),
    emissiveMap: texture,
    emissiveIntensity: BIOME_WALL_DECOR_EMISSIVE_INTENSITY,
    transparent: true,
    opacity: 1,
    alphaTest,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: THREE.MathUtils.clamp(mood.environmentIntensity, 0.08, 0.28),
    fog: true,
  });
  material.toneMapped = true;
  applyIntegratedDecorTslColor(material, texture, mood, true);
  material.customProgramCacheKey = () => "biome-prop-v2-tsl-wall-integrated-v2";
  material.userData.sharedDungeonMaterial = true;
  material.userData.biomeSpriteWallDecal = true;
  material.userData.authoredColorWeight = 0.6;
  material.userData.brightness = 0.96;
  material.userData.mapBlend = "authored-v2-biome-surface-tone-v7";
  material.userData.biomeMood = mood.id;
  material.userData.biomeSurfacePalette = palette;
  material.userData.biomeSurfacePaletteRole = "wall";
  material.userData.visibilityBoost = BIOME_WALL_DECOR_EMISSIVE_INTENSITY;
  material.userData.shaderProgramMode = "tsl";
  material.needsUpdate = true;
  return material;
}

export function createBiomeFloorSpriteMaterialTsl(
  texture: THREE.Texture,
  mood: DungeonMood,
  placement: BiomeSpriteDecorPlacement,
  alphaTest: number,
): MeshStandardNodeMaterial {
  const blend = placement === "ceiling-hanging" ? BIOME_CEILING_DECOR_BLEND : BIOME_DECOR_BLEND;
  const paletteRole: BiomeSurfacePaletteRole =
    placement === "ceiling-hanging" ? "ceiling" : "floor";
  const palette = biomeSurfacePalette(mood.id, paletteRole);
  const material = new MeshStandardNodeMaterial({
    map: texture,
    normalMap: spriteRelief(texture),
    color:
      placement === "ceiling-hanging"
        ? biomeCeilingDecorTint(mood)
        : biomeDecorTint(mood, paletteRole),
    emissive: new THREE.Color(placement === "ceiling-hanging" ? 0xffffff : palette.base),
    emissiveMap: texture,
    emissiveIntensity: placement === "ceiling-hanging" ? 0 : 0.045,
    transparent: true,
    opacity: 1,
    alphaTest,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: THREE.MathUtils.clamp(mood.environmentIntensity * 0.8, 0.06, 0.22),
    fog: true,
  });
  material.toneMapped = true;
  applyIntegratedDecorTslColor(material, texture, mood, false, blend);
  material.customProgramCacheKey = () => `biome-prop-v2-tsl-${placement}-integrated-v2`;
  material.userData.sharedDungeonMaterial = true;
  material.userData.biomeSpritePlacement = placement;
  material.userData.biomeSpriteBillboard = "yaw-to-player";
  material.userData.authoredColorWeight = blend.weight;
  material.userData.brightness = blend.value;
  material.userData.mapBlend = "authored-v2-biome-surface-tone-v7";
  material.userData.biomeMood = mood.id;
  material.userData.biomeSurfacePalette = palette;
  material.userData.biomeSurfacePaletteRole = paletteRole;
  material.userData.visibilityBoost = 0.06;
  material.userData.shaderProgramMode = "tsl";
  material.needsUpdate = true;
  return material;
}

registerTslBuilder(BIOME_MUTED_PROP_SHADER_FACTORY_ID, createWallSpriteMaterialTsl);
registerTslBuilder(BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID, createBiomeWallDecalMaterialTsl);
registerTslBuilder(BIOME_INTEGRATED_DECOR_FLOOR_TSL_BUILDER_ID, createBiomeFloorSpriteMaterialTsl);

export function lightRoomPropTsl(
  source: BiomeDecorMaterial,
  grid: import("./LocalLightGrid").LocalLightGrid,
  copy: boolean,
  chest = false,
) {
  const material = copy ? new MeshStandardNodeMaterial() : (source as MeshStandardNodeMaterial);
  if (copy)
    THREE.MeshStandardMaterial.prototype.copy.call(material, source as THREE.MeshStandardMaterial);
  const window = uniform(grid.transform);
  const at = positionWorld.xz.add(normalWorld.xz.mul(0.23)).sub(window.xy).mul(window.z);
  const incident = texture(grid.map, at).rgb;
  const lift = smoothstep(1.2, 4.4, positionWorld.y).mul(0.64).oneMinus();
  const pigment = chest ? diffuseColor.rgb.mul(1.68) : sqrt(max(diffuseColor.rgb, vec3(0)));
  const facing = dot(normalWorld, vec3(0.16, 0.29, -0.11)).add(0.71);
  const hanging = material.userData.biomeSpritePlacement === "ceiling-hanging";
  const sky = vec3(0.017, 0.021, 0.025).mul(
    hanging ? 0 : material.userData.biomeSpriteWallDecal ? 5.4 : 1,
  );
  const reach = smoothstep(chest ? 6 : 4.5, 10.5, positionView.length()).oneMinus();
  const bounce = smoothstep(11.5, 16, positionView.length())
    .oneMinus()
    .mul(smoothstep(4.5, 10.5, positionView.length()).mul(3.2).add(1));
  // Match the indirect chest relief at arm's length in lightRoomProp.
  const depth = positionView.z.negate();
  const relief = chest
    ? smoothstep(0.2, 0.37, depth)
        .mul(smoothstep(0.68, 1.57, depth).oneMinus())
        .mul(3.8)
        .add(1)
    : 1;
  material.emissiveNode = materialEmissive
    .mul(reach)
    .add(
      pigment
        .mul(
          sky.mul(reach).add(
            incident
              .mul(bounce)
              .mul(lift)
              .mul(chest ? 0.86 : copy ? 0.37 : hanging ? 0.26 : 0.92),
          ),
        )
        .mul(facing),
    )
    .mul(relief);
  return material;
}
registerTslBuilder(PROP_BOUNCE_ID, lightRoomPropTsl);
