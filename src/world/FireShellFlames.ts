import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import { overlapsWorldCollider, worldToGrid } from "../dungeon/gridCollision";
import { inHiddenRoom } from "../dungeon/HiddenRoom";
import {
  FIRE_SHELL_CONE_HALF_ANGLE,
  FIRE_SHELL_RANGE,
  SHOTGUN_MIN_PHASE_VISIBILITY,
  shotgunAimRight,
  shotgunEnemyReach,
} from "../game/Shotgun";
import {
  createNoiseFlame,
  tickNoiseFlame,
  WARM_NOISE_FLAME_PALETTE,
  type NoiseFlameAssembly,
} from "./ProceduralFlameVfx";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "./ThreeResourceDisposer";

/** Duration of each localized floor flame patch before clean extinction. */
export const FIRE_PATCH_DURATION_SECONDS = 5.0;
export const FIRE_PATCH_IGNITE_SECONDS = 0.18;
export const FIRE_PATCH_DECAY_SECONDS = 1.35;
/** Dying embers below this remaining window no longer deal lethal ignition damage. */
export const FIRE_PATCH_ACTIVE_DAMAGE_CUTOFF = 0.4;
export const FIRE_PATCH_RADIUS = 1.05;
export const FIRE_PATCH_MAX_PER_SHOT = 4;
/** Hard global pool cap so rapid fire keeps bounded entity count and GPU cost. */
export const FIRE_PATCH_MAX_ACTIVE = 10;
export const FIRE_PATCH_MERGE_DISTANCE = 0.85;
export const FIRE_PATCH_MIN_SPACING = 1.05;

/** Seconds inside active fire needed to kill standard vs large/pursuer enemies. */
export const FIRE_BURN_THRESHOLD = 0.72;
export const FIRE_BURN_LARGE_THRESHOLD = 1.25;
/** Brief lingering afterburn after an ignited enemy leaves the flame patch. */
export const FIRE_AFTERBURN_SECONDS = 0.65;
export const FIRE_AFTERBURN_RATE = 0.45;
export const FIRE_BURN_COOLDOWN_RATE = 0.45;

export interface FirePatchSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  duration: number;
  phase: number;
  seed: number;
}

export interface FirePatchSpot {
  x: number;
  y: number;
  z: number;
}

export interface FireBurnEnemyPose {
  defeated?: boolean;
  scaleX: number;
  scaleY: number;
  phaseVisibility: number;
  position: { x: number; y: number; z: number };
  baseScale?: { x: number; y: number };
  pursuer?: unknown;
}

export interface FirePatchLightSample {
  x: number;
  y: number;
  z: number;
  strength: number;
}

interface BurnProgress {
  burn: number;
  afterburn: number;
  ignited: boolean;
  patchX: number;
  patchZ: number;
}

const rayScratch = new THREE.Vector3();
const normalScratch = new THREE.Vector3();
const rightScratch = { x: 1, y: 0, z: 0 };
const probeScratch = new THREE.Vector3();
const targetScratch = new THREE.Vector3();

/**
 * True when an unobstructed line exists from `origin` to `target` within `room`,
 * blocking on walls, floors, ceilings, breach walls, solid scenery colliders,
 * and closed doors (`openness <= 0.25`).
 */
export function hasShotLineOfSight(
  room: ShotgunRoom,
  origin: THREE.Vector3Like,
  target: THREE.Vector3Like,
  clearance = 0.16,
): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(distance) || distance <= clearance) return true;
  const inv = 1 / distance;
  rayScratch.set(dx * inv, dy * inv, dz * inv);
  const surface = shotSurface(room, origin, rayScratch, distance, normalScratch);
  if (surface < distance - clearance) return false;
  const scenery = shotScenery(room, origin, rayScratch, Math.min(distance, surface), normalScratch);
  return scenery >= distance - clearance;
}

function isValidFloorSpot(room: ShotgunRoom, x: number, z: number): boolean {
  const cell = worldToGrid(room.dungeon, { x, z }, room.tile);
  if (!isFloorCell(room.dungeon, cell.x, cell.y)) return false;
  if (room.dungeon.hiddenRoom && inHiddenRoom(room.dungeon.hiddenRoom, cell.x, cell.y, false)) {
    return false;
  }
  if (room.props?.colliders) {
    for (const collider of room.props.colliders) {
      if (overlapsWorldCollider({ x, z }, 0.28, collider)) return false;
    }
  }
  return true;
}

/**
 * Compute bounded, obstacle-aware floor flame spots for one Fire Shell shot.
 * Never crosses walls, solid obstacles, or closed doors.
 */
export function planFirePatchSpots(
  room: ShotgunRoom,
  origin: THREE.Vector3Like,
  direction: THREE.Vector3Like,
  impacts: readonly THREE.Vector3Like[] = [],
  maxSpots = FIRE_PATCH_MAX_PER_SHOT,
): FirePatchSpot[] {
  const spots: FirePatchSpot[] = [];
  const floorY = room.floor ?? 0;
  const limit = Math.max(1, Math.min(FIRE_PATCH_MAX_PER_SHOT, Math.floor(maxSpots)));
  const minSpacingSq = FIRE_PATCH_MIN_SPACING * FIRE_PATCH_MIN_SPACING;

  const tryAdd = (x: number, z: number): boolean => {
    if (spots.length >= limit) return false;
    const dx = x - origin.x;
    const dz = z - origin.z;
    const horiz = Math.hypot(dx, dz);
    if (!Number.isFinite(horiz) || horiz > FIRE_SHELL_RANGE + 0.6) return false;
    if (!isValidFloorSpot(room, x, z)) return false;
    targetScratch.set(x, floorY + 0.45, z);
    if (!hasShotLineOfSight(room, origin, targetScratch, 0.22)) return false;
    for (const existing of spots) {
      const ex = existing.x - x;
      const ez = existing.z - z;
      if (ex * ex + ez * ez < minSpacingSq) return false;
    }
    spots.push({ x, y: floorY, z });
    return true;
  };

  // Prioritize floor positions where impacted enemies stood so flames cut off pursuers.
  for (const impact of impacts) {
    if (spots.length >= limit) break;
    tryAdd(impact.x, impact.z);
  }

  const len = Math.hypot(direction.x, direction.y, direction.z);
  const fx = len > 1e-6 ? direction.x / len : 0;
  const fy = len > 1e-6 ? direction.y / len : 0;
  const fz = len > 1e-6 ? direction.z / len : -1;
  const right = shotgunAimRight({ x: fx, y: fy, z: fz }, rightScratch);

  // Five-ray horizontal fan across the wider incendiary cone.
  const yawFractions = [0, -0.45, 0.45, -0.82, 0.82];
  for (const frac of yawFractions) {
    if (spots.length >= limit) break;
    const angle = frac * FIRE_SHELL_CONE_HALF_ANGLE;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    probeScratch.set(fx * c + right.x * s, fy, fz * c + right.z * s).normalize();

    const surface = shotSurface(room, origin, probeScratch, FIRE_SHELL_RANGE, normalScratch);
    const scenery = shotScenery(
      room,
      origin,
      probeScratch,
      Math.min(FIRE_SHELL_RANGE, surface),
      normalScratch,
    );
    const hitDistance = Math.min(FIRE_SHELL_RANGE, surface, scenery);

    if (hitDistance < FIRE_SHELL_RANGE && Number.isFinite(hitDistance)) {
      const hx = origin.x + probeScratch.x * hitDistance;
      const hz = origin.z + probeScratch.z * hitDistance;
      if (normalScratch.y > 0.5) {
        // Direct floor impact.
        tryAdd(hx, hz);
      } else if (normalScratch.y < -0.5) {
        // Ceiling hit: drop to floor beneath if clear.
        tryAdd(hx, hz);
      } else {
        // Wall, pillar, or closed door hit: splash strictly on the player's side.
        const sx = hx + normalScratch.x * 0.48;
        const sz = hz + normalScratch.z * 0.48;
        tryAdd(sx, sz);
      }
      continue;
    }

    // Open lane: place localized flames along the forward corridor floor.
    const distances = frac === 0 ? [4.6, 8.2] : [5.8];
    for (const d of distances) {
      if (spots.length >= limit) break;
      tryAdd(origin.x + probeScratch.x * d, origin.z + probeScratch.z * d);
    }
  }

  return spots;
}

export function firePatchEnvelope(age: number, duration: number): number {
  if (age < 0 || age >= duration || duration <= 0) return 0;
  const rise = 0.25 + 0.75 * THREE.MathUtils.smoothstep(age, 0, FIRE_PATCH_IGNITE_SECONDS);
  const fade = 1 - THREE.MathUtils.smoothstep(age, duration - FIRE_PATCH_DECAY_SECONDS, duration);
  return rise * fade;
}

export class FirePatchPool {
  readonly slots: readonly FirePatchSlot[] = Array.from(
    { length: FIRE_PATCH_MAX_ACTIVE },
    (_, i) => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      radius: FIRE_PATCH_RADIUS,
      age: 0,
      duration: FIRE_PATCH_DURATION_SECONDS,
      phase: i * 1.17,
      seed: i + 1,
    }),
  );
  private burnStates = new WeakMap<object, BurnProgress>();
  private nextSeed = 1;

  get activeCount(): number {
    let count = 0;
    for (const slot of this.slots) if (slot.active) count += 1;
    return count;
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.active = false;
      slot.age = 0;
    }
    this.burnStates = new WeakMap<object, BurnProgress>();
  }

  /**
   * Ignite localized floor flame patches. Merges close duplicates and recycles
   * the oldest active patch when at the global hard cap.
   */
  ignite(spots: readonly FirePatchSpot[], duration = FIRE_PATCH_DURATION_SECONDS): number {
    const mergeSq = FIRE_PATCH_MERGE_DISTANCE * FIRE_PATCH_MERGE_DISTANCE;
    let activated = 0;
    for (const spot of spots) {
      let merged = false;
      for (const slot of this.slots) {
        if (!slot.active) continue;
        if (Math.abs(slot.y - spot.y) > 0.6) continue;
        const dx = slot.x - spot.x;
        const dz = slot.z - spot.z;
        if (dx * dx + dz * dz <= mergeSq) {
          slot.age = Math.min(slot.age, FIRE_PATCH_IGNITE_SECONDS);
          slot.duration = duration;
          merged = true;
          activated += 1;
          break;
        }
      }
      if (merged) continue;

      let chosen: FirePatchSlot | null = null;
      let lowestRemaining = Infinity;
      for (const slot of this.slots) {
        if (!slot.active) {
          chosen = slot;
          break;
        }
        const remaining = slot.duration - slot.age;
        if (remaining < lowestRemaining) {
          lowestRemaining = remaining;
          chosen = slot;
        }
      }
      if (!chosen) continue;
      chosen.active = true;
      chosen.x = spot.x;
      chosen.y = spot.y;
      chosen.z = spot.z;
      chosen.radius = FIRE_PATCH_RADIUS;
      chosen.age = 0;
      chosen.duration = duration;
      chosen.seed = this.nextSeed++;
      chosen.phase = (chosen.seed * 1.618) % 6.283;
      activated += 1;
    }
    return activated;
  }

  burnLevel(enemy: object): number {
    return this.burnStates.get(enemy)?.burn ?? 0;
  }

  isIgnited(enemy: object): boolean {
    const state = this.burnStates.get(enemy);
    return Boolean(state && (state.ignited || state.afterburn > 0));
  }

  step<T extends FireBurnEnemyPose>(
    delta: number,
    room: ShotgunRoom | undefined,
    enemies: readonly T[],
    isLarge: (enemy: T) => boolean,
    callbacks: {
      onIgnite?: (enemy: T, patch: FirePatchSlot) => void;
      onBurnKill: (enemy: T, origin: { x: number; y: number; z: number }) => void;
    },
  ): number {
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    let hasActivePatch = false;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.age = 0;
      } else {
        hasActivePatch = true;
      }
    }

    const floorY = room?.floor ?? 0;
    let kills = 0;

    for (const enemy of enemies) {
      if (enemy.defeated) {
        this.burnStates.delete(enemy);
        continue;
      }
      const existing = this.burnStates.get(enemy);
      if (!hasActivePatch && !existing) continue;

      if (
        enemy.scaleX <= 0.001 ||
        enemy.scaleY <= 0.001 ||
        enemy.phaseVisibility < SHOTGUN_MIN_PHASE_VISIBILITY
      ) {
        continue;
      }

      const reach = shotgunEnemyReach({
        defeated: false,
        scaleX: enemy.scaleX,
        scaleY: enemy.scaleY,
        phaseVisibility: enemy.phaseVisibility,
        position: enemy.position,
        baseScaleX: enemy.baseScale?.x,
        baseScaleY: enemy.baseScale?.y,
      });

      let touching: FirePatchSlot | null = null;
      if (hasActivePatch) {
        for (const slot of this.slots) {
          if (!slot.active) continue;
          if (slot.duration - slot.age <= FIRE_PATCH_ACTIVE_DAMAGE_CUTOFF) continue;
          const dx = enemy.position.x - slot.x;
          const dz = enemy.position.z - slot.z;
          const range = slot.radius + reach;
          if (dx * dx + dz * dz > range * range) continue;
          if (room) {
            const patchOrigin = probeScratch.set(slot.x, slot.y + 0.45, slot.z);
            const enemyTarget = targetScratch.set(
              enemy.position.x,
              floorY + Math.max(0.45, enemy.position.y),
              enemy.position.z,
            );
            if (!hasShotLineOfSight(room, patchOrigin, enemyTarget, 0.16)) continue;
          }
          touching = slot;
          break;
        }
      }

      if (touching) {
        const state = existing ?? {
          burn: 0,
          afterburn: 0,
          ignited: false,
          patchX: touching.x,
          patchZ: touching.z,
        };
        if (!existing) this.burnStates.set(enemy, state);
        state.burn += dt;
        state.afterburn = FIRE_AFTERBURN_SECONDS;
        state.patchX = touching.x;
        state.patchZ = touching.z;
        if (!state.ignited) {
          state.ignited = true;
          callbacks.onIgnite?.(enemy, touching);
        }
        const threshold = isLarge(enemy) ? FIRE_BURN_LARGE_THRESHOLD : FIRE_BURN_THRESHOLD;
        if (state.burn >= threshold && !enemy.defeated) {
          this.burnStates.delete(enemy);
          callbacks.onBurnKill(enemy, { x: state.patchX, y: floorY, z: state.patchZ });
          kills += 1;
        }
      } else if (existing) {
        if (existing.afterburn > 0) {
          const stepTime = Math.min(dt, existing.afterburn);
          existing.afterburn -= stepTime;
          existing.burn += stepTime * FIRE_AFTERBURN_RATE;
          const threshold = isLarge(enemy) ? FIRE_BURN_LARGE_THRESHOLD : FIRE_BURN_THRESHOLD;
          if (existing.burn >= threshold && !enemy.defeated) {
            this.burnStates.delete(enemy);
            callbacks.onBurnKill(enemy, { x: existing.patchX, y: floorY, z: existing.patchZ });
            kills += 1;
          }
        } else {
          existing.burn = Math.max(0, existing.burn - dt * FIRE_BURN_COOLDOWN_RATE);
          if (existing.burn <= 0.001) {
            this.burnStates.delete(enemy);
          } else {
            existing.ignited = false;
          }
        }
      }
    }

    return kills;
  }

  sampleLights(out: FirePatchLightSample[] = []): FirePatchLightSample[] {
    let write = 0;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      const strength = firePatchEnvelope(slot.age, slot.duration);
      if (strength <= 0.02) continue;
      const entry = out[write] ?? { x: 0, y: 0, z: 0, strength: 0 };
      entry.x = slot.x;
      entry.y = slot.y + 0.42;
      entry.z = slot.z;
      entry.strength = strength;
      out[write] = entry;
      write += 1;
    }
    out.length = write;
    return out;
  }
}

function createScorchGlowTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1;
      const v = ((y + 0.5) * 2) / size - 1;
      const r = Math.hypot(u, v);
      const idx = (y * size + x) * 4;
      if (r >= 1) continue;
      const angle = Math.atan2(v, u);
      const wave =
        0.5 + 0.28 * Math.sin(angle * 5 + r * 8.5) + 0.22 * Math.cos(angle * 9 - r * 11.2);
      const radial = 1 - THREE.MathUtils.smoothstep(r, 0.12, 0.98);
      const core = 1 - THREE.MathUtils.smoothstep(r, 0.0, 0.56);
      const crack = THREE.MathUtils.smoothstep(wave, 0.52, 0.94);
      const heat = Math.min(1, core * 0.95 + radial * crack * 0.78);
      const alpha = Math.min(1, radial * (0.48 + 0.52 * heat));
      data[idx] = Math.min(255, Math.round(92 + 163 * heat));
      data[idx + 1] = Math.min(255, Math.round(28 + 148 * heat * heat));
      data[idx + 2] = Math.min(255, Math.round(8 + 56 * Math.pow(heat, 3)));
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface FirePatchVisual {
  group: THREE.Group;
  flames: readonly NoiseFlameAssembly[];
  scorch: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
}

/**
 * Dual WebGL2/WebGPU bounded visual pool for incendiary floor flames.
 * Reuses ProceduralFlameVfx so both GLSL and TSL paths render identically.
 */
export class FireShellFlamesVfx {
  readonly root = new THREE.Group();
  private readonly visuals: FirePatchVisual[] = [];
  private readonly scorchGeometry = new THREE.CircleGeometry(FIRE_PATCH_RADIUS * 0.95, 16);
  private readonly scorchTexture = createScorchGlowTexture();
  private readonly disposer = new ThreeResourceDisposer();
  private warm = false;
  private disposed = false;

  constructor() {
    this.root.name = "Fire shell floor flames";
    this.root.visible = false;
    for (let i = 0; i < FIRE_PATCH_MAX_ACTIVE; i += 1) {
      const group = new THREE.Group();
      group.name = `Fire shell patch ${i + 1}`;
      group.visible = false;

      const scorchMaterial = new THREE.MeshBasicMaterial({
        map: this.scorchTexture,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      });
      if (i === 0) tagOwnedMaterialTextures(scorchMaterial, [this.scorchTexture]);
      const scorch = new THREE.Mesh(this.scorchGeometry, scorchMaterial);
      scorch.name = `Fire shell floor glow ${i + 1}`;
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.025;
      scorch.renderOrder = 2;
      scorch.userData.vfxOnly = true;
      group.add(scorch);

      const primary = createNoiseFlame({
        name: `Fire shell flame A ${i + 1}`,
        width: 0.96,
        height: 0.96,
        phase: i * 1.13,
        opacity: 0.96,
        turbulence: 1.28,
        lean: 0.04,
        intensity: 1.42,
        emberCount: 5,
        palette: WARM_NOISE_FLAME_PALETTE,
      });
      primary.flame.position.y = 0.02;

      const secondary = createNoiseFlame({
        name: `Fire shell flame B ${i + 1}`,
        width: 0.86,
        height: 0.82,
        phase: i * 1.13 + 2.31,
        opacity: 0.9,
        turbulence: 1.2,
        lean: -0.05,
        intensity: 1.32,
        emberCount: 4,
        palette: WARM_NOISE_FLAME_PALETTE,
      });
      secondary.flame.position.set(0.14, 0.02, -0.1);
      secondary.flame.rotation.y = Math.PI / 2;

      group.add(primary.flame, secondary.flame);
      this.root.add(group);
      this.visuals.push({ group, flames: [primary, secondary], scorch });
    }
  }

  setWarmupVisible(on: boolean, position: THREE.Vector3Like): void {
    this.warm = on;
    this.root.visible = on;
    const first = this.visuals[0];
    if (!first) return;
    first.group.visible = on;
    first.group.position.set(position.x, position.y, position.z);
    for (let i = 1; i < this.visuals.length; i += 1) {
      this.visuals[i]!.group.visible = false;
    }
    if (on) {
      first.scorch.material.opacity = 0.5;
      for (const f of first.flames) tickNoiseFlame(f.material, 0, 1);
    }
  }

  sync(pool: FirePatchPool, elapsed: number, reducedMotion: boolean): void {
    if (this.warm || this.disposed) return;
    let anyVisible = false;
    for (let i = 0; i < this.visuals.length; i += 1) {
      const visual = this.visuals[i]!;
      const slot = pool.slots[i];
      if (!slot || !slot.active) {
        if (visual.group.visible) visual.group.visible = false;
        continue;
      }
      const env = firePatchEnvelope(slot.age, slot.duration);
      if (env <= 0.005) {
        visual.group.visible = false;
        continue;
      }
      anyVisible = true;
      visual.group.visible = true;
      visual.group.position.set(slot.x, slot.y, slot.z);
      const flicker = reducedMotion
        ? 1
        : 0.9 + 0.1 * Math.sin(elapsed * 14.5 + slot.phase) * Math.cos(elapsed * 8.3 + slot.seed);
      const heightScale = (0.35 + 0.72 * env) * flicker;
      const widthScale = 0.68 + 0.36 * env;
      visual.group.rotation.y = slot.phase;
      visual.flames[0]!.flame.scale.set(0.96 * widthScale, (0.96 / 1.16) * heightScale, 1);
      visual.flames[1]!.flame.scale.set(0.86 * widthScale, (0.82 / 1.16) * heightScale * 0.92, 1);
      const flameClock = reducedMotion ? 0 : elapsed;
      for (const f of visual.flames) {
        tickNoiseFlame(f.material, flameClock, env * flicker);
      }
      const scorchScale = 0.76 + 0.28 * env;
      visual.scorch.scale.setScalar(scorchScale);
      visual.scorch.material.opacity = 0.78 * env * (reducedMotion ? 0.85 : flicker);
    }
    this.root.visible = anyVisible;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.disposer.dispose(this.root);
    this.scorchGeometry.dispose();
    this.scorchTexture.dispose();
    this.root.clear();
  }
}
