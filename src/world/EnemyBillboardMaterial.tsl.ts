import { coatWGSL } from "./CreatureCoat";
/**
 * TSL / WebGPU half of the lit enemy billboard (WGP-10).
 * Loaded lazily by TslMaterialModules; the WebGL boot never imports it.
 */
import { PURSUER_PRESENTATION as look } from "./Pursuer";
import * as THREE from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  Fn,
  normalMap,
  sin,
  wgslFn,
  attribute,
  clamp,
  dot,
  distance,
  min,
  max,
  abs,
  uniform,
  select,
  smoothstep,
  vec2,
  float,
  materialColor,
  materialEmissive,
  materialOpacity,
  mix,
  positionView,
  reference,
  replaceDefaultUV,
  texture,
  uv,
  vec3,
  vec4,
} from "three/tsl";
import { registerTslBuilder } from "../systems/TslMaterialModules";
import {
  applyEnemyBillboardUserData,
  enemyBillboardParams,
  shaftTint,
  ENEMY_BILLBOARD_SHADER_FACTORY_ID,
  resolveEnemyBiomeMaterialPalette,
  type EnemyBillboardMaterial,
  type EnemyBiomeTintSource,
} from "./EnemyBillboardMaterial";

const ENEMY_BILLBOARD_TSL_CACHE_KEY = "enemy-billboard-instance-atlas-freeze-tsl-v1";
/** Rec.601 luma weights — keep literal; do not use TSL luminance(). */
const REC601_LUMA = vec3(0.299, 0.587, 0.114);

/**
 * TSL / WebGPU path: same instance atlas UV, visibility, Rec.601 freeze, and
 * emissive damp via MeshStandardNodeMaterial nodes.
 *
 * `colorNode` replaces diffuseColor, so it starts from `materialColor` (map ×
 * biome palette tint) before freeze desaturation.
 *
 * Requires geometry attributes `aEnemyVisibility` (float), `aEnemyEyes` (vec4) and `aEnemyAtlasFrame` (vec4).
 */
export function createEnemyBillboardMaterialTsl(
  map: THREE.Texture,
  mood: EnemyBiomeTintSource,
): EnemyBillboardMaterial {
  const atlasFrame = new THREE.Vector4(0, 0, 1, 1);
  const freezeAmount = { value: 0 };
  const palette = resolveEnemyBiomeMaterialPalette(mood);
  const material = new MeshStandardNodeMaterial(
    enemyBillboardParams(map, palette),
  ) as unknown as EnemyBillboardMaterial;
  applyEnemyBillboardUserData(material, mood, palette, atlasFrame, freezeAmount);
  material.userData.enemyBillboardShaderMode = "tsl";

  const nodeMaterial = material as unknown as MeshStandardNodeMaterial;
  const uEnemyFreeze = reference("value", "float", freezeAmount);
  const atlasFrameAttr = attribute<"vec4">("aEnemyAtlasFrame", "vec4");
  const visibilityAttr = attribute<"float">("aEnemyVisibility", "float");

  const coat = attribute<"vec4">("aCoat", "vec4");
  const gust = max(coat.y.negate(), 0);
  const drag = gust.mul(uv().y).mul(
    sin(uv().y.mul(51).add(gust.mul(9)))
      .mul(0.017)
      .add(0.053),
  );
  const shifted = vec2(clamp(uv().x.add(drag), 0, 1), uv().y);
  nodeMaterial.contextNode = replaceDefaultUV(() =>
    atlasFrameAttr.xy.add(shifted.mul(atlasFrameAttr.zw)),
  );

  // materialColor keeps map × biome palette (typed vec3); map alpha is separate.
  // colorNode replaces diffuseColor, so both must be rebuilt here.

  const enemyFreeze = min(coat.x, clamp(uEnemyFreeze, float(0), float(1)));
  const depth = positionView.z.negate();
  const baseRgb = vec3(materialColor).mul(smoothstep(0.65, 2.65, depth).mul(0.76).add(0.24));
  const enemyGray = dot(baseRgb, REC601_LUMA);
  const enemyCold = mix(vec3(enemyGray), vec3(0.58, 0.74, 0.86), float(0.22));
  const frozenRgb = mix(baseRgb, enemyCold, enemyFreeze.mul(0.94));
  const eyes = attribute<"vec4">("aEnemyEyes", "vec4");
  const ordinary = eyes.x.equal(0).or(eyes.y.lessThan(0));
  const shade = select(ordinary, float(1), float(look.albedo));
  const pixel = vec2(shifted.x, uv().y.oneMinus()).mul(160);
  const extra = attribute<"vec4">("aExtraEyes", "vec4");
  const iris = attribute<"vec2">("aIris", "vec2");
  const primary = min(distance(pixel, abs(eyes.xy)), distance(pixel, abs(eyes.zw)));
  const secondary = min(distance(pixel, extra.xy), distance(pixel, extra.zw)).mul(1.42);
  const d = min(primary, secondary).mul(look.eyeRadius).div(max(iris.x, 0.1));
  const glow = smoothstep(0, look.eyeHalo, d).oneMinus();
  const core = smoothstep(0, look.eyeRadius, d).oneMinus();
  const tint = uniform(material.userData.creatureLight!);
  const spark = select(ordinary, tint, vec3(1, 0.002, 0.001));
  const marked = frozenRgb.mul(shade);
  const mark = max(marked.r, max(marked.g, marked.b));
  const markings = tint
    .mul(shade)
    .mul(mark)
    .mul(smoothstep(0.18, 0.75, mark).mul(0.52).add(0.14));
  const red = spark
    .mul(select(ordinary, float(0.31), float(1)))
    .mul(select(eyes.x.greaterThan(0), core.mul(look.eyePower).add(glow.mul(0.31)), float(0)));
  const texel = texture(map, atlasFrameAttr.xy.add(shifted.mul(atlasFrameAttr.zw)));
  // The WebGPU diffuse pass otherwise washes the icy highlights toward white.
  const albedo = Fn(() => {
    if (!material.emissiveMap) return frozenRgb;
    const tint = reference("emissive", "color", material);
    return frozenRgb.mul(mix(vec3(1), tint, float(0.56)));
  })();
  const surface = albedo.mul(shade).mul(min(coat.z, 0).mul(0.94).add(1));
  let shaftLight: Node<"vec3"> = vec3(0);
  if (material.normalMap) {
    const shape = texture(
      material.normalMap,
      atlasFrameAttr.xy.add(shifted.mul(atlasFrameAttr.zw)),
    );
    const shaft = attribute<"vec2">("aShaft", "vec2");
    const edgeLight = max(float(0), dot(shape.xy.mul(2).sub(1), shaft));
    const tint = uniform(shaftTint(mood));
    shaftLight = tint.mul(edgeLight).mul(smoothstep(0.52, 0.77, shape.a).oneMinus());
    const nearBody = smoothstep(3.4, 6.6, depth).oneMinus();
    const bevel = smoothstep(0.36, 0.69, shape.a).oneMinus();
    const facing = max(float(0), dot(shape.xy.mul(2).sub(1), vec2(-0.54, 0.84)));
    const closeBody = smoothstep(0.95, 2.35, depth).oneMinus();
    const bounce = reference("value", "float", material.userData.enemyBounce!)
      .mul(nearBody)
      .mul(shade.mul(0.18).add(0.82))
      .mul(facing.mul(1.06).add(0.56).add(bevel.mul(0.22)))
      .mul(closeBody.mul(facing.mul(0.84).add(0.65)).add(1));
    const ridge = bevel.mul(facing).mul(closeBody.mul(0.3).add(0.17));
    const bounced = tint.add(0.72).mul(baseRgb.sqrt().mul(1.16).add(0.022).add(ridge));
    shaftLight = shaftLight.add(bounced.mul(bounce));
    const rim = smoothstep(0.36, 0.63, shape.a).oneMinus().mul(0.47);
    nodeMaterial.normalNode = normalMap(
      vec3(shape.xy.sub(0.5).mul(1.46).add(0.5), shape.z.sub(rim)),
    );
    nodeMaterial.roughnessNode = select(
      eyes.x.greaterThan(0).and(d.lessThan(2.2)),
      float(0.28),
      float(0.96),
    );
    nodeMaterial.colorNode = vec4(surface.mul(shape.a.mul(0.73).add(0.34)), texel.a);
  } else nodeMaterial.colorNode = vec4(surface, texel.a);
  nodeMaterial.opacityNode = materialOpacity
    .mul(clamp(visibilityAttr, float(0), float(1)))
    .mul(smoothstep(0.5, 0.92, depth));
  // Frame binding chooses the icy markings after construction. Resolve the
  // binding at graph build time, reusing the exact per-instance atlas UV.
  const emission = Fn(() => {
    if (!material.emissiveMap) return vec3(materialEmissive);
    return texel.rgb
      .mul(reference("emissive", "color", material))
      .mul(reference("emissiveIntensity", "float", material));
  })();
  const hotEyes = vec3(2.8, 0.004, 0.001).mul(
    select(eyes.x.greaterThan(0), core.mul(2.56).add(glow.mul(0.32)), float(0)),
  );
  nodeMaterial.emissiveNode = wgslFn(coatWGSL)(
    pixel,
    coat,
    baseRgb,
    emission
      .mul(shade)
      .add(shaftLight)
      .add(markings)
      .add(mix(red, hotEyes, coat.w).mul(iris.y))
      .add(
        vec3(1, 0.41, 0.06).mul(select(eyes.w.lessThan(0), core.mul(8).add(glow.mul(2)), float(0))),
      ),
  );
  nodeMaterial.customProgramCacheKey = () => ENEMY_BILLBOARD_TSL_CACHE_KEY;
  nodeMaterial.needsUpdate = true;
  return material;
}

registerTslBuilder(ENEMY_BILLBOARD_SHADER_FACTORY_ID, createEnemyBillboardMaterialTsl);
