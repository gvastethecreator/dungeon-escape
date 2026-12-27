import * as THREE from "three";
import { ensurePickupMaterialOwnership } from "./ItemFactory";
import { isFlatPickup } from "./ItemShape";
import type { StaticPickupActor, StaticFireEffect } from "./StaticDungeonScene";

export const KEY_COLLECT_DURATION = 1.54;
export const POSES = 12;
export const TURN = Math.PI / 24;
export interface PickupMotionFrame {
  gateOpen?: boolean;
  player: THREE.Vector3Like;
  elapsed: number;
  reduced?: boolean;
  targets?: readonly import("./EnemyPresentation").EnemyPresentationActor[];
  delta: number;
}
export function pickupBody(p: StaticPickupActor) {
  return (p.body ??=
    p.keySignal?.keyAssembly ?? p.object.getObjectByName("Shotgun handoff") ?? p.object);
}

// The key's burst stays at the pedestal after the key has reached the player.
export function updateKeyBurst(pickup: StaticPickupActor, frame: PickupMotionFrame) {
  const signal = pickup.keySignal;
  if (!signal) return;
  pickup.collectTime += frame.delta;
  const { light, glow, burst, finish } = signal;
  const t = pickup.collectTime,
    ease = THREE.MathUtils.smoothstep;

  if (t >= KEY_COLLECT_DURATION) {
    if (light.intensity || !burst.root.visible) {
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
    return;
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
  const near = reduce ? 0 : draw;
  burst.play(
    t,
    yaw,
    reduce,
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
}

export function updateIdlePickupMotion(pickup: StaticPickupActor, frame: PickupMotionFrame) {
  const body = pickupBody(pickup);
  const pose = frame.reduced ? -1 : Math.floor(frame.elapsed * POSES);
  const flat = isFlatPickup(body);
  if (pickup.pose === pose && !flat) return;
  if (
    pickup.pose === undefined &&
    (pickup.luminousWardSignal ||
      pickup.annihilationPulseSignal ||
      pickup.cullBrandSignal ||
      pickup.shotgunSignal)
  )
    ensurePickupMaterialOwnership(pickup.object);
  pickup.pose = pose;
  const angle = (pose + body.id * 19) * TURN;
  const lift = frame.reduced ? 0 : Math.sin(angle * 2) * 0.04;
  const obj = pickup.object;
  const yaw =
    flat || frame.reduced || pickup.keySignal
      ? Math.atan2(frame.player.x - obj.position.x, frame.player.z - obj.position.z)
      : angle;
  body.rotation.y = flat || frame.reduced ? yaw : angle;
  body.position.y =
    (pickup.keySignal ? 1.39 : body === obj ? pickup.baseY : 0) +
    lift / (body === obj ? 1 : obj.scale.y);
  const key = pickup.keySignal;
  if (key) {
    const glint = frame.reduced ? 0 : Math.sin(angle) * 0.14;
    key.light.position.set(
      0.58 * Math.sin(yaw) - 0.43 * Math.cos(yaw) + glint,
      1.74,
      0.58 * Math.cos(yaw) + 0.43 * Math.sin(yaw),
    );
    const far = THREE.MathUtils.smoothstep(
      Math.hypot(frame.player.x - obj.position.x, frame.player.z - obj.position.z),
      5,
      14,
    );
    key.finish.emissiveIntensity = 1 + (pickup.keyId === "iron" ? 18 : 8) * far * far;
    if (key.lens) key.lens.position.x = 30 * Math.sin(yaw - body.rotation.y);
  }
  if (pickup.timeFreezeSignal) {
    const pulse =
      0.95 + Math.sin((frame.reduced ? 0 : pose / POSES) * 2.35 + pickup.object.id) * 0.05;
    pickup.timeFreezeSignal.light.intensity = pickup.timeFreezeSignal.baseIntensity * pulse;
  }
  if (pickup.luminousWardSignal) {
    const pulse =
      0.95 + Math.sin((frame.reduced ? 0 : pose / POSES) * 2.15 + pickup.object.id) * 0.05;
    pickup.luminousWardSignal.light.intensity = pickup.luminousWardSignal.baseIntensity * pulse;
    const glowMaterial = pickup.luminousWardSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.luminousWardSignal.baseGlowOpacity * (0.95 + pulse * 0.05);
    }
  }
  if (pickup.annihilationPulseSignal) {
    const pulse =
      0.92 + Math.sin((frame.reduced ? 0 : pose / POSES) * 3.1 + pickup.object.id) * 0.08;
    pickup.annihilationPulseSignal.light.intensity =
      pickup.annihilationPulseSignal.baseIntensity * pulse;
    const glowMaterial = pickup.annihilationPulseSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.annihilationPulseSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.cullBrandSignal) {
    const pulse =
      0.92 + Math.sin((frame.reduced ? 0 : pose / POSES) * 2.85 + pickup.object.id) * 0.08;
    pickup.cullBrandSignal.light.intensity = pickup.cullBrandSignal.baseIntensity * pulse;
    const glowMaterial = pickup.cullBrandSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.cullBrandSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.shotgunSignal) {
    const pulse =
      0.92 + Math.sin((frame.reduced ? 0 : pose / POSES) * 2.55 + pickup.object.id) * 0.08;
    pickup.shotgunSignal.light.intensity = pickup.shotgunSignal.baseIntensity * pulse;
    const glowMaterial = pickup.shotgunSignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.shotgunSignal.baseGlowOpacity * (0.9 + pulse * 0.1);
    }
  }
  if (pickup.keySignal) {
    const pulse = frame.reduced
      ? 1
      : 0.92 + Math.sin((frame.reduced ? 0 : pose / POSES) * 2.35 + pickup.object.id) * 0.08;
    pickup.keySignal.light.intensity = pickup.keySignal.baseLightIntensity * pulse;
    const glowMaterial = pickup.keySignal.glow.material;
    if (glowMaterial instanceof THREE.MeshBasicMaterial) {
      glowMaterial.opacity = pickup.keySignal.baseGlowOpacity * (0.82 + pulse * 0.18);
    }
  }
}

export function idleTorch(fire: StaticFireEffect, time: number, reduced: boolean) {
  const pose = reduced ? -1 : Math.floor(time * POSES);
  if (pose === fire.itemPose) return;
  fire.itemPose = pose;
  const angle = reduced ? 0 : (pose + Math.floor(fire.phase * 19)) * TURN;
  const lift = (0.04 * Math.sin(angle * 2)) / fire.root.scale.y;
  fire.runtimeFixture?.poseTorch?.(angle, lift);
  fire.baseY += lift - (fire.itemLift ?? 0);
  fire.itemLift = lift;
}
