import type { BiomeId } from "../systems/BiomeIdentity";
import {
  biomeTextureUrl,
  biomeAlbedoLevels,
  BIOME_ROUGHNESS_FLOORS,
  repairFloorBoards,
} from "./AssetLibrary";
import { createLavaMaps } from "./AncientLava";
import { createLiquidBed } from "./LiquidBed";
import { liftTextureLuminanceRgba, liftTextureRoughnessRgba } from "./TextureTreatment";

type Surface = "wall" | "floor" | "ceiling";
type Channel = "albedo" | "normal" | "rough" | "depth";
type Pixels = { width: number; height: number; data: Uint8Array };
export interface CorridorPixels {
  wall: Pixels[];
  floor: Pixels[];
  ceiling: Pixels[];
  bed: Pixels;
  heat?: Pixels;
}

// Keep pixel processing and the first bake of each liquid off the drawing clock.
async function decode(id: BiomeId, signal: AbortSignal) {
  async function read(surface: Surface, channel: Channel): Promise<Pixels> {
    const url = biomeTextureUrl(id, surface, channel);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(url + " " + response.status);
    const image = await createImageBitmap(await response.blob(), {
      imageOrientation: "flipY",
      colorSpaceConversion: "none",
    });
    const { width, height } = image;
    const ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
    try {
      signal.throwIfAborted();
      ctx.drawImage(image, 0, 0);
      if (id === "grim" && surface === "floor") repairFloorBoards(ctx, image);
    } finally {
      image.close();
    }
    const { data } = ctx.getImageData(0, 0, width, height);
    if (channel === "albedo") liftTextureLuminanceRgba(data, biomeAlbedoLevels(id, surface));
    if (channel === "rough")
      liftTextureRoughnessRgba(data, { floor: BIOME_ROUGHNESS_FLOORS[id][surface] });
    return { data: new Uint8Array(data.buffer), width, height };
  }
  const surface = (key: Surface) =>
    Promise.all((["albedo", "normal", "rough", "depth"] as const).map((kind) => read(key, kind)));
  const [wall, floor, ceiling] = await Promise.all([
    surface("wall"),
    surface("floor"),
    surface("ceiling"),
  ]);
  const lava = id === "obsidian" || id === "molten" ? createLavaMaps() : undefined;
  const bed = (lava?.map ?? createLiquidBed(id)).image;
  const heat = lava?.emissiveMap.image;
  signal.throwIfAborted();
  // The liquid arrays belong to a cache. Transfer only the one-shot surface data.
  self.postMessage(
    { id, result: { wall, floor, ceiling, bed, heat } },
    { transfer: [...wall, ...floor, ...ceiling].map((p) => p.data.buffer) },
  );
}

let job: AbortController | undefined;
self.onmessage = ({ data }: MessageEvent<BiomeId | null>) => {
  job?.abort();
  if (!data) return;
  job = new AbortController();
  const signal = job.signal;
  void decode(data, signal).catch((error) => {
    if (!signal.aborted) self.postMessage({ id: data, result: String(error) });
  });
};
