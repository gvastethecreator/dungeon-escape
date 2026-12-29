import { surfaceResponse } from "../systems/SurfaceResponse";
import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { textureHasRenderableImage } from "../systems/TextureSmoothing";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import {
  liftTextureLuminanceSource,
  liftTextureRoughnessSource,
  registerTextureSource,
  resolveTextureSource,
  type SeamMode,
} from "./TextureTreatment";
import {
  ENEMY_ANIMATIONS,
  ENEMY_ATLAS_SRC,
  ENEMY_ATLAS_SIZE,
  type EnemyAnimationDefinition,
} from "./EnemySpriteAtlas";
import { BIOME_SPRITE_DECOR_ATLAS_SIZE } from "./BiomeSpriteDecorContract";
import { biomeSpriteDecorTextureUrl } from "./BiomeSpriteDecorCatalogs.generated";
import { uncannyWallAtlasUrl } from "./UncannyWallCatalog.generated";

/** Tangent normals (RGB) and height (A), shared by all instances. */
const sheets = new WeakMap<THREE.Texture, THREE.Texture>();
export function spriteRelief(map: THREE.Texture): THREE.Texture | null {
  return sheets.get(map) ?? null;
}

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SourcedAtlasFrame extends AtlasFrame {
  src?: string;
  size?: readonly [number, number];
}

export interface AtlasDefinition {
  src: string;
  size: readonly [number, number];
}

/** Full PBR stack for one surface layer (albedo + DepthAnything maps). */
export interface BiomeLayerTextures {
  albedo: THREE.Texture;
  normal: THREE.Texture | null;
  rough: THREE.Texture | null;
  depth: THREE.Texture | null;
}

export interface BiomeSurfaceTextures {
  floor: BiomeLayerTextures;
  wall: BiomeLayerTextures;
  ceiling: BiomeLayerTextures;
}

/** One full double-leaf door plate and its matching linear data maps. */
export interface BiomeDoorTextures {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
  metalness: THREE.Texture;
}

/** Flat wall sprite plus its authored material response. */
export interface WallSpriteTextures {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
  depth: THREE.Texture;
}

const loader = new THREE.TextureLoader();

interface TextureLoadLifecycle {
  active: boolean;
  textureSink?: SceneTextureSink;
  preparing?: Promise<void>[];
}

function completeTextureLoad(
  lifecycle: TextureLoadLifecycle,
  texture: THREE.Texture,
  prepare?: (loaded: THREE.Texture) => void,
): void {
  if (!lifecycle.active) return;
  prepare?.(texture);
  lifecycle.textureSink?.markRenderable(texture);
}

// Capture only loads started synchronously by prepareArchitecture. Wait until
// CPU pixel processing has finished as well as the image download.
function loadMap(
  source: string,
  lifecycle: TextureLoadLifecycle,
  apply: (map: THREE.Texture) => void | Promise<void>,
) {
  const batch = lifecycle.preparing;
  if (!batch) return loader.load(source, apply);
  let texture!: THREE.Texture;
  batch.push(
    new Promise<void>((resolve, reject) => {
      texture = loader.load(
        source,
        async (map) => {
          try {
            await apply(map);
            resolve();
          } catch (error) {
            reject(error);
          }
        },
        undefined,
        reject,
      );
    }),
  );
  return texture;
}

function pixelTexture(
  source: string,
  colorSpace = true,
  seam: SeamMode = "edge-blend",
  lifecycle: TextureLoadLifecycle,
  onLoad?: (texture: THREE.Texture) => void,
): THREE.Texture {
  const texture = loadMap(source, lifecycle, async (loaded) => {
    // Reading an encoded WebP into a canvas forces a synchronous decode.
    // Hand it to the browser before running the level and seam passes.
    const image = loaded.image;
    if (onLoad && typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement)
      await image.decode();
    completeTextureLoad(lifecycle, loaded, (ready) => {
      onLoad?.(ready);
      resolveTextureSource(ready);
    });
  });
  // Edge-blend makes Imagine/AI maps wrap cleanly; mirror kept for older generated props.
  const mode = source.includes("/generated/") && seam === "edge-blend" ? "mirror" : seam;
  registerTextureSource(texture, source, { seam: mode });
  texture.name = source;
  texture.colorSpace = colorSpace ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Data maps (normal/rough/depth) — linear color space, no seam re-bake (already seamless). */
function dataTexture(source: string, lifecycle: TextureLoadLifecycle): THREE.Texture {
  const texture = loadMap(source, lifecycle, (loaded) => completeTextureLoad(lifecycle, loaded));
  texture.name = source;
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function biomePath(
  mood: DungeonMoodId,
  surface: "floor" | "wall" | "ceiling",
  kind: "albedo" | "normal" | "rough" | "depth" = "albedo",
): string {
  if (kind === "albedo") return `/assets/textures/biomes/${mood}/${surface}.webp`;
  return `/assets/textures/biomes/${mood}/${surface}-${kind}.webp`;
}

const BIOME_ALBEDO_TARGETS: Record<DungeonMoodId, Record<"floor" | "wall" | "ceiling", number>> = {
  ancient: { floor: 0.34, wall: 0.42, ceiling: 0.28 },
  molten: { floor: 0.34, wall: 0.36, ceiling: 0.26 },
  frost: { floor: 0.48, wall: 0.42, ceiling: 0.3 },
  grim: { floor: 0.38, wall: 0.38, ceiling: 0.3 },
  verdant: { floor: 0.36, wall: 0.38, ceiling: 0.29 },
  ash: { floor: 0.36, wall: 0.42, ceiling: 0.29 },
  iron: { floor: 0.38, wall: 0.4, ceiling: 0.28 },
  obsidian: { floor: 0.28, wall: 0.3, ceiling: 0.26 },
  sunken: { floor: 0.36, wall: 0.38, ceiling: 0.34 },
  fungal: { floor: 0.36, wall: 0.36, ceiling: 0.32 },
  inferno: { floor: 0.37, wall: 0.39, ceiling: 0.29 },
  backrooms: { floor: 0.44, wall: 0.52, ceiling: 0.46 },
};

/**
 * Authored roughness maps for a few wet/dark biomes were too close to zero.
 * A light lift keeps their texture variation, while preventing one dark pixel
 * from turning a whole masonry tile into a mirror under the room IBL.
 */
export const BIOME_ROUGHNESS_FLOORS: Record<
  DungeonMoodId,
  Record<"floor" | "wall" | "ceiling", number>
> = {
  ancient: { floor: 0.12, wall: 0.1, ceiling: 0.08 },
  molten: { floor: 0.1, wall: 0.08, ceiling: 0.06 },
  frost: { floor: 0.08, wall: 0.08, ceiling: 0.06 },
  grim: { floor: 0.12, wall: 0.1, ceiling: 0.08 },
  verdant: { floor: 0.1, wall: 0.1, ceiling: 0.08 },
  ash: { floor: 0.12, wall: 0.1, ceiling: 0.08 },
  iron: { floor: 0.14, wall: 0.12, ceiling: 0.1 },
  obsidian: { floor: 0.28, wall: 0.26, ceiling: 0.2 },
  sunken: { floor: 0.42, wall: 0.42, ceiling: 0.34 },
  fungal: { floor: 0.02, wall: 0.02, ceiling: 0.02 },
  inferno: { floor: 0.15, wall: 0.12, ceiling: 0.11 },
  backrooms: { floor: 0.02, wall: 0.02, ceiling: 0.02 },
};

// The Grim source has three pale insets baked into its 28-board repeat.
// Replace whole boards along the joints in every PBR channel, including depth.
function continuousBoards(texture: THREE.Texture) {
  const source = texture.image as HTMLImageElement;
  if (!source?.width) return;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  repairFloorBoards(ctx, source);
  texture.image = canvas;
}

export function repairFloorBoards(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  source: HTMLImageElement | ImageBitmap,
) {
  const canvas = ctx.canvas;
  const x = (board: number) => Math.round((board * canvas.width) / 28);
  for (const [from, to, n] of [
    [10, 3, 6],
    [10, 15, 5],
    [0, 20, 3],
    [10, 23, 3],
  ] as const) {
    ctx.drawImage(
      source,
      x(from),
      0,
      x(from + n) - x(from),
      canvas.height,
      x(to),
      0,
      x(to + n) - x(to),
      canvas.height,
    );
  }
}

export function biomeAlbedoLevels(mood: DungeonMoodId, surface: "floor" | "wall" | "ceiling") {
  const pooled = surface === "floor" && (mood === "sunken" || mood === "fungal");
  return {
    targetLuma: BIOME_ALBEDO_TARGETS[mood][surface],
    contrast: pooled
      ? 0.79
      : mood === "backrooms" && surface === "floor"
        ? 0.78
        : mood === "obsidian" || mood === "fungal"
          ? 1.5
          : 1.35,
    gamma: 0.82,
  };
}

function loadAlbedo(
  mood: DungeonMoodId,
  surface: "floor" | "wall" | "ceiling",
  lifecycle: TextureLoadLifecycle,
): THREE.Texture {
  const boards = mood === "grim" && surface === "floor" ? continuousBoards : undefined;
  const albedo = pixelTexture(
    biomePath(mood, surface, "albedo"),
    true,
    "none",
    lifecycle,
    (loaded) => {
      boards?.(loaded);
      liftTextureLuminanceSource(loaded, biomeAlbedoLevels(mood, surface), 1024);
    },
  );
  albedo.anisotropy = 4;
  albedo.magFilter = THREE.LinearFilter;
  albedo.userData.stoneRelief = true;
  return albedo;
}

function loadBiomeLayer(
  mood: DungeonMoodId,
  surface: "floor" | "wall" | "ceiling",
  lifecycle: TextureLoadLifecycle,
  albedo: THREE.Texture,
): BiomeLayerTextures {
  const compact = typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches;
  const boards = mood === "grim" && surface === "floor" ? continuousBoards : undefined;
  const normal = compact
    ? null
    : pixelTexture(biomePath(mood, surface, "normal"), false, "none", lifecycle, boards);
  const rough = compact
    ? null
    : pixelTexture(biomePath(mood, surface, "rough"), false, "none", lifecycle, (loaded) => {
        boards?.(loaded);
        liftTextureRoughnessSource(
          loaded,
          {
            floor: BIOME_ROUGHNESS_FLOORS[mood][surface],
            gamma: 1,
          },
          1024,
        );
      });
  const depth = compact
    ? null
    : pixelTexture(biomePath(mood, surface, "depth"), false, "none", lifecycle, boards);
  // Shared sampling: linear mips for all layers reduce light shimmer at tile boundaries.
  for (const tex of [normal, rough, depth].filter(
    (candidate): candidate is THREE.Texture => candidate !== null,
  )) {
    tex.repeat.set(1, 1);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    // Let the trilinear mip chain integrate small ripples at grazing angles.
    tex.anisotropy = 4;
    tex.userData.stoneRelief = true;
  }
  if (normal) normal.colorSpace = THREE.NoColorSpace;
  if (rough) rough.colorSpace = THREE.NoColorSpace;
  return { albedo, normal, rough, depth };
}

export class AssetLibrary {
  async prepareArchitecture(mood: DungeonMoodId) {
    const maps: Promise<void>[] = [];
    this.loadLifecycle.preparing = maps;
    try {
      this.getBiomeSurfaces(mood);
      this.biomeDoorSurface(mood);
    } finally {
      this.loadLifecycle.preparing = undefined;
    }
    await Promise.all(maps);
  }

  private readonly biomeSurfaces = new Map<DungeonMoodId, BiomeSurfaceTextures>();
  private readonly passageMaps = new Map<
    DungeonMoodId,
    { wall: THREE.Texture; floor: THREE.Texture }
  >();
  private readonly biomeDoors = new Map<DungeonMoodId, BiomeDoorTextures>();
  private readonly ownedTextures = new Set<THREE.Texture>();
  private enemySheet?: THREE.Texture;
  private enemyReady = Promise.resolve();
  private readonly atlasCache = new Map<string, THREE.Texture>();
  private readonly atlasSources = new Map<string, THREE.Texture[]>();
  private readonly loadLifecycle: TextureLoadLifecycle;
  private disposed = false;

  constructor(textureSink?: SceneTextureSink) {
    this.loadLifecycle = { active: true, textureSink };
  }

  // A view through the arch needs only these two colour maps. Defer the
  // remaining ten layers until the player elects to enter that biome.
  getPassageMaps(mood: DungeonMoodId) {
    const cached = this.passageMaps.get(mood);
    if (cached) return cached;
    const maps = {
      wall: this.ownTexture(loadAlbedo(mood, "wall", this.loadLifecycle)),
      floor: this.ownTexture(loadAlbedo(mood, "floor", this.loadLifecycle)),
    };
    this.passageMaps.set(mood, maps);
    return maps;
  }

  getBiomeSurfaces(mood: DungeonMoodId): BiomeSurfaceTextures {
    const cached = this.biomeSurfaces.get(mood);
    if (cached) return cached;
    const { floor, wall } = this.getPassageMaps(mood);
    const ceiling = this.ownTexture(loadAlbedo(mood, "ceiling", this.loadLifecycle));
    const pack = {
      floor: loadBiomeLayer(mood, "floor", this.loadLifecycle, floor),
      wall: loadBiomeLayer(mood, "wall", this.loadLifecycle, wall),
      ceiling: loadBiomeLayer(mood, "ceiling", this.loadLifecycle, ceiling),
    } satisfies BiomeSurfaceTextures;
    for (const layer of Object.values(pack)) {
      for (const texture of [layer.normal, layer.rough, layer.depth]) {
        if (texture) this.ownTexture(texture);
      }
    }
    this.biomeSurfaces.set(mood, pack);
    return pack;
  }

  /** Test/helper: ensure a mood pack exists without building a dungeon. */
  preloadBiome(mood: DungeonMoodId): BiomeSurfaceTextures {
    return this.getBiomeSurfaces(mood);
  }

  /** One authored door surface per biome; every map uses the same centered leaf split. */
  biomeDoorSurface(mood: DungeonMoodId): BiomeDoorTextures {
    const cached = this.biomeDoors.get(mood);
    if (cached) return cached;
    const base = `/assets/textures/biomes/${mood}/door`;
    const surface = {
      albedo: this.pixelTexture(biomeDoorTextureUrl(mood), true, "none"),
      normal: this.dataTexture(`${base}-normal.webp`),
      roughness: this.dataTexture(`${base}-roughness.webp`),
      metalness: this.dataTexture(`${base}-metalness.webp`),
    } satisfies BiomeDoorTextures;
    for (const texture of Object.values(surface)) {
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.repeat.set(1, 1);
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = 8;
      this.loadLifecycle.textureSink?.register(texture);
    }
    this.biomeDoors.set(mood, surface);
    return surface;
  }

  /** Backward-compatible albedo access for callers which only need the color plate. */
  biomeDoor(mood: DungeonMoodId): THREE.Texture {
    return this.biomeDoorSurface(mood).albedo;
  }
  /**
   * One shared atlas per biome (3x3 for Ancient models). Geometries remap their
   * UVs to a slot, avoiding 28 full-atlas texture uploads for one mood.
   */
  biomeSpriteDecorAtlas(mood: DungeonMoodId): THREE.Texture {
    if (mood === "ancient") {
      const map = this.atlasFrame("/assets/textures/ancient-masonry.webp", [880, 784], {
        x: 0,
        y: 0,
        w: 880,
        h: 784,
      });
      if (!sheets.has(map)) this.attachRelief(map, "ancient-finish.webp");
      return map;
    }
    const map = this.atlasFrame(biomeSpriteDecorTextureUrl(mood), BIOME_SPRITE_DECOR_ATLAS_SIZE, {
      x: 0,
      y: 0,
      w: BIOME_SPRITE_DECOR_ATLAS_SIZE[0],
      h: BIOME_SPRITE_DECOR_ATLAS_SIZE[1],
    });
    this.enableEnvironmentPropLinear(map);
    if (!sheets.has(map)) this.attachRelief(map, mood + "-props.webp");
    return map;
  }

  private enableEnvironmentPropLinear(texture: THREE.Texture): void {
    texture.userData.environmentPropLinear = true;
    texture.generateMipmaps = true;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 4;
  }

  private attachRelief(map: THREE.Texture, name: string): void {
    const relief = this.dataTexture("/assets/textures/relief/" + name);
    if (name.endsWith("-props.webp")) {
      this.enableEnvironmentPropLinear(relief);
    } else {
      relief.generateMipmaps = false;
      relief.minFilter = relief.magFilter = THREE.NearestFilter;
    }
    relief.wrapS = relief.wrapT = THREE.ClampToEdgeWrapping;
    sheets.set(map, relief);
  }

  /** One native 4x4 animation atlas shared by every resident floor of a biome. */
  uncannyWallAtlas(mood: DungeonMoodId): THREE.Texture {
    const source = uncannyWallAtlasUrl(mood);
    const key = `${source}:native-animation-atlas`;
    const cached = this.atlasCache.get(key);
    if (cached) return cached;
    const lifecycle = this.loadLifecycle;
    const texture = loader.load(source, (loaded) => completeTextureLoad(lifecycle, loaded));
    texture.name = `${source}#native-animation-atlas`;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.ownTexture(texture);
    this.atlasCache.set(key, texture);
    return texture;
  }

  enemy(frame: SourcedAtlasFrame): THREE.Texture {
    return this.atlasFrame(frame.src ?? ENEMY_ATLAS_SRC, frame.size ?? ENEMY_ATLAS_SIZE, frame);
  }

  // Release only GPU allocations. The CPU images and linked UV sources stay
  // valid for a later return. The active and destination rooms may share maps.
  private activeBiome?: DungeonMoodId;

  private releasePreviousBiome(id: DungeonMoodId) {
    const previous = this.activeBiome;
    this.activeBiome = id;
    if (!previous || previous === id) return;
    const surfaces = this.biomeSurfaces.get(previous);
    if (surfaces) {
      for (const layer of [surfaces.wall, surfaces.floor, surfaces.ceiling]) {
        for (const map of Object.values(layer)) map?.dispose();
      }
    }
    const door = this.biomeDoors.get(previous);
    if (door) for (const map of Object.values(door)) map.dispose();
    const decor =
      previous === "ancient"
        ? "/assets/textures/ancient-masonry.webp"
        : biomeSpriteDecorTextureUrl(previous);
    for (const map of this.atlasSources.get(decor) ?? []) {
      map.dispose();
      spriteRelief(map)?.dispose();
    }
    this.atlasCache.get(uncannyWallAtlasUrl(previous) + ":native-animation-atlas")?.dispose();
  }

  /** Build the active map while the two WebPs decode off the render thread. */
  prepareEnemyAtlas(animation: EnemyAnimationDefinition): Promise<void> {
    this.enemyAtlas(animation, true);
    return this.enemyReady;
  }

  /** All batches on the active floor share one colour and relief pair. */
  enemyAnimation(animation: EnemyAnimationDefinition): THREE.Texture {
    return this.enemyAtlas(animation, false);
  }

  private enemyAtlas(animation: EnemyAnimationDefinition, prepare: boolean): THREE.Texture {
    const name = `${animation.src}#shared-animation-atlas`;
    const previous = this.enemySheet;
    if (previous?.name === name) return previous;
    if (previous) {
      for (const map of [previous, spriteRelief(previous)]) {
        if (!map) continue;
        this.loadLifecycle.textureSink?.unregister(map);
        this.ownedTextures.delete(map);
        map.dispose();
      }
      sheets.delete(previous);
    }
    const mood = animation.src.split("/").pop()!.split("-")[0]!;
    this.releasePreviousBiome(mood as DungeonMoodId);
    const relief = mood + "-enemies.webp";
    let texture: THREE.Texture;
    if (prepare) {
      texture = new THREE.DataTexture(null, 0, 0);
      const normal = this.ownTexture(new THREE.DataTexture(null, 0, 0));
      normal.name = "/assets/textures/relief/" + relief;
      sheets.set(texture, normal);
      this.enemyReady = this.decodeEnemyAtlas(animation.src, texture, normal);
    } else {
      const lifecycle = this.loadLifecycle;
      texture = loader.load(animation.src, (loaded) => completeTextureLoad(lifecycle, loaded));
      if (Object.hasOwn(surfaceResponse, mood)) this.attachRelief(texture, relief);
      this.enemyReady = Promise.resolve();
    }
    this.enemySheet = texture;
    texture.name = name;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.ownTexture(texture);
    return texture;
  }

  private async decodeEnemyAtlas(src: string, color: THREE.Texture, normal: THREE.Texture) {
    const worker = new Worker(new URL("./EnemyAtlasPixels.worker.ts", import.meta.url), {
      type: "module",
    });
    try {
      await new Promise<void>((resolve, reject) => {
        worker.onerror = (event) => reject(new Error(event.message));
        worker.onmessage = ({ data }) => {
          if (data.error) return reject(new Error(data.error));
          if (this.ownedTextures.has(color)) {
            for (const [i, map] of [color, normal].entries()) {
              map.image = data[i];
              map.userData.pendingEnemyUpload = true;
              map.needsUpdate = true;
              completeTextureLoad(this.loadLifecycle, map);
            }
          }
          resolve();
        };
        worker.postMessage([src, normal.name]);
      });
    } finally {
      worker.terminate();
    }
  }

  item(frame: AtlasFrame): THREE.Texture {
    const map = this.atlasFrame("/assets/sprites/iron-ash-items.webp", [887, 443], frame);
    sheets.set(
      map,
      this.atlasFrame("/assets/textures/relief/iron-ash-items.webp", [887, 443], frame, false),
    );
    return map;
  }

  wallArt(index: number): THREE.Texture {
    return this.wallArtPbr(index).albedo;
  }

  wallArtPbr(index: number): WallSpriteTextures {
    const x = (index % 2) * 256;
    const y = Math.floor(index / 2) * 256;
    const crop = {
      x,
      y,
      w: 256,
      h: 256,
    };
    const base = "/assets/sprites/iron-ash-wall-art";
    const textures = {
      albedo: this.atlasFrame(`${base}.webp`, [512, 512], crop),
      normal: this.atlasFrame(`${base}-normal.webp`, [512, 512], crop, false),
      rough: this.atlasFrame(`${base}-rough.webp`, [512, 512], crop, false),
      depth: this.atlasFrame(`${base}-depth.webp`, [512, 512], crop, false),
    };
    for (const texture of Object.values(textures)) this.enableEnvironmentPropLinear(texture);
    return textures;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadLifecycle.active = false;
    const textureSink = this.loadLifecycle.textureSink;
    for (const texture of this.ownedTextures) {
      textureSink?.unregister(texture);
      texture.dispose();
    }
    this.loadLifecycle.textureSink = undefined;
    this.enemySheet = undefined;
    this.ownedTextures.clear();
    this.atlasSources.clear();
  }

  private atlasFrame(
    source: string,
    size: readonly [number, number],
    frame: AtlasFrame,
    color = true,
  ): THREE.Texture {
    const key = `${source}:${size[0]}x${size[1]}:${frame.x},${frame.y},${frame.w},${frame.h}:${color ? "srgb" : "data"}`;
    const cached = this.atlasCache.get(key);
    if (cached) return cached;
    const lifecycle = this.loadLifecycle;
    const frames = this.atlasSources.get(source) ?? [];
    this.atlasSources.set(source, frames);
    // Share the decoded image and GPU storage while each crop keeps its own UVs.
    const atlas = frames[0];
    // Texture.clone() requests an upload even while the atlas is still decoding.
    // Share its Source immediately, but only upload once the image exists.
    const texture = atlas
      ? new THREE.Texture()
      : loader.load(source, () => {
          if (!lifecycle.active) return;
          for (const frameTexture of frames) {
            frameTexture.needsUpdate = true;
            completeTextureLoad(lifecycle, frameTexture);
          }
        });
    if (atlas) {
      texture.source = atlas.source;
      if (textureHasRenderableImage(atlas)) texture.needsUpdate = true;
    }
    frames.push(texture);
    texture.name = `${source}#${frame.x},${frame.y},${frame.w},${frame.h}`;
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.magFilter = color ? THREE.NearestFilter : THREE.LinearFilter;
    texture.minFilter = color ? THREE.NearestMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.repeat.set(frame.w / size[0], frame.h / size[1]);
    texture.offset.set(frame.x / size[0], 1 - (frame.y + frame.h) / size[1]);
    this.ownTexture(texture);
    this.atlasCache.set(key, texture);
    return texture;
  }

  private pixelTexture(
    source: string,
    colorSpace = true,
    seam: "none" | "mirror" | "edge-blend" = "edge-blend",
    onLoad?: (texture: THREE.Texture) => void,
  ): THREE.Texture {
    return this.ownTexture(pixelTexture(source, colorSpace, seam, this.loadLifecycle, onLoad));
  }

  private dataTexture(source: string): THREE.Texture {
    return this.ownTexture(dataTexture(source, this.loadLifecycle));
  }

  private ownTexture<T extends THREE.Texture>(texture: T): T {
    this.ownedTextures.add(texture);
    this.loadLifecycle.textureSink?.register(texture);
    return texture;
  }
}

/** @deprecated Use ENEMY_ANIMATIONS for all new runtime work. */
export const ENEMY_FRAMES = ENEMY_ANIMATIONS;

export const ITEM_FRAMES = {
  skullSeal: { x: 0, y: 0, w: 222, h: 443 },
  resolveFlask: { x: 222, y: 0, w: 222, h: 443 },
  ironKey: { x: 444, y: 0, w: 221, h: 443 },
  reliquary: { x: 665, y: 0, w: 222, h: 443 },
} as const;

/** Public URL for biome surface maps (editor / docs). */
export function biomeTextureUrl(
  mood: DungeonMoodId,
  surface: "floor" | "wall" | "ceiling",
  kind: "albedo" | "normal" | "rough" | "depth" = "albedo",
): string {
  return biomePath(mood, surface, kind);
}

export function biomeDoorTextureUrl(mood: DungeonMoodId): string {
  return `/assets/textures/biomes/${mood}/door.webp`;
}
