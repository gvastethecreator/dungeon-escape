import type { FloorWear } from "./FloorWear";
import type { LocalLightGrid } from "./LocalLightGrid";
import { floodLevel } from "./SunkenDetail";
/**
 * TSL / WebGPU half of the dungeon surface treatment (WGP-09).
 * Loaded lazily by TslMaterialModules so the WebGL boot never pulls
 * `three/webgpu` into its critical path.
 */
import {
  Fn,
  If,
  positionLocal,
  vec3,
  Loop,
  abs,
  attribute,
  dot,
  float,
  floor,
  fract,
  materialColor,
  materialEmissive,
  uniform,
  texture,
  vec4,
  mix,
  min,
  normalMap,
  normalView,
  materialRoughness,
  clamp,
  max,
  normalize,
  normalWorld,
  positionWorld,
  positionView,
  replaceDefaultUV,
  select,
  sin,
  smoothstep,
  uv,
  vec2,
} from "three/tsl";
import type { MeshStandardNodeMaterial, Node } from "three/webgpu";

import { registerTslBuilder } from "../systems/TslMaterialModules";
import {
  DUNGEON_SURFACE_SHADER_FACTORY_ID,
  DUNGEON_SURFACE_WORLD_UV_SCALE,
  FLOOR_UV_SCALE,
} from "./TextureTreatment";

const DUNGEON_SURFACE_TSL_CACHE_KEY = "dungeon-surface-tsl-v2";

/**
 * Literal port of the GLSL bfHash21 / bfValueNoise / bfFbm helpers.
 * Intentionally not mx_fractal_noise — keep the authored hash/value FBM.
 * Fn arg types are intentionally loose: @types/three TSL ProxiedTuple inference
 * rejects valid node graphs that three accepts at runtime.
 */
const bfHash21 = /*@__PURE__*/ Fn(([p]: [any]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
});

const bfValueNoise = /*@__PURE__*/ Fn(([p]: [any]) => {
  const i = floor(p);
  const f = fract(p);
  const u = vec2(f.mul(f).mul(float(3).sub(f.mul(2))));
  const a = bfHash21(i);
  const b = bfHash21(i.add(vec2(1, 0)));
  const c = bfHash21(i.add(vec2(0, 1)));
  const d = bfHash21(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

const bfFbm = /*@__PURE__*/ Fn(([pInput]: [any]) => {
  const p = vec2(pInput).toVar();
  const v = float(0).toVar();
  const amp = float(0.5).toVar();
  Loop(3, () => {
    v.addAssign(amp.mul(bfValueNoise(p)));
    p.assign(p.mul(2.13).add(vec2(17.3, 9.1)));
    amp.mulAssign(0.5);
  });
  return v;
});

function dungeonSurfaceMacroVariation(material: MeshStandardNodeMaterial) {
  const bfAn = abs(normalize(normalWorld));
  // Project along the dominant axis so walls/floors/ceilings all vary in-plane.
  const bfQ = select(
    bfAn.y.greaterThan(0.6),
    vec2(positionWorld.x, positionWorld.z),
    select(
      bfAn.x.greaterThan(bfAn.z),
      vec2(positionWorld.z, positionWorld.y),
      vec2(positionWorld.x, positionWorld.y),
    ),
  );
  const bfMacro = material.aoMap ? bfValueNoise(bfQ.mul(0.33)).mul(0.875) : bfFbm(bfQ.mul(0.33));
  const bfVar = mix(float(0.69), float(1.22), bfMacro).toVar();
  // Damp grime band where vertical masonry meets the floor.
  const bfGrime = float(1)
    .sub(smoothstep(0.04, 1.1, positionWorld.y))
    .mul(float(1).sub(bfAn.y));
  bfVar.mulAssign(float(1).sub(bfGrime.mul(0.3)));
  if (material.aoMap) {
    const relief = texture(
      material.aoMap,
      uv().add(attribute("aTileUvOffset", "vec2")).mul(DUNGEON_SURFACE_WORLD_UV_SCALE),
    ).r;
    bfVar.mulAssign(smoothstep(0.19, 0.72, relief).mul(0.56).add(0.46));
    const nearWall = bfAn.y
      .oneMinus()
      .mul(smoothstep(0.45, 2.35, positionView.z.negate()).oneMinus());
    const pit = texture(
      material.aoMap,
      uv()
        .add(attribute("aTileUvOffset", "vec2"))
        .mul(DUNGEON_SURFACE_WORLD_UV_SCALE * 5),
    ).r;
    bfVar.mulAssign(nearWall.mul(pit.sub(0.52)).mul(0.52).add(1));
    const skirting = smoothstep(0.1, 0.13, positionWorld.y).oneMinus();
    bfVar.mulAssign(skirting.mul(bfAn.y.oneMinus()).mul(0.62).oneMinus());
  }
  // Door frames share the material. Their geometry has no masonry weathering.
  const wear = Fn((builder) =>
    builder.geometry.hasAttribute("aWallWear") ? attribute("aWallWear", "vec2") : vec2(0),
  )();
  const tint = vec3(bfVar).toVar();
  If(wear.x.notEqual(0), () => {
    const y = positionWorld.y;
    const streak = bfValueNoise(
      vec2(bfQ.x.mul(5.7).add(dot(bfAn.xz, positionWorld.xz)), y.mul(0.54)),
    ).toVar();
    If(wear.x.lessThan(-1.5), () => {
      const seam = abs(fract(bfQ.x.mul(1.72).add(streak.mul(0.012))).sub(0.5));
      const weave = abs(fract(bfQ.mul(vec2(8, 6))).sub(0.5));
      const printWear = smoothstep(0.04, 0.14, abs(weave.x.add(weave.y).sub(0.5)));
      const stain = bfValueNoise(bfQ.mul(vec2(13, 2.7)));
      tint.mulAssign(
        printWear
          .mul(0.23)
          .add(0.42)
          .add(stain.mul(0.28))
          .mul(smoothstep(0.003, 0.021, seam).mul(0.42).add(0.58)),
      );
    });
    const pool = smoothstep(0.2, 0.76, bfMacro.add(streak.mul(0.32))).toVar();
    const damp = smoothstep(
      0.12,
      min(2, abs(wear.x)).mul(0.43).add(0.92),
      y.add(0.65).sub(pool.mul(0.97)),
    ).oneMinus();
    If(wear.x.greaterThan(2.5), () => {
      const dy = y.sub(floodLevel).add(streak.sub(0.5).mul(0.09)).add(bfMacro.sub(0.5).mul(0.065));
      const crust = smoothstep(0.012, 0.056, abs(dy))
        .oneMinus()
        .mul(smoothstep(0.16, 0.68, streak));
      const wet = smoothstep(-0.13, 0.014, dy).oneMinus();
      tint.mulAssign(
        vec3(1)
          .sub(vec3(0.58, 0.33, 0.45).mul(wet))
          .add(vec3(1.54, 0.95, 0.53).mul(crust)),
      );
      const silt = smoothstep(0.05, pool.mul(0.18).add(0.12), y)
        .oneMinus()
        .mul(smoothstep(0.24, 0.81, streak));
      tint.mulAssign(vec3(1).add(vec3(1.85, 0.22, -0.36).mul(silt)));
    });
    const patina = select(
      wear.x.lessThan(0),
      vec3(0.61, 0.48, 0.42),
      select(wear.x.greaterThan(1), vec3(0.27, 0.79, 0.44), vec3(0.56, 0.72, 0.33)),
    );
    const salt = smoothstep(2, 4.3, y.add(streak))
      .mul(smoothstep(0.45, 0.91, streak))
      .mul(pool.mul(0.82).oneMinus());
    const soot = wear.y
      .mul(smoothstep(1.54, 2.03, y))
      .mul(smoothstep(2.46, 4.21, y).oneMinus())
      .mul(
        smoothstep(
          0.03,
          y.mul(0.12).add(0.17),
          abs(positionLocal.x.add(streak.mul(0.13)).sub(0.065)),
        ).oneMinus(),
      );
    tint.mulAssign(
      mix(vec3(1), patina, damp.mul(pool))
        .mul(vec3(0.39, 0.31, 0.18).mul(salt).add(1))
        .mul(soot.mul(streak.mul(0.36).add(0.52)).oneMinus()),
    );
  });
  return vec4(tint, bfVar);
}

/** Keep the slope, the pigment and the puddle reflection on the same grains. */
function floorResponse(material: MeshStandardNodeMaterial, wear: FloorWear, address: Node<"vec2">) {
  const p = positionWorld.xz;
  const field = texture(wear.mask, p.mul(uniform(wear.scale)).add(0.5));
  const rock = texture(wear.grain, vec2(dot(p, vec2(0.11, -0.074)), dot(p, vec2(0.074, 0.11)))).a;
  const finish = uniform(wear.finish);
  const grain = texture(
    wear.grain,
    vec2(p.x, p.y.negate().div(finish.w)).mul(0.51).add(rock.mul(0.15)),
  );
  const closeUp = smoothstep(2.6, 9.5, positionView.z.negate()).oneMinus();
  const relief = Fn(() => (material.aoMap ? texture(material.aoMap, address).r : float(0.52)))();
  const grit = grain.b.sub(grain.a.mul(0.83)).sub(0.085);
  const mottling = rock.sub(0.5).mul(0.86).add(grain.a.sub(0.5).mul(0.55)).add(grit.mul(0.67));
  const edge = smoothstep(0.02, 0.89, field.r.add(mottling.mul(0.69)));
  const contact = smoothstep(0.68, 1, field.r);
  const worn = smoothstep(0.03, 0.87, field.g.add(mottling.mul(0.62))).mul(edge.oneMinus());
  const crust = smoothstep(
    0.23,
    0.6,
    field.r.mul(0.46).add(mottling).add(float(0.52).sub(relief).mul(0.68)),
  ).mul(worn.mul(0.78).oneMinus());
  const water = smoothstep(
    0.37,
    0.56,
    field.b.mul(0.66).sub(mottling.mul(1.21)).add(float(0.52).sub(relief).mul(0.41)),
  ).mul(finish.y);
  const pores = finish.x
    .mul(crust.mul(0.44).add(1).sub(worn.mul(0.36)).sub(water.mul(0.78)))
    .mul(closeUp);
  const tone = mix(
    vec3(1),
    uniform(wear.threshold).rgb.div(max(uniform(material.color).rgb, vec3(0.001))),
    smoothstep(0, 0.78, field.a),
  )
    .mul(mix(vec3(1), uniform(wear.deposit), min(1, crust.mul(0.88).add(edge.mul(0.47)))))
    .mul(worn.mul(0.37).add(0.92).add(mottling.mul(0.38)).add(grit.mul(pores).mul(1.14)))
    .mul(edge.mul(0.47).oneMinus())
    .mul(contact.mul(0.69).oneMinus())
    .mul(water.mul(0.26).oneMinus())
    .mul(smoothstep(0.17, 0.73, relief).mul(0.7).add(0.38));
  const rough = clamp(
    materialRoughness
      .add(edge.mul(0.17))
      .add(crust.mul(0.19))
      .sub(worn.mul(finish.z))
      .sub(water.mul(0.33))
      .add(grit.mul(0.11)),
    0.32,
    1,
  );
  const slope = Fn(() => {
    if (!material.normalMap) return vec3(0, 0, 1);
    const source = texture(material.normalMap, address).xyz.mul(2).sub(1);
    return vec3(
      source.xy
        .mul(uniform(material.normalScale))
        .mul(water.mul(0.6).oneMinus())
        .add(grain.rg.sub(0.5).mul(pores)),
      source.z,
    );
  })();
  material.normalNode = Fn(() =>
    material.normalMap ? normalMap(slope.mul(0.5).add(0.5)) : normalView,
  )();
  material.roughnessNode = rough;
  return { tone, rough, slope };
}

/**
 * TSL / WebGPU path: same tile UV offset, literal FBM macro variation, and floor
 * grime band via MeshStandardNodeMaterial nodes.
 *
 * Requires geometry attribute `aTileUvOffset` (InstancedBufferAttribute, vec2).
 */
export function enableDungeonSurfaceShaderTsl(
  material: MeshStandardNodeMaterial,
  grid?: LocalLightGrid,
  floorWear?: FloorWear,
): void {
  if (material.userData.dungeonSurfaceShader) return;
  material.userData.dungeonSurfaceShader = true;
  material.userData.dungeonSurfaceShaderMode = "tsl";

  const tileUvOffset = attribute("aTileUvOffset", "vec2" as const);
  const uvScale = float(floorWear ? FLOOR_UV_SCALE : DUNGEON_SURFACE_WORLD_UV_SCALE);

  // Match GLSL: (mapUv + aTileUvOffset) * world scale on map/normal/rough/metal/ao.
  // Missing `aTileUvOffset` generates a vec2(0) constant in r185 AttributeNode.
  // Room surface maps keep identity repeat/offset, so pre-transform UV replacement matches.
  const origin = floorWear
    ? tileUvOffset.add(attribute("aFloorShear", "vec2").mul(uv().yx))
    : tileUvOffset;
  const address = uv().add(origin).mul(uvScale);
  material.contextNode = replaceDefaultUV(() => address);
  // colorNode replaces NodeMaterial's default diffuse path. `materialColor`
  // already samples `material.map` × `material.color` (MaterialNode.COLOR).
  const floor = floorWear && floorResponse(material, floorWear, address);
  const base = floor
    ? materialColor.mul(vec4(floor.tone, 1))
    : Fn(() => materialColor.mul(dungeonSurfaceMacroVariation(material)))();
  if (grid) {
    const window = uniform(grid.transform);
    const uvLight = positionWorld.xz.add(normalWorld.xz.mul(0.18)).sub(window.xy).mul(window.z);
    const spill = texture(grid.map, uvLight);
    const stone = base.rgb.mul(spill.a.mul(0.78).oneMinus());
    const wetMask = Fn(() => {
      if (!material.aoMap || !material.roughnessMap) return float(0);
      return smoothstep(
        0.36,
        0.64,
        floor?.rough ??
          texture(material.roughnessMap, uv().add(tileUvOffset).mul(uvScale)).g.mul(
            material.roughness,
          ),
      ).oneMinus();
    })();
    material.colorNode = vec4(stone.mul(wetMask.mul(0.39).oneMinus()), 1);
    const heightFade = smoothstep(1.2, 4.4, positionWorld.y).mul(0.64).oneMinus();
    material.emissiveNode = Fn(() => {
      const energy = stone
        .mul(spill.rgb.mul(smoothstep(vec3(0), vec3(0.031), spill.rgb).mul(0.78).add(0.22)))
        .mul(smoothstep(5, 12, positionView.z.negate()).mul(13).add(4))
        .mul(heightFade);
      if (!material.aoMap || !material.roughnessMap || !material.normalMap)
        return materialEmissive.add(energy);
      const bounce = materialEmissive.add(
        energy.mul(
          mix(
            float(0.58),
            mix(float(1.08), float(0.74), abs(normalWorld.y)),
            smoothstep(1.45, 3.1, positionView.z.negate()),
          ),
        ),
      );
      const plane = smoothstep(0.05, 0.15, positionWorld.y).oneMinus();
      const slope =
        floor?.slope.xy ??
        texture(material.normalMap, uv().add(tileUvOffset).mul(uvScale)).xy.mul(2).sub(1);
      const reflected = texture(grid.reflection, uvLight.add(slope.mul(window.z).mul(0.74)));
      const facets = smoothstep(0.095, 0.31, abs(slope.x.add(slope.y.mul(0.55)))).add(0.035);
      const wetStone = plane.mul(wetMask).mul(spill.a.oneMinus());
      const response = mix(facets, facets.mul(0.29).add(0.135), reflected.a);
      return bounce.add(reflected.rgb.mul(wetStone.mul(response).mul(1.85)));
    })();
  } else material.colorNode = base;
  material.customProgramCacheKey = () =>
    DUNGEON_SURFACE_TSL_CACHE_KEY + (grid ? "-spill" : "") + (floorWear ? "-floor" : "");
  material.needsUpdate = true;
}

registerTslBuilder(DUNGEON_SURFACE_SHADER_FACTORY_ID, enableDungeonSurfaceShaderTsl);
