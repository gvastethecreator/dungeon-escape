import { isSupply } from "../game/ItemRules";

/**
 * Idle bob / signal pulse and collect fly motion for pickups.
 * Collect eligibility stays on InteractionReach.
 */

import * as THREE from "three";

import { ensurePickupMaterialOwnership, setPickupDormant, setPickupOpacity } from "./ItemFactory";
import { swayLiquid, CHEST_REVEAL_SECONDS } from "./ChestPresentation";
import type { StaticPickupActor } from "./StaticDungeonScene";

export const PICKUP_COLLECT_DURATION = 0.52;
export const KEY_COLLECT_DURATION = 1.54;
export const PICKUP_COLLECT_RISE_END = 0.23;
const pickupPlayerLocal = new THREE.Vector3();

export interface PickupMotionFrame {
  gateOpen?: boolean;
  player: THREE.Vector3Like;
  elapsed: number;
  reduced?: boolean;
  targets?: readonly import("./EnemyPresentation").EnemyPresentationActor[];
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
      if (key.visible || light.intensity || !burst.root.visible) {
        key.visible = false;
        burst.play(t, burst.root.rotation.y, false, [], pickup.object.position);
        light.intensity = 0;
        glow.material.opacity = 0.24;
        finish.emissiveIntensity = 1;
      }
      if (signal.lens) {
        const pos = pickup.object.position;
        burst.pass(
          frame.player.x - pos.x,
          frame.player.z - pos.z,
          frame.player.y - pos.y,
          frame.delta,
          frame.reduced ?? false,
        );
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
    // Travel past the wrist at full size. Only the relic moves, never the camera.
    const near = draw * move;
    const dip = ease(draw, 0.56, 1) * move;
    const reach = Math.min(1, distance / 1.55);
    const aside = frame.gateOpen ? ease(t, 0, 0.19) : 0;
    const side = 0.25 * near + 0.16 * dip + 0.64 * aside;
    key.visible = draw < 1;
    key.position.set(
      dx * 0.78 * near + dz * side,
      1.39 -
        0.28 * aside +
        move * (0.064 * strike - 0.074 * ease(t, 0, 0.15) + 0.12 * near - 1.29 * dip),
      dz * 0.78 * near - dx * side,
    );
    const watches = signal.lens || pickup.keyId === "bone";
    const face = Math.atan2(dx - key.position.x, dz - key.position.z);
    key.rotation.set(
      watches
        ? -Math.atan2(
            frame.player.y - pickup.baseY - key.position.y,
            Math.max(0.3, Math.hypot(dx - key.position.x, dz - key.position.z)),
          )
        : -0.69 * near,
      watches ? face : yaw + 1.35 * Math.sin(near * 5.8),
      (iron ? -1.57 * ease(t, 0.36, 0.51) * (1 - draw) * move : 0) - 0.54 * near,
      "YXZ",
    );
    key.scale.setScalar(reach * (1 - 0.42 * aside));
    if (signal.lens) {
      signal.lens.position.x = 0;
      signal.lens.scale.y = 1 - move * 0.97 * ease(t, 0.19, 0.29);
    }
    burst.play(
      t,
      yaw,
      reduce || (royal && !!frame.gateOpen),
      frame.targets ?? [],
      pickup.object.position,
      distance,
      frame.player.y - pickup.baseY,
    );
    light.position.set(
      0.58 * Math.sin(yaw) - 0.43 * Math.cos(yaw),
      1.84 - 0.46 * near,
      0.58 * Math.cos(yaw) + 0.43 * Math.sin(yaw),
    );
    if (royal) light.position.set(0, 0.84, 0);
    const pulse = strike * (reduce ? 0.26 : 1);
    light.intensity =
      (signal.baseLightIntensity + (royal ? 2.7 : 1.34) * pulse) * (1 - ease(t, 0.55, 1.5));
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
    // Blue iron needs its reflected edge sooner than the warm metals in fog.
    const relief =
      pickup.keyId === "iron"
        ? 18 * THREE.MathUtils.smoothstep(distance, 4.5, 11.5)
        : 8 * far * far;
    finish.emissiveIntensity = 1 + shine + relief;
    if (lens || pickup.keyId === "bone") {
      // Bounded lag on the short arc, even across the +/- pi seam or on
      // the first visible frame. The iris takes up the remaining angle.
      const offset = assembly.rotation.y - yaw;
      const decay = Math.exp(-12 * frame.delta);
      const lag = THREE.MathUtils.clamp(
        Math.atan2(Math.sin(offset), Math.cos(offset)) * decay,
        -0.14,
        0.14,
      );
      const sway = 0.039 * Math.sin(phase * 0.65);
      assembly.rotation.set(
        0,
        yaw + motion * (lag + sway * (1 - decay)),
        assembly.rotation.z,
        "YXZ",
      );
      if (lens) {
        const blink = Math.max(0, Math.cos(phase * 0.83)) ** 148;
        lens.scale.y = 1 - blink * 0.97 * motion;
        lens.position.x = 30 * Math.sin(yaw - assembly.rotation.y);
      }
    } else {
      assembly.rotation.x = 0;
      assembly.rotation.y = yaw + (1 - far) * motion * Math.sin(phase * 0.65) * 0.48;
    }
    assembly.scale.setScalar(Math.min(1, distance / 1.55));
  } else if (pickup.shotgunSignal || isSupply(pickup.kind)) {
    pickup.object.position.y = pickup.baseY;
    pickup.object.rotation.y = Math.atan2(
      frame.player.x - pickup.object.position.x,
      frame.player.z - pickup.object.position.z,
    );
    if (!pickup.shotgunSignal && !frame.reduced) {
      pickup.object.rotation.y += 0.26 * Math.sin(frame.elapsed * 1.4);
      pickup.object.position.y += 0.024 * Math.sin(frame.elapsed * 2);
    }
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
