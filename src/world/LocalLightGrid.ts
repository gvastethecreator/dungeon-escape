import type { HeroAura } from "./HeroAura";
import { chestLight, CHEST_REVEAL_SECONDS } from "./ChestPresentation";
import { lightForPickup } from "./PickupLight";
import type { LightVolume } from "../systems/LightVolume";
import { surfaceResponse } from "../systems/SurfaceResponse";
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import * as THREE from "three";
import { response } from "./PowerReactions";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import type { DungeonMoodId } from "../systems/DungeonMood";
import {
  creatureTint,
  flameStrength,
  roomLight,
  torchTint,
  tubeStrength,
} from "../systems/LivingLight";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { hasGridLineOfSight, clearFloorPath, blockedAtHole } from "./LightOcclusion";
import { EscapeLight } from "./EscapeLight";
import { fleshBeat, fleshClock, fleshMotion } from "./FleshPulse";

// Pickup meshes become dormant immediately. Keep both the chest pool and
// the light at the last hand position alive through the HUD transition.
const sunAfterglow = 1.16;
const sunFade = (age: number) => 1 - THREE.MathUtils.smoothstep(age, 0, sunAfterglow);

const SIZE = 128;
const STEP = 0.3;
const EXTENT = SIZE * STEP;
const farGateLight: Partial<Record<DungeonMoodId, number>> = {
  ancient: 0x8299c0,
  ash: 0xff9d52,
  frost: 0x4cc3ff,
  molten: 0xd75422,
};

// Relative strength of the distant bounce from room fittings and edges.
// A bright paper wall needs less light than soot or wet metal.
const distantBounce: Record<DungeonMoodId, number> = {
  ancient: 0.18,
  ash: 0.76,
  inferno: 0.22,
  backrooms: 0.14,
  frost: 0.52,
  fungal: 0.68,
  grim: 0.52,
  iron: 0.87,
  molten: 0.87,
  obsidian: 1,
  sunken: 0.67,
  verdant: 0.13,
};

// The texture travels in whole texels. RGB carries incident colour, alpha
// darkens contact edges. The empty border clamps samples outside the window.
export class LocalLightGrid {
  volume?: LightVolume;
  private readonly data = new Uint8ClampedArray(SIZE * SIZE * 4);
  private readonly prior = new Uint8ClampedArray(this.data.length);
  readonly map = new THREE.DataTexture(new Uint8Array(this.data.buffer), SIZE, SIZE);
  private readonly sheen = new Uint8ClampedArray(SIZE * SIZE * 4);
  readonly reflection = new THREE.DataTexture(new Uint8Array(this.sheen.buffer), SIZE, SIZE);
  readonly transform = new THREE.Vector3(0, 0, 1 / EXTENT);
  private readonly color = new THREE.Color();
  private readonly grip = new THREE.Color();
  private readonly muzzle = new THREE.Color(0xffa34e);
  private readonly position = new THREE.Vector3();
  private readonly sources: THREE.PointLight[] = [];
  private readonly nearbyBeams: THREE.Object3D[] = [];
  private readonly pool = Array.from({ length: 6 }, () => new THREE.PointLight(0, 0, 2.35));
  // One visibility ray per source and destination tile, shared by all
  // texels in that tile. Values are reset at each new tile row.
  private readonly visibility = new Int8Array(SIZE);
  private readonly shaftColumns = new Float64Array(SIZE);
  private readonly columns = new Int32Array(SIZE);
  private readonly mask = new Uint8Array(SIZE * SIZE * 4);
  private readonly candidates = this.pool.map(() => ({
    position: new THREE.Vector3(),
    color: new THREE.Color(),
    intensity: 0,
    distance: 0,
  }));
  private readonly fade = new Float32Array(this.pool.length);
  private readonly claimed = new Uint8Array(this.pool.length);
  private previousTime = -1;
  private readonly ranks = new Float32Array(this.pool.length);
  private readonly sample = { x: 0, y: 0.24, z: 0 };
  private hand?: THREE.Vector3Like;
  private readonly origin = { x: 0, z: 0 };
  private enabled = false;
  private escape?: EscapeLight;
  private mood: DungeonMoodId = "ancient";

  constructor() {
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.reflection.minFilter = this.reflection.magFilter = THREE.LinearFilter;
    this.clear();
  }

  clear(): void {
    this.escape?.dispose();
    this.escape = undefined;
    if (this.volume) this.volume.lights.length = 0;
    this.enabled = false;
    this.previousTime = -1;
    this.fade.fill(0);
    for (const light of this.pool) light.intensity = 0;
    this.transform.x = Number.MAX_SAFE_INTEGER;
    this.sources.length = 0;
    this.nearbyBeams.length = 0;
    for (const light of this.pool) light.removeFromParent();
    this.data.fill(0);
    this.sheen.fill(0);
    this.reflection.needsUpdate = true;
    this.map.needsUpdate = true;
  }

  prepare(runtime: ResidentFloorRuntime, dungeon: DungeonData, tile: number) {
    const sources: THREE.PointLight[] = [];
    // The rig owns six lights. Reuse six more for nearby props, even when
    // a chest opens, a torch is taken or several enemies enter together.
    runtime.root.traverse((o) => {
      if (!(o instanceof THREE.PointLight)) return;
      o.layers.disable(0);
      sources.push(o);
    });
    return { sources, escape: new EscapeLight(dungeon, tile, SIZE, STEP, runtime.root) };
  }

  bind(
    runtime: ResidentFloorRuntime,
    mood: DungeonMoodId,
    dungeon: DungeonData,
    tile: number,
    prepared = this.prepare(runtime, dungeon, tile),
  ): void {
    this.clear();
    this.enabled = true;
    this.mood = mood;
    this.sources.push(...prepared.sources);
    runtime.root.add(...this.pool);
    this.escape = prepared.escape;
  }

  /** Reuse the occluded spill map for mist. The grid is in linear RGB. */
  sampleAir(x: number, z: number, target: THREE.Color): void {
    const i = Math.floor((x - this.transform.x) / STEP);
    const j = Math.floor((z - this.transform.y) / STEP);
    if (!this.enabled || i < 1 || j < 1 || i >= SIZE - 1 || j >= SIZE - 1) {
      target.setRGB(0, 0, 0);
      return;
    }
    const k = (j * SIZE + i) * 4;
    target.setRGB(this.data[k]! / 255, this.data[k + 1]! / 255, this.data[k + 2]! / 255);
  }

  private rebuildMask(dungeon: DungeonData, tile: number): void {
    this.mask.fill(0);
    for (let i = 1; i < SIZE - 1; i++)
      this.columns[i] = Math.floor(
        (this.transform.x + (i + 0.5) * STEP) / tile + dungeon.width / 2,
      );
    for (let j = 1; j < SIZE - 1; j++) {
      const y = Math.floor((this.transform.y + (j + 0.5) * STEP) / tile + dungeon.height / 2);
      const row = dungeon.grid[y];
      for (let i = 1; i < SIZE - 1; i++) {
        const x = this.columns[i]!;
        if (row?.[x] !== FLOOR) this.mask[(j * SIZE + i) * 4 + 3] = 255;
      }
    }
  }

  private shadows(runtime: ResidentFloorRuntime, light: THREE.Vector3Like, torch: number): void {
    for (const chest of runtime.chests) {
      const p = chest.root.position;
      this.shadow(light, torch, p.x, p.z, 0.59, chest.opened ? 0.7 : 1);
    }
    for (const item of runtime.pickups) {
      if (!item.keyId || item.collected) continue;
      const p = item.object.position;
      this.shadow(light, torch, p.x, p.z, 0.16, p.y + 0.15);
    }
    for (const box of runtime.colliders) {
      const x = (box.maxX + box.minX) * 0.5;
      const z = (box.maxZ + box.minZ) * 0.5;
      // Reject distant props before computing their footprint and distance.
      if (Math.abs(x - light.x) > 9 || Math.abs(z - light.z) > 9) continue;
      const radius = Math.min(1.2, Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ) * 0.4);
      this.shadow(light, torch, x, z, radius, box.maxY ?? 1);
    }
  }

  // Project a soft umbra away from the hand, shortening it as the light rises.
  private shadow(
    light: THREE.Vector3Like,
    torch: number,
    x: number,
    z: number,
    radius: number,
    h: number,
  ): void {
    const dx = x - light.x,
      dz = z - light.z;
    const d = Math.max(0.1, Math.hypot(dx, dz));
    if (d > 9) return;
    const length = torch * Math.min(3, (d * h) / Math.max(0.3, light.y - h));
    // Sweep the soft disk along its projected segment. Cells outside its
    // bounding box never receive shadow, even at the softest edge.
    const edge = radius * 1.8;
    const cx = (x - this.transform.x) / STEP - 0.5,
      cy = (z - this.transform.y) / STEP - 0.5;
    const endX = cx + (length * dx) / (d * STEP);
    const endY = cy + (length * dz) / (d * STEP);
    const left = Math.max(1, Math.ceil(Math.min(cx, endX) - edge / STEP));
    const right = Math.min(SIZE - 2, Math.max(cx, endX) + edge / STEP);
    const top = Math.max(1, Math.ceil(Math.min(cy, endY) - edge / STEP));
    const bottom = Math.min(SIZE - 2, Math.max(cy, endY) + edge / STEP);
    for (let j = top; j <= bottom; j++) {
      const v = (j - cy) * STEP;
      for (let i = left; i <= right; i++) {
        const u = (i - cx) * STEP;
        const t = THREE.MathUtils.clamp((u * dx + v * dz) / d, 0, length);
        const lx = u - (t * dx) / d,
          lz = v - (t * dz) / d;
        const distanceSq = lx * lx + lz * lz;
        if (distanceSq >= edge * edge) continue;
        const weight = 1 - THREE.MathUtils.smoothstep(Math.sqrt(distanceSq), radius * 0.45, edge);
        const k = (j * SIZE + i) * 4 + 3;
        this.data[k] = Math.max(this.data[k]!, weight * 217 * (1 - t / (length + 0.1)));
      }
    }
  }

  private spill(
    dungeon: DungeonData,
    tile: number,
    p: THREE.Vector3Like,
    radius: number,
    power: number,
    spread = 1,
    shaftTime?: number,
    roomViewer?: THREE.Vector3Like,
    gate?: THREE.Group,
  ): void {
    const cx = (p.x - this.transform.x) / STEP - 0.5;
    const cy = (p.z - this.transform.y) / STEP - 0.5;
    this.origin.x = p.x;
    this.origin.z = p.z;
    const hole = dungeon.hiddenRoom;
    const nearHole =
      hole &&
      Math.abs(p.x - (hole.approach.x - dungeon.width / 2 + 0.5 + 0.5 * hole.dx) * tile) <
        radius + tile &&
      Math.abs(p.z - (hole.approach.y - dungeon.height / 2 + 0.5 + 0.5 * hole.dy) * tile) <
        radius + tile;
    const trim = roomViewer ? 1 - distantBounce[this.mood] : 0;
    const originX = roomViewer ? p.x - roomViewer.x : 0;
    const originZ = roomViewer ? p.z - roomViewer.z : 0;
    // Non-hand contributions smaller than half a byte cannot change
    // any clamped channel. Shaft patterns and hand highlights are separate.
    const skipDim = p !== this.hand && shaftTime === undefined;
    const halfByte = 0.5 / Math.max(1, this.color.r, this.color.g, this.color.b);
    // Solve 64*power*(1-d²/radius²)² = halfByte*(spread+d²) once.
    // Outside this circle no channel rounds up. Keep the pixel test below
    // for the exact boundary and leave animated shafts and the hand intact.
    const radiusSq = radius * radius;
    let extentSq = radiusSq;
    if (skipDim) {
      if (power <= 0) return;
      const q = (halfByte - 1e-10) / (64 * power);
      if (q * spread >= 1) return;
      const inv = 1 / radiusSq;
      extentSq =
        (2 * (1 - q * spread)) / (2 * inv + q + Math.sqrt(q * (q + 4 * inv * (1 + spread * inv)))) +
        1e-9;
    }
    const r = Math.sqrt(extentSq) / STEP;
    let lastRow = -Infinity;
    const startX = Math.max(1, Math.ceil(cx - r));
    const firstColumn = this.columns[startX]!;
    const { r: red, g: green, b: blue } = this.color;
    const hand = p === this.hand;
    // Fungal shafts separate into a moving column wave and a fixed row
    // envelope. Evaluate each once per axis, not once per lit texel.
    const wave = shaftTime !== undefined && this.mood === "fungal";
    if (wave) {
      const end = Math.min(SIZE - 2, cx + r);
      for (let i = startX; i <= end; i++)
        this.shaftColumns[i] = Math.sin(3 * ((i - cx) * STEP) + shaftTime * 0.4);
    }
    const limitY = Math.min(SIZE - 2, cy + r);
    for (let j = Math.max(1, Math.ceil(cy - r)); j <= limitY; j++) {
      const dz = (j - cy) * STEP;
      this.sample.z = p.z + dz;
      const row = Math.floor(this.sample.z / tile + dungeon.height / 2);
      if (row !== lastRow) {
        this.visibility.fill(0);
        lastRow = row;
      }
      let column = -Infinity,
        visible = false;
      const rowWave = wave ? Math.cos(3 * dz) : 0;
      const dzSq = dz * dz;
      const rowRangeSq = (dz + originZ) ** 2;
      const halfWidth = Math.sqrt(Math.max(0, extentSq - dzSq)) / STEP;
      const limitX = Math.min(SIZE - 2, cx + halfWidth);
      for (let i = Math.max(startX, Math.ceil(cx - halfWidth)); i <= limitX; i++) {
        // Walls and an already occluded tile cannot receive any of this light.
        const index = (j * SIZE + i) * 4;
        if (this.data[index + 3] === 255) continue;
        const target = this.columns[i]!;
        if (target === column && !visible) continue;
        const dx = (i - cx) * STEP;
        const d2 = dx * dx + dzSq;
        const falloff = 1 - d2 / radiusSq;
        if (falloff <= 0) continue;
        let energy = Math.min(245, (64 * power * falloff * falloff) / (spread + d2));
        if (skipDim && energy < halfByte - 1e-10) continue;
        if (target !== column) {
          column = target;
          const slot = target - firstColumn;
          const known = this.visibility[slot];
          if (known) visible = known > 0;
          else {
            this.sample.x = p.x + dx;
            visible = clearFloorPath(dungeon, this.origin, this.sample, tile);
            this.visibility[slot] = visible ? 1 : -1;
          }
        }
        if (!visible) continue;
        // The light mask caches floor visibility by tile. The aperture
        // cuts through a tile, so clip the nearby spill per texel.
        if (nearHole) {
          this.sample.x = p.x + dx;
          if (blockedAtHole(dungeon, p, this.sample, tile)) continue;
        }
        // A freestanding gate has walkable cells behind it. Keep its light
        // on the approach side, including when viewed around a corner.
        if (gate && dx * (p.x - gate.position.x) + dz * (p.z - gate.position.z) < -0.9) continue;
        if (shaftTime !== undefined)
          energy *= wave
            ? 0.35 + 0.65 * Math.max(0, this.shaftColumns[i]! * rowWave)
            : this.pattern(dx, dz, shaftTime, p.x + dx, p.z + dz);
        // Fade only this pool, per receiving texel. A distant source may
        // overlap the torch pool, which must retain its full contribution.
        if (trim) {
          const rangeSq = (dx + originX) ** 2 + rowRangeSq;
          energy *= 1 - trim * THREE.MathUtils.smoothstep(rangeSq, 4 ** 2, 7 ** 2);
        }
        // Reserve headroom in the dominant channel, including blue and teal flames.
        if (hand) {
          const peak = Math.max(this.data[index]!, this.data[index + 1]!, this.data[index + 2]!);
          if (peak + energy > 255) {
            const retain = (255 - energy) / peak;
            this.data[index] *= retain;
            this.data[index + 1] *= retain;
            this.data[index + 2] *= retain;
          }
        }
        this.data[index] += red * energy;
        this.data[index + 1] += green * energy;
        this.data[index + 2] += blue * energy;
      }
    }
  }

  // Shape the actual patch of light on masonry. All samples move with the
  // source in world space, so a camera turn cannot slide the pattern.
  private pattern(x: number, z: number, t: number, wx = x, wz = z): number {
    switch (this.mood) {
      case "molten":
        return 0.17 + 0.83 * Math.exp(-Math.abs(z + Math.sin(x * 2.4) * 0.53) * 2.1);
      case "frost":
        return 0.18 + 0.82 * Math.exp(-Math.abs(x + z * 0.46) * 1.8);
      case "grim":
        return 0.6 + 0.28 * Math.sin(t * 1.2 + z);
      case "verdant":
        return (
          0.14 +
          0.86 *
            THREE.MathUtils.smoothstep(Math.sin(3 * x + z + t * 0.3) + Math.sin(z * 4 - x), -0.3, 1)
        );
      case "iron":
        return (Math.cos(6 * x) > 0 ? 1 : 0.18) * Math.max(0, 1 - Math.abs(z) * 0.5);
      case "obsidian":
        return Math.max(0.1, 1 - Math.abs(Math.abs(x) - Math.abs(z)) * 1.5);
      case "sunken":
        return 0.22 + 0.78 * Math.pow(Math.cos(2 * z + Math.sin(x * 2 + t * 0.7) + t * 0.45), 6);

      case "inferno": {
        const beat = fleshMotion.value > 0 ? fleshBeat(fleshClock.value, wx, wz) : 0;
        const core = Math.exp(-Math.hypot(x, z) * 0.42);
        return THREE.MathUtils.clamp(0.58 + 0.28 * core + 0.24 * beat, 0.38, 1.18);
      }
      case "backrooms":
        return Math.max(0, 1 - Math.abs(z) * 0.32);
      case "ash":
        return 0.35 + 0.65 * Math.max(0, 1 - Math.abs(x - z) * 0.76);
      case "fungal": // Sampled per axis in spill.
      case "ancient":
        return 1;
    }
  }

  private readonly itemPoint = new THREE.Vector3();
  private lightGate(
    gate: THREE.Group,
    dungeon: DungeonData,
    tile: number,
    viewer: THREE.Vector3Like,
    reduced: boolean,
  ) {
    const { x, z } = gate.position;
    const distance = Math.hypot(viewer.x - x, viewer.z - z);
    const yaw = gate.rotation.y;
    // Beyond the local volume, pick out the air between the far jambs.
    // Fade it as the gate's own pool takes over on approach.
    const backlight = farGateLight[this.mood];
    if (
      this.volume &&
      backlight !== undefined &&
      distance > 9 &&
      distance < 39 &&
      !gate.userData.opening &&
      hasGridLineOfSight(dungeon, viewer, gate.position, tile)
    ) {
      const far =
        THREE.MathUtils.smoothstep(distance, 9, 18) *
        (1 - THREE.MathUtils.smoothstep(distance, 31, 39));
      this.volume.threshold.set(x, z, yaw, -far);
      this.volume.gateTint.setHex(backlight);
    }
    if (distance > 19) return;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const opening = Math.min(1, gate.userData.opening / 3.19);
    const rise = THREE.MathUtils.smoothstep(opening, 0, 0.78);
    const charge = gate.userData.keyCharge * (1 - rise);
    const flare = reduced ? 0 : Math.sin(Math.PI * opening);
    const strike = reduced ? 0 : (gate.userData.stopFlash ?? 0);
    const fade = 1 - THREE.MathUtils.smoothstep(distance, 15, 19);
    const tint: THREE.Color = gate.userData.tunnel.light;
    // Change hue as the first sliver opens, before the flare. Otherwise
    // opposite map colours mix to white at the brightest part of the lift.
    this.color
      .setHex(roomLight[this.mood].shaft)
      .lerp(tint, THREE.MathUtils.smoothstep(opening, 0, 0.16));
    this.color.multiplyScalar(1 / Math.max(0.5, this.color.r, this.color.g, this.color.b));
    const gain = 1 / (0.86 + 0.45 * this.color.g);
    if (opening > 0 && this.volume) {
      this.volume.threshold.set(x, z, yaw, opening);
      this.volume.gateTint.copy(this.color).multiplyScalar(fade * gain * (1 + 0.65 * flare));
    }
    const p = this.position.set(x + s, 2.14 - 0.48 * rise, z + c);
    this.spill(
      dungeon,
      tile,
      p,
      3.65 + 0.74 * charge + 2.9 * rise,
      (9 + 3.3 * charge + 16 * rise + 10 * flare + 22 * strike) * fade * gain,
      4,
      undefined,
      undefined,
      gate,
    );
    if ((viewer.x - x) * s + (viewer.z - z) * c > 0 && hasGridLineOfSight(dungeon, viewer, p, tile))
      this.local(
        p,
        (11 + 1.55 * charge + 9 * rise + 8 * flare + 18 * strike) * fade * gain,
        distance,
        2.85,
      );
  }

  private local(p: THREE.Vector3Like, power: number, distance: number, radius = 2.35): void {
    const score = power / (1 + distance * distance);
    let weakest = 0;
    for (let i = 1; i < this.pool.length; i++)
      if (this.ranks[i]! < this.ranks[weakest]!) weakest = i;
    if (score <= this.ranks[weakest]!) return;
    this.ranks[weakest] = score;
    const light = this.candidates[weakest]!;
    light.distance = radius;
    light.position.copy(p);
    light.color.copy(this.color);
    light.intensity = power;
  }

  // Keep a pool slot on the same emitter while rankings change. Release its
  // light at the old position before admitting a replacement at zero energy.
  private settleLights(time: number) {
    const initial = this.previousTime < 0;
    const step = initial ? 1 : THREE.MathUtils.clamp((time - this.previousTime) * 5, 0, 0.16);
    this.previousTime = time;
    this.claimed.fill(0);
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.fade[i]) continue;
      const lamp = this.pool[i]!;
      let best = -1,
        error = 0.45 ** 2;
      for (let j = 0; j < this.pool.length; j++) {
        const next = this.candidates[j]!;
        if (!this.ranks[j] || this.claimed[j] || next.distance !== lamp.distance) continue;
        const d = next.position.distanceToSquared(lamp.position);
        if (d < error) {
          error = d;
          best = j;
        }
      }
      if (best >= 0) {
        this.claimed[best] = 1;
        this.placeLight(i, best, step);
      } else {
        const old = this.fade[i]!;
        const fade = Math.max(0, old - step);
        lamp.intensity *=
          THREE.MathUtils.smootherstep(fade, 0, 1) / THREE.MathUtils.smootherstep(old, 0, 1);
        this.fade[i] = fade;
      }
    }
    for (let i = 0; i < this.pool.length; i++) {
      if (this.fade[i]) continue;
      let best = -1;
      for (let j = 0; j < this.pool.length; j++)
        if (!this.claimed[j] && this.ranks[j] && (best < 0 || this.ranks[j]! > this.ranks[best]!))
          best = j;
      if (best < 0) break;
      this.claimed[best] = 1;
      this.placeLight(i, best, initial ? 1 : Math.min(step, 0.02));
    }
  }

  private placeLight(slot: number, index: number, step: number) {
    const lamp = this.pool[slot]!;
    const next = this.candidates[index]!;
    const fade = Math.min(1, this.fade[slot]! + step);
    this.fade[slot] = fade;
    lamp.position.copy(next.position);
    lamp.color.copy(next.color);
    lamp.distance = next.distance;
    lamp.intensity = next.intensity * THREE.MathUtils.smootherstep(fade, 0, 1);
  }

  // The hand crossing a jamb can uncover an entire tile of receivers.
  // Limit that change in approximate display space, matching texels by
  // world position as the grid scrolls. Never filter the wall mask.
  private settleSpill(dx: number, dz: number, time: number) {
    const step = THREE.MathUtils.clamp((time - this.previousTime) * 65, 0.8, 1.5);
    const shift = (dx + dz * SIZE) * 4;
    const end = Math.min(SIZE - 1, SIZE - 1 - dx);
    const bottom = Math.min(SIZE - 1, SIZE - 1 - dz);
    for (let z = Math.max(1, 1 - dz); z < bottom; z++) {
      const limit = (z * SIZE + end) * 4;
      for (let i = (z * SIZE + Math.max(1, 1 - dx)) * 4; i < limit; i += 4) {
        if (this.data[i + 3] === 255) continue;
        for (let channel = i; channel < i + 3; channel++) {
          const old = this.prior[channel + shift]!;
          const next = this.data[channel]!;
          if (Math.abs(next - old) <= 1) continue;
          const change = 2 * step * Math.sqrt(old);
          this.data[channel] =
            next > old ? Math.min(next, old + change + 1) : Math.max(next, old - change);
        }
      }
    }
  }

  // Project the virtual source below the floor onto the viewing ray. Ripple
  // along that ray, leaving the width narrow across it. Rooms share one atlas.
  private reflect(
    view: THREE.Vector3Like,
    p: THREE.Vector3Like,
    tint: THREE.Color,
    gain: number,
    width: number,
    length: number,
    shift = 0,
  ): void {
    const ice = this.mood === "frost";
    const finish = surfaceResponse[this.mood];
    width *= finish.width;
    length *= finish.length;
    gain *= finish.gain;
    const dx = p.x - view.x,
      dz = p.z - view.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.01 || gain < 0.01) return;
    const ax = dx / distance,
      az = dz / distance;
    const center = (distance * 1.62) / (1.62 + Math.max(0.25, p.y)) + shift;
    const cx = (view.x + ax * center - this.transform.x) / STEP - 0.5;
    const cz = (view.z + az * center - this.transform.y) / STEP - 0.5;
    const rx = (Math.abs(ax) * length + width) / STEP,
      rz = (Math.abs(az) * length + width) / STEP;
    for (let j = Math.max(1, Math.ceil(cz - rz)); j <= Math.min(SIZE - 2, cz + rz); j++) {
      const z = (j - cz) * STEP;
      for (let i = Math.max(1, Math.ceil(cx - rx)); i <= Math.min(SIZE - 2, cx + rx); i++) {
        const x = (i - cx) * STEP,
          across = (x * az - z * ax) / width,
          along = (x * ax + z * az) / length;
        const f = 1 - across * across - along * along;
        if (f <= 0) continue;
        const k = (j * SIZE + i) * 4;
        if (this.mask[k + 3] === 255) continue;
        const energy = gain * 255 * f * f * (ice ? f : 1);
        this.sheen[k + 3] = 255 * finish.clarity;
        this.sheen[k] += energy * tint.r;
        this.sheen[k + 1] += energy * tint.g;
        this.sheen[k + 2] += energy * tint.b;
      }
    }
  }

  update(
    runtime: ResidentFloorRuntime,
    dungeon: DungeonData,
    tile: number,
    viewer: THREE.Vector3Like,
    time: number,
    reduced: boolean,
    frozen: boolean,
    torch: number,
    handLight: THREE.Vector3Like = viewer,
    muzzleFlash = 0,
    mirrorRemaining = 0,
    gate: THREE.Group | null = null,
    camera?: THREE.PerspectiveCamera,
    sun?: { light: THREE.Vector3; radiance: number } | null,
    aura?: HeroAura,
    firePatches?: readonly { x: number; y: number; z: number; strength: number }[],
  ): void {
    if (!this.enabled) return;
    // Keep the same lit cells resident for every yaw, even on a half-turn.
    const left = Math.floor(viewer.x / STEP) * STEP - EXTENT / 2;
    const top = Math.floor(viewer.z / STEP) * STEP - EXTENT / 2;
    const dx = Math.round((left - this.transform.x) / STEP);
    const dz = Math.round((top - this.transform.y) / STEP);
    const moved = this.transform.x !== left || this.transform.y !== top;
    if (moved) {
      this.transform.set(left, top, 1 / EXTENT);
      this.rebuildMask(dungeon, tile);
    }
    this.ranks.fill(0);
    this.data.set(this.mask);
    this.escape?.update(gate, viewer, time, reduced, moved, this.transform, this.data);
    const reflective = surfaceResponse[this.mood].gain > 0;
    if (reflective) this.sheen.fill(0);
    this.hand = handLight;
    const air = this.volume;
    air?.begin(this.mood, reduced ? 0 : time);
    if (this.escape?.flash) {
      const { crest, tint, flash } = this.escape;
      const distance = Math.hypot(crest.x - viewer.x, crest.z - viewer.z);
      if (distance < 16 && hasGridLineOfSight(dungeon, viewer, crest, tile)) {
        this.color.copy(tint);
        air?.add(crest, tint, 0.42 * flash, 1.24, 0, 1.52);
        this.local(crest, 8 * flash, distance, 1.95);
      }
    }
    let nearestGrate = 16,
      nearestDoor = 12;
    const traps = runtime.hazardTileSystem;
    if (traps?.warning) {
      const { position, placement } = traps.warning;
      const kind = placement.kind;
      const d = Math.hypot(viewer.x - position.x, viewer.z - position.z);
      this.color.setHex(
        kind === "ice"
          ? 0x68b8ff
          : kind === "toxin"
            ? 0xafdc4a
            : kind === "fire"
              ? 0xff5d19
              : 0xff5121,
      );
      const glow = (kind === "fire" ? 3.8 : kind === "spikes" ? 2.8 : 1.8) * traps.warningHeat;
      this.position.set(position.x, 0.48, position.z);
      this.local(this.position, glow, d, 1.5);
      this.spill(dungeon, tile, this.position, 1.64, glow * 1.64);
    }
    if (aura && aura.light > 0) {
      this.color.copy(aura.tint);
      this.local(aura.origin, 1.22 * aura.light, 0, 3.1);
      this.spill(dungeon, tile, aura.origin, 2.8, 3.6 * aura.light);
    }
    if (sun && sun.radiance > 0) {
      const p = sun.light;
      this.color.setHex(0xffc778);
      this.spill(dungeon, tile, p, 5.3, 32 * sun.radiance);
      this.local(p, 28 * sun.radiance, Math.hypot(p.x - viewer.x, p.z - viewer.z), 5.6);
      air?.add(p, this.color, 0.72 * sun.radiance, 1.48, 2.4 * sun.radiance, 3.4);
    }
    if (mirrorRemaining > 0) {
      // The cold reflection follows the player, using one of the local lights.
      const age = MIRROR_CURSE_DURATION_SECONDS - mirrorRemaining;
      const glint = reduced
        ? 0
        : Math.exp(-Math.abs(age - 0.28) * 13) + Math.exp(-mirrorRemaining * 12);
      const spill = (4 + glint * 32) * THREE.MathUtils.smoothstep(age, 0, 0.17);
      this.color.setHex(0xb3cde3);
      // The steady silver comes from the light itself. Only the crossing and
      // break need the additional flash projected onto the masonry grid.
      if (glint > 0.02) this.spill(dungeon, tile, handLight, 6, spill);
      this.local(handLight, spill * 0.28, 0);
    }
    const profile = roomLight[this.mood];
    this.color.setHex(profile.shaft);
    const reach = profile.radius * 1.5;
    this.nearbyBeams.length = 0;
    for (const beam of runtime.ambientBeams) {
      const p = beam.position;
      const d = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      const exposed = beam.visible && d < 16 && hasGridLineOfSight(dungeon, viewer, p, tile);
      if (air && exposed) {
        const high = profile.height >= 3.5;
        const aperture =
          high && this.mood !== "frost" && this.mood !== "inferno"
            ? Number(beam.userData.sourceRadius) * 1.6
            : 0;
        // A low grate uses the same aperture slot for rising steam.
        if (this.mood === "iron" && d < nearestGrate) {
          nearestGrate = d;
          air.grate(p, -1, beam.rotation.y, this.color, 1 - THREE.MathUtils.smoothstep(d, 10, 16));
        }
        if (aperture && d < nearestGrate) {
          nearestGrate = d;
          air.grate(
            p,
            aperture * 0.75,
            beam.rotation.y,
            this.color,
            (this.mood === "ancient" ? 1.65 : 1) * (1 - THREE.MathUtils.smoothstep(d, 10, 16)),
          );
        }
        air.add(
          p,
          this.color,
          (aperture ? 0.064 : high ? 0.21 : 0.18) * (1 - THREE.MathUtils.smoothstep(d, 12, 16)),
          aperture ? aperture + 0.8 : high ? Math.max(0.83, profile.width) : 1.95,
          high ? 0.42 : 0.78,
          high ? 3.4 : profile.height + 0.46,
          high ? 2.61 : profile.height * 0.49,
          aperture,
        );
      }
      if (beam.visible && d <= 16 + reach) this.nearbyBeams.push(beam);
      if (beam.userData.leak && exposed) {
        this.position.set(p.x, this.mood === "iron" ? 0.73 : 1.91, p.z);
        this.local(this.position, this.mood === "iron" ? 7 : 9, d);
      }
      if (beam.userData.entry && exposed) {
        const iron = this.mood === "iron";
        this.position.set(p.x, profile.height >= 3.5 ? 2.5 : iron ? 1.96 : 1.06, p.z);
        this.local(this.position, iron ? 82 : 20, d);
        if (iron) this.spill(dungeon, tile, p, 7.8, 57, 21);
      }
      if (reflective && exposed) {
        if (this.mood === "obsidian") {
          // The luminous facets rise from the floor. Project the broad
          // shoulder of the plume and the tight core separately.
          this.position.set(p.x, profile.height * 0.52, p.z);
          this.reflect(viewer, this.position, this.color, 0.33, 2.92, 2.56);
          this.reflect(viewer, p, this.color, 0.31, 1.52, 2.12, -0.09 * d);
        } else {
          this.reflect(
            viewer,
            p,
            this.color,
            this.mood === "frost" ? 0.48 : this.mood === "sunken" ? 0.64 : 1.46,
            0.93,
            4.25,
            d * (this.mood === "frost" ? 0.58 : 0.46),
          );
        }
        // Side light at shoulder height catches the silhouette of passers-by.
        this.position.set(p.x, Math.min(profile.height * 0.8, 2.24), p.z);
        if (!beam.userData.entry && !beam.userData.leak) this.local(this.position, 4.1, d);
      }
      if (d < 21)
        this.spill(
          dungeon,
          tile,
          p,
          profile.radius,
          beam.userData.entry ? (this.mood === "iron" ? 110 : 64) : this.mood === "frost" ? 23 : 17,
          2,
          reduced ? 0 : time,
        );
    }
    if (this.mood === "fungal") {
      const growth = runtime.fixedSceneEffects.floorScenes?.growth;
      if (growth)
        for (const { position, tint, power } of growth.lights) {
          const d = Math.hypot(position.x - viewer.x, position.z - viewer.z);
          if (d >= 13) continue;
          const gain = power * (1 - THREE.MathUtils.smoothstep(d, 9, 13));
          this.color.setHex(tint);
          this.spill(dungeon, tile, position, 3.6, gain * 2, 3);
          if (hasGridLineOfSight(dungeon, viewer, position, tile)) this.local(position, gain, d);
        }
    }
    const life = runtime.life;
    if (life) {
      life.light(time, reduced, frozen);
      if (life.fire) {
        life.fire.light(viewer, reduced ? 0 : time);
        for (const p of life.fire.sources) {
          if (!p.gain) continue;
          this.color.setHex(p.tint);
          if (p.radius) this.spill(dungeon, tile, p, p.radius, p.power * p.gain * 2.6, 2);
          if (hasGridLineOfSight(dungeon, viewer, p, tile))
            this.local(p, p.power * p.gain, Math.hypot(p.x - viewer.x, p.z - viewer.z));
        }
      }
      for (const site of life.sites) {
        if (!site.glow) continue;
        const distance = Math.hypot(site.x - viewer.x, site.z - viewer.z);
        if (distance >= 17) continue;
        const gain = site.glow * (1 - THREE.MathUtils.smoothstep(distance, 12, 17));
        const wick =
          this.mood === "obsidian" || this.mood === "iron" || this.mood === "grim"
            ? site.wicks[0]
            : undefined;
        const crown =
          this.mood === "grim" && site.kind === "vigil" && site.y > 2 && site.wicks.length > 6;
        const p = this.position.set(
          crown ? site.x : (wick?.x ?? site.x),
          site.y,
          crown ? site.z : (wick?.z ?? site.z),
        );
        this.color.setHex(site.tint);
        this.spill(dungeon, tile, p, this.mood === "grim" ? 5.8 : 4.6, gain * 3, 4);
        if (hasGridLineOfSight(dungeon, viewer, p, tile)) {
          // The hanging ring spans many candles. Seat its light at the centre
          // and let it reach the boards below the raised ironwork.
          if (crown) {
            this.local(p, gain, distance, 5.3);
            this.reflect(viewer, p, this.color, gain * 0.052, 1.92, 5.3, 1.28);
          } else if (this.mood === "ancient" && site.kind === "vigil" && site.y > 2) {
            this.local(p, gain * 1.36, distance, 6.7);
          } else this.local(p, site.kind === "camp" ? gain * 0.35 : gain, distance);
          air?.add(p, this.color, 0.012 * gain, 1.14, 0.12, 0.83);
        }
      }
    }
    const masks = runtime.liquidKit?.masks;
    const crust = runtime.liquidKit?.surfaces[0]?.cooling;
    if (air && masks && (crust || this.mood === "molten" || this.mood === "obsidian")) {
      const { width, height } = dungeon;
      const x0 = Math.floor(viewer.x / tile + width * 0.5),
        z0 = Math.floor(viewer.z / tile + height * 0.5);
      this.color.setHex(0xff6816);
      for (let j = Math.max(0, z0 - 5); j <= Math.min(height - 1, z0 + 5); j++) {
        for (let i = Math.max(0, x0 - 5); i <= Math.min(width - 1, x0 + 5); i++) {
          const index = j * width + i;
          if (!masks.pools[index] && !masks.lakes[index]) continue;
          const p = this.position.set(
            (i + 0.5 - width * 0.5) * tile,
            0.24,
            (j + 0.5 - height * 0.5) * tile,
          );
          const d = Math.hypot(viewer.x - p.x, viewer.z - p.z);
          if (d >= 12 || !hasGridLineOfSight(dungeon, viewer, p, tile)) continue;
          const strength = 1 - THREE.MathUtils.smoothstep(d, 8, 12);
          // Only the fissures emit through cooling basalt. Keep that glow
          // low and leave the room lights and projected shadows alone.
          if (crust) {
            air.add(p, this.color, 0.14 * strength, 1.72, 0, 0.76);
            continue;
          }
          // The lava sits below the silhouette. Scatter in the
          // rising air and bounce the same hue onto nearby stone and feet.
          air.add(p, this.color, 0.22 * strength, 2.26, 0.4 * strength, 1.85);
          this.spill(dungeon, tile, p, 4.6, strength * 6.8);
          this.local(p, strength * 6, d);
        }
      }
    }
    this.color.setHex(0xff9749);
    for (const door of runtime.doors) {
      const p = door.root.position;
      const d = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (d < 19) this.spill(dungeon, tile, p, 3.7, 3.8);
      if (
        !air ||
        door.openness < 0.12 ||
        d >= nearestDoor ||
        !hasGridLineOfSight(dungeon, viewer, p, tile)
      )
        continue;
      // Net flux from either side. Opposing lamps cancel in an evenly lit room.
      const yaw = door.root.rotation.y;
      let flux = 0;
      for (const fire of runtime.fires) {
        if (fire.taken) continue;
        if (Math.abs(fire.root.position.x - p.x) > 9 || Math.abs(fire.root.position.z - p.z) > 9)
          continue;
        const q = fire.flame.getWorldPosition(this.position);
        const x = q.x - p.x,
          z = q.z - p.z;
        const dist = x * x + z * z;
        const along = x * Math.sin(yaw) + z * Math.cos(yaw);
        // Start on the lit side of the jamb. Its grid cell may be the
        // diagonally opposite corner from the torch fixed to the arch.
        const side = Math.sign(along) * tile * 0.3;
        this.origin.x = p.x + side * Math.sin(yaw);
        this.origin.z = p.z + side * Math.cos(yaw);
        if (dist > 64 || !hasGridLineOfSight(dungeon, this.origin, q, tile)) continue;
        flux += along / (1 + dist);
      }
      if (Math.abs(flux) > 0.01) {
        nearestDoor = d;
        air.doorway(
          p,
          yaw + (flux > 0 ? Math.PI : 0),
          this.color,
          Math.min(1, Math.abs(flux) * 14) *
            THREE.MathUtils.smoothstep(door.openness, 0.12, 0.94) *
            (1 - THREE.MathUtils.smoothstep(d, 8, 12)),
        );
      }
    }
    if (gate) this.lightGate(gate, dungeon, tile, viewer, reduced);
    for (const chest of runtime.chests) {
      const p = chest.root.position;
      // A mimic keeps the light at its mouth until the reward takes over.
      const biting = chest.eye && chest.eye.age >= 0;
      if (chest.opened && !biting) {
        // Borrow a slot from the existing local rig while the lid is open.
        const item = chest.reward;
        if (
          item.shotgunSignal ||
          (item.object.userData.pickupDormant && !(item.collected && item.luminousWardSignal)) ||
          (item.collected && item.collectTime >= (item.luminousWardSignal ? sunAfterglow : 0.46))
        )
          continue;
        const near = Math.hypot(p.x - viewer.x, p.z - viewer.z);
        if (near > 6 || !hasGridLineOfSight(dungeon, viewer, p, tile)) continue;
        const fade =
          this.mood === "ancient" && !item.luminousWardSignal
            ? THREE.MathUtils.smoothstep(item.revealTime, 0.06, 0.24) *
              (1 - THREE.MathUtils.smoothstep(item.revealTime, 0.34, CHEST_REVEAL_SECONDS + 0.18))
            : item.collected
              ? item.luminousWardSignal
                ? sunFade(item.collectTime)
                : 1 - THREE.MathUtils.smoothstep(item.collectTime, 0.04, 0.46)
              : THREE.MathUtils.smoothstep(item.revealTime, 0, 0.21);
        if (!fade) continue;
        const egg = item.kind === "phoenix-egg";
        const bad = item.kind.endsWith("-curse");
        this.color.setHex(
          this.mood === "ancient"
            ? lightForPickup(item.kind)[0]
            : egg
              ? 0xff6426
              : bad
                ? 0xf63796
                : 0xffbb58,
        );
        this.spill(dungeon, tile, p, egg ? 3.8 : 2.8, fade * (egg ? 7 : 16));
        const pos = this.position.copy(item.object.position);
        pos.x += (0.36 * (viewer.x - p.x)) / Math.max(0.1, near) - 0.26;
        pos.z += (0.36 * (viewer.z - p.z)) / Math.max(0.1, near);
        pos.y = 0.69 + 0.28 * chest.openness;
        // A short flare above the lock lights the lid from either side.
        const spark = reduced ? 0 : Math.exp(-Math.abs(item.revealTime - 0.26) * 13);
        pos.x += spark * (viewer.x - p.x) * 0.34;
        pos.z += spark * (viewer.z - p.z) * 0.34;
        pos.y += spark * 0.53;
        this.local(pos, (egg ? 1.35 : 3.25) * fade * (1 + 3.2 * spark), near);
        continue;
      }
      const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (distance >= 17) continue;
      const reach = 1 - THREE.MathUtils.smoothstep(distance, 12, 17);
      this.color.setHex(chestLight(chest));
      // The compact pool stays on the wood even if a nearer fire wins the slot.
      const oak = this.mood === "ancient";
      this.spill(dungeon, tile, p, 2.15, (oak ? 9.2 : 6.8) * reach, 1.65);
      if (hasGridLineOfSight(dungeon, viewer, p, tile)) {
        // Rake the facing side as well as the curve of the lid.
        this.position.copy(p);
        const offset = 0.87 / Math.max(0.9, distance);
        this.position.x += (viewer.x - p.x) * offset;
        this.position.z += (viewer.z - p.z) * offset;
        this.position.y += THREE.MathUtils.clamp(viewer.y - 0.26, 0.74, 1.18);
        let strength = oak ? 3.2 : 2.15;
        if (biting) {
          this.position.y -= 0.21;
          strength += reduced ? 2 : chest.openness * 7;
        }
        this.local(this.position, strength * reach, distance);
      }
    }
    // Short, occluded pools reuse the surface grid and the existing light budget.
    for (const pickup of runtime.pickups) {
      if (!pickup.available) continue;
      const glow = pickup.collected
        ? pickup.luminousWardSignal
          ? sunFade(pickup.collectTime)
          : 0
        : 1;
      if (!glow) continue;
      const body = pickup.body;
      const p =
        pickup.reserved && body && body !== pickup.object
          ? this.itemPoint.copy(body.position).applyMatrix4(pickup.object.matrix)
          : pickup.object.position;
      const dx = p.x - viewer.x,
        dz = p.z - viewer.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 100) continue;
      const [tint, strength] = lightForPickup(pickup.kind);
      this.color.setHex(tint);
      if (pickup.luminousWardSignal && hasGridLineOfSight(dungeon, viewer, p, tile)) {
        const held = pickup.reserved || pickup.collected;
        this.spill(dungeon, tile, p, 2.1, held ? 4 * glow : 6.5);
        this.position.copy(p);
        this.position.y += 0.31;
        this.local(this.position, held ? 1.9 * glow : 2.35, Math.sqrt(d2));
        if (!held) this.shadow(viewer, 0, p.x, p.z, 0.24, 0.09);
        continue;
      }
      if (pickup.reserved && (this.mood === "ancient" || pickup.shotgunSignal)) {
        this.spill(dungeon, tile, p, 1.12, strength * 0.23);
        continue;
      }
      if (this.mood === "ancient" && !pickup.keySignal)
        this.spill(dungeon, tile, p, 1.32, 0.69 + strength * 1.7, 0.65);
      else this.spill(dungeon, tile, p, 1.65, strength);
      if (!pickup.reserved) this.shadow(viewer, 0, p.x, p.z, 0.21, 0.08);
      if (d2 < 12 && hasGridLineOfSight(dungeon, viewer, p, tile)) {
        this.position.copy(p);
        if (pickup.reserved) {
          this.position.lerp(viewer, 0.38);
          this.position.y += 0.16;
        } else this.position.y += pickup.keySignal ? 1.55 : 0.42;
        this.position.x -= dx * 0.12;
        this.local(this.position, pickup.reserved ? 1.28 : strength * 0.52, Math.sqrt(d2));
      }
    }
    for (const source of this.sources) {
      if (!source.intensity || !source.visible) continue;
      const p = source.getWorldPosition(this.position);
      const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (distance > 19) continue;
      this.color.copy(source.color);
      const intensity = source.intensity;
      if (source.userData.hatch) {
        // Keep the entrance pool tight except over the wide lava bed.
        this.spill(dungeon, tile, p, this.mood === "molten" ? 10 : 5.8, intensity * 5, 16);
      } else {
        const key = source.userData.keyLight;
        this.spill(dungeon, tile, p, key ? 4.8 : 3.5, intensity * (key ? 3.6 : 0.51));
      }
      if (hasGridLineOfSight(dungeon, viewer, p, tile)) {
        this.local(p, intensity, distance);
        if (source.userData.hatch && this.mood === "molten")
          air?.add(p, this.color, 0.32 * Math.min(1, intensity * 0.24), 2.25, 0.58, 2.1);
        else if (source.userData.keyLight)
          air?.add(p, this.color, Math.min(0.34, intensity * 0.24), 1.36, 0);
      }
    }
    for (let i = 0; i < runtime.fires.length; i++) {
      const fire = runtime.fires[i]!;
      if (fire.taken) continue;
      const distance = Math.hypot(fire.root.position.x - viewer.x, fire.root.position.z - viewer.z);
      if (distance > 21) continue;
      const p = fire.flame.getWorldPosition(this.position);
      // Keep the pool centred in the fire, above the coal bed.
      if (fire.flame.userData.torch) p.y += 0.15;
      const power =
        flameStrength(time, fire.phase, reduced) *
        (1 - THREE.MathUtils.smoothstep(distance, 15, 21));
      this.color.setHex(profile.fire);
      const exposed = fire.losOpen && hasGridLineOfSight(dungeon, viewer, p, tile);
      if (this.mood === "backrooms" && fire.flame.material instanceof THREE.MeshStandardMaterial) {
        const tube = tubeStrength(time, i, reduced);
        if (tube > 0) {
          this.spill(dungeon, tile, p, profile.radius, tube * 17, 7, 0);
          if (fire.losOpen) this.local(p, tube * 3.8, distance);
          if (exposed) air?.add(p, this.color, 0.24 * tube, 2.58, 0.84 * tube, 3.2);
        }
        continue;
      }
      this.spill(dungeon, tile, p, 6.8, 12 * power);
      if (exposed) {
        this.local(p, 22 * power, distance);
        air?.add(
          p,
          this.color,
          0.87 * power,
          2.16,
          0.96 * power,
          2.08,
          p.y,
          0,
          true,
          fire.takeable ? fire.root.position : undefined,
        );
      }
    }
    if (firePatches && firePatches.length > 0) {
      this.color.setHex(0xff681a);
      for (let i = 0; i < firePatches.length; i++) {
        const patch = firePatches[i]!;
        const d = Math.hypot(patch.x - viewer.x, patch.z - viewer.z);
        if (d > 19) continue;
        const atten = patch.strength * (1 - THREE.MathUtils.smoothstep(d, 13, 19));
        if (atten <= 0.01) continue;
        const p = this.position.set(patch.x, patch.y, patch.z);
        this.spill(dungeon, tile, p, 4.6, 16 * atten);
        if (hasGridLineOfSight(dungeon, viewer, p, tile)) {
          this.local(p, 18 * atten, d, 4.5);
          air?.add(p, this.color, 0.42 * atten, 1.85, 0.55 * atten, 1.75, p.y);
        }
      }
    }
    const actors = runtime.enemyRuntime?.actors ?? [];
    // Keep pools of fire local in a crowd so dozens of overlapping
    // emitters do not flatten all the shadows into solid orange.
    let fires = 0;
    for (const actor of actors) {
      if (response(actor).event === "fire") fires++;
    }
    const fireRadius = 2.65 / Math.sqrt(Math.max(1, fires / 10));
    let flares = 0,
      warnings = 0;
    for (const actor of actors) {
      if (actor.defeated || actor.scaleY <= 0) {
        const death = response(actor).death;
        if (!death.light || flares >= 6) continue;
        const p = death.center;
        const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
        if (distance > 12 || !hasGridLineOfSight(dungeon, viewer, p, tile)) continue;
        const key = (death.light * death.force * (reduced ? 0.21 : 1)) / (1 + flares * 0.47);
        this.color.setHex(
          death.ice
            ? 0x8cdcff
            : death.cause === "brand"
              ? 0xffc35f
              : death.cause === "fire"
                ? 0xff500d
                : 0xff812f,
        );
        this.spill(dungeon, tile, p, 4.6, 33 * key);
        this.local(p, 14 * key, distance, 4.25);
        flares++;
        continue;
      }
      const p = actor.position;
      const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      const rim =
        this.mood === "frost" || this.mood === "backrooms"
          ? undefined
          : actor.batch.geometry.getAttribute("aShaft");
      if (distance > 16) {
        if (rim && (rim.getX(actor.instanceIndex) || rim.getY(actor.instanceIndex))) {
          rim.setXY(actor.instanceIndex, 0, 0);
          rim.needsUpdate = true;
        }
        continue;
      }
      let source;
      for (const beam of this.nearbyBeams) {
        const dx = p.x - beam.position.x,
          dz = p.z - beam.position.z;
        const spanSq = dx * dx + dz * dz;
        if (spanSq < profile.radius * profile.radius) {
          source = beam;
          break;
        }
        if (rim && !source && spanSq < reach * reach) source = beam;
      }
      if (rim) {
        let side = 0,
          top = 0;
        if (source && hasGridLineOfSight(dungeon, p, source.position, tile)) {
          // Project the gap onto this billboard's horizontal and vertical
          // axes. The edge fades when the shaft passes in front of it.
          const x = source.position.x - p.x,
            z = source.position.z - p.z;
          const span = Math.hypot(x, z);
          const vx = viewer.x - p.x,
            vz = viewer.z - p.z;
          const denom = Math.max(0.01, distance * span);
          const behind = 1 - THREE.MathUtils.smoothstep((x * vx + z * vz) / denom, -0.4, 0.6);
          const strength = behind * (1 - THREE.MathUtils.smoothstep(span, 2.5, reach));
          side = ((x * vz - z * vx) / denom) * strength;
          top = (profile.height < 3.5 ? -0.42 : 0.5) * strength;
        }
        // In the flooded and fungal rooms the reflected light comes
        // from below. Sample either side of the feet in the occluded grid
        // before adding this creature's eyes. Only relief edges use aShaft.
        if ((this.mood === "sunken" || this.mood === "fungal") && distance > 0.01) {
          const dx = ((viewer.z - p.z) * 0.65) / distance;
          const dz = ((p.x - viewer.x) * 0.65) / distance;
          this.sampleAir(p.x - dx, p.z - dz, this.color);
          const left = Math.max(this.color.r, this.color.g, this.color.b);
          this.sampleAir(p.x + dx, p.z + dz, this.color);
          const right = Math.max(this.color.r, this.color.g, this.color.b);
          const bounce =
            (1 - THREE.MathUtils.smoothstep(distance, 8, 15)) *
            (1 - Math.min(1, Math.abs(side) + Math.abs(top)));
          side += (right - left) * 0.44 * bounce;
          top -= (0.14 + 0.23 * Math.sqrt(Math.max(left, right))) * bounce;
        }
        // Grazing light on the raised edge of close attackers, especially low
        // spiders against a black recess. Keep distant shapes in shadow.
        if (distance < 4 && torch < 1) {
          const near = (1 - torch) * (1 - THREE.MathUtils.smoothstep(distance, 1.7, 4));
          const lift = 0.48 * near * Math.max(0, 1 - Math.abs(side) - Math.abs(top));
          top += top < 0 ? -lift : lift;
        }
        if (side || top || rim.getX(actor.instanceIndex) || rim.getY(actor.instanceIndex)) {
          rim.setXY(actor.instanceIndex, side, top);
          rim.needsUpdate = true;
        }
      }
      const fx = response(actor);
      // The groove can be below the frame when a low attacker lunges.
      // Spill a short reflection across the paving behind its feet.
      if (
        !frozen &&
        distance < 4 &&
        warnings < 2 &&
        (actor.attackPulse || actor.hunt?.gather) &&
        actor.phaseVisibility > 0.3 &&
        actor.spawnReveal > 0.5 &&
        hasGridLineOfSight(dungeon, viewer, p, tile)
      ) {
        const pulse = actor.attackPulse;
        const charge = pulse
          ? THREE.MathUtils.smoothstep(pulse, 0.025, 0.48) *
            (1 - THREE.MathUtils.smoothstep(pulse, 0.61, 1))
          : actor.hunt!.gather;
        const strength = (reduced ? 0.86 : 3.7) * charge;
        const back = 0.4 / Math.max(0.1, distance);
        const claw = this.position.set(
          p.x + (p.x - viewer.x) * back,
          0.31,
          p.z + (p.z - viewer.z) * back,
        );
        this.color.setHex(0xff561a);
        this.spill(dungeon, tile, claw, 1.48, strength * 2);
        this.local(claw, strength, distance, 1.44);
        warnings++;
      }
      const hunt = actor.pursuer?.active;
      const eyePosition = fx.eyePower ? fx.eyeLight : p;
      const fever = fx.coat.w;
      const ember = fx.event === "fire" ? Math.max(0, fx.coat.z) : 0;
      // Ordinary eyes are self-lit in the billboard. A second point
      // source here pools under the feet and follows them over wet stone.
      if (!frozen && !hunt && fever <= 0 && ember <= 0) continue;
      const power =
        actor.spawnReveal *
          actor.phaseVisibility *
          (frozen ? 0.33 : hunt ? 1.22 : 0.8) *
          Math.max(1, fx.eyePower) +
        fever ** 4 * 0.61 +
        ember * (reduced ? 1.57 : 12 / Math.sqrt(Math.max(1, fires)));
      this.color.setHex(
        frozen ? 0x90caff : hunt || fever > 0.5 ? 0xff2111 : creatureTint[actor.kind],
      );
      if (ember > 0) this.color.setHex(0xff5b12);
      if (fever > 0) this.color.lerp(this.muzzle, fever * 0.67);
      this.spill(dungeon, tile, eyePosition, ember > 0 ? fireRadius : 2.65, power);
      if (hasGridLineOfSight(dungeon, viewer, p, tile)) {
        // Cast the creature's bounce from behind its billboard. At the
        // centre of the sprite inverse-square lighting burns through fur.
        if (distance < 10 && fx.eyePower > 0)
          air?.add(eyePosition, this.color, Math.min(0.079, power * 0.055), 0.75, 0, 0.53);
        const spill = this.position.copy(eyePosition);
        if (ember > 0 && !fx.eyePower) spill.add(fx.offset);
        const back = 0.53 / Math.max(0.1, distance);
        spill.x += (p.x - viewer.x) * back;
        spill.z += (p.z - viewer.z) * back;
        spill.y = Math.max(0.95, spill.y);
        this.local(spill, power * (ember > 0 ? 1 : 0.22), distance);
        if (reflective && distance < 8)
          this.reflect(viewer, p, this.color, power * 0.29, 0.31, 1.32);
      }
    }
    const power = Math.max(torch, muzzleFlash);
    const pulse = power > 0 ? flameStrength(time, 0, reduced) : 1;
    // Give wet relief a steady, occluded reflection between flashes. Crossfade
    // within the hand's single spill, without a second light or halo.
    const reflected = this.mood === "inferno" ? 28 * (1 - power) : 0;
    if (power > 0 || reflected > 0) {
      this.color.setHex(torchTint(this.mood, 0xffbc75));
      if (muzzleFlash > 0)
        this.color.lerp(this.muzzle, torch > 0 ? Math.min(1, muzzleFlash * 3) : 1);
      this.grip.copy(this.color);
      const flame = power * 82 * pulse;
      if (reflected > 0) this.color.setHex(0xe1cbd1).lerp(this.grip, flame / (flame + reflected));
      this.spill(dungeon, tile, handLight, 12, flame + reflected, 28);
    }
    if (power > 0) {
      this.color.copy(this.grip);
      this.shadows(runtime, handLight, power);
      if (air && torch > 0) {
        air.hand.copy(handLight);
        air.flame.w = torch * pulse;
        air.tint.copy(this.color);
      }
      air?.add(
        handLight,
        this.color,
        0.001 * torch * pulse + 0.54 * muzzleFlash,
        1.08,
        Math.min(1, power * (0.84 + 0.16 * pulse)),
        1.03,
      );
    }
    // The complete grid includes the hand, ceiling lights and local
    // emitters. Fill only missing light at the prop, never the whole room.
    const rimReach = this.mood === "frost" ? 23 : 18.5;
    const dense =
      this.mood === "obsidian" ||
      this.mood === "frost" ||
      this.mood === "sunken" ||
      this.mood === "ancient";
    // Keep the broad violet bounce. A point at the foot of every
    // crystal otherwise leaves a hard white duplicate on the paving.
    const direct = this.mood === "obsidian" ? 0.28 : 1;
    if (life)
      for (const corner of life.corners) {
        const p = corner.position;
        corner.gain = 0;
        const d2 = (p.x - viewer.x) ** 2 + (p.z - viewer.z) ** 2;
        const rimInFog = dense && corner.rim;
        if (d2 >= (rimInFog ? rimReach ** 2 : 256)) continue;
        const distance = Math.sqrt(d2);
        if (corner.passage) {
          const cold = this.mood === "frost" || this.mood === "sunken";
          const exposed = hasGridLineOfSight(dungeon, viewer, p, tile);
          // Keep a narrow return on the jamb past the pool of direct light.
          const gain = 1 - THREE.MathUtils.smoothstep(distance, cold ? 7 : 11, 16);
          const far = THREE.MathUtils.smoothstep(distance, 8, 14);
          corner.gain = gain;
          this.color.setHex(profile.shaft);
          const power = corner.passage * gain;
          this.spill(
            dungeon,
            tile,
            p,
            (cold ? 5.5 : 4.9) - far * 1.45,
            power * (cold ? 4 : 3),
            cold ? 6 : 4,
          );
          if (exposed && far > 0 && corner.overhead) {
            // Cold steam at the foot of the foundry vents catches the
            // light behind the posts. The fire above stays orange.
            if (this.mood === "iron") {
              this.color.setHex(0x82b7da);
              air?.add(p, this.color, 0.72 * far * gain, 3.6, 0, 1.52, 0.48);
              this.color.setHex(profile.shaft);
            } else {
              air?.add(p, this.color, 0.19 * far * gain, 2.2, 0, 2.5, 1.25);
            }
          }
          // A 2.12 m skylight needs enough reach to light a full tile below it.
          if (exposed)
            this.local(
              p,
              cold ? power * 0.64 : power * direct,
              distance,
              corner.overhead ? 3.75 : 2.35,
            );
          continue;
        }
        if (this.mood === "molten" && corner.fracture && distance < 6) {
          // The hot lip is still visible up close, where the distant rim drops out.
          const heat = 1 - THREE.MathUtils.smoothstep(distance, 3, 6);
          this.position.set(p.x, 0.24, p.z);
          this.color.setHex(0xff8a44);
          // Use the existing point pool without changing the room bounce sample.
          if (hasGridLineOfSight(dungeon, viewer, p, tile))
            this.local(this.position, 2.8 * heat, distance);
        }
        if (corner.rim && distance <= 4) continue;
        const visible = hasGridLineOfSight(dungeon, viewer, p, tile);
        // Even behind a jamb the source can illuminate the opposite wall.
        // spill clips each texel at intervening walls.
        this.sampleAir(p.x, p.z, this.color);
        const incident = Math.max(this.color.r, this.color.g, this.color.b);
        // Fade the distant bounce out at the edge of the hand torch. Keep
        // direct illumination and specular reflections local to the source.
        const far = THREE.MathUtils.smoothstep(distance, 4, 7);
        const bounce =
          (1 - THREE.MathUtils.smoothstep(incident, 0.018, 0.18 + 0.82 * far)) *
          (1 -
            THREE.MathUtils.smoothstep(
              distance,
              rimInFog ? rimReach - 4.5 : 12,
              rimInFog ? rimReach : 16,
            )) *
          (corner.rim ? far : 1);
        if (bounce <= 0) continue;
        const gain = bounce * THREE.MathUtils.lerp(1, distantBounce[this.mood], far);
        corner.gain = gain;
        this.color.setHex(this.mood === "molten" ? 0xff803b : profile.shaft);
        const fill =
          this.mood === "backrooms"
            ? 0.32
            : this.mood === "molten"
              ? 1.34
              : corner.overhead
                ? 1
                : 1.22;
        // A second cold skylight or lava seam grazes the far shoulder.
        // Allow for the denser fog only outside the torch pool.
        const deep = rimInFog ? THREE.MathUtils.smoothstep(distance, 7, 12) : 0;
        // Concentrate the glow on the stone. The buried source lights nearby
        // faces from below and has no separate image on the floor.
        this.spill(
          dungeon,
          tile,
          p,
          3.65 + far * 2.3 - deep * 1.2,
          (4.1 + far * 12 + deep * 22) * bounce * fill,
          corner.fracture ? 2.55 : 4,
          undefined,
          viewer,
        );
        if (far > 0 && visible) {
          // Scatter the two distant pools across the back wall, leaving
          // a silhouette around the exit even in the deepest rooms.
          const spread = rimInFog ? THREE.MathUtils.smoothstep(distance, 10, 14) : 0;
          const ice = this.mood === "frost";
          const scatter = ice ? 1.34 : this.mood === "sunken" ? 0.12 : 0.65;
          air?.add(
            p,
            this.color,
            (0.14 + deep * scatter) * far * gain,
            2.38 + spread,
            0,
            ice ? 1.75 : 2.45,
            ice ? 0.58 : 1.61,
          );
        }
        if (!visible) continue;
        this.local(
          p,
          (corner.overhead ? 4.6 : corner.fracture ? 3.35 : 2.35) * gain * fill * direct,
          distance,
        );
        if (reflective && !corner.fracture)
          this.reflect(viewer, p, this.color, 0.31 * gain, 0.52, 1.95);
        if (corner.overhead) air?.add(p, this.color, 0.034 * gain * fill, 0.72, 0, 2.3, 2.45, 0.33);
      }
    if (this.previousTime >= 0 && time > this.previousTime && !muzzleFlash)
      this.settleSpill(dx, dz, time);
    this.prior.set(this.data);
    this.settleLights(time);
    if (reflective) {
      if (power > 0) {
        // The bulb is at the grip. Its elongated footprint follows the forward
        // half of the flame, slightly to the right of the sightline.
        const dx = handLight.x - viewer.x,
          dz = handLight.z - viewer.z;
        this.position.set(
          viewer.x + dx * 0.7 + dz * 0.71,
          handLight.y,
          viewer.z + dz * 0.7 - dx * 0.71,
        );
        this.reflect(
          viewer,
          this.position,
          this.grip,
          power * (this.mood === "frost" ? 0.46 : 1.18),
          1.28,
          4.5,
          2.6,
        );
      }
      for (const lamp of this.pool)
        if (lamp.intensity > 0.01)
          this.reflect(
            viewer,
            lamp.position,
            lamp.color,
            Math.min(this.mood === "frost" ? 0.39 : direct, lamp.intensity * 0.11),
            0.55,
            2.65,
          );
      this.reflection.needsUpdate = true;
    }
    if (air)
      runtime.enemyRuntime?.projections.update(
        runtime,
        dungeon,
        tile,
        viewer,
        air.lights,
        air.fine,
        gate && !gate.userData.open ? gate.position : null,
        camera,
      );
    life?.update(
      viewer,
      time,
      reduced,
      frozen,
      torch,
      camera,
      runtime.root.position.y,
      this,
      runtime.chests,
      gate,
      runtime.fires,
    );
    this.map.needsUpdate = true;
  }
}
