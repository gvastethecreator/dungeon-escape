import { ITEM_RULES } from "../game/ItemRules";
import { isFlatPickup } from "./ItemShape";
import { setPickupDormant } from "./ItemFactory";
/**
 * Chest lid damp and reward reveal animation.
 * Open intent and nearest selection stay in the Play facade.
 */

import * as THREE from "three";

import type { StaticChestActor } from "./StaticDungeonScene";

export const CHEST_OPEN_DAMP = 7.5;
export const CHEST_CLOSE_DAMP = 5;
export const CHEST_REVEAL_SECONDS = 0.45;
export const CHEST_LID_OPEN_RADIANS = -1.18;
/** The reward starts on the bed of the chest, below the lid, and rises this far. */
export const CHEST_REWARD_RISE = 0.8;
/** Small enough for the tallest reward to stay under the closed lid. It grows as it rises. */
export const CHEST_REWARD_START_SCALE = 0.2;

// A dormant mimic can still be the safe first chest. Follow its visible eye.
export function chestLight(chest: StaticChestActor): number {
  return chest.eye?.eye.visible || chest.reward.kind.endsWith("-curse") ? 0xff467b : 0xffb754;
}

/** Heavy lid: starts slowly, goes a little past the stop and settles there. */
export function chestLidSwing(openness: number): number {
  const eased = openness * openness * (3 - 2 * openness);
  return eased + 0.22 * openness ** 6 * Math.sin(openness * Math.PI);
}

/** Damp lid openness and advance reward reveal for one chest. */
export function updateChestPresentation(
  chest: StaticChestActor,
  delta: number,
  viewer?: THREE.Vector3Like,
  reduced = false,
): void {
  // The reveal clock stops on delivery. Never replay the rebound on later frames.
  if (chest.opened && chest.openness === 1 && chest.reward.available) return;
  const elapsed = chest.reward.revealTime + delta;
  // Hold the latch under tension, then let the hinge catch and rebound.
  const nextOpenness =
    chest.opened && !chest.reward.shotgunSignal
      ? 0.06 * THREE.MathUtils.smoothstep(elapsed, 0, 0.115) +
        0.94 * THREE.MathUtils.smoothstep(elapsed, 0.115, 0.32) -
        0.135 * Math.sin(Math.PI * THREE.MathUtils.smoothstep(elapsed, 0.32, CHEST_REVEAL_SECONDS))
      : THREE.MathUtils.damp(
          chest.openness,
          chest.opened ? 1 : 0,
          chest.opened ? CHEST_OPEN_DAMP : CHEST_CLOSE_DAMP,
          delta,
        );
  if (Math.abs(nextOpenness - chest.openness) > 0.000_001) {
    chest.openness = nextOpenness;
    chest.lid.rotation.x = CHEST_LID_OPEN_RADIANS * chestLidSwing(chest.openness);
    if (chest.eye?.bitten) chest.eye.followLid(chest.openness);
    chest.runtimeBatch?.updateLidMatrix();
  }
  if (!chest.opened || chest.reward.available || chest.reward.collected) return;
  chest.reward.revealTime += delta;
  const signal = chest.reward.shotgunSignal;
  const reveal = THREE.MathUtils.clamp(chest.reward.revealTime / CHEST_REVEAL_SECONDS, 0, 1);
  const eased = 1 - Math.pow(1 - reveal, 3);
  // Keep visible so PointLights on power rewards stay in the fixed light count.
  chest.reward.object.visible = true;
  // Slow start: the lid must be out of the way first.
  const rise = reduced ? 1 : THREE.MathUtils.smoothstep(reveal, 0.17, 1);
  chest.reward.object.position.y = chest.reward.baseY - CHEST_REWARD_RISE * (1 - rise);
  chest.reward.object.scale
    .copy(chest.reward.baseScale)
    .multiplyScalar(
      CHEST_REWARD_START_SCALE +
        rise * (1 - CHEST_REWARD_START_SCALE) +
        (reduced ? 0 : Math.sin(reveal * Math.PI) * 0.08 * rise),
    );
  if (signal) {
    const item = chest.reward.object;
    if (viewer)
      item.rotation.y =
        Math.atan2(viewer.x - item.position.x, viewer.z - item.position.z) +
        (reduced ? 0 : 0.37 * (1 - rise));
    // Keep the light in the bowl rather than lifting a billboard with the gun.
    signal.light.position.set(0, (0.55 - item.position.y) / item.scale.y, 0);
    signal.light.intensity =
      THREE.MathUtils.smoothstep(reveal, 0, 0.09) *
      signal.baseIntensity *
      1.85 *
      (1 - THREE.MathUtils.smoothstep(reveal, 0.45, 1));
  } else if (viewer) {
    const p = chest.reward.object.position;
    chest.reward.object.rotation.y =
      Math.atan2(viewer.x - p.x, viewer.z - p.z) +
      (reduced || isFlatPickup(chest.reward.object) ? 0 : -2.12 + 2.01 * rise);
    if (!reduced) swayLiquid(chest.reward.object, elapsed);
    if (!reduced && chest.reward.kind === "phoenix-egg") {
      const core = chest.reward.object.getObjectByName("Phoenix egg core");
      if (core) {
        core.position.y = 0.47 + 0.044 * Math.sin(elapsed * 16);
        core.rotation.z = 0.23 * Math.cos(12 * elapsed);
      }
      chest.reward.object
        .getObjectByName("Kindling")
        ?.scale.setScalar(1 + 0.071 * Math.sin(17 * elapsed));
    }
  }
  if (chest.reward.timeFreezeSignal) {
    chest.reward.timeFreezeSignal.light.intensity =
      chest.reward.timeFreezeSignal.baseIntensity * eased;
  }
  if (chest.reward.luminousWardSignal) {
    chest.reward.luminousWardSignal.light.intensity =
      chest.reward.luminousWardSignal.baseIntensity * eased;
  }
  if (chest.reward.annihilationPulseSignal) {
    chest.reward.annihilationPulseSignal.light.intensity =
      chest.reward.annihilationPulseSignal.baseIntensity * eased;
  }
  if (chest.reward.cullBrandSignal) {
    chest.reward.cullBrandSignal.light.intensity =
      chest.reward.cullBrandSignal.baseIntensity * eased;
  }
  if (reveal >= 1) {
    chest.reward.available = true;
    chest.reward.object.scale.copy(chest.reward.baseScale);
  }
}

/** Snap reward into the closed-chest dormant pose after open. */
export function beginChestRewardReveal(chest: StaticChestActor): void {
  chest.reward.revealTime = 0;
  if (chest.reward.shotgunSignal) {
    chest.reward.shotgunSignal.glow.visible = false;
    const spill = chest.reward.object.getObjectByName("Shotgun amber spill");
    if (spill) spill.visible = false;
  }
  chest.reward.object.position.y = chest.reward.baseY - CHEST_REWARD_RISE;
  chest.reward.object.scale.copy(chest.reward.baseScale).multiplyScalar(CHEST_REWARD_START_SCALE);
  if (chest.reward.timeFreezeSignal) chest.reward.timeFreezeSignal.light.intensity = 0;
  if (chest.reward.luminousWardSignal) chest.reward.luminousWardSignal.light.intensity = 0;
  if (chest.reward.annihilationPulseSignal)
    chest.reward.annihilationPulseSignal.light.intensity = 0;
  if (chest.reward.cullBrandSignal) chest.reward.cullBrandSignal.light.intensity = 0;
}

export function swayLiquid(vessel: THREE.Object3D, time: number) {
  const liquid = vessel.getObjectByName("Suspended liquid");
  if (liquid)
    liquid.rotation.z =
      0.24 * Math.sin(15 * (time - 0.18)) * Math.exp(-2.8 * Math.max(0, time - 0.36));
}

/** Return a hit only on the closing edge, before starting ordinary reward motion. */
export function advanceBite(chest: StaticChestActor, delta: number, reduced: boolean) {
  const eye = chest.eye;
  if (!eye || eye.age < 0) return false;
  eye.age += delta;
  const t = eye.age;
  const hit = !eye.bitten && t >= ITEM_RULES.biteAt;
  if (hit) eye.bitten = true;
  eye.reveal(t > 0.108 && !eye.bitten);
  if (hit) eye.shut();
  const ease = THREE.MathUtils.smoothstep;
  chest.openness =
    (reduced ? 0.35 : 0.94) * ease(t, 0.105, 0.203) * (1 - ease(t, 0.27, ITEM_RULES.biteAt));
  chest.lid.rotation.x = CHEST_LID_OPEN_RADIANS * chest.openness;
  chest.runtimeBatch?.updateLidMatrix();
  if (t >= ITEM_RULES.rewardAt) {
    eye.age = -1;
    eye.snapOpen();
    eye.reveal(true);
    revealReward(chest);
  }
  return hit;
}

export function revealReward(chest: StaticChestActor) {
  setPickupDormant(chest.reward.object, false);
  beginChestRewardReveal(chest);
}
export function openChest(chest: StaticChestActor) {
  chest.opened = true;
  chest.reward.autoCollect = true;
  if (chest.eye?.eye.visible) {
    chest.eye.snapOpen();
    chest.eye.age = 0;
  } else revealReward(chest);
}
