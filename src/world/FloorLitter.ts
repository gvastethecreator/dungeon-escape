import * as THREE from "three";
import type { SeededRandom } from "../core/random";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { FLOOR_UV_SCALE } from "./TextureTreatment";
import { SceneGeometry } from "./SceneGeometry";

const loader = new THREE.TextureLoader();
function load(url: string) {
  return typeof Bun !== "undefined" ? new THREE.Texture() : loader.loadAsync(url);
}
const [map, normalMap, height] = await Promise.all([
  load("/assets/models/litter.webp"),
  load("/assets/models/litter-normal.webp"),
  load("/assets/models/litter-height.webp"),
]);
map.colorSpace = THREE.SRGBColorSpace;
for (const texture of [map, normalMap, height]) {
  texture.anisotropy = 4;
  texture.channel = 1;
}
export const litterMaterial = new THREE.MeshStandardMaterial({
  map,
  normalMap,
  displacementMap: height,
  displacementScale: 0.014,
  color: new THREE.Color().setRGB(0.38, 0.48, 0.53),
  roughness: 0.99,
  vertexColors: true,
  transparent: true,
  alphaTest: 0.012,
  opacity: 0.86,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});
litterMaterial.userData.sharedDungeonMaterial = true;

// Nine variations per material. The final sheet holds three smaller families.
const straw = 0,
  stone = 9,
  bone = 18,
  leaf = 27,
  rust = 36,
  ice = 45,
  glass = 48,
  paper = 51;
const debris: Record<DungeonMoodId, readonly number[]> = {
  ancient: [straw, stone, bone],
  iron: [rust, stone, straw],
  fungal: [leaf, straw, bone],
  grim: [bone, stone, straw],
  sunken: [leaf, rust, stone],
  verdant: [leaf, straw, stone],
  inferno: [bone, rust, bone],
  backrooms: [paper, glass, stone],
  frost: [ice, stone, bone],
  ash: [stone, straw, rust],
  molten: [rust, stone, glass],
  obsidian: [glass, stone, bone],
};
const plane = new THREE.PlaneGeometry(1, 1, 6, 6);

export class FloorLitter extends SceneGeometry {
  private readonly patches = Array.from({ length: 54 }, () => [] as { x: number; z: number }[]);
  finish(width: number, height: number, tile: number) {
    this.floorUVs(width, height, tile, FLOOR_UV_SCALE, this.mood);
  }
  private readonly pose = new THREE.Object3D();
  constructor(
    private readonly mood: DungeonMoodId,
    private readonly rng: SeededRandom,
  ) {
    super();
  }

  private stamp(
    slot: number,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    yaw: number,
    tint: number,
    wall = false,
    crop?: THREE.Vector2,
  ) {
    const pose = this.pose;
    pose.position.set(x, y, z);
    pose.rotation.set(wall ? 0 : -Math.PI / 2, yaw, 0, "YXZ");
    pose.scale.set(w, d, 1);
    pose.updateMatrix();
    this.append(plane, pose.matrix, tint, slot, crop);
  }

  patch(x: number, z: number, yaw: number, size: number, family?: number, height = 0) {
    const r = this.rng,
      choices = debris[this.mood];
    const roll = r.next();
    const base = family ?? choices[roll < 0.54 ? 0 : roll < 0.84 ? 1 : 2]!;
    // Reuse a full motif only beyond the visible part of the floor.
    // Where the local palette runs out, scatter individual fragments instead.
    const count = base >= ice ? 3 : 9,
      start = r.integer(0, count - 1);
    let slot = -1,
      crop: THREE.Vector2 | undefined;
    for (let i = 0; i < count; i++) {
      const candidate = base + ((start + i) % count);
      if (!this.patches[candidate]!.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= 38 ** 2)) {
        slot = candidate;
        this.patches[slot]!.push({ x, z });
        break;
      }
    }
    if (slot < 0) {
      slot = base + start;
      size *= 0.53;
      crop = new THREE.Vector2(r.next() * 0.57, r.next() * 0.57);
    }
    // Rotate diagonal clusters to follow the wall. Alternate their direction
    // without mirroring tangent space or repeating a straight seam.
    const diagonal =
      base === straw || base === leaf
        ? -0.78
        : base === stone
          ? slot % 3 === 0
            ? 0.74
            : -0.62
          : -0.15;
    if (base === paper) size *= 1.58;
    // Dark oxide tends to disappear into the iron floor at a grazing angle.
    if (this.mood === "iron" && base === rust) size *= 1.32;
    if (this.mood === "fungal" && base === leaf) size *= 1.24;
    if (this.mood === "verdant" && base === leaf) size *= crop ? 1.63 : 1.18;
    const turn = diagonal + (r.chance(0.5) ? Math.PI : 0) + (r.next() - 0.5) * 0.74;
    this.stamp(
      slot,
      x,
      height + 0.006 + r.next() * 0.003,
      z,
      size,
      size * (0.78 + r.next() * 0.24),
      yaw + turn,
      this.mood === "iron"
        ? 0xffffff
        : this.mood === "frost"
          ? 0xd1e4f6
          : this.mood === "fungal"
            ? 0xd4e8bc
            : this.mood === "verdant" && base === leaf
              ? 0xdfff9c
              : this.mood === "inferno"
                ? base === bone
                  ? 0x6e4a44
                  : 0x3a0b12
                : 0xe7dfd6,
      false,
      crop,
    );
  }
  rim(x: number, z: number, tile: number) {
    // Keep the inner hazard readable. Loose matter crosses the recessed lip.
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 2 + (this.rng.next() - 0.5) * 0.82;
      const radius = tile * 0.41;
      this.patch(
        x + Math.sin(a) * radius,
        z + Math.cos(a) * radius,
        a,
        0.74 + this.rng.next() * 0.54,
        undefined,
        0.012,
      );
    }
  }
  wall(x: number, z: number, yaw: number) {
    this.stamp(54, x, 0.98, z, 1.27, 1.14, yaw, 0xffffff, true);
    this.stamp(
      55,
      x + 0.48 * Math.cos(yaw),
      0.53,
      z - 0.48 * Math.sin(yaw),
      1.37,
      1.4,
      yaw,
      0xc4bcb4,
      true,
    );
  }
  trail(x: number, z: number, yaw: number, kind: string) {
    const family =
      this.mood === "backrooms"
        ? paper
        : kind === "remains"
          ? bone
          : kind === "cell"
            ? stone
            : kind === "workshop"
              ? rust
              : kind === "camp" && this.mood === "ancient"
                ? straw
                : undefined;
    for (let i = 0; i < 5; i++) {
      const d = -0.22 + i * 0.36,
        s = (this.rng.next() - 0.5) * 1.45;
      this.patch(
        x + Math.sin(yaw) * d + Math.cos(yaw) * s,
        z + Math.cos(yaw) * d - Math.sin(yaw) * s,
        yaw + 1.57,
        1.48 - 0.195 * i,
        family,
      );
    }
  }
}
