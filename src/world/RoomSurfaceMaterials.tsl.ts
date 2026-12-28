/**
 * TSL / WebGPU flavour of the room surface materials (WGP-09).
 *
 * Node graph properties only survive `clone()` on node materials, so the
 * WebGPU path swaps the concrete class. Loaded lazily by TslMaterialModules.
 */
import type * as THREE from "three";
import {
  Fn,
  If,
  max,
  smoothstep,
  attribute,
  cameraPosition,
  clamp,
  float,
  materialNormal,
  materialRoughness,
  wgslFn,
  normalMap,
  normalize,
  normalView,
  positionView,
  positionWorld,
  vec2,
  texture,
  uniform,
  uv,
  vec3,
  vec4,
} from "three/tsl";
import { reliefWGSL } from "./SurfaceWear";
import { shaftWGSL } from "./WaterReflection";
import type { LocalLightGrid } from "./LocalLightGrid";
import type { FloorWear } from "./FloorWear";
import {
  DUNGEON_SURFACE_WORLD_UV_SCALE,
  FLOOR_UV_SCALE,
  ROOM_RELIEF_FACTORY_ID,
} from "./TextureTreatment";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

import { registerTslBuilder } from "../systems/TslMaterialModules";
import { ROOM_SURFACE_NODE_MATERIAL_TSL_BUILDER_ID } from "./RoomSurfaceMaterials";

export function createRoomSurfaceNodeMaterial(
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  return new MeshStandardNodeMaterial(params) as unknown as THREE.MeshStandardMaterial;
}

registerTslBuilder(ROOM_SURFACE_NODE_MATERIAL_TSL_BUILDER_ID, createRoomSurfaceNodeMaterial);

const surfaceRelief = wgslFn(reliefWGSL);
const shaftReflection = wgslFn(shaftWGSL);

// Read the active maps and light volume when the graph is built. The
// room materials are created before either resource is bound.
export function applyRoomRelief(
  material: MeshStandardNodeMaterial,
  wear: FloorWear,
  floor: boolean,
  grid?: LocalLightGrid,
) {
  const tile = attribute("aTileUvOffset", "vec2");
  const origin = floor ? tile.add(attribute("aFloorShear", "vec2").mul(uv().yx)) : tile;
  const address = uv()
    .add(origin)
    .mul(floor ? FLOOR_UV_SCALE : DUNGEON_SURFACE_WORLD_UV_SCALE);
  const course = address.mul(
    floor ? vec2(1.79, float(1.79).div(uniform(wear.finish).w)) : float(2.23),
  );
  const profile = uniform(wear.profile);
  const fleck = texture(wear.detail, course);
  const patch = texture(wear.detail, course.mul(0.273)).a.sub(0.5);
  const response = Fn(() => {
    if (!material.aoMap) return vec4(1, 0, 0, 0);
    return surfaceRelief(
      profile,
      fleck,
      patch,
      texture(material.aoMap, address).r,
      positionWorld.y,
      positionView.z.negate(),
      float(floor ? 1 : 0),
    ) as Node<"vec4">;
  })();
  const bumps = fleck.rg.sub(0.5).mul(response.y);
  const normal = (material.normalNode ?? materialNormal) as Node<"vec3">;
  material.normalNode = Fn(() =>
    material.normalMap
      ? normalize(normal.add(normalMap(vec3(bumps.mul(0.5).add(0.5), 1))).sub(normalView))
      : normalView,
  )();
  const rough = (material.roughnessNode ?? materialRoughness) as Node<"float">;
  material.roughnessNode = Fn(() =>
    material.aoMap ? clamp(rough.add(response.z), 0.245, 1) : rough,
  )();
  material.colorNode = (material.colorNode as Node<"vec4">).mul(vec4(vec3(response.x), 1));
  if (material.emissiveNode) {
    const light = material.emissiveNode as Node<"vec3">;
    material.emissiveNode = Fn(() => {
      if (!material.aoMap) return light;
      const reflection =
        floor && grid?.volume
          ? (shaftReflection(
              light,
              positionWorld.xz,
              cameraPosition,
              uniform(grid.volume.ports),
              fleck.rg.sub(0.5),
              profile.w,
              response.w,
            ) as Node<"vec3">)
          : light;
      if (!floor) return reflection.mul(response.x);
      const sum = reflection.toVar();
      const geode = uniform(wear.geode);
      If(geode.w.greaterThan(0), () => {
        const p = positionWorld.xz;
        const reach = p.sub(cameraPosition.xz).mul(geode.w.div(max(0.1, cameraPosition.y)));
        const at = p.add(fleck.rg.sub(0.5).mul(0.62));
        const scale = uniform(wear.scale);
        const core = texture(wear.mask, at.add(reach).mul(scale).add(0.5)).level(float(0)).b;
        const tip = texture(wear.mask, at.add(reach.mul(1.37)).mul(scale).add(0.5)).level(
          float(0),
        ).b;
        const fade = smoothstep(2, 5, reach.length()).oneMinus();
        sum.addAssign(
          geode.rgb.mul(max(core, tip.mul(0.72)).mul(fade).mul(response.w.mul(0.57).add(0.08))),
        );
      });
      return sum.mul(response.x);
    })();
  }
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-relief";
}

registerTslBuilder(ROOM_RELIEF_FACTORY_ID, applyRoomRelief);
