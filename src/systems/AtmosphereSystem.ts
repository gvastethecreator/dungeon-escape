import * as THREE from "three";

import type { LocalLightGrid } from "../world/LocalLightGrid";
import { createSeededRandom } from "../core/random";
import { FLOOR } from "../dungeon/generateDungeon";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { BiomeParticleGeometryData, BiomeParticleMaterial } from "./AtmosphereMaterialsShared";
import { biomeParticleHandles, createBiomeParticleAssembly } from "./BiomeParticleMaterial";
import {
  getBiomeParticleProfile,
  isCeilingPrecipitationLayer,
  type BiomeParticleLayerProfile,
} from "./BiomeParticleProfile";
import type { DungeonMood } from "./DungeonMood";
import { getDungeonMood } from "./DungeonMood";
import type { SceneTextureSink } from "./SceneTextureRegistry";
export const SOFT_FOG_DEFAULT_WALL_HEIGHT = 4.4;
// Extinction per metre before the biome and vertical profile are applied.
export const SOFT_FOG_DENSITY = 0.14;

interface MoteCloud {
  object: THREE.Points | THREE.Sprite;
  material: BiomeParticleMaterial;
  count: number;
}

/**
 * Soft volume haze from mood. Pulls mist toward fog base, then caps Rec.709
 * luminance so bright ice/mist hexes cannot bleach torch contrast. Dark moods
 * keep authored depth — only bright haze is compressed.
 */
export function fogVolumeColor(mood: DungeonMood): THREE.Color {
  const color = new THREE.Color(mood.mistColor);
  color.lerp(new THREE.Color(mood.fog), 0.55);
  const lum = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
  const targetLum = 0.22;
  if (lum > targetLum) {
    color.multiplyScalar(targetLum / lum);
  } else {
    // Mild settle for already-dark authored mist (grim/frost/molten).
    color.multiplyScalar(0.88);
  }
  return color;
}

/** Spread the visible grains across the floor without filling the sight line. */
export const BIOME_PARTICLE_DENSITY_DESKTOP = 1.6;
export const BIOME_PARTICLE_DENSITY_COMPACT = 1.05;

function createDustTexture(): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([255, 250, 235, 255]);
    const texture = new THREE.DataTexture(data, 1, 1);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create dust texture.");
  // Hotter core + shorter falloff so each mote reads as a speck, not a faint smear.
  const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 14);
  gradient.addColorStop(0, "rgba(255, 252, 240, 1)");
  gradient.addColorStop(0.22, "rgba(255, 244, 210, 0.95)");
  gradient.addColorStop(0.55, "rgba(230, 215, 175, 0.55)");
  gradient.addColorStop(1, "rgba(160, 150, 120, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** How hard a biome-event pulse ramps ceiling precipitation opacity. */
export const CEILING_EVENT_OPACITY_BOOST = 2.35;
/** Extra fall speed while a biome-event pulse is active. */
export const CEILING_EVENT_SPEED_BOOST = 1.7;

export class AtmosphereSystem {
  readonly stats = { motes: 0 };
  private readonly group = new THREE.Group();
  private readonly dustTexture: THREE.Texture;
  private density = 0;
  private readonly particles: BiomeParticleMaterial[] = [];
  private wake = 0;
  private ceilingParticleMaterial: BiomeParticleMaterial | null = null;
  private ceilingBaseOpacity = 0;
  private ceilingBaseSpeed = 0;
  /** 0..1 — biome event pulse (dustfall, cinderfall, …) intensifies ceiling fallers. */
  private eventPulse = 0;
  /** 0..1 — clarity pickup thins the room fog. */
  private fogClearPulse = 0;
  private elapsed = 0;
  private readonly wallHeight: number;
  private readonly viewer = new THREE.Vector3();
  private disposed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly tileSize: number,
    private readonly grid: Pick<LocalLightGrid, "map" | "transform" | "volume">,
    wallHeight: number = SOFT_FOG_DEFAULT_WALL_HEIGHT,
    private readonly textureSink?: SceneTextureSink,
  ) {
    this.wallHeight = wallHeight;
    this.dustTexture = createDustTexture();
    this.textureSink?.register(this.dustTexture);
    this.group.name = "Dungeon atmosphere";
    scene.add(this.group);
  }

  /**
   * Intensifies biome ceiling precipitation (grit, ash, spores, drips).
   * Environment-only: no screen streaks — particles fall from the slab.
   */
  setEventPulse(amount: number): void {
    this.eventPulse = THREE.MathUtils.clamp(amount, 0, 1);
    this.applyCeilingEventPulse();
  }

  /** Temporary clarity pickup: fade the room fog. */
  setFogClearPulse(amount: number): void {
    this.fogClearPulse = THREE.MathUtils.clamp(amount, 0, 1);
    this.applyCeilingEventPulse();
    this.updateFog();
  }

  // During preparation the detached floor owns these renderables, including
  // cleanup on cancellation. Adoption transfers them to the live fog rig.
  private readonly staged = new WeakMap<
    THREE.Group,
    NonNullable<ReturnType<AtmosphereSystem["clouds"]>>
  >();

  prepareFloor(dungeon: DungeonData, mood: DungeonMood, root: THREE.Group) {
    const clouds = this.clouds(dungeon, mood);
    if (!clouds) return;
    root.add(clouds.support.object, clouds.signature.object, clouds.ceiling.object);
    this.staged.set(root, clouds);
  }

  private clouds(dungeon: DungeonData, mood: DungeonMood) {
    const random = createSeededRandom(`${dungeon.seed}:atmosphere`);
    const floorCells: GridCell[] = [];
    for (let y = 0; y < dungeon.height; y += 1) {
      for (let x = 0; x < dungeon.width; x += 1)
        if (dungeon.grid[y]?.[x] === FLOOR) floorCells.push({ x, y });
    }

    if (!floorCells.length) return;

    const profile = getBiomeParticleProfile(mood.id);
    const support = this.createMoteCloud(dungeon, floorCells, random, profile.support);
    const signature = this.createMoteCloud(dungeon, floorCells, random, profile.signature);
    const ceiling = this.createMoteCloud(dungeon, floorCells, random, profile.ceiling);
    biomeParticleHandles(support.material)!.uOpacity.value *= mood.dustOpacityScale;
    return { support, signature, ceiling, profile };
  }

  setDungeon(
    dungeon: DungeonData,
    mood: DungeonMood = getDungeonMood("ash"),
    root?: THREE.Group,
  ): void {
    this.clear();
    this.elapsed = 0;
    this.eventPulse = 0;
    this.fogClearPulse = 0;
    this.wake = 0;
    this.density = SOFT_FOG_DENSITY * mood.volumeFogMul;
    const volume = this.grid.volume;
    if (volume) {
      const tint = fogVolumeColor(mood);
      volume.fog.set(tint.r, tint.g, tint.b, this.density);
      volume.fogFlow.set(0, 0);
    }

    const clouds = root ? this.staged.get(root) : this.clouds(dungeon, mood);
    if (!clouds) return;
    if (root) this.staged.delete(root);
    const { support, signature, ceiling, profile } = clouds;
    this.particles.push(support.material, signature.material, ceiling.material);
    this.ceilingParticleMaterial = ceiling.material;
    this.ceilingBaseOpacity = profile.ceiling.opacity;
    this.ceilingBaseSpeed = profile.ceiling.speed;
    this.applyCeilingEventPulse();
    this.group.add(support.object, signature.object, ceiling.object);
    this.stats.motes = support.count + signature.count + ceiling.count;
  }

  private updateFog(): void {
    const volume = this.grid.volume;
    if (!volume) return;
    volume.fog.w = this.density * (1 - this.fogClearPulse * 0.94);
    volume.fogFlow.set(this.elapsed, this.wake);
  }

  update(delta: number, viewerPosition?: THREE.Vector3Like, animate = true, reduced = false): void {
    if (animate && !reduced) this.elapsed += delta;
    if (viewerPosition) {
      const travel = Math.hypot(viewerPosition.x - this.viewer.x, viewerPosition.z - this.viewer.z);
      // Ignore floor changes and teleports. Leave a short wake after a sprint.
      const speed = animate && travel < 1.5 && delta > 0 ? travel / delta : 0;
      this.wake = reduced
        ? 0
        : THREE.MathUtils.damp(this.wake, THREE.MathUtils.smoothstep(speed, 0.55, 4.7), 5, delta);
      this.viewer.set(viewerPosition.x, viewerPosition.y, viewerPosition.z);
    }
    this.updateFog();
    for (const material of this.particles) {
      const handles = biomeParticleHandles(material)!;
      handles.uViewer.value.copy(this.viewer);
      handles.uTime.value = this.elapsed;
      handles.uDraft.value = this.wake;
      if (animate && !reduced) handles.uTravel.value += delta * handles.uSpeed.value;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.textureSink?.unregister(this.dustTexture);
    this.dustTexture.dispose();
    this.scene.remove(this.group);
  }

  private applyCeilingEventPulse(): void {
    if (!this.ceilingParticleMaterial) return;
    const handles = biomeParticleHandles(this.ceilingParticleMaterial);
    if (!handles) return;
    const pulse = this.eventPulse;
    const clearFade = 1 - this.fogClearPulse * 0.72;
    handles.uOpacity.value = Math.min(
      1,
      this.ceilingBaseOpacity * (1 + pulse * (CEILING_EVENT_OPACITY_BOOST - 1)) * clearFade,
    );
    handles.uSpeed.value = this.ceilingBaseSpeed * (1 + pulse * (CEILING_EVENT_SPEED_BOOST - 1));
  }

  private createMoteCloud(
    dungeon: DungeonData,
    floorCells: readonly GridCell[],
    random: ReturnType<typeof createSeededRandom>,
    layer: BiomeParticleLayerProfile,
  ): MoteCloud {
    const densityScale =
      typeof window !== "undefined" && window.innerWidth <= 820
        ? BIOME_PARTICLE_DENSITY_COMPACT
        : BIOME_PARTICLE_DENSITY_DESKTOP;
    const count = Math.min(
      layer.maxCount,
      Math.max(layer.minCount, Math.round(floorCells.length * layer.perFloor * densityScale)),
    );
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const tints = new Float32Array(count);
    const sizeSpan = Math.max(0, layer.sizeMax - layer.sizeMin);
    const cells = [...floorCells];
    for (let index = cells.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random.next() * (index + 1));
      [cells[index], cells[swapIndex]] = [cells[swapIndex]!, cells[index]!];
    }
    const ceilingSpawn = isCeilingPrecipitationLayer(layer);
    for (let index = 0; index < count; index += 1) {
      const cell = cells[index % cells.length]!;
      const point = gridToWorld(dungeon, cell, this.tileSize);
      // Column field fills the room; ceiling drips seed near the slab.
      const y = ceilingSpawn
        ? this.wallHeight * (0.9 + random.next() * 0.08)
        : 0.15 + Math.pow(random.next(), 1.08) * (this.wallHeight * 0.88);
      // Sparse ceiling fallers cluster slightly so some spots feel wetter/dirtier.
      const cluster = ceilingSpawn && random.next() < 0.35 ? 0.22 : 0.5;
      positions[index * 3] = point.x + (random.next() - 0.5) * this.tileSize * cluster * 2;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = point.z + (random.next() - 0.5) * this.tileSize * cluster * 2;
      const sizeT = Math.pow(random.next(), 1.35);
      sizes[index] = layer.sizeMin + sizeSpan * sizeT;
      phases[index] = random.next();
      tints[index] = Math.pow(random.next(), 1.5);
    }
    const data: BiomeParticleGeometryData = {
      positions,
      sizes,
      phases,
      tints,
      count,
    };
    const assembly = createBiomeParticleAssembly(
      {
        map: this.dustTexture,
        layer,
        wallHeight: this.wallHeight,
        spill: this.grid.map,
        grid: this.grid.transform,
      },
      data,
      `Biome particles: ${layer.name}`,
    );
    return { object: assembly.object, material: assembly.material, count: assembly.count };
  }

  private clear(): void {
    if (this.grid.volume) this.grid.volume.fog.w = 0;
    while (this.group.children.length > 0) {
      const child = this.group.children[0]!;
      this.group.remove(child);
      const object = child as THREE.Points | THREE.Sprite;
      if ((object as THREE.Points).isPoints) (object as THREE.Points).geometry.dispose();
      const material = object.material;
      const materials = Array.isArray(material) ? material : material ? [material] : [];
      for (const entry of materials) entry.dispose();
    }
    this.particles.length = 0;
    this.ceilingParticleMaterial = null;
    this.ceilingBaseOpacity = 0;
    this.ceilingBaseSpeed = 0;
    this.eventPulse = 0;
    this.fogClearPulse = 0;

    this.stats.motes = 0;
  }
}
