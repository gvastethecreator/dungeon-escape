/**
 * Idle bob / signal pulse and collect fly motion for pickups.
 * Collect eligibility stays on InteractionReach.
 */

import * as THREE from "three";

import { ensurePickupMaterialOwnership, setPickupDormant, setPickupOpacity } from "./ItemFactory";
import { swayLiquid, CHEST_REVEAL_SECONDS } from "./ChestPresentation";
import type { StaticPickupActor } from "./StaticDungeonScene";

export const PICKUP_COLLECT_DURATION = 0.52;
const KEY_COLLECT_DURATION = 0.78;
export const PICKUP_COLLECT_RISE_END = 0.35;
const pickupPlayerLocal = new THREE.Vector3();

export interface PickupMotionFrame {
  player: THREE.Vector3Like;
  elapsed: number;
  delta: number;
}

/** Animate a collected pickup flying into the player. Returns true when finished. */
export function updateCollectedPickupMotion(
  pickup: StaticPickupActor,
  frame: PickupMotionFrame,
): boolean {
  pickup.collectTime += frame.delta;
  // Leave the plinth and halo in place. Only the gun comes down towards the wrists.
  if (pickup.shotgunSignal) {
    if (pickup.object.userData.pickupDormant) return true;
    pickup.shotgunSignal.light.intensity = 0;
    const lift = pickup.object.getObjectByName("Shotgun handoff")!;
    if (pickup.collectTime >= 0.15) {
      lift.position.set(0, 0, 0);
      lift.rotation.y = 0;
      setPickupDormant(pickup.object, true);
      return true;
    }
    const reach = THREE.MathUtils.smoothstep(pickup.collectTime, 0, 0.15);
    lift.position.set(0.19 * reach, -1.17 * reach, 1.45 * reach);
    lift.rotation.y = -0.64 * reach;
    setPickupOpacity(pickup.object, 1 - THREE.MathUtils.smoothstep(reach, 0.28, 1));
    return false;
  }
  const duration = pickup.keySignal
    ? KEY_COLLECT_DURATION
    : pickup.kind === "resolve"
      ? 0.36
      : PICKUP_COLLECT_DURATION;
  const riseEnd = PICKUP_COLLECT_RISE_END;
  const progress = THREE.MathUtils.clamp(pickup.collectTime / duration, 0, 1);
  // Only the key rises. Keep the stonework grounded while it fades.
  if (pickup.keySignal) {
    if (progress >= 1) {
      if (!pickup.object.userData.pickupDormant) setPickupDormant(pickup.object, true);
      return true;
    }
    const key = pickup.keySignal.keyAssembly;
    const lift = THREE.MathUtils.smoothstep(progress, 0.12, 0.52);
    const settle = THREE.MathUtils.smoothstep(progress, 0.56, 1);
    const snap = THREE.MathUtils.smoothstep(progress, 0.24, 0.35);
    const bone = pickup.keyId === "bone";
    const iron = pickup.keyId === "iron";
    const eye = pickup.keyId === "eye";
    const travel = iron
      ? 0.12 * snap + 0.08 * lift
      : bone
        ? 0.23 * lift + Math.sin(progress * 8) * 0.064
        : eye
          ? 0.13 * lift
          : 0.34 * lift;
    key.position.y = travel - 0.18 * settle;
    key.rotation.y +=
      frame.delta *
      (iron ? (progress > 0.27 && progress < 0.46 ? 9 : 0) : eye ? 0.28 : bone ? 1.34 : 2.35);
    // Keep the shaft from filling the view as the player walks through it.
    const distance = Math.hypot(
      frame.player.x - pickup.collectOriginX,
      frame.player.z - pickup.collectOriginZ,
    );
    key.scale.setScalar(Math.min(distance / 1.55, (0.86 + 0.14 * lift) * (1 - 0.92 * settle)));
    setPickupOpacity(pickup.object, 1 - settle);
    return false;
  }
  const originX = pickup.collectOriginX;
  const originY = pickup.collectOriginY;
  const originZ = pickup.collectOriginZ;
  if (pickup.kind === "resolve") {
    const lift = THREE.MathUtils.smoothstep(progress, 0, 0.31);
    const draw = THREE.MathUtils.smoothstep(progress, 0.22, 1);
    pickup.object.position.set(originX, originY + 0.046 * lift - 0.38 * draw, originZ);
    pickup.object.scale.copy(pickup.baseScale).multiplyScalar(0.73 * (1 - draw * 0.99));
    pickup.object.rotation.y += frame.delta * 3.4;
    if (progress >= 1) setPickupDormant(pickup.object, true);
    return progress >= 1;
  }
  const peakY = originY + 0.025;
  const player = pickup.object.parent
    ? pickup.object.parent.worldToLocal(
        pickupPlayerLocal.set(frame.player.x, frame.player.y, frame.player.z),
      )
    : pickupPlayerLocal.set(frame.player.x, frame.player.y, frame.player.z);
  // The object is built up from its base. Drop that base under the eye
  // and keep its projected size bounded as it crosses the near plane.
  const dx = player.x - originX,
    dz = player.z - originZ;
  const distance = Math.max(0.01, Math.hypot(dx, dz));
  const rise = THREE.MathUtils.smoothstep(progress, 0, riseEnd);
  const draw = THREE.MathUtils.smoothstep(progress, riseEnd, 1);
  const arc = Math.sin(Math.PI * draw);
  swayLiquid(pickup.object, pickup.collectTime + CHEST_REVEAL_SECONDS);
  const side = 0.38 * arc;
  const y =
    THREE.MathUtils.lerp(THREE.MathUtils.lerp(originY, peakY, rise), player.y - 0.12, draw) -
    0.58 * arc;
  pickup.object.position.set(
    originX + dx * draw + (dz / distance) * side,
    y,
    originZ + dz * draw - (dx / distance) * side,
  );
  const scale = Math.min(1 + 0.04 * Math.sin(rise * Math.PI), distance * (1 - draw) * 0.69);
  pickup.object.scale.copy(pickup.baseScale).multiplyScalar(scale);
  pickup.object.rotation.y += frame.delta * (0.49 + draw * 2.8);
  pickup.object.rotation.z = -0.32 * arc;
  setPickupOpacity(pickup.object, 1 - THREE.MathUtils.smoothstep(draw, 0.53, 0.88));
  if (pickup.timeFreezeSignal) pickup.timeFreezeSignal.light.intensity = 0;
  if (pickup.luminousWardSignal) pickup.luminousWardSignal.light.intensity = 0;
  if (pickup.annihilationPulseSignal) pickup.annihilationPulseSignal.light.intensity = 0;
  if (pickup.cullBrandSignal) pickup.cullBrandSignal.light.intensity = 0;
  if (progress >= 1) {
    setPickupDormant(pickup.object, true);
    return true;
  }
  return false;
}

/** Idle hover and signal light pulse for an available pickup. */
export function updateIdlePickupMotion(pickup: StaticPickupActor, frame: PickupMotionFrame): void {
  const powerPickup =
    pickup.timeFreezeSignal ||
    pickup.luminousWardSignal ||
    pickup.annihilationPulseSignal ||
    pickup.cullBrandSignal ||
    pickup.shotgunSignal;
  const motionScale = powerPickup ? 0.56 : 0.68;
  // Glow opacity is mutable presentation state. Detach shared reward
  // materials once, then let subsequent frames reuse the owned instances.
  if (
    pickup.keySignal ||
    pickup.luminousWardSignal ||
    pickup.annihilationPulseSignal ||
    pickup.cullBrandSignal ||
    pickup.shotgunSignal
  ) {
    ensurePickupMaterialOwnership(pickup.object);
  }
  if (pickup.keySignal) {
    const phase = frame.elapsed * 1.65 + pickup.object.id;
    pickup.object.position.y = pickup.baseY;
    const assembly = pickup.keySignal.keyAssembly;
    const dx = frame.player.x - pickup.object.position.x;
    const dz = frame.player.z - pickup.object.position.z;
    assembly.position.y = Math.sin(phase) * 0.035;
    assembly.rotation.y = Math.atan2(dx, dz) + Math.sin(frame.elapsed * 1.7) * 0.22;
    assembly.scale.setScalar(Math.min(1, Math.hypot(dx, dz) / 1.55));
  } else if (pickup.shotgunSignal) {
    pickup.object.position.y = pickup.baseY;
    pickup.object.rotation.y = Math.atan2(
      frame.player.x - pickup.object.position.x,
      frame.player.z - pickup.object.position.z,
    );
  } else {
    pickup.object.position.y =
      pickup.baseY + Math.sin(frame.elapsed * 2 + pickup.object.id) * 0.08 * motionScale;
    if (pickup.kind === "clarity") {
      const p = pickupPlayerLocal.copy(frame.player);
      pickup.object.parent?.worldToLocal(p);
      p.sub(pickup.object.position);
      const angle = Math.atan2(p.x, p.z) - pickup.object.rotation.y;
      pickup.object.rotation.y +=
        Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-7 * frame.delta));
      const pupil = pickup.object.getObjectByName("Obsidian pupil");
      if (pupil) {
        pupil.position.x = 0.018 * Math.sin(angle);
        pupil.position.y = 0.014 * Math.tanh(p.y - 0.54);
      }
    } else pickup.object.rotation.y += frame.delta * 0.46;
  }
  if (pickup.timeFreezeSignal) {
    const pulse = 0.95 + Math.sin(frame.elapsed * 2.35 + pickup.object.id) * 0.05;
    pickup.timeFreezeSignal.light.intensity = pickup.timeFreezeSignal.baseIntensity * pulse;
  }
  if (pickup.luminousWardSignal) {
    const pulse = 0.95 + Math.sin(frame.elapsed * 2.15 + pickup.object.id) * 0.05;
    pickup.luminousWardSignal.light.intensity = pickup.luminousWardSignal.baseIntensity * pulse;
    const glowMaterial = pickup.luminousWardSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.luminousWardSignal.baseGlowOpacity * (0.95 + pulse * 0.05);
    }
  }
  if (pickup.annihilationPulseSignal) {
    const pulse = 0.92 + Math.sin(frame.elapsed * 3.1 + pickup.object.id) * 0.08;
    pickup.annihilationPulseSignal.light.intensity =
      pickup.annihilationPulseSignal.baseIntensity * pulse;
    const glowMaterial = pickup.annihilationPulseSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.annihilationPulseSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.cullBrandSignal) {
    const pulse = 0.92 + Math.sin(frame.elapsed * 2.85 + pickup.object.id) * 0.08;
    pickup.cullBrandSignal.light.intensity = pickup.cullBrandSignal.baseIntensity * pulse;
    const glowMaterial = pickup.cullBrandSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.cullBrandSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.shotgunSignal) {
    const pulse = 0.92 + Math.sin(frame.elapsed * 2.55 + pickup.object.id) * 0.08;
    pickup.shotgunSignal.light.intensity = pickup.shotgunSignal.baseIntensity * pulse;
    const glowMaterial = pickup.shotgunSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.shotgunSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.keySignal) {
    const pulse = 0.92 + Math.sin(frame.elapsed * 2.35 + pickup.object.id) * 0.08;
    pickup.keySignal.light.intensity = pickup.keySignal.baseLightIntensity * pulse;
    const glowMaterial = pickup.keySignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.keySignal.baseGlowOpacity * (0.82 + pulse * 0.18);
    }
  }
}
