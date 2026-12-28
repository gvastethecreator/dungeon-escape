import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BiomeId } from "../systems/BiomeIdentity";
import { getDungeonMood, moodColorLuminance } from "../systems/DungeonMood";
import { INTERIOR_LIGHT_TUNING, resolvePlayerLanternColor } from "../systems/LightTuning";
import { roomLight } from "../systems/LivingLight";
import { BIOME_ALBEDO_TARGETS, BIOME_ROUGHNESS_FLOORS, biomeTextureUrl } from "./AssetLibrary";
import {
  biomeSpriteDecorCatalog,
  biomeSpriteDecorTextureUrl,
} from "./BiomeSpriteDecorCatalogs.generated";
import { assignLayerMaps, PALETTES } from "./RoomSurfaceMaterials";
import {
  DUNGEON_SURFACE_WORLD_UV_SCALE,
  FLOOR_UV_SCALE,
  liftTextureLuminanceRgba,
  liftTextureRoughnessRgba,
} from "./TextureTreatment";
import { WORLD_TILE_SIZE as width, WORLD_WALL_HEIGHT as height } from "./WorldMetrics";
import { createLavaMaps } from "./AncientLava";
import { createLiquidBed } from "./LiquidBed";

const depth = 45;
const wallScale = DUNGEON_SURFACE_WORLD_UV_SCALE / width;
const floorScale = FLOOR_UV_SCALE / width;
export const blendAt = (distance: number, edge: number) =>
  THREE.MathUtils.smoothstep(distance - edge, -2.6, 2.6);

export async function bitmap(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(url + " " + response.status);
  return createImageBitmap(await response.blob(), {
    imageOrientation: "flipY",
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
}

type Surface = "floor" | "wall" | "ceiling";
function plane(surface: Surface) {
  if (surface === "wall")
    return mergeGeometries(
      [-1, 1].map((side) =>
        new THREE.PlaneGeometry(depth, height, 180, 12)
          .rotateY((-side * Math.PI) / 2)
          .translate((side * width) / 2, height / 2, -depth / 2),
      ),
    );
  const top = surface === "ceiling";
  return new THREE.PlaneGeometry(width, depth, 8, 180)
    .rotateX(top ? Math.PI / 2 : -Math.PI / 2)
    .translate(0, top ? height : 0, -depth / 2);
}

// Both layers share world coordinates. Only the incoming layer has a moving
// feather. Its vertex opacity follows distance down the passage on both APIs.
function masonry(surface: Surface) {
  const geometry = plane(surface);
  const p = geometry.getAttribute("position"),
    uv = geometry.getAttribute("uv");
  const colors = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (surface === "wall") uv.setXY(i, -z * wallScale + (x < 0 ? 0.43 : 0), y * wallScale);
    else uv.setXY(i, x * floorScale, -z * floorScale);
    const gap = surface === "wall" ? Math.min(y, height - y) : width / 2 - Math.abs(x);
    const shade =
      (0.23 + 0.77 * THREE.MathUtils.smoothstep(gap, 0, 0.44)) *
      (1 - THREE.MathUtils.smoothstep(-z, 25, 40));
    colors.setXYZW(i, shade, shade, shade, 1);
  }
  geometry.setAttribute("color", colors);
  return geometry;
}

export type CorridorSkin = Awaited<ReturnType<typeof corridorSkin>>;
export async function corridorSkin(id: BiomeId, signal: AbortSignal) {
  const mood = getDungeonMood(id);
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const root = new THREE.Group();
  const tint = new THREE.Color(0xffffff)
    .lerp(new THREE.Color(mood.surfaceTint), mood.surfaceStrength)
    .multiplyScalar(mood.albedoGain);
  const fog = new THREE.Color(mood.fog)
    .lerp(
      new THREE.Color(mood.mistColor),
      THREE.MathUtils.clamp(0.054 - moodColorLuminance(mood.mistColor) * 0.05, 0.015, 0.048),
    )
    .multiplyScalar(0.056);
  const light = new THREE.Color(0xadc0da).lerp(
    new THREE.Color(resolvePlayerLanternColor(mood.lanternColor)),
    0.16,
  );
  const fire = new THREE.Color(roomLight[id].fire);
  async function load(url: string, surface?: Surface, channel?: string) {
    const image = await bitmap(url, signal);
    if (signal.aborted) {
      image.close();
      signal.throwIfAborted();
    }
    let texture: THREE.Texture;
    if (surface && (channel === "albedo" || channel === "rough")) {
      const { width: w, height: h } = image;
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0);
      image.close();
      const { data } = ctx.getImageData(0, 0, w, h);
      if (channel === "albedo")
        liftTextureLuminanceRgba(data, {
          targetLuma: BIOME_ALBEDO_TARGETS[id][surface],
          gamma: 0.82,
          contrast:
            surface === "floor" && (id === "sunken" || id === "fungal")
              ? 0.79
              : id === "backrooms" && surface === "floor"
                ? 0.78
                : id === "obsidian" || id === "fungal"
                  ? 1.5
                  : 1.35,
        });
      else liftTextureRoughnessRgba(data, { floor: BIOME_ROUGHNESS_FLOORS[id][surface], gamma: 1 });
      texture = new THREE.DataTexture(new Uint8Array(data.buffer), w, h);
    } else texture = new THREE.Texture(image);
    if (!channel || channel === "albedo") texture.colorSpace = THREE.SRGBColorSpace;
    if (surface) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = channel === "albedo" ? 4 : 1;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    textures.push(texture);
    return texture;
  }

  async function surfaceLayer(surface: Surface) {
    const [albedo, normal, rough, depth] = await Promise.all(
      (["albedo", "normal", "rough", "depth"] as const).map((channel) =>
        load(biomeTextureUrl(id, surface, channel), surface, channel),
      ),
    );
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTES.corridor[surface]).multiply(tint),
      vertexColors: true,
      transparent: true,
    });
    assignLayerMaps(material, { albedo, normal, rough, depth }, surface, id);
    materials.push(material);
    const mesh = new THREE.Mesh(masonry(surface), material);
    root.add(mesh);
    const maps = [albedo, normal, rough, depth];
    return { mesh, maps, wall: surface === "wall" };
  }

  const [wall, floor, ceiling, props] = await Promise.all([
    surfaceLayer("wall"),
    surfaceLayer("floor"),
    surfaceLayer("ceiling"),
    load(biomeSpriteDecorTextureUrl(id)),
  ]);
  const layers = [wall, floor, ceiling];
  const stone = wall.maps[0].clone();
  textures.push(stone);
  const catalog = biomeSpriteDecorCatalog(id).props;
  const lava = id === "molten" || id === "obsidian";
  const bed = lava ? createLavaMaps() : { map: createLiquidBed(id), emissiveMap: null };
  textures.push(bed.map);
  if (bed.emissiveMap) textures.push(bed.emissiveMap);
  const channel = new THREE.MeshStandardMaterial({
    color: lava ? 0x33251e : id === "fungal" ? 0x506719 : id === "frost" ? 0xb8e4ff : 0x326368,
    map: lava ? bed.map : floor.maps[0],
    normalMap: lava ? floor.maps[1] : bed.map,
    emissiveMap: bed.emissiveMap ?? floor.maps[0],
    emissive: lava ? 0xffb05d : id === "fungal" ? 0x435212 : 0x0b2530,
    roughness: lava ? 0.88 : 0.26,
    metalness: 0.15,
    transparent: true,
    vertexColors: true,
  });
  materials.push(channel);
  const water = new THREE.PlaneGeometry(width, depth, 32, 180)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, -depth / 2);
  water.setAttribute(
    "color",
    new THREE.BufferAttribute(new Float32Array(water.getAttribute("position").count * 4), 4),
  );
  const p = water.getAttribute("position"),
    colors = water.getAttribute("color");
  const wide = id === "sunken" || id === "fungal" || lava || id === "frost";
  const wet = wide || id === "verdant" || id === "grim" || id === "ancient";
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    water.getAttribute("uv").setXY(i, x * floorScale, -p.getZ(i) * floorScale);
    colors.setXYZW(i, 0.9, 0.9, 0.9, 1);
  }
  const flow = new THREE.Mesh(water, channel);
  flow.visible = wet;
  flow.position.y = 0.009;
  root.add(flow);
  return {
    id,
    root,
    stone,
    light,
    fire,
    fog,
    mood,
    props,
    catalog,
    textures,
    density: mood.fogDensity * mood.fogMul * INTERIOR_LIGHT_TUNING.fogScale,
    paint(z: number, edge: number, overlay: boolean, time: number, departing = false) {
      root.position.z = z;
      for (let j = 0; j < layers.length; j++) {
        const { mesh, wall, maps } = layers[j];
        mesh.renderOrder = overlay ? 1 : 0;
        for (let k = 0; k < maps.length; k++) {
          if (wall) maps[k].offset.x = (-z * wallScale) % 1;
          else maps[k].offset.y = (-z * floorScale) % 1;
        }
        if (overlay) {
          const p = mesh.geometry.getAttribute("position"),
            color = mesh.geometry.getAttribute("color");
          for (let i = 0; i < p.count; i++) color.setW(i, blendAt(-p.getZ(i), edge));
          color.needsUpdate = true;
        }
      }
      if (!wet) return;
      flow.renderOrder = overlay ? 3 : 2;
      bed.map.offset.y = ((-z * floorScale) % 1) + (id === "frost" ? 0 : time * 0.035);
      bed.emissiveMap?.offset.copy(bed.map.offset);
      for (let i = 0; i < p.count; i++) {
        const d = -p.getZ(i);
        const u = Math.abs(p.getX(i));
        const variation = 0.5 + 0.3 * Math.sin((d - z) * 1.4) + 0.2 * Math.sin((d - z) * 5.1);
        const bank = width / 2 - (wide ? 0.25 : 0.04) - variation * (wide ? 0.16 : 0.12);
        colors.setW(
          i,
          (overlay ? blendAt(d, edge) : departing ? 1 - blendAt(d, edge) : 1) *
            THREE.MathUtils.smoothstep(u, bank - 0.05, bank + 0.04) *
            (wide ? 0.94 : 0.6),
        );
      }
      colors.needsUpdate = true;
    },
    dispose() {
      for (const m of materials) m.dispose();
      for (const t of textures) {
        t.dispose();
        if (t.image instanceof ImageBitmap) t.image.close();
      }
      for (const l of layers) l.mesh.geometry.dispose();
      water.dispose();
    },
  };
}
