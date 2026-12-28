import * as THREE from "three";
import { ensurePickupMaterialOwnership } from "./ItemFactory";
import { isFlatPickup } from "./ItemShape";
import type { StaticPickupActor, StaticFireEffect } from "./StaticDungeonScene";

export const POSES = 12;
export const TURN = Math.PI / 24;
export interface PickupMotionFrame {
  player: THREE.Vector3Like;
  elapsed: number;
  delta: number;
  reduced?: boolean;
}
export function pickupBody(p: StaticPickupActor) {
  return (p.body ??=
    p.keySignal?.keyAssembly ?? p.object.getObjectByName("Shotgun handoff") ?? p.object);
}

export function updateIdlePickupMotion(pickup: StaticPickupActor, frame: PickupMotionFrame) {
  const body = pickupBody(pickup);
  const pose = frame.reduced ? -1 : Math.floor(frame.elapsed * POSES);
  const flat = isFlatPickup(body);
  if (pickup.pose === pose && !flat && !pickup.keySignal) return;
  if (
    pickup.pose === undefined &&
    (pickup.luminousWardSignal ||
      pickup.annihilationPulseSignal ||
      pickup.cullBrandSignal ||
      pickup.shotgunSignal)
  )
    ensurePickupMaterialOwnership(pickup.object);
  const first = pickup.pose === undefined;
  pickup.pose = pose;
  const angle = (pose + body.id * 19) * TURN;
  const lift = frame.reduced ? 0 : Math.sin(angle * 2) * 0.04;
  const obj = pickup.object;
  const yaw =
    flat || frame.reduced || pickup.keySignal
      ? Math.atan2(frame.player.x - obj.position.x, frame.player.z - obj.position.z)
      : angle;
  if (pickup.keySignal) {
    const turn =
      yaw + 0.32 + (frame.reduced ? 0 : 0.2 * Math.sin(frame.elapsed * 1.7)) - body.rotation.y;
    const follow = first || frame.reduced ? 1 : 1 - Math.exp(-frame.delta * 12);
    body.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * follow;
  } else body.rotation.y = flat || frame.reduced ? yaw : angle;
  body.position.y = pickup.keySignal
    ? 1.39
    : (body === obj ? pickup.baseY : 0) + lift / (body === obj ? 1 : obj.scale.y);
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
      3,
      9,
    );
    key.finish.emissiveIntensity = 1.85 + 6 * far;
    key.restYaw = body.rotation.y;
    if (key.lens) key.lens.position.x = 9 * Math.sin(yaw - body.rotation.y);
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
