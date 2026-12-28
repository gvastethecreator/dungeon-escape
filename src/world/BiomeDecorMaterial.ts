/**
 * Dual-mode biome decor / environment sprite treatments (WGP-16).
 *
 * GLSL keeps the historical onBeforeCompile map+fog hooks. TSL rebuilds the
 * authored-tone remap on MeshStandardNodeMaterial for the WebGPU path.
 * Both paths fade coverage after alpha testing, before the mist banks.
 */
import { surfaceResponse } from "../systems/SurfaceResponse";
import * as THREE from "three";
import type { LocalLightGrid } from "./LocalLightGrid";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import type { DungeonMood } from "../systems/DungeonMood";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import { spriteRelief } from "./AssetLibrary";
import type { WallSpriteTextures } from "./AssetLibrary";
import {
  biomeSurfacePalette,
  type BiomeSurfacePaletteRole,
} from "./BiomeSurfacePalettes.generated";
import type { BiomeSpriteDecorPlacement } from "./BiomeSpriteDecorContract";

/** ShaderProgramMode factory id for muted environment wall sprites. */
export const BIOME_MUTED_PROP_SHADER_FACTORY_ID = "biome-muted-prop";
/** ShaderProgramMode factory id for palette-integrated biome decor sprites. */
export const BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID = "biome-integrated-decor";
/** Second builder slot: floor/ceiling placements of the integrated decor. */
export const BIOME_INTEGRATED_DECOR_FLOOR_TSL_BUILDER_ID = "biome-integrated-decor:floor";
/** Wall cards need a restrained self-light floor to remain readable between torches. */
export const BIOME_WALL_DECOR_EMISSIVE_INTENSITY = 0.9;

export type BiomeDecorMaterial = THREE.MeshStandardMaterial | MeshStandardNodeMaterial;

export function registerBiomeDecorShaderFactories(registry = getShaderProgramModeRegistry()): void {
  registry.register({
    id: BIOME_MUTED_PROP_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
  registry.register({
    id: BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerBiomeDecorShaderFactories();
onShaderProgramModeRegistryChange(registerBiomeDecorShaderFactories);

export function biomeDecorTint(mood: DungeonMood, surface: BiomeSurfacePaletteRole): THREE.Color {
  return new THREE.Color(biomeSurfacePalette(mood.id, surface).propTint).lerp(
    new THREE.Color(mood.surfaceTint),
    0.16,
  );
}

/**
 * Mute bright atlas cells, then dissolve wall sprites into FogExp2 so distant
 * alpha-tested silhouettes do not punch through the exploration fog wall.
 */
export function muteBiomePropShader(shader: { fragmentShader: string }): void {
  const mapChunk = "#include <map_fragment>";
  if (shader.fragmentShader.includes(mapChunk)) {
    shader.fragmentShader = shader.fragmentShader.replace(
      mapChunk,
      `${mapChunk}
      float biomePropLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      diffuseColor.rgb = mix(vec3(biomePropLuma), diffuseColor.rgb, 0.38);
      diffuseColor.rgb *= 0.78;`,
    );
  }
  fadeDecorCoverage(shader);
}

// Colour fog alone leaves a solid silhouette when the local fill dies.
// Reveal the real masonry behind the cut-out without moving its alpha-test edge.
function fadeDecorCoverage(shader: { fragmentShader: string }): void {
  const fogChunk = "#include <fog_fragment>";
  if (!shader.fragmentShader.includes(fogChunk)) return;
  shader.fragmentShader = shader.fragmentShader.replace(
    fogChunk,
    `${fogChunk}
  #ifdef USE_FOG
    float biomePropFogVisibility = 1.0 - smoothstep(0.24, 0.62, fogFactor);
    float coverage = 1.0 - smoothstep(4.5, 11.0, vFogDepth);
    gl_FragColor.a *= biomePropFogVisibility * coverage;
  #endif`,
  );
}

/** How much of the drawn color survives, its value, and how much of its hue. */
export const BIOME_DECOR_BLEND = { weight: 0.72, value: 0.87, saturation: 0.74 } as const;
/** Ceiling cards hang flat against the dark. At the floor value they looked self-lit. */
export const BIOME_CEILING_DECOR_BLEND = { weight: 0.78, value: 0.88, saturation: 0.76 } as const;

/** Ceiling tint without most of its hue: the ochre of Ancient read as a lamp in the dark. */
export function biomeCeilingDecorTint(mood: DungeonMood): THREE.Color {
  const tint = biomeDecorTint(mood, "ceiling");
  const luma = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722;
  return tint.lerp(new THREE.Color().setScalar(luma), 0.42);
}

/** Pull authored sprite color and value toward the extracted surface palette. */
export function integrateBiomeDecorShader(
  shader: { fragmentShader: string },
  blend: { weight: number; value: number; saturation: number } = BIOME_DECOR_BLEND,
): void {
  const mapChunk = "#include <map_fragment>";
  if (shader.fragmentShader.includes(mapChunk)) {
    shader.fragmentShader = shader.fragmentShader.replace(
      mapChunk,
      `${mapChunk}
      float biomeDecorLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float biomeDecorTintLuma = max(dot(diffuse, vec3(0.2126, 0.7152, 0.0722)), 0.001);
      float biomeDecorRelativeLuma = clamp(biomeDecorLuma / biomeDecorTintLuma, 0.0, 1.0);
      // Let cracks, vents and the inside of a bell keep the painted black point.
      float biomeDecorSurfaceValue = mix(0.012, 0.82, smoothstep(0.0, 0.44, biomeDecorRelativeLuma));
      vec3 biomeDecorSurfaceTone = diffuse * biomeDecorSurfaceValue;
      diffuseColor.rgb = mix(vec3(biomeDecorLuma), diffuseColor.rgb, float(${blend.saturation}));
      diffuseColor.rgb = mix(biomeDecorSurfaceTone, diffuseColor.rgb, ${blend.weight});
      diffuseColor.rgb *= ${blend.value};
      #ifdef USE_NORMALMAP
        float height = texture2D(normalMap,vNormalMapUv).a;
        diffuseColor.rgb *= 0.55 + 0.61 * height;
        #ifdef USE_INSTANCING
          // Wall cards cast a tight offset silhouette onto the stone.
          float contact = texture2D(map, vMapUv + vec2(-0.0023,0.006)).a;
          if(diffuseColor.a < 0.08 && contact > 0.35) diffuseColor = vec4(vec3(0.0),contact*0.58);
        #endif
      #endif`,
    );
  }
  fadeDecorCoverage(shader);
}

function createWallSpriteMaterialGlsl(
  textures: WallSpriteTextures,
  mood: DungeonMood,
  roughness: number,
  opacity: number,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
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
  material.onBeforeCompile = muteBiomePropShader;
  material.customProgramCacheKey = () => "environment-sprite-muted-fog-v4";
  material.userData.depthTexture = textures.depth;
  material.userData.wallSpritePbr = true;
  material.userData.environmentSpriteTreatment = "muted-biome-fog-v4";
  material.userData.shaderProgramMode = "glsl";
  return material;
}

export function createWallSpriteMaterial(
  textures: WallSpriteTextures,
  mood: DungeonMood,
  roughness: number,
  opacity = 1,
  mode?: ShaderProgramMode,
): BiomeDecorMaterial {
  registerBiomeDecorShaderFactories();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(BIOME_MUTED_PROP_SHADER_FACTORY_ID, resolved);
  if (resolved === "tsl") {
    const build = requireTslBuilder<
      typeof import("./BiomeDecorMaterial.tsl").createWallSpriteMaterialTsl
    >(BIOME_MUTED_PROP_SHADER_FACTORY_ID);
    return build(textures, mood, roughness, opacity);
  }
  return createWallSpriteMaterialGlsl(textures, mood, roughness, opacity);
}

function createBiomeWallDecalMaterialGlsl(
  texture: THREE.Texture,
  mood: DungeonMood,
  alphaTest: number,
): THREE.MeshStandardMaterial {
  const palette = biomeSurfacePalette(mood.id, "wall");
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    normalMap: spriteRelief(texture),
    color: biomeDecorTint(mood, "wall"),
    // A trace of local colour survives outside the spill grid.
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
  if (material.normalMap) {
    material.emissive.setHex(0xe4e7ef);
    material.emissiveIntensity = 0.29;
    material.normalScale.setScalar(1.95);
    material.color.multiplyScalar(0.92);
    material.roughness = surfaceResponse[mood.id].roughness;
  }
  material.onBeforeCompile = (shader) => integrateBiomeDecorShader(shader);
  material.customProgramCacheKey = () => "biome-prop-v2-wall-integrated-v7";
  material.userData.sharedDungeonMaterial = true;
  material.userData.biomeSpriteWallDecal = true;
  material.userData.authoredColorWeight = 0.6;
  material.userData.brightness = 0.96;
  material.userData.mapBlend = "authored-v2-biome-surface-tone-v7";
  material.userData.biomeMood = mood.id;
  material.userData.biomeSurfacePalette = palette;
  material.userData.biomeSurfacePaletteRole = "wall";
  material.userData.visibilityBoost = BIOME_WALL_DECOR_EMISSIVE_INTENSITY;
  material.userData.shaderProgramMode = "glsl";
  return material;
}

export function createBiomeWallDecalMaterial(
  texture: THREE.Texture,
  mood: DungeonMood,
  alphaTest: number,
  mode?: ShaderProgramMode,
): BiomeDecorMaterial {
  registerBiomeDecorShaderFactories();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID, resolved);
  if (resolved === "tsl") {
    const build = requireTslBuilder<
      typeof import("./BiomeDecorMaterial.tsl").createBiomeWallDecalMaterialTsl
    >(BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID);
    return build(texture, mood, alphaTest);
  }
  return createBiomeWallDecalMaterialGlsl(texture, mood, alphaTest);
}

function createBiomeFloorSpriteMaterialGlsl(
  texture: THREE.Texture,
  mood: DungeonMood,
  placement: BiomeSpriteDecorPlacement,
  alphaTest: number,
): THREE.MeshStandardMaterial {
  const blend = placement === "ceiling-hanging" ? BIOME_CEILING_DECOR_BLEND : BIOME_DECOR_BLEND;
  const paletteRole: BiomeSurfacePaletteRole =
    placement === "ceiling-hanging" ? "ceiling" : "floor";
  const palette = biomeSurfacePalette(mood.id, paletteRole);
  const material = new THREE.MeshStandardMaterial({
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
  if (material.normalMap) {
    material.emissiveIntensity *= 0.18;
    material.roughness = Math.min(
      0.82,
      surfaceResponse[mood.id].roughness + (mood.id === "frost" ? 0 : 0.21),
    );
  }
  material.onBeforeCompile = (shader) => integrateBiomeDecorShader(shader, blend);
  material.customProgramCacheKey = () => `biome-prop-v2-${placement}-integrated-v7`;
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
  material.userData.shaderProgramMode = "glsl";
  return material;
}

export function createBiomeFloorSpriteMaterial(
  texture: THREE.Texture,
  mood: DungeonMood,
  placement: BiomeSpriteDecorPlacement,
  alphaTest: number,
  mode?: ShaderProgramMode,
): BiomeDecorMaterial {
  registerBiomeDecorShaderFactories();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(BIOME_INTEGRATED_DECOR_SHADER_FACTORY_ID, resolved);
  if (resolved === "tsl") {
    const build = requireTslBuilder<
      typeof import("./BiomeDecorMaterial.tsl").createBiomeFloorSpriteMaterialTsl
    >(BIOME_INTEGRATED_DECOR_FLOOR_TSL_BUILDER_ID);
    return build(texture, mood, placement, alphaTest);
  }
  return createBiomeFloorSpriteMaterialGlsl(texture, mood, placement, alphaTest);
}

export const PROP_BOUNCE_ID = "room-prop-bounce";

// The spill grid stores incident light in floor coordinates. Sample on
// the exposed side of masonry so a flush mount never samples a solid tile.
export function lightRoomProp(
  source: BiomeDecorMaterial,
  grid: LocalLightGrid,
  copy: boolean,
  chest = false,
): BiomeDecorMaterial {
  if (getShaderProgramModeRegistry().mode === "tsl") {
    return requireTslBuilder<typeof import("./BiomeDecorMaterial.tsl").lightRoomPropTsl>(
      PROP_BOUNCE_ID,
    )(source, grid, copy, chest);
  }
  const material = copy ? source.clone() : source;
  const hanging = material.userData.biomeSpritePlacement === "ceiling-hanging";
  const prepare = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prepare.call(material, shader, renderer);
    shader.uniforms.uSpill = { value: grid.map };
    shader.uniforms.uWindow = { value: grid.transform };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vProp;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvProp = cameraPosition + mvPosition.xyz * mat3(viewMatrix);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vProp; uniform sampler2D uSpill; uniform vec3 uWindow;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 face = normal * mat3(viewMatrix);
        vec2 at = (vProp.xz + face.xz * 0.23 - uWindow.xy) * uWindow.z;
        vec3 incident = texture2D(uSpill,at).rgb;
        float lift = 1.0 - 0.64 * smoothstep(1.2,4.4,vProp.y);
        vec3 pigment = ${chest ? "diffuseColor.rgb * 1.68" : "sqrt(max(diffuseColor.rgb,vec3(0.0)))"};
        float facing = 0.71 + dot(face,vec3(0.16,0.29,-0.11));
        vec3 sky = vec3(0.017,0.021,0.025) * ${hanging ? "9.0" : material.userData.biomeSpriteWallDecal ? "7.2" : "1.0"};
        // Only light from a nearby source travels across the room.
        // Keep the unlit sky term and self-emission at their old range.
        float reach = 1.0 - smoothstep(${chest ? "6.0" : "4.5"}, 10.5, length(vViewPosition));
        // The POV pass rolls off direct torch light at arm's length. Keep indirect grain visible.
        ${chest ? "float relief = 1.0 + 3.8 * smoothstep(0.2,0.37,vViewPosition.z) * (1.0-smoothstep(0.68,1.57,vViewPosition.z));" : ""}
        totalEmissiveRadiance *= reach;
        float bounce = (1.0 - smoothstep(11.5,16.0,length(vViewPosition))) * (1.0+3.2*smoothstep(4.5,10.5,length(vViewPosition)));
        totalEmissiveRadiance += pigment * (sky * reach + incident * (${chest ? "0.86" : copy ? "0.37" : hanging ? "0.26" : "0.92"} * lift * bounce)) * facing;
        ${chest ? "totalEmissiveRadiance *= relief;" : ""}`,
      );
  };
  material.customProgramCacheKey = () => key + (chest ? "-chest-bounce" : "-bounce");
  return material;
}
