import * as THREE from "three";
import { FLOOR } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import { creatureTint, flameStrength, usesLocalLight } from "../systems/LivingLight";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import { hasGridLineOfSight } from "./LightOcclusion";

const SIZE = 128;
const STEP = 0.3;
const EXTENT = SIZE * STEP;

// The texture travels in whole texels. RGB carries incident colour, alpha
// darkens contact edges. The empty border clamps samples outside the window.
export class LocalLightGrid {
  private readonly data = new Uint8ClampedArray(SIZE * SIZE * 4);
  readonly map = new THREE.DataTexture(new Uint8Array(this.data.buffer), SIZE, SIZE);
  readonly transform = new THREE.Vector3(0, 0, 1 / EXTENT);
  private readonly color = new THREE.Color();
  private readonly position = new THREE.Vector3();
  private readonly sources: THREE.PointLight[] = [];
  private readonly pool = Array.from({ length: 6 }, () => new THREE.PointLight(0, 0, 2.35));
  private readonly mask = new Uint8Array(SIZE * SIZE * 4);
  private readonly ranks = new Float32Array(this.pool.length);
  private readonly sample = { x: 0, z: 0 };
  private readonly origin = { x: 0, z: 0 };
  private enabled = false;
  private fireTint = 0;
  private ancient = false;

  constructor() {
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.clear();
  }

  clear(): void {
    this.enabled = false;
    this.transform.x = Number.MAX_SAFE_INTEGER;
    this.sources.length = 0;
    for (const light of this.pool) light.removeFromParent();
    this.data.fill(0);
    this.map.needsUpdate = true;
  }

  bind(runtime: ResidentFloorRuntime, mood: string): void {
    this.clear();
    if (!usesLocalLight(mood)) return;
    this.enabled = true;
    this.ancient = mood === "ancient";
    this.fireTint = mood === "fungal" ? 0x81edd2 : mood === "molten" ? 0xff6528 : 0xffa554;
    // The rig owns six lights. Reuse six more for nearby props, even when
    // a chest opens, a torch is taken or several enemies enter together.
    runtime.root.traverse((o) => {
      if (!(o instanceof THREE.PointLight)) return;
      o.layers.disable(0);
      if (!runtime.dynamicFireLights.includes(o)) this.sources.push(o);
    });
    runtime.root.add(...this.pool);
  }

  private rebuildMask(dungeon: DungeonData, tile: number): void {
    this.mask.fill(0);
    for (let j = 1; j < SIZE - 1; j++) {
      const y = Math.floor((this.transform.y + (j + 0.5) * STEP) / tile + dungeon.height / 2);
      const row = dungeon.grid[y];
      for (let i = 1; i < SIZE - 1; i++) {
        const x = Math.floor((this.transform.x + (i + 0.5) * STEP) / tile + dungeon.width / 2);
        if (row?.[x] !== FLOOR) this.mask[(j * SIZE + i) * 4 + 3] = 255;
      }
    }
  }

  private shadows(runtime: ResidentFloorRuntime, light: THREE.Vector3Like, torch: number): void {
    for (const box of runtime.colliders) {
      const radius = Math.min(1.2, Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ) * 0.4);
      this.shadow(
        light,
        torch,
        (box.maxX + box.minX) / 2,
        (box.maxZ + box.minZ) / 2,
        radius,
        box.maxY ?? 1,
      );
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
    const d = Math.hypot(dx, dz);
    if (d > 9 || d < 0.1) return;
    const length = torch * Math.min(3, (d * h) / Math.max(0.3, light.y - h));
    const reach = radius * 1.8 + length;
    const cx = (x - this.transform.x) / STEP - 0.5,
      cy = (z - this.transform.y) / STEP - 0.5;
    for (let j = Math.ceil(cy - reach / STEP); j <= cy + reach / STEP; j++) {
      for (let i = Math.ceil(cx - reach / STEP); i <= cx + reach / STEP; i++) {
        const u = (i - cx) * STEP,
          v = (j - cy) * STEP;
        const t = THREE.MathUtils.clamp((u * dx + v * dz) / d, 0, length);
        const lateral = Math.hypot(u - (t * dx) / d, v - (t * dz) / d);
        const weight = 1 - THREE.MathUtils.smoothstep(lateral, radius * 0.45, radius * 1.8);
        const k = (j * SIZE + i) * 4 + 3;
        this.data[k] = Math.max(this.data[k]!, weight * 175 * (1 - t / (length + 0.1)));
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
  ): void {
    const cx = (p.x - this.transform.x) / STEP - 0.5;
    const cy = (p.z - this.transform.y) / STEP - 0.5;
    const r = radius / STEP;
    this.origin.x = p.x;
    this.origin.z = p.z;
    const limitX = Math.min(SIZE - 2, cx + r);
    const limitY = Math.min(SIZE - 2, cy + r);
    for (let j = Math.max(1, Math.ceil(cy - r)); j <= limitY; j++) {
      const dz = (j - cy) * STEP;
      this.sample.z = p.z + dz;
      for (let i = Math.max(1, Math.ceil(cx - r)); i <= limitX; i++) {
        const dx = (i - cx) * STEP;
        const d2 = dx * dx + dz * dz;
        const falloff = 1 - d2 / (radius * radius);
        if (falloff <= 0) continue;
        this.sample.x = p.x + dx;
        const index = (j * SIZE + i) * 4;
        if (
          this.data[index + 3] === 255 ||
          !hasGridLineOfSight(dungeon, this.origin, this.sample, tile)
        )
          continue;
        const energy = Math.min(245, (64 * power * falloff * falloff) / (spread + d2));
        // Leave headroom for the handheld flame when two warm pools overlap.
        if (spread > 1 && this.data[index]! + energy > 255) {
          const retain = (255 - energy) / this.data[index]!;
          this.data[index] *= retain;
          this.data[index + 1] *= retain;
          this.data[index + 2] *= retain;
        }
        this.data[index] += this.color.r * energy;
        this.data[index + 1] += this.color.g * energy;
        this.data[index + 2] += this.color.b * energy;
      }
    }
  }

  private local(p: THREE.Vector3Like, power: number, distance: number): void {
    const score = power / (1 + distance * distance);
    let weakest = 0;
    for (let i = 1; i < this.pool.length; i++)
      if (this.ranks[i]! < this.ranks[weakest]!) weakest = i;
    if (score <= this.ranks[weakest]!) return;
    this.ranks[weakest] = score;
    const light = this.pool[weakest]!;
    light.position.copy(p);
    light.color.copy(this.color);
    light.intensity = power;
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
  ): void {
    if (!this.enabled) return;
    const left = Math.floor(viewer.x / STEP) * STEP - EXTENT / 2;
    const top = Math.floor(viewer.z / STEP) * STEP - EXTENT / 2;
    if (this.transform.x !== left || this.transform.y !== top) {
      this.transform.set(left, top, 1 / EXTENT);
      this.rebuildMask(dungeon, tile);
    }
    this.ranks.fill(0);
    for (const light of this.pool) light.intensity = 0;
    this.data.set(this.mask);
    if (this.ancient) {
      this.color.setHex(0x90b9ef);
      for (const beam of runtime.ambientBeams) {
        const p = beam.position;
        if (Math.hypot(p.x - viewer.x, p.z - viewer.z) < 21) this.spill(dungeon, tile, p, 7, 21);
      }
      // Reflected light at thresholds also reads from inside the next room.
      this.color.setHex(0xffa25e);
      for (const door of runtime.doors) {
        const p = door.root.position;
        if (Math.hypot(p.x - viewer.x, p.z - viewer.z) < 19) this.spill(dungeon, tile, p, 4.8, 5);
      }
    }
    for (const source of this.sources) {
      if (!source.intensity || !source.visible) continue;
      const p = source.getWorldPosition(this.position);
      const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (distance > 19) continue;
      this.color.copy(source.color);
      const gate = source.userData.gateSide !== undefined;
      const intensity = gate ? Math.min(20, source.intensity * 6) : source.intensity;
      if (gate) {
        // Light both sides of the bars. Centre the bounce between the jambs
        // so the exit also reads in profile.
        const angle = source.userData.gateSide as number;
        const dx = Math.sin(angle) * 1.18;
        const dz = Math.cos(angle) * 1.18;
        if (hasGridLineOfSight(dungeon, viewer, p, tile)) this.local(p, intensity, distance);
        p.x -= dx;
        p.z -= dz;
        if (this.ancient) this.spill(dungeon, tile, p, 9, intensity * 2.5, 11);
        p.x -= dx;
        p.z -= dz;
        if (!this.ancient) this.spill(dungeon, tile, p, 5, intensity * 0.64);
      } else {
        const key = this.ancient && source.userData.keyLight;
        this.spill(dungeon, tile, p, key ? 6 : 4, intensity * (key ? 5 : 0.64));
      }
      if (hasGridLineOfSight(dungeon, viewer, p, tile)) this.local(p, intensity, distance);
    }
    for (const fire of runtime.fires) {
      if (fire.taken) continue;
      const distance = Math.hypot(fire.root.position.x - viewer.x, fire.root.position.z - viewer.z);
      if (distance > 21) continue;
      const p = fire.flame.getWorldPosition(this.position);
      const power =
        flameStrength(time, fire.phase, reduced) *
        (1 - THREE.MathUtils.smoothstep(distance, 15, 21));
      this.color.setHex(this.fireTint);
      this.spill(dungeon, tile, p, 8, 13 * power);
      if (fire.losOpen && hasGridLineOfSight(dungeon, viewer, p, tile))
        this.local(p, 22 * power, distance);
    }
    for (const actor of runtime.enemyRuntime?.actors ?? []) {
      if (actor.defeated || actor.scaleY <= 0) continue;
      const p = actor.position;
      const distance = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (distance > 16) continue;
      if (torch > 0) {
        this.shadow(
          handLight,
          torch * actor.spawnReveal * actor.phaseVisibility,
          p.x,
          p.z,
          actor.scaleX * 0.26,
          actor.scaleY * 0.8,
        );
      }
      const hunt = actor.pursuer?.active;
      const power = actor.spawnReveal * actor.phaseVisibility * (frozen ? 0.33 : hunt ? 1.22 : 0.8);
      this.color.setHex(frozen ? 0x90caff : hunt ? 0xff2111 : creatureTint[actor.kind]);
      this.spill(dungeon, tile, p, 2.65, power);
      if (hasGridLineOfSight(dungeon, viewer, p, tile)) this.local(p, power, distance);
    }
    if (torch > 0) {
      this.color.setHex(0xff7725);
      // A broad bounce keeps the floor warm without a clipped disc at the feet.
      this.spill(dungeon, tile, handLight, 12, torch * 128 * flameStrength(time, 0, reduced), 28);
    }
    this.shadows(runtime, handLight, torch);
    this.map.needsUpdate = true;
  }
}
