import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BiomeId } from "../systems/BiomeIdentity";
import { getDungeonMood, moodColorLuminance } from "../systems/DungeonMood";
import { INTERIOR_LIGHT_TUNING, resolvePlayerLanternColor } from "../systems/LightTuning";
import { roomLight } from "../systems/LivingLight";
import type { CorridorPixels } from "./MenuCorridorPixels.worker";
import {
  biomeSpriteDecorCatalog,
  biomeSpriteDecorTextureUrl,
} from "./BiomeSpriteDecorCatalogs.generated";
import { assignLayerMaps, PALETTES } from "./RoomSurfaceMaterials";
import { DUNGEON_SURFACE_WORLD_UV_SCALE, FLOOR_UV_SCALE } from "./TextureTreatment";
import { WORLD_TILE_SIZE as width, WORLD_WALL_HEIGHT as height } from "./WorldMetrics";

const decoder = new Worker(new URL("./MenuCorridorPixels.worker.ts", import.meta.url), {
  type: "module",
});
export function runnerChannel(url: string) {
  const channel = new MessageChannel();
  decoder.postMessage({ url }, [channel.port2]);
  return channel.port1;
}
function pixels(id: BiomeId, signal: AbortSignal) {
  return new Promise<CorridorPixels>((resolve, reject) => {
    const cancel = () => {
      decoder.postMessage(null);
      reject(signal.reason);
    };
    signal.addEventListener("abort", cancel, { once: true });
    decoder.onerror = (e) => reject(new Error(e.message));
    decoder.onmessage = ({
      data,
    }: MessageEvent<{ id: BiomeId; result: CorridorPixels | string }>) => {
      if (data.id !== id) return;
      signal.removeEventListener("abort", cancel);
      if (typeof data.result === "string") reject(new Error(data.result));
      else resolve(data.result);
    };
    decoder.postMessage(id);
  });
}

// The liquid program would otherwise be released on a dry biome and
// compiled again on the next wet one. Keep the two materials, never their maps.
const channels: THREE.MeshStandardMaterial[] = [];
const depth = 45;
const wallScale = DUNGEON_SURFACE_WORLD_UV_SCALE / width;
const floorScale = FLOOR_UV_SCALE / width;
export const blendAt = (distance: number, edge: number) =>
  THREE.MathUtils.smoothstep(distance - edge, -2.6, 2.6);

async function bitmap(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    cache: import.meta.env.PROD ? "force-cache" : "default",
  });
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
// Relief follows the silhouette of each wall fitting. One small readback
// per skin, on the corridor worker, before any bay uses the atlas.
function wallRelief(atlas: ImageBitmap) {
  const n = 25,
    width = 7 * n;
  const ctx = new OffscreenCanvas(width, 4 * n).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(atlas, 0, 0, width, n * 4);
  const pixels = ctx.getImageData(0, 0, width, n * 4).data;
  return Array.from({ length: 10 }, (_, slot) => {
    const g = new THREE.PlaneGeometry(1, 1, n - 1, n - 1);
    const uv = g.getAttribute("uv"),
      positions = g.getAttribute("position");
    const col = slot % 7,
      row = Math.floor(slot / 7);
    const field = new Float32Array(n * n);
    // Distance to open air in the cutout. Round iron rods and leave
    // wider shelves and boards with a broad face and bevelled edges.
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const off = ((4 * n - 1 - row * n - j) * width + col * n + i) * 4;
        const alpha = pixels[off + 3]! / 255;
        field[k] = Math.min(i, j, n - 1 - i, n - 1 - j, 4 * alpha);
        uv.setXY(
          k,
          (col + 0.004 + uv.getX(k) * 0.992) / 7,
          1 - (row + 0.996 - uv.getY(k) * 0.992) / 4,
        );
      }
    for (let pass = 0; pass < 2; pass++) {
      const step = pass ? -1 : 1;
      for (let i = n; i < n * (n - 1); i++) {
        const k = pass ? field.length - 1 - i : i;
        field[k] = Math.min(field[k]!, 1 + field[k - step]!, 1 + field[k - step * n]!);
      }
    }
    for (let k = 0; k < field.length; k++)
      positions.setZ(k, 0.15 * (1 - Math.exp(-field[k]! * 0.64)));
    g.computeVertexNormals();
    return g;
  });
}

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
  // The named corridor is lit by the same shaft as the threshold.
  const obsidian = id === "obsidian",
    fungal = id === "fungal";
  const fire = new THREE.Color(
    obsidian ? roomLight[id].shaft : fungal ? mood.mistColor : roomLight[id].fire,
  );
  if (id === "grim" || id === "verdant" || id === "iron") {
    // Keep the fire as a local accent in rooms with a contrasting shaft.
    const air = new THREE.Color(id === "grim" ? roomLight[id].shaft : mood.mistColor);
    light.lerp(air, 0.62);
    fire.lerp(air, id === "iron" ? 0.72 : 0.84);
  }
  if (obsidian || fungal) {
    light.lerp(new THREE.Color(mood.hemiSky), 0.52);
    fire.lerp(new THREE.Color(mood.keyColor), 0.24);
  }
  const [data, atlas] = await Promise.all([
    pixels(id, signal),
    id === "inferno" ? null : bitmap(biomeSpriteDecorTextureUrl(id), signal),
  ]);
  const props = atlas && new THREE.Texture(atlas);
  if (props) {
    props.flipY = false;
    props.needsUpdate = true;
    props.colorSpace = THREE.SRGBColorSpace;
    textures.push(props);
  }
  function map({ data, width, height }: CorridorPixels["bed"], color = false) {
    const texture = new THREE.DataTexture(data, width, height);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = color ? 4 : 1;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    textures.push(texture);
    return texture;
  }
  function surfaceLayer(surface: Surface) {
    const [albedo, normal, rough, depth] = data[surface].map((pixels, i) => map(pixels, i === 0));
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

  const wall = surfaceLayer("wall"),
    floor = surfaceLayer("floor");
  const layers = [wall, floor, surfaceLayer("ceiling")];
  const stone = wall.maps[0].clone();
  textures.push(stone);
  const catalog = id === "inferno" ? [] : biomeSpriteDecorCatalog(id).props;
  const fittings = atlas ? wallRelief(atlas) : [];
  const lava = id === "molten";
  const bed = { map: map(data.bed, lava), emissiveMap: data.heat ? map(data.heat, true) : null };
  const channel = channels.pop() ?? new THREE.MeshStandardMaterial();
  channel.setValues({
    color: lava
      ? 0x33251e
      : obsidian
        ? mood.surfaceTint
        : fungal
          ? mood.hemiSky
          : id === "frost"
            ? 0xb8e4ff
            : 0x326368,
    map: lava ? bed.map : floor.maps[0],
    normalMap: lava ? floor.maps[1] : bed.map,
    emissiveMap: bed.emissiveMap ?? floor.maps[0],
    emissive: lava ? 0xffb05d : obsidian ? mood.hemiSky : fungal ? mood.fog : 0x0b2530,
    roughness: lava ? 0.88 : 0.26,
    metalness: 0.15,
    transparent: true,
    vertexColors: true,
  });
  const water = new THREE.PlaneGeometry(width, depth, 32, 180)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, -depth / 2);
  water.setAttribute(
    "color",
    new THREE.BufferAttribute(new Float32Array(water.getAttribute("position").count * 4), 4),
  );
  const p = water.getAttribute("position"),
    colors = water.getAttribute("color");
  const wide = obsidian || id === "sunken" || id === "fungal" || lava || id === "frost";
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
    fittings,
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
      channel.map = channel.normalMap = channel.emissiveMap = null;
      channels.push(channel);
      for (const m of materials) m.dispose();
      for (const t of textures) {
        t.dispose();
        if (t.image instanceof ImageBitmap) t.image.close();
      }
      for (const l of layers) l.mesh.geometry.dispose();
      for (const fitting of fittings) fitting.dispose();
      water.dispose();
    },
  };
}
