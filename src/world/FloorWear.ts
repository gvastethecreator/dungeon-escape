import * as THREE from "three";
import { floodPaving, waterGrain } from "./SunkenDetail";
import { obsidianPaving } from "./ObsidianPaving";
import { ironPaving } from "./IronPaving";
import { blackIce } from "./BlackIce";
import { grimBoards } from "./GrimBoards";
import { kilnPaving } from "./KilnPaving";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { roomLight } from "../systems/LivingLight";
import { createSeededRandom } from "../core/random";

// A 512px repeat at 0.77 per 2.4 m tile gives about 165 texels per metre.
// The paving below shallow water must use the same projection.
export const FLOOR_UV_SCALE = 0.77;

// The macro mask follows the active slab. The much finer pore pattern repeats
// independently of its albedo. Both are filtered in the distance.
const SIZE = 768;

function filtered(data: Uint8Array, size: number, repeat = false) {
  const texture = new THREE.DataTexture(data, size, size);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Periodic grit, with the slope of the same grains in tangent space. */
function gritTexture() {
  const n = 256;
  const rng = createSeededRandom("pitted paving");
  const heights = new Float32Array(n * n);
  const data = new Uint8ClampedArray(n * n * 4);
  for (let pitch = 64; pitch >= 1; pitch >>= 1) {
    const count = n / pitch;
    const samples = Float32Array.from({ length: count * count }, () => rng.next() - 0.5);
    for (let y = 0; y < n; y++) {
      const row = Math.floor(y / pitch) * count;
      const next = (row + count) % samples.length;
      const v = THREE.MathUtils.smoothstep(y % pitch, 0, pitch);
      for (let x = 0; x < n; x++) {
        const left = Math.floor(x / pitch);
        const right = (left + 1) % count;
        const u = THREE.MathUtils.smoothstep(x % pitch, 0, pitch);
        const top = THREE.MathUtils.lerp(samples[row + left]!, samples[row + right]!, u);
        const bottom = THREE.MathUtils.lerp(samples[next + left]!, samples[next + right]!, u);
        const i = y * n + x;
        heights[i] =
          heights[i]! + THREE.MathUtils.lerp(top, bottom, v) * (pitch >= 8 ? 0.32 : 0.18);
        if (pitch === 8) data[i * 4 + 3] = 128 + heights[i]! * 310;
      }
    }
  }
  for (let i = 0; i < heights.length; i++) {
    const x = i % n;
    data[i * 4] =
      128 + 145 * (heights[x ? i - 1 : i + n - 1]! - heights[x === n - 1 ? i + 1 - n : i + 1]!);
    data[i * 4 + 1] =
      128 +
      145 *
        (heights[(i + heights.length - n) % heights.length]! - heights[(i + n) % heights.length]!);
    data[i * 4 + 2] = 128 + heights[i]! * 380;
  }
  const pixels = new Uint8Array(data.buffer);
  return filtered(pixels, n, true);
}

// Linear pigment multiplier, micro-relief, moisture retention, foot polish,
// grain length along the boards or the flow of the sediment.
const finishes: Record<
  DungeonMoodId,
  {
    stain: [number, number, number];
    relief: number;
    moisture: number;
    polish: number;
    stretch: number;
  }
> = {
  ancient: { stain: [0.99, 0.56, 0.23], relief: 1.86, moisture: 0.32, polish: 0.17, stretch: 1 },
  ash: { stain: [0.72, 0.58, 0.52], relief: 1.75, moisture: 0, polish: 0.135, stretch: 1.32 },
  inferno: { stain: [0.82, 0.18, 0.15], relief: 1.2, moisture: 0.87, polish: 0.12, stretch: 1.28 },
  backrooms: {
    stain: [0.39, 0.24, 0.14],
    relief: 2.05,
    moisture: 0.08,
    polish: 0.035,
    stretch: 1,
  },
  frost: { stain: [2.1, 2.55, 2.85], relief: 1.3, moisture: 0.91, polish: 0.15, stretch: 1.14 },
  fungal: { stain: [0.79, 0.83, 0.39], relief: 1.26, moisture: 0.93, polish: 0.1, stretch: 0.93 },
  grim: { stain: [0.46, 0.29, 0.16], relief: 1.35, moisture: 0.04, polish: 0.075, stretch: 1.46 },
  iron: { stain: [0.76, 0.26, 0.12], relief: 1.42, moisture: 0.12, polish: 0.14, stretch: 1 },
  molten: { stain: [0.41, 0.29, 0.24], relief: 1.64, moisture: 0.045, polish: 0.18, stretch: 1 },
  obsidian: {
    stain: [0.68, 0.49, 0.83],
    relief: 1.54,
    moisture: 0.24,
    polish: 0.055,
    stretch: 1.34,
  },
  sunken: { stain: [0.52, 0.68, 0.31], relief: 1.6, moisture: 1, polish: 0.19, stretch: 2.4 },
  verdant: {
    stain: [0.53, 0.97, 0.24],
    relief: 1.34,
    moisture: 0.8,
    polish: 0.085,
    stretch: 0.89,
  },
};

// Height of the shoulder above a recessed joint (floor, wall), slope of
// the fine grain and how strongly the exposed face takes a polish. The
// authored depth maps use different ranges, especially ash and black ice.
const profiles: Record<DungeonMoodId, [number, number, number, number]> = {
  ancient: [0.752, 0.425, 1.14, 0.38],
  ash: [0.88, 0.41, 1.23, 0.12],
  inferno: [0.64, 0.52, 0.71, 0.85],
  backrooms: [0.66, 0.805, 0.74, 0.06],
  frost: [0.563, 0.438, 0.58, 0.83],
  fungal: [0.59, 0.835, 0.98, 0.56],
  grim: [0.704, 0.51, 0.74, 0.38],
  iron: [0.912, 0.47, 0.88, 0.62],
  molten: [0.785, 0.49, 1.23, 0.23],
  obsidian: [0.873, 0.665, 0.72, 0.48],
  sunken: [0.65, 0.49, 0.66, 0.96],
  verdant: [0.746, 0.49, 1.05, 0.47],
};

// Interpolate a small displacement across each course of natural stone.
// Adjacent cells use the very same endpoints. Keep machined seams straight.
export function floorDrift(mood: DungeonMoodId, row: number): number {
  if (mood === "backrooms" || mood === "iron" || mood === "grim" || mood === "obsidian") return 0;
  if (mood === "ash") return 0.052 * Math.sin(row * 1.71) + 0.028 * Math.sin(row * 0.9);
  return 0.185 * Math.sin(row * 1.31) + 0.109 * Math.sin(row * 1.97);
}

// Keep each map's cut stones, but let a second, much longer course
// displace their outlines. Both grain lookups use alpha. Compensate
// the height channel so the extra offset does not darken the mortar.
function brokenCourses(make: typeof kilnPaving, amount: number) {
  return (grit: Uint8Array, size: number) => {
    const data = make(grit, size);
    const pixels = new Uint8ClampedArray(data.buffer);
    for (let i = 0; i < pixels.length; i += 4) {
      const shift = (grit[i + 3]! - 128) * amount;
      pixels[i + 3] = pixels[i + 3]! + shift;
      pixels[i + 2] = pixels[i + 2]! + 0.83 * shift;
    }
    return data;
  };
}

// Alternate loops of light and dark yarn. The coarser channels follow
// flattened runs through the nap rather than a second layer of stone grit.
function carpet(grit: Uint8Array, n: number) {
  const data = new Uint8ClampedArray(grit.length);
  const tau = (2 * Math.PI) / n;
  for (let y = 0; y < n; y++) {
    const weft = Math.cos(14 * y * tau);
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x);
      // Quarter-turn carpet tiles. Keep alpha almost constant: it also
      // offsets the next texture lookup and would bow the recessed seams.
      const pitch = n / 4;
      const u = ((x + n / 8) % pitch) - pitch / 2 + 0.5;
      const v = ((y + n / 8) % pitch) - pitch / 2 + 0.5;
      const cross = (Math.floor(x / pitch) + Math.floor(y / pitch)) % 2;
      const stain = grit[i + 3]! - 128;
      const loop = 54 * (cross ? y : x) * tau + stain / 14 + 1.65 * weft;
      const joint = Math.max(0, 1 - Math.min(Math.abs(u), Math.abs(v)) / 2.8);
      const drag = Math.sin(tau * (2 * x - y) + stain * 0.004);
      const bruise = Math.max(0, drag - 0.92) * Math.max(0, stain + 17);
      const fold = (33 + 0.22 * stain) * joint;
      const curl = 12 * Math.sin(loop);
      data[i] =
        grit[i]! + (cross ? 0 : curl) - Math.sign(u) * (Math.abs(u) < Math.abs(v) ? fold : 0);
      data[i + 1] =
        grit[i + 1]! + (cross ? curl : 0) - Math.sign(v) * (Math.abs(v) <= Math.abs(u) ? fold : 0);
      data[i + 3] = 128 + stain * 0.08;
      data[i + 2] = 134 + cross * 8 - fold + Math.cos(loop) * 5 - bruise * 3.1 + stain * 0.47;
    }
  }
  return new Uint8Array(data.buffer);
}

// Verdant and Ash have the courses baked into all four floor maps.
// Keep the independent pore sample free of a second set of joints.
const grainFor: Partial<Record<DungeonMoodId, typeof kilnPaving>> = {
  backrooms: carpet,
  molten: brokenCourses(kilnPaving, 0.46),
  grim: grimBoards,
  sunken: waterGrain,
  obsidian: obsidianPaving,
  iron: ironPaving,
  frost: blackIce,
};

export interface FloorWearField {
  pixels: Uint8Array;
  geode: THREE.Vector4;
}

export class FloorWear {
  readonly mask = filtered(new Uint8Array(SIZE * SIZE * 4), SIZE);
  // Keep the uncut height field available at a different scale on walls
  // and floors. The paving recipes can replace grain without changing it.
  readonly detail = gritTexture();
  private readonly grit = this.detail.image.data as Uint8Array;
  readonly grain = filtered(this.grit, this.detail.image.width, true);
  readonly profile = new THREE.Vector4();
  readonly geode = new THREE.Vector4(0, 0, 0, 0);
  private readonly grains: Partial<Record<DungeonMoodId, Uint8Array>> = {};
  readonly scale = new THREE.Vector2();
  readonly threshold = new THREE.Color();
  readonly deposit = new THREE.Vector3();
  readonly finish = new THREE.Vector4();

  apply(d: DungeonData, tile: number, mood: DungeonMoodId, field: FloorWearField) {
    const f = finishes[mood];
    this.profile.fromArray(profiles[mood]);
    const makeGrain = grainFor[mood];
    const surface = makeGrain
      ? (this.grains[mood] ??= makeGrain(this.grit, this.grain.image.width))
      : this.grit;
    if (this.grain.image.data !== surface) {
      this.grain.image.data = surface;
      this.grain.anisotropy = mood === "ash" ? 8 : 1;
      this.grain.needsUpdate = true;
    }
    this.finish.set(f.relief, f.moisture, f.polish, f.stretch);
    this.deposit.fromArray(f.stain);
    this.scale.set(1 / (d.width * tile), 1 / (d.height * tile));
    this.geode.copy(field.geode);
    this.mask.image.data = field.pixels;
    this.mask.needsUpdate = true;
  }

  /** Bake into detached storage. R holds occlusion, G traffic, B water
   * margins, A the transition to the shared corridor palette. */
  *prepare(d: DungeonData, runtime: ResidentFloorRuntime, tile: number, mood: DungeonMoodId) {
    const pixels = new Uint8Array(SIZE * SIZE * 4);
    const geode = new THREE.Vector4(0, 0, 0, 0);
    const sx = SIZE / (d.width * tile),
      sz = SIZE / (d.height * tile);
    const stamp = (channel: number, x: number, z: number, w: number, h: number, fade: number) => {
      const cx = SIZE / 2 + x * sx,
        cy = SIZE / 2 + z * sz;
      const rx = (w + fade) * sx,
        ry = (h + fade) * sz;
      const x0 = Math.max(0, Math.floor(cx - rx)),
        x1 = Math.min(SIZE, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - ry)),
        y1 = Math.min(SIZE, Math.ceil(cy + ry));
      for (let j = y0; j < y1; j++) {
        const dz = Math.max(0, Math.abs(j + 0.5 - cy) / sz - h);
        for (let i = x0; i < x1; i++) {
          const dx = Math.max(0, Math.abs(i + 0.5 - cx) / sx - w);
          const k = (j * SIZE + i) * 4 + channel;
          const distance = Math.sqrt(dx * dx + dz * dz);
          pixels[k] = Math.max(pixels[k]!, 255 * (1 - distance / fade));
        }
      }
    };
    const X = (c: GridCell) => (c.x + 0.5 - d.width / 2) * tile;
    const Z = (c: GridCell) => (c.y + 0.5 - d.height / 2) * tile;
    const half = tile * 0.5;
    for (let y = 0; y < d.height; y++) {
      if (y && y % 16 === 0) yield;
      for (let x = 0; x < d.width; x++) {
        if (d.grid[y]![x] !== FLOOR) continue;
        const px = X({ x, y }),
          pz = Z({ x, y });
        if (d.grid[y]![x - 1] !== FLOOR) stamp(0, px - half, pz, 0, half, 1.13);
        if (d.grid[y]![x + 1] !== FLOOR) stamp(0, px + half, pz, 0, half, 1.13);
        if (d.grid[y - 1]?.[x] !== FLOOR) stamp(0, px, pz - half, half, 0, 1.13);
        if (d.grid[y + 1]?.[x] !== FLOOR) stamp(0, px, pz + half, half, 0, 1.13);
      }
    }
    for (const room of d.rooms) {
      const x = (room.x + room.width / 2 - d.width / 2) * tile;
      const z = (room.y + room.height / 2 - d.height / 2) * tile;
      for (const sign of [-1, 1]) {
        stamp(3, x + sign * room.width * half, z, 0, room.height * half, 1.42);
        stamp(3, x, z + sign * room.height * half, room.width * half, 0, 1.42);
      }
    }
    function track(a: GridCell, b: GridCell) {
      const dx = X(b) - X(a),
        dz = Z(b) - Z(a);
      const count = Math.ceil(Math.hypot(dx, dz) / 0.48);
      for (let i = 0; i < count; i++) {
        const x = X(a) + (dx * i) / count,
          z = Z(a) + (dz * i) / count;
        stamp(1, x + 0.22 * Math.sin(z * 0.86), z + 0.21 * Math.sin(x * 0.69), 0, 0, 1.32);
      }
    }
    yield;
    for (const route of d.topology?.routes ?? []) {
      for (let i = 1; i < route.length; i++) track(route[i - 1]!, route[i]!);
    }
    for (const doorway of d.topology?.doorways ?? []) {
      const room = d.rooms.find((r) => r.id === doorway.roomId);
      if (room) track(room.center, doorway.outside);
    }
    yield;
    runtime.life?.groundContact?.bake(stamp);
    for (const box of runtime.colliders) {
      if ((box.minY ?? 0) > 0.24) continue;
      stamp(
        0,
        (box.minX + box.maxX) / 2,
        (box.minZ + box.maxZ) / 2,
        (box.maxX - box.minX) * 0.44,
        (box.maxZ - box.minZ) * 0.44,
        0.84,
      );
    }
    for (const chest of runtime.chests) {
      const p = chest.root.position;
      stamp(0, p.x, p.z, 0.38, 0.32, 0.68);
    }
    for (const { cell } of runtime.hazardTileSystem?.placements ?? [])
      stamp(0, X(cell), Z(cell), half * 0.79, half * 0.79, 0.72);
    // The basalt rim around lava collects soot instead of moisture.
    const lava = mood === "molten" || mood === "obsidian";
    for (const cell of d.decoration ?? []) {
      if (cell.kind !== "pool" && cell.kind !== "lake") continue;
      if (lava) stamp(0, X(cell), Z(cell), half * 0.87, half * 0.87, 0.88);
      else stamp(2, X(cell), Z(cell), half, half, 1.16);
    }
    // In the lava rooms blue carries no water. Mark the bright spines
    // inside each solid bay for the reflected ray on the black paving.
    if (mood === "obsidian") {
      const tint = new THREE.Color(roomLight.obsidian.shaft);
      for (const { wall, overhead, site, position } of runtime.life?.corners ?? []) {
        if (!wall || overhead) continue;
        geode.set(tint.r, tint.g, tint.b, position.y);
        const dx = Math.sin(site.yaw);
        const dz = Math.cos(site.yaw);
        for (const side of [-0.39, 0, 0.39]) {
          stamp(
            2,
            site.x + 0.21 * dx + side * dz,
            site.z + 0.21 * dz - side * dx,
            0.04 + 0.31 * Math.abs(dx),
            0.04 + 0.31 * Math.abs(dz),
            0.25,
          );
        }
      }
    }
    if (mood === "sunken") floodPaving(pixels, runtime.ambientBeams, stamp);
    return { pixels, geode };
  }

  dispose() {
    this.detail.dispose();
    this.mask.dispose();
    this.grain.dispose();
  }
}

/** The same material response is built as nodes in TextureTreatment.tsl.ts. */
export const floorUniforms = /* glsl */ `
uniform sampler2D uFootprint, uGrain;
uniform vec2 uFloorScale;
uniform vec3 uDeposit, uThreshold;
uniform vec4 uFinish, uGeode;
`;

export const floorFragment = /* glsl */ `
#include <map_fragment>
vec2 p = vBfWorldPos.xz;
vec4 field = texture2D(uFootprint, p * uFloorScale + .5);
vec4 rock = texture2D(uGrain, mat2(.11,.074,-.074,.11)*p);
vec4 grain = texture2D(uGrain, vec2(p.x,-p.y/uFinish.w)*.51 + rock.aa*.15);
float closeUp = 1.0 - smoothstep(2.6,9.5,vViewPosition.z);
float relief = .52;
#ifdef USE_AOMAP
  relief = texture2D(aoMap,vAoMapUv).r;
#endif
float grit = grain.b - grain.a*.83 - .085;
float mottling = (rock.a-.5)*.86 + (grain.a-.5)*.55 + grit*.67;
float edge = smoothstep(.02,.89,field.r + mottling*.69);
float contact = smoothstep(.68,1.,field.r);
float worn = smoothstep(.03,.87,field.g + mottling*.62)*(1.-edge);
float crust = smoothstep(.23,.6,field.r*.46 + mottling + (.52-relief)*.68)*(1.-worn*.78);
float water = smoothstep(.37,.56,field.b*.66 - mottling*1.21 + (.52-relief)*.41) * uFinish.y;
float pores = uFinish.x * (1.+crust*.44-worn*.36-water*.78) * closeUp;
vec3 tone = mix(vec3(1.),uThreshold/max(diffuse,vec3(.001)),smoothstep(.0,.78,field.a));
tone *= mix(vec3(1.),uDeposit,min(1.,crust*.88+edge*.47));
tone *= (.92 + .37*worn + .38*mottling + grit*pores*1.14)
      * (1.-.47*edge) * (1.-.69*contact) * (1.-.26*water);
diffuseColor.rgb *= tone * (.38+.7*smoothstep(.17,.73,relief));
`;
