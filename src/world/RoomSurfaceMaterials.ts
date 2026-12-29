import type { FloorWear } from "./FloorWear";
import type { LocalLightGrid } from "./LocalLightGrid";
import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type { BiomeLayerTextures, BiomeSurfaceTextures } from "./AssetLibrary";
import { enableDungeonSurfaceShader } from "./TextureTreatment";

/** TSL builder slot for the node-material flavour of room surfaces. */
export const ROOM_SURFACE_NODE_MATERIAL_TSL_BUILDER_ID = "room-surface:node-material";

/** Mesh-UV normals with per-cell UV offset for continuous tiling. */
const NORMAL_SCALE = new THREE.Vector2(0.45, 0.45);
/** Keep the grazing highlights broad on ice and the low pile of carpet. */
const FLOOR_NORMAL_SCALE: Record<DungeonMoodId, number> = {
  ancient: 2.34,
  ash: 1.84,
  inferno: 1.26,
  backrooms: 0.54,
  frost: 0.82,
  fungal: 0.77,
  grim: 1.73,
  iron: 1.78,
  molten: 1.91,
  obsidian: 0.96,
  sunken: 0.92,
  verdant: 1.52,
};
const WALL_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);

interface SurfaceFinish {
  roughness: number;
  envMapIntensity: number;
}

/**
 * Room layers share a shader, but they do not share a finish. Wet, polished,
 * and obsidian biomes keep a controlled sheen; ash and backrooms stay diffuse
 * so a torch cannot paint every tile with the same reflection.
 */
const BIOME_SURFACE_FINISH: Record<
  DungeonMoodId,
  Record<"floor" | "wall" | "ceiling", SurfaceFinish>
> = {
  ancient: {
    floor: { roughness: 0.86, envMapIntensity: 0.22 },
    wall: { roughness: 0.98, envMapIntensity: 0.14 },
    ceiling: { roughness: 1, envMapIntensity: 0.1 },
  },
  molten: {
    floor: { roughness: 0.71, envMapIntensity: 0.4 },
    wall: { roughness: 0.83, envMapIntensity: 0.24 },
    ceiling: { roughness: 0.99, envMapIntensity: 0.12 },
  },
  frost: {
    floor: { roughness: 0.52, envMapIntensity: 0.42 },
    wall: { roughness: 0.9, envMapIntensity: 0.18 },
    ceiling: { roughness: 0.98, envMapIntensity: 0.12 },
  },
  grim: {
    floor: { roughness: 0.79, envMapIntensity: 0.17 },
    wall: { roughness: 0.99, envMapIntensity: 0.11 },
    ceiling: { roughness: 1, envMapIntensity: 0.08 },
  },
  verdant: {
    floor: { roughness: 0.75, envMapIntensity: 0.22 },
    wall: { roughness: 0.98, envMapIntensity: 0.13 },
    ceiling: { roughness: 0.99, envMapIntensity: 0.09 },
  },
  ash: {
    floor: { roughness: 0.87, envMapIntensity: 0.22 },
    wall: { roughness: 0.99, envMapIntensity: 0.1 },
    ceiling: { roughness: 1, envMapIntensity: 0.08 },
  },
  iron: {
    floor: { roughness: 0.78, envMapIntensity: 0.28 },
    wall: { roughness: 0.94, envMapIntensity: 0.18 },
    ceiling: { roughness: 0.98, envMapIntensity: 0.12 },
  },
  obsidian: {
    floor: { roughness: 0.9, envMapIntensity: 0.27 },
    wall: { roughness: 0.775, envMapIntensity: 0.24 },
    ceiling: { roughness: 0.82, envMapIntensity: 0.14 },
  },
  sunken: {
    floor: { roughness: 0.94, envMapIntensity: 0.22 },
    wall: { roughness: 0.97, envMapIntensity: 0.17 },
    ceiling: { roughness: 0.99, envMapIntensity: 0.11 },
  },
  fungal: {
    floor: { roughness: 0.94, envMapIntensity: 0.18 },
    wall: { roughness: 0.96, envMapIntensity: 0.14 },
    ceiling: { roughness: 0.99, envMapIntensity: 0.1 },
  },
  inferno: {
    floor: { roughness: 0.78, envMapIntensity: 0.29 },
    wall: { roughness: 0.71, envMapIntensity: 0.25 },
    ceiling: { roughness: 0.86, envMapIntensity: 0.16 },
  },
  backrooms: {
    floor: { roughness: 0.89, envMapIntensity: 0.1 },
    wall: { roughness: 1, envMapIntensity: 0.08 },
    ceiling: { roughness: 1, envMapIntensity: 0.06 },
  },
};

export type SurfaceTheme =
  | "corridor"
  | "entrance"
  | "combat"
  | "elite"
  | "treasure"
  | "shrine"
  | "boss"
  | "grave"
  | "lake";

export interface RoomSurfaceSet {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
}

export interface SceneTextureCloneSink extends SceneTextureSink {
  registerClone<T extends THREE.Texture>(source: THREE.Texture, clone: T): T;
}

/** Color-only theme variation — no UV offset (offsets break continuous world UV seams). */
export const PALETTES: Record<SurfaceTheme, { floor: number; wall: number; ceiling: number }> = {
  corridor: { floor: 0x96958f, wall: 0x83817c, ceiling: 0x767775 },
  entrance: { floor: 0xa4a198, wall: 0x918c83, ceiling: 0x7d7c77 },
  combat: { floor: 0x958c85, wall: 0x8c7770, ceiling: 0x736d6b },
  elite: { floor: 0x878184, wall: 0x806d72, ceiling: 0x6e696c },
  treasure: { floor: 0x9d947f, wall: 0x94856b, ceiling: 0x7d7665 },
  shrine: { floor: 0xa09f96, wall: 0x99978c, ceiling: 0x7f7e77 },
  boss: { floor: 0x747578, wall: 0x67686b, ceiling: 0x5c5d60 },
  grave: { floor: 0x858b81, wall: 0x788070, ceiling: 0x6b7268 },
  lake: { floor: 0x829092, wall: 0x78888a, ceiling: 0x667578 },
};

function applySurfaceStability(
  material: THREE.MeshStandardMaterial,
  layer: "floor" | "wall" | "ceiling",
): void {
  material.userData.sharedDungeonMaterial = true;
  material.polygonOffset = true;
  // Bias coplanar floor/ceiling neighbors and wall face overlaps without opening gaps.
  if (layer === "floor") {
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 1;
  } else if (layer === "ceiling") {
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 2;
  } else {
    // Faces sit slightly in front of the dark wall core.
    material.polygonOffsetFactor = -1.5;
    material.polygonOffsetUnits = -2;
  }
  // Soften tile-edge shimmer under torch light.
  material.dithering = true;
}

function makeSurfaceMaterial(
  color: number,
  emissive: number,
  emissiveIntensity: number,
  roughness: number,
): THREE.MeshStandardMaterial {
  const params: THREE.MeshStandardMaterialParameters = {
    color,
    emissive,
    emissiveIntensity,
    roughness,
    metalness: 0.04,
    // Stone architecture should stay matte under the scene IBL.
    envMapIntensity: 0.32,
  };
  // WebGPU/TSL mode uses MeshStandardNodeMaterial so node graph properties stick on clone.
  if (getShaderProgramModeRegistry().mode === "tsl") {
    const build = requireTslBuilder<
      typeof import("./RoomSurfaceMaterials.tsl").createRoomSurfaceNodeMaterial
    >(ROOM_SURFACE_NODE_MATERIAL_TSL_BUILDER_ID);
    return build(params);
  }
  return new THREE.MeshStandardMaterial(params);
}

export function createRoomSurfaceMaterials(
  grid?: LocalLightGrid,
  floorWear?: FloorWear,
): Record<SurfaceTheme, RoomSurfaceSet> {
  const materials = Object.fromEntries(
    (Object.keys(PALETTES) as SurfaceTheme[]).map((theme) => {
      const palette = PALETTES[theme];
      const set = {
        floor: makeSurfaceMaterial(palette.floor, 0x101110, 0.2, 0.88),
        wall: makeSurfaceMaterial(
          palette.wall,
          theme === "treasure" ? 0x171208 : theme === "lake" ? 0x081416 : 0x0f100f,
          theme === "boss" ? 0.2 : 0.3,
          0.86,
        ),
        ceiling: makeSurfaceMaterial(palette.ceiling, 0x0b0c0b, 0.5, 0.94),
      };
      set.floor.userData.baseColor = palette.floor;
      set.wall.userData.baseColor = palette.wall;
      set.ceiling.userData.baseColor = palette.ceiling;
      set.floor.userData.baseEmissive = 0x101110;
      set.wall.userData.baseEmissive =
        theme === "treasure" ? 0x171208 : theme === "lake" ? 0x081416 : 0x0f100f;
      set.ceiling.userData.baseEmissive = 0x0b0c0b;
      applySurfaceStability(set.floor, "floor");
      applySurfaceStability(set.wall, "wall");
      applySurfaceStability(set.ceiling, "ceiling");
      // Translate UV per cell (aTileUvOffset) + world-space macro variation/grime.
      enableDungeonSurfaceShader(set.floor, undefined, grid, floorWear);
      enableDungeonSurfaceShader(set.wall, undefined, grid, floorWear, "wall");
      enableDungeonSurfaceShader(set.ceiling, undefined, grid);
      return [theme, set];
    }),
  ) as Record<SurfaceTheme, RoomSurfaceSet>;
  return materials;
}

export function assignLayerMaps(
  material: THREE.MeshStandardMaterial,
  layer: BiomeLayerTextures,
  surface: "floor" | "wall" | "ceiling",
  moodId: DungeonMoodId,
): void {
  // Share AssetLibrary textures directly (no clone-before-load, which left blank maps).
  // Themes only differ by color/emissive multiply, not UV, so sharing is safe.
  material.map = layer.albedo;
  material.normalMap = layer.normal;
  material.roughnessMap = layer.rough;
  material.aoMap = layer.depth;
  material.aoMapIntensity = 0.68;
  material.normalScale.copy(surface === "wall" ? WALL_NORMAL_SCALE : NORMAL_SCALE);
  if (material.aoMap) {
    if (surface === "floor") material.normalScale.setScalar(FLOOR_NORMAL_SCALE[moodId]);
    else if (moodId === "obsidian")
      material.normalScale.setScalar(surface === "wall" ? 2.28 : 1.24);
    else if (
      (moodId === "molten" || moodId === "grim" || moodId === "ancient") &&
      surface === "wall"
    )
      material.normalScale.multiplyScalar(3.38);
    else
      material.normalScale.multiplyScalar(
        moodId === "backrooms"
          ? 1.28
          : surface === "wall"
            ? 2.45
            : moodId === "frost"
              ? 0.97
              : 1.47,
      );
  }
  const finish = BIOME_SURFACE_FINISH[moodId][surface];
  material.roughness = finish.roughness;
  material.metalness = 0.02;
  material.envMapIntensity = finish.envMapIntensity;
  // Ensure wrap for tall wall UVs that exceed 0..1 in V.
  for (const map of [layer.albedo, layer.normal, layer.rough].filter(
    (candidate): candidate is THREE.Texture => candidate !== null,
  )) {
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
  }
  material.needsUpdate = true;
}

/** Apply baked PBR stacks for the active biome. */
export function applyBiomeMaps(
  materials: Record<SurfaceTheme, RoomSurfaceSet>,
  biome: BiomeSurfaceTextures,
  moodId: DungeonMoodId = "ash",
): void {
  for (const theme of Object.keys(PALETTES) as SurfaceTheme[]) {
    const set = materials[theme]!;
    assignLayerMaps(set.floor, biome.floor, "floor", moodId);
    assignLayerMaps(set.wall, biome.wall, "wall", moodId);
    assignLayerMaps(set.ceiling, biome.ceiling, "ceiling", moodId);
  }
}

/**
 * Multiply each surface base palette by the dungeon mood tint, then apply
 * albedoGain so bright biome maps (frost ice) land in the same luminance band
 * as darker stone biomes under the interior light stack.
 */
export function applyMoodToSurfaceMaterials(
  materials: Record<SurfaceTheme, RoomSurfaceSet>,
  surfaceTint: number,
  strength: number,
  albedoGain = 1,
): void {
  const tint = new THREE.Color(surfaceTint);
  const scratch = new THREE.Color();
  const gain = THREE.MathUtils.clamp(albedoGain, 0.25, 1.35);
  for (const set of Object.values(materials)) {
    for (const material of Object.values(set)) {
      const base = material.userData.baseColor as number | undefined;
      if (base === undefined) continue;
      // Carry the same masonry through room boundaries. A room can shift
      // the warmth of the stone without a hard change of pigment at a tile.
      const corridor = PALETTES.corridor;
      const layer = material === set.wall ? "wall" : material === set.floor ? "floor" : "ceiling";
      scratch.setHex(base).lerp(new THREE.Color(corridor[layer]), 0.52);
      if (strength > 0) {
        const filtered = scratch.clone().multiply(tint);
        scratch.lerp(filtered, THREE.MathUtils.clamp(strength, 0, 1));
      }
      scratch.multiplyScalar(gain);
      material.color.copy(scratch);
      const baseEmissive = material.userData.baseEmissive as number | undefined;
      if (baseEmissive !== undefined) {
        scratch.setHex(baseEmissive);
        if (strength > 0) {
          const filtered = scratch.clone().multiply(tint);
          scratch.lerp(filtered, THREE.MathUtils.clamp(strength * 0.65, 0, 1));
        }
        // Keep emissive quieter than albedo when gain is low (bright ice maps).
        scratch.multiplyScalar(THREE.MathUtils.lerp(0.75, 1, gain));
        material.emissive.copy(scratch);
      }
    }
  }
}

export function disposeRoomSurfaceMaterials(materials: Record<SurfaceTheme, RoomSurfaceSet>): void {
  for (const set of Object.values(materials)) {
    for (const material of Object.values(set)) material.dispose();
  }
}
