import { spriteRelief } from "./AssetLibrary";
import { coatGLSL } from "./CreatureCoat";
import { creatureTint, roomLight } from "../systems/LivingLight";
import { PURSUER_PRESENTATION as look } from "./Pursuer";
import * as THREE from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import type { DungeonMood } from "../systems/DungeonMood";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import { ENEMY_ROSTER, type EnemyAnimationDefinition } from "./EnemySpriteAtlas";

export type EnemyBiomeTintSource = Pick<
  DungeonMood,
  "id" | "surfaceTint" | "surfaceStrength" | "keyColor" | "lanternColor"
>;

export interface EnemyBiomeMaterialPalette {
  diffuse: THREE.Color;
  lowLightFill: THREE.Color;
  tintStrength: number;
}

const ENEMY_NEUTRAL_ALBEDO = new THREE.Color(0xf2eee6);
const ENEMY_TINT_CHANNEL_FLOOR = 0.68;

/** ShaderProgramMode factory id for lit enemy billboards. */
export const ENEMY_BILLBOARD_SHADER_FACTORY_ID = "enemy-billboard";

const ENEMY_BILLBOARD_GLSL_CACHE_KEY = "enemy-billboard-instance-atlas-freeze-v6";

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerEnemyBillboardShaderFactory(
  registry = getShaderProgramModeRegistry(),
): void {
  registry.register({
    id: ENEMY_BILLBOARD_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerEnemyBillboardShaderFactory();
onShaderProgramModeRegistryChange(registerEnemyBillboardShaderFactory);

/** Keep hue while removing value differences that could crush a dark sprite atlas. */
function normalizedChroma(hex: number): THREE.Color {
  const color = new THREE.Color(hex);
  const peak = Math.max(color.r, color.g, color.b, 0.0001);
  return color.multiplyScalar(1 / peak);
}

/**
 * Restrained biome palette for enemy atlas cards.
 * Surface color has the largest weight; authored key and practical light colors
 * add the local illumination hue without turning the whole sprite emissive.
 */
export function resolveEnemyBiomeMaterialPalette(
  mood: EnemyBiomeTintSource,
): EnemyBiomeMaterialPalette {
  const surface = normalizedChroma(mood.surfaceTint);
  const keyLight = normalizedChroma(mood.keyColor);
  const practicalLight = normalizedChroma(mood.lanternColor);
  const illumination = keyLight.lerp(practicalLight, 0.62);
  const biomeColor = surface.lerp(illumination, 0.38);
  const tintStrength = THREE.MathUtils.clamp(0.18 + mood.surfaceStrength * 0.16, 0.2, 0.3);
  const diffuse = ENEMY_NEUTRAL_ALBEDO.clone().lerp(biomeColor, tintStrength);
  diffuse.r = Math.max(diffuse.r, ENEMY_TINT_CHANNEL_FLOOR);
  diffuse.g = Math.max(diffuse.g, ENEMY_TINT_CHANNEL_FLOOR);
  diffuse.b = Math.max(diffuse.b, ENEMY_TINT_CHANNEL_FLOOR);

  // The restored sheets have dark albedo. Let practical lights pull detail
  // out of the shadows without lifting every pixel with emissive colour.
  if (mood.id === "ancient" || mood.id === "frost") {
    diffuse.multiplyScalar(1 / Math.max(diffuse.r, diffuse.g, diffuse.b));
  }

  // A tiny mood-colored floor keeps shadowed pixels coherent. Scene lights
  // still provide nearly all visible illumination and preserve depth.
  const lowLightFill = illumination.lerp(surface, 0.24);
  const fillPeak = Math.max(lowLightFill.r, lowLightFill.g, lowLightFill.b, 0.0001);
  lowLightFill.multiplyScalar(0.026 / fillPeak);

  return { diffuse, lowLightFill, tintStrength };
}

type EnemyBillboardUserData = {
  creatureLight?: THREE.Color;
  enemyBounce?: { value: number };
  enemyAtlasFrame?: THREE.Vector4;
  enemyFreezeAmount?: { value: number };
  enemyBiomeMood?: string;
  enemyBiomeTintStrength?: number;
  enemyBiomeSurfaceTint?: number;
  enemyBiomeLightTint?: number;
  enemyBillboardShaderMode?: ShaderProgramMode;
} & Record<string, unknown>;

export type EnemyBillboardMaterial = (THREE.MeshStandardMaterial | MeshStandardNodeMaterial) & {
  userData: EnemyBillboardUserData;
};

export function applyEnemyBillboardUserData(
  material: EnemyBillboardMaterial,
  mood: EnemyBiomeTintSource,
  palette: EnemyBiomeMaterialPalette,
  atlasFrame: THREE.Vector4,
  freezeAmount: { value: number },
): void {
  material.name = "Lit enemy billboard material";
  material.userData.creatureLight = new THREE.Color(0);
  material.userData.enemyAtlasFrame = atlasFrame;
  material.userData.enemyFreezeAmount = freezeAmount;
  material.userData.enemyBounce = { value: 1 };
  material.userData.enemyBiomeMood = mood.id;
  material.userData.enemyBiomeTintStrength = palette.tintStrength;
  material.userData.enemyBiomeSurfaceTint = mood.surfaceTint;
  material.userData.enemyBiomeLightTint = mood.lanternColor;
}

// Only light the edge facing the source. A low vent grazes the feet,
// while a break in the vault catches the shoulders and crown.
export function shaftTint(mood: EnemyBiomeTintSource): THREE.Color {
  return mood.id === "ancient"
    ? new THREE.Color(0.16, 0.32, 0.55)
    : new THREE.Color(roomLight[mood.id].shaft).multiplyScalar(0.53);
}

export function enemyBillboardParams(
  map: THREE.Texture,
  palette: EnemyBiomeMaterialPalette,
): THREE.MeshStandardMaterialParameters {
  return {
    map,
    normalMap: spriteRelief(map),
    color: palette.diffuse,
    emissive: palette.lowLightFill,
    emissiveIntensity: 0.1,
    roughness: 0.96,
    metalness: 0,
    transparent: true,
    alphaTest: 0.14,
    depthWrite: true,
    fog: true,
    toneMapped: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  };
}

/**
 * GLSL onBeforeCompile path (WebGL default): instance atlas UV + visibility +
 * Rec.601 freeze desaturation.
 *
 * Requires geometry attributes `aEnemyVisibility` (float), `aEnemyEyes` (vec4), `aExtraEyes` (vec4), `aIris` (vec2) and `aEnemyAtlasFrame` (vec4).
 */
export function createEnemyBillboardMaterialGlsl(
  map: THREE.Texture,
  mood: EnemyBiomeTintSource,
): EnemyBillboardMaterial {
  const atlasFrame = new THREE.Vector4(0, 0, 1, 1);
  const freezeAmount = { value: 0 };
  const palette = resolveEnemyBiomeMaterialPalette(mood);
  const material = new THREE.MeshStandardMaterial(
    enemyBillboardParams(map, palette),
  ) as EnemyBillboardMaterial;
  applyEnemyBillboardUserData(material, mood, palette, atlasFrame, freezeAmount);
  material.userData.enemyBillboardShaderMode = "glsl";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEnemyAtlasFrame = { value: atlasFrame };
    shader.uniforms.uEnemyFreeze = freezeAmount;
    shader.uniforms.uBounce = material.userData.enemyBounce!;
    shader.uniforms.uShaftTint = { value: shaftTint(mood) };
    shader.uniforms.uCreature = { value: material.userData.creatureLight };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 aCoat; varying vec4 vCoat; attribute float aEnemyVisibility;\nattribute vec4 aEnemyAtlasFrame;\nattribute vec4 aEnemyEyes; attribute vec4 aExtraEyes; attribute vec2 aIris;\nvarying float vEnemyVisibility;\nvarying vec4 vEyes; varying vec4 vExtraEyes; varying vec2 vIris;\nvarying vec2 vEyePixel; varying float vCellWidth;\nuniform vec4 uEnemyAtlasFrame;",
      )
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nvMapUv = aEnemyAtlasFrame.xy + vMapUv * aEnemyAtlasFrame.zw;\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = vMapUv;\n#endif",
      )
      .replace(
        "#include <begin_vertex>",
        "vCoat=aCoat; vEnemyVisibility = aEnemyVisibility;\nvEyes=aEnemyEyes; vExtraEyes=aExtraEyes; vIris=aIris;\nvCellWidth=aEnemyAtlasFrame.z;vEyePixel=vec2(uv.x,1.0-uv.y)*160.0;\n#include <begin_vertex>",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vEnemyVisibility;\nvarying vec4 vEyes; varying vec4 vExtraEyes; varying vec2 vIris;\nvarying vec2 vEyePixel; varying float vCellWidth;\nuniform float uEnemyFreeze; uniform float uBounce; uniform vec3 uCreature;uniform vec3 uShaftTint; varying vec4 vCoat;\n" +
          coatGLSL,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 pixel=vEyePixel;
        vec2 hairUV=vMapUv;
        if(vCoat.y<0.0){
          float gust=-vCoat.y;
          float height=1.0-pixel.y/160.0;
          float drag=gust*height*(.053+.017*sin(height*51.0+gust*9.0));
          float offset=min(drag,1.0-pixel.x/160.0);
          hairUV.x+=vCellWidth*offset;
          pixel.x+=160.0*offset;
        }
        ${THREE.ShaderChunk.map_fragment.replaceAll("vMapUv", "hairUV")}`,
      )
      .replace(
        "#include <alphatest_fragment>",
        [
          "diffuseColor.a *= clamp(vEnemyVisibility, 0.0, 1.0) * smoothstep(0.50, 0.92, vViewPosition.z);",
          "#include <alphatest_fragment>",
          "diffuseColor.rgb *= mix(0.24, 1.0, smoothstep(0.65, 2.65, vViewPosition.z));",
          "vec3 enemyFur=diffuseColor.rgb; float enemyFreeze = min(vCoat.x,clamp(uEnemyFreeze, 0.0, 1.0));",
          "if (enemyFreeze > 0.001) {",
          "  float enemyGray = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));",
          "  vec3 enemyCold = mix(vec3(enemyGray), vec3(0.58, 0.74, 0.86), 0.22);",
          "  diffuseColor.rgb = mix(diffuseColor.rgb, enemyCold, enemyFreeze * 0.94);",
          "}",
          `float shade = vEyes.x == 0.0 || vEyes.y < 0.0 ? 1.0 : ${look.albedo};`,
          "diffuseColor.rgb *= shade*(1.0+min(vCoat.z,0.0)*0.94);",
        ].join("\n"),
      )
      .replace(
        "#include <emissivemap_fragment>",
        [
          THREE.ShaderChunk.emissivemap_fragment.replaceAll("vEmissiveMapUv", "hairUV"),
          `totalEmissiveRadiance *= shade;
          vec3 spark = vEyes.y < 0.0 || vEyes.x == 0.0 ? uCreature : vec3(1.0,0.002,0.001);
          float mark = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
          totalEmissiveRadiance += uCreature * shade * mark * (0.14 + 0.52 * smoothstep(0.18,0.75,mark));
          if (vEyes.x>0.0) {
            float d = min(distance(pixel,abs(vEyes.xy)),distance(pixel,abs(vEyes.zw)));
            d = min(d,1.42*min(distance(pixel,vExtraEyes.xy),distance(pixel,vExtraEyes.zw)));
            d *= ${look.eyeRadius}/max(0.1,vIris.x);
            float glow = 1.0-smoothstep(0.0,${look.eyeHalo.toFixed(2)},d);
            float core = 1.0-smoothstep(0.0,${look.eyeRadius},d);
            if(vEyes.w<0.0) totalEmissiveRadiance += vec3(1.0,0.41,0.06)*(core*8.0+glow*2.0);
            totalEmissiveRadiance += vec3(2.8,0.004,0.001)*vCoat.w*(vIris.y*(core*2.56+glow*.32));
            totalEmissiveRadiance += spark * vIris.y * (1.0-vCoat.w)* (vEyes.y < 0.0 ? 0.31 : 1.0) *(core*${look.eyePower.toFixed(2)}+glow*0.31);
          }`,
          material.normalMap
            ? `float edgeLight=max(0.0,dot(shape.xy*2.0-1.0,vShaft));
          totalEmissiveRadiance += uShaftTint*edgeLight*(1.0-smoothstep(0.52,0.77,shape.a));
          // Grazing bounce on nearby relief. Keep unlit backs dark and leave
          // the room and distant silhouettes alone.
          float nearBody = 1.0-smoothstep(3.4,6.6,vViewPosition.z);
          float bevel = 1.0-smoothstep(0.36,0.69,shape.a);
          float facing = max(0.0,dot(shape.xy*2.0-1.0,vec2(-0.54,0.84)));
          float bounce = uBounce*nearBody*(0.82+0.18*shade)*(0.56+1.06*facing+0.22*bevel);
          float closeBody = 1.0-smoothstep(0.95,2.35,vViewPosition.z);
          bounce *= 1.0+closeBody*(0.65+0.84*facing);
          vec3 bounced = (0.72+uShaftTint)*(sqrt(enemyFur)*1.16+0.022+(0.17+0.30*closeBody)*bevel*facing);
          totalEmissiveRadiance += bounce*bounced;`
            : "",
          "totalEmissiveRadiance = crust(pixel,vCoat,enemyFur,totalEmissiveRadiance);",
        ].join("\n"),
      );
    if (material.normalMap) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec2 aShaft; varying vec2 vShaft;",
        )
        .replace("#include <begin_vertex>", "vShaft=aShaft;\n#include <begin_vertex>");
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vShaft;",
      );
      // Apply the same wind and frame UV to the packed map. Roll normals past
      // grazing on the outer bevel so a light behind the card catches its rim.
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          vec4 shape = texture2D(normalMap,hairUV);
          diffuseColor.rgb *= 0.34 + 0.73 * shape.a;
          if(vEyes.x>0.0 && min(distance(pixel,abs(vEyes.xy)),distance(pixel,abs(vEyes.zw)))<2.2) roughnessFactor=0.28;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
          vec3 relief = shape.xyz*2.0-1.0;
          relief.xy *= 1.46;
          relief.z -= 0.94 * (1.0-smoothstep(0.36,0.63,shape.a));
          normal=normalize(tbn*relief);`,
        );
    }
  };
  material.customProgramCacheKey = () => ENEMY_BILLBOARD_GLSL_CACHE_KEY;
  return material;
}

/**
 * Lit enemy atlas billboard. Picks GLSL (default) or TSL from `mode`, falling
 * back to the active ShaderProgramMode registry.
 */
export function createEnemyBillboardMaterial(
  map: THREE.Texture,
  mood: EnemyBiomeTintSource,
  mode?: ShaderProgramMode,
): EnemyBillboardMaterial {
  registerEnemyBillboardShaderFactory();
  const registry = getShaderProgramModeRegistry();
  const resolved = mode ?? registry.mode;
  registry.require(ENEMY_BILLBOARD_SHADER_FACTORY_ID, resolved);

  if (resolved === "tsl") {
    const build = requireTslBuilder<
      typeof import("./EnemyBillboardMaterial.tsl").createEnemyBillboardMaterialTsl
    >(ENEMY_BILLBOARD_SHADER_FACTORY_ID);
    return build(map, mood);
  }
  return createEnemyBillboardMaterialGlsl(map, mood);
}

/** 0 = live color, 1 = fully desaturated cold freeze look. */
export function setEnemyFreezeAmount(
  material: EnemyBillboardMaterial | THREE.Material,
  amount: number,
): void {
  const freeze = material.userData.enemyFreezeAmount as { value: number } | undefined;
  if (!freeze) return;
  freeze.value = THREE.MathUtils.clamp(amount, 0, 1);
}

/** Material that stores atlas UV rect in `userData.enemyAtlasFrame`. */
export type EnemyBillboardAtlasMaterial = THREE.Material & {
  userData: { enemyAtlasFrame?: THREE.Vector4 } & Record<string, unknown>;
};

export function setEnemyBillboardFrame(
  material: EnemyBillboardAtlasMaterial,
  animation: EnemyAnimationDefinition,
  frameIndex: number,
): void {
  const frame = animation.frames[frameIndex % animation.frames.length]!;
  const target = material.userData.enemyAtlasFrame;
  if (!target) return;
  // Each batch keeps one creature. Tune its response to the room lights
  // only on the first bind, while the UV rect still spans the full sheet.
  if (target.w === 1) {
    const kind = animation.kind ?? ENEMY_ROSTER[Math.floor(frame.y / (2 * frame.h))];
    if (kind) {
      const tint = (material as EnemyBillboardMaterial).userData.creatureLight;
      tint?.setHex(creatureTint[kind]);
      if (kind === "white-eyed-shadow" && material.userData.enemyBiomeMood === "ancient") {
        // Black albedo also absorbs the torch's specular lobe. Keep the eye emission neutral.
        const lit = material as EnemyBillboardMaterial;
        lit.metalness = 1;
        lit.roughness = 1;
        lit.color.setRGB(0.35, 0.42, 0.55);
        tint?.setRGB(1, 1, 1);
      }
      if (kind === "imp" || kind === "ghost") tint?.multiplyScalar(2.8);
      if (kind === "imp") {
        // A small local fill separates narrow wings and tentacles from the
        // unlit wall. Keep the room light and the eye highlights unchanged.
        const lit = material as EnemyBillboardMaterial;
        if (lit.userData.enemyBiomeMood === "sunken") {
          lit.color.multiplyScalar(1.55);
          lit.emissive.setRGB(0.055, 0.16, 0.19);
        } else if (lit.userData.enemyBiomeMood === "molten") {
          lit.color.multiplyScalar(1.4);
          lit.emissive.setRGB(0.16, 0.09, 0.035);
        }
      }
    }
  }
  if (target.w === 1 && material.userData.enemyBiomeMood === "frost") {
    const kind = animation.kind ?? ENEMY_ROSTER[Math.floor(frame.y / (2 * frame.h))];
    if (kind === "carrion" || kind === "goblin" || kind === "ghost" || kind === "imp") {
      const lit = material as EnemyBillboardMaterial;
      lit.color.multiplyScalar(1.55);
      // Sample the same markings for the cold bounce so the outlines
      // stay dark and the ice catches light even beyond torch range.
      lit.emissiveMap = lit.map;
      lit.emissive.copy(normalizedChroma(lit.userData.enemyBiomeLightTint!));
      lit.emissiveIntensity = 0.18;
    }
  }
  target.set(
    frame.x / animation.size[0],
    1 - (frame.y + frame.h) / animation.size[1],
    frame.w / animation.size[0],
    frame.h / animation.size[1],
  );
}

/** Writes one normalized atlas rect for one enemy instance. */
export function setEnemyBillboardInstanceFrame(
  attribute: THREE.InstancedBufferAttribute | THREE.InterleavedBufferAttribute,
  instanceIndex: number,
  animation: EnemyAnimationDefinition,
  frameIndex: number,
  frame = animation.frames[frameIndex % animation.frames.length]!,
): void {
  attribute.setXYZW(
    instanceIndex,
    frame.x / animation.size[0],
    1 - (frame.y + frame.h) / animation.size[1],
    frame.w / animation.size[0],
    frame.h / animation.size[1],
  );
}

/** Soft foot shade under an enemy billboard. Shared by play + forge previews. */
export const ENEMY_CONTACT_SHADOW_Y = 0.028;

export interface EnemyContactShadowLayout {
  /** Floor lift so the disc clears the ground plane without z-fighting. */
  y: number;
  /** World X extent of the radial disc. */
  width: number;
  /** World Z extent of the radial disc. */
  depth: number;
}

/**
 * Size a ground contact shadow from body silhouette and feet elevation.
 * Grounded creatures leave a firm contact; hover / ceiling threats shrink as
 * their opaque feet rise above the floor. Visibility fades phased-out ghosts.
 */
export function resolveEnemyContactShadowLayout(input: {
  bodyWidth: number;
  lowProfile: boolean;
  /** World Y of the opaque sprite feet (not billboard center). */
  feetY: number;
  /** 0 hidden … 1 fully present (phase × spawn reveal). */
  visibility: number;
  spectral?: boolean;
}): EnemyContactShadowLayout {
  const visible = THREE.MathUtils.clamp(input.visibility, 0, 1);
  const elevation = Math.max(0, input.feetY);
  // Soft inverse falloff: low skitterers stay crisp; ceiling imps leave a small stain.
  const heightFactor = 1 / (1 + elevation * 1.35);
  const base = input.bodyWidth * (input.lowProfile ? 0.86 : 0.62);
  const spectralSoft = input.spectral ? 0.78 : 1;
  const strength = visible * heightFactor * spectralSoft;
  const width = base * strength;
  const depth = width * (input.lowProfile ? 0.72 : 0.48);
  return {
    y: ENEMY_CONTACT_SHADOW_Y,
    width,
    depth,
  };
}

/** Opaque-feet world Y from billboard center + sprite padding metrics. */
export function enemyOpaqueFeetY(
  positionY: number,
  planeHeight: number,
  bottomPaddingRatio: number,
): number {
  return positionY - planeHeight * 0.5 + bottomPaddingRatio * planeHeight;
}

export function createEnemyContactShadowMaterial(
  textureSink?: SceneTextureSink,
): THREE.MeshBasicMaterial {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;
      // Two pressure points merge under the belly, with a narrow toe edge.
      const toe = Math.hypot((Math.abs(nx) - 0.54) * 1.7, ny * 1.06);
      const belly = Math.hypot(nx, ny * 1.7);
      const alpha = Math.max(0, 1 - toe, 0.96 - belly * 0.98);
      const offset = (y * size + x) * 4;
      data[offset] = 8;
      data[offset + 1] = 7;
      data[offset + 2] = 6;
      data[offset + 3] = Math.round(alpha * alpha * (3 - 2 * alpha) * 255);
    }
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  map.name = "Enemy foot contact";
  map.needsUpdate = true;
  map.colorSpace = THREE.NoColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  textureSink?.register(map);
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.name = "Enemy contact shadow material";
  material.userData.sharedDungeonMaterial = true;
  return material;
}

export function disposeEnemyContactShadowMaterial(
  material: THREE.MeshBasicMaterial,
  textureSink?: SceneTextureSink,
): void {
  if (material.map) textureSink?.unregister(material.map);
  material.map?.dispose();
  material.dispose();
}
