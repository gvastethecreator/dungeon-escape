import { raiseBox } from "./ChestAmmunition";
import { ITEM_RULES } from "../game/ItemRules";
import { isFlatPickup } from "./ItemShape";
import { setPickupDormant } from "./ItemFactory";
/**
 * Chest lid damp and reward reveal animation.
 * Open intent and nearest selection stay in the Play facade.
 */

import * as THREE from "three";

import type { StaticChestActor } from "./StaticDungeonScene";

export const CHEST_CLOSE_DAMP = 5;
export const CHEST_REVEAL_SECONDS = 0.45;
export const CHEST_LID_OPEN_RADIANS = -1.62;
/** The reward starts on the bed of the chest, below the lid, and rises this far. */
export const CHEST_REWARD_RISE = 1.48;
/** Small enough for the tallest reward to stay under the closed lid. It grows as it rises. */
export const CHEST_REWARD_START_SCALE = 0.2;

// A dormant mimic can still be the safe first chest. Follow its visible eye.
export function chestLight(chest: StaticChestActor): number {
  return chest.eye?.eye.visible || chest.reward.kind.endsWith("-curse") ? 0xff467b : 0xffb754;
}

/** Pull against the hinge, pass the balance point, then fall against the stop. */
export function chestLidSwing(openness: number): number {
  const ease = THREE.MathUtils.smoothstep;
  return (
    0.09 * ease(openness, 0.12, 0.4) +
    0.91 * ease(openness, 0.4, 0.78) -
    0.062 * Math.sin(Math.PI * ease(openness, 0.78, 1))
  );
}

/** Damp lid openness and advance reward reveal for one chest. */
export function updateChestPresentation(
  chest: StaticChestActor,
  delta: number,
  viewer?: THREE.Vector3Like,
  reduced = false,
): void {
  const reward = chest.reward;
  if (chest.ammunition && reward.collected) raiseBox(chest.ammunition, delta);
  // The dust continues during the handoff. A restored empty chest settles immediately.
  if (chest.opened && !reward.collected && reward.revealTime < 0.9) reward.revealTime += delta;
  const elapsed = reward.revealTime;
  const openness = chest.opened
    ? reward.collected
      ? 1
      : Math.min(1, elapsed / CHEST_REVEAL_SECONDS)
    : THREE.MathUtils.damp(chest.openness, 0, CHEST_CLOSE_DAMP, delta);
  if (chest.openness !== openness) {
    chest.openness = openness;
    const swing = reduced ? THREE.MathUtils.smoothstep(openness, 0, 0.76) : chestLidSwing(openness);
    chest.lid.rotation.x = CHEST_LID_OPEN_RADIANS * swing;
    if (chest.eye?.bitten) chest.eye.followLid(swing);
    const release = reduced ? 0 : THREE.MathUtils.smoothstep(openness, 0.02, 0.25);
    chest.runtimeBatch?.updateLidMatrix(
      release * (1 - THREE.MathUtils.smoothstep(openness, 0.42, 0.83)),
    );
  }
  if (!chest.opened || reward.available || reward.collected) return;
  const signal = chest.reward.shotgunSignal;
  const reveal = THREE.MathUtils.clamp(chest.reward.revealTime / CHEST_REVEAL_SECONDS, 0, 1);
  const eased = 1 - Math.pow(1 - reveal, 3);
  // Keep visible so PointLights on power rewards stay in the fixed light count.
  chest.reward.object.visible = true;
  // Slow start: the lid must be out of the way first.
  const rise = THREE.MathUtils.smoothstep(reveal, reduced ? 0.22 : 0.39, 1);
  // From the hinge side the raised lid hides the entire reward. Lift the
  // take-off point above the rim before handing the same pose to ItemMotion.
  let clearance = 0;
  if (viewer) {
    const { position, matrix } = chest.root;
    const dx = viewer.x - position.x;
    const dz = viewer.z - position.z;
    const distance = Math.hypot(dx, dz);
    const behind = -(dx * matrix.elements[8] + dz * matrix.elements[10]) / Math.max(0.01, distance);
    // Close to the latch the player looks down into the bowl. Leave room
    // above the item in the frame, keeping the high arc behind the hinge.
    const hinge = THREE.MathUtils.smoothstep(behind, 0.22, 0.76);
    const close = 1 - THREE.MathUtils.smoothstep(distance, 1.45, 2.4);
    clearance =
      hinge * 0.46 * (1 - THREE.MathUtils.smoothstep(distance, 2.4, 3.4)) -
      (1 - hinge) * 0.31 * close;
  }
  const toss = reduced ? 0 : 0.19 * Math.sin(Math.PI * rise);
  chest.reward.object.position.y =
    chest.reward.baseY - CHEST_REWARD_RISE * (1 - rise) + clearance * rise + toss;
  chest.reward.object.scale
    .copy(chest.reward.baseScale)
    .multiplyScalar(
      CHEST_REWARD_START_SCALE +
        rise * (1 - CHEST_REWARD_START_SCALE) +
        (reduced ? 0 : Math.sin(rise * Math.PI) * 0.21 * rise),
    );
  if (signal) {
    const item = chest.reward.object;
    if (viewer)
      item.rotation.y =
        Math.atan2(viewer.x - item.position.x, viewer.z - item.position.z) +
        (reduced ? 0 : 0.37 * (1 - rise));
    // Keep the light in the bowl rather than lifting a billboard with the gun.
    signal.light.position.set(0, (0.73 - item.position.y) / item.scale.y, 0);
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
  eye.reveal(t > 0.063 && !eye.bitten);
  if (hit) eye.shut();
  const ease = THREE.MathUtils.smoothstep;
  // Lead with the eye, hold the jaws wide, then rebound off the rim.
  const bite = ease(t, 0.046, 0.16) * (1 - ease(t, 0.255, ITEM_RULES.biteAt));
  const bounce = Math.sin(Math.PI * ease(t, ITEM_RULES.biteAt, ITEM_RULES.rewardAt));
  chest.openness = reduced ? 0.35 * bite : 0.68 * bite + 0.052 * bounce;
  eye.followLid(chest.openness);
  chest.lid.rotation.x = CHEST_LID_OPEN_RADIANS * chest.openness;
  chest.runtimeBatch?.updateLidMatrix(reduced ? 0 : bite);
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
