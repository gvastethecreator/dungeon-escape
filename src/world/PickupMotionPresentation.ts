/**
 * Idle bob / signal pulse and collect fly motion for pickups.
 * Collect eligibility stays on InteractionReach.
 */

import * as THREE from "three";

import { ensurePickupMaterialOwnership, setPickupDormant, setPickupOpacity } from "./ItemFactory";
import type { StaticPickupActor } from "./StaticDungeonScene";

export const PICKUP_COLLECT_DURATION = 0.52;
export const KEY_COLLECT_DURATION = 1.54;
export const PICKUP_COLLECT_RISE_END = 0.23;
const pickupPlayerLocal = new THREE.Vector3();

export interface PickupMotionFrame {
  player: THREE.Vector3Like;
  elapsed: number;
  reduced?: boolean;
  targets?: readonly import("./KeyBurst").KeyTarget[];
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
  const duration = pickup.kind === "resolve" ? 0.36 : PICKUP_COLLECT_DURATION;
  const riseEnd = PICKUP_COLLECT_RISE_END;
  const progress = THREE.MathUtils.clamp(pickup.collectTime / duration, 0, 1);
  if (pickup.keySignal) {
    const signal = pickup.keySignal;
    const { keyAssembly: key, light, glow, burst, finish } = signal;
    const t = pickup.collectTime,
      ease = THREE.MathUtils.smoothstep;
    if (t >= KEY_COLLECT_DURATION) {
      if (key.visible || burst.root.visible || light.intensity) {
        key.visible = false;
        burst.root.visible = false;
        light.intensity = 0;
        glow.material.opacity = 0.24;
        finish.emissiveIntensity = 1;
      }
      return true;
    }
    const dx = frame.player.x - pickup.collectOriginX,
      dz = frame.player.z - pickup.collectOriginZ;
    const yaw = Math.atan2(dx, dz),
      distance = Math.hypot(dx, dz);
    const iron = pickup.keyId === "iron",
      royal = pickup.keyId === "crown";
    const beat = iron ? 0.454 : pickup.keyId === "bone" ? 0.36 : 0.24;
    const strike = ease(t, beat - 0.06, beat) * (1 - ease(t, beat + 0.04, beat + 0.39));
    const draw = ease(t, beat + 0.015, beat + (signal.lens ? 0.61 : 0.69));
    const reduce = frame.reduced ?? false;
    const move = reduce ? 0 : 1;
    const near = draw * 0.8 * move;
    const tail = ease(draw, 0.72, 1);
    const reach = Math.min(1, distance / 1.55);
    key.visible = draw < 1;
    key.position.set(
      dx * near + dz * 0.34 * near,
      1.39 + move * (0.064 * strike - 0.074 * ease(t, 0, 0.15) + 0.13 * near - 0.19 * tail),
      dz * near - dx * 0.34 * near,
    );
    key.rotation.set(
      0,
      yaw,
      move * (iron ? -1.57 * ease(t, 0.36, 0.51) * (1 - draw) : -0.44 * draw),
      "YXZ",
    );
    key.scale.setScalar(reach * (1 - 0.4 * draw * move) * (1 - tail));
    if (signal.lens) signal.lens.scale.y = 1 - move * 0.97 * ease(t, 0.36, 0.51);
    burst.play(t, yaw, reduce, frame.targets ?? [], pickup.object.position);
    // Running through a plinth must not move the burst through the near plane.
    burst.root.scale.multiplyScalar(ease(distance, 0.25, 1.24));
    const pulse = strike * (reduce ? 0.26 : 1);
    light.intensity = (1.46 + (royal ? 4.9 : 1.34) * pulse) * (1 - ease(t, 0.55, 1.5));
    glow.material.opacity = 0.24 + 0.6 * (1 - ease(t, 0.44, 1.54));
    finish.emissiveIntensity = 1 + pulse * 0.36;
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
  const peakY = originY + 0.084;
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
  const side = 0.34 * arc;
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
  pickup.object.rotation.y += frame.delta * (1.2 + draw * 1.6);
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
    const distance = Math.hypot(dx, dz);
    const far = THREE.MathUtils.smoothstep(distance, 6, 15);
    const motion = frame.reduced ? 0 : 1;
    assembly.position.set(0, 1.39 + motion * Math.sin(phase) * 0.046, 0);
    assembly.rotation.z = 0.039 * motion * Math.cos(phase * 0.55);
    const { lens, finish, light } = pickup.keySignal;
    const yaw = Math.atan2(dx, dz);
    const glint = 0.46 * motion * Math.sin(phase * 0.61) - 0.24;
    light.position.set(
      0.55 * Math.sin(yaw) + glint * Math.cos(yaw),
      1.74,
      0.55 * Math.cos(yaw) - glint * Math.sin(yaw),
    );
    // Keep the bow readable in fog without increasing the pool of light.
    const shine = 0.46 * motion * Math.max(0, Math.cos(phase * 0.61)) ** 8;
    finish.emissiveIntensity = 1 + shine + far * (pickup.keyId === "iron" ? 4.8 : 2.6);
    if (lens) {
      const blink = Math.max(0, Math.cos(phase * 0.83)) ** 148;
      lens.scale.y = 1 - blink * 0.97 * motion;
      lens.position.x =
        motion * 4 * Math.sin(phase * 1.2) * THREE.MathUtils.smoothstep(distance, 1.8, 6);
    }
    assembly.rotation.y = yaw + (1 - far) * motion * Math.sin(phase * 0.65) * 0.48;
    assembly.scale.setScalar(Math.min(1, distance / 1.55));
  } else if (pickup.shotgunSignal) {
    pickup.object.position.y = pickup.baseY;
    pickup.object.rotation.y = Math.atan2(
      frame.player.x - pickup.object.position.x,
      frame.player.z - pickup.object.position.z,
    );
  } else {
    pickup.object.position.y =
      pickup.baseY + Math.sin(frame.elapsed * 2 + pickup.object.id) * 0.08 * motionScale;
    pickup.object.rotation.y += frame.delta * 0.46;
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
    const pulse = frame.reduced
      ? 1
      : 0.92 + Math.sin(frame.elapsed * 2.35 + pickup.object.id) * 0.08;
    pickup.keySignal.light.intensity = pickup.keySignal.baseLightIntensity * pulse;
    const glowMaterial = pickup.keySignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.keySignal.baseGlowOpacity * (0.82 + pulse * 0.18);
    }
  }
}
