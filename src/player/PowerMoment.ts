import { response } from "../world/PowerReactions";
import { HAND_TORCH_DURATION_SECONDS } from "../game/HandTorch";
import { FOG_CLEAR_DURATION_SECONDS } from "../game/FogClear";
import { GLOOM_CURSE_DURATION_SECONDS } from "../game/GloomCurse";
import { SPIN_CURSE_DURATION_SECONDS } from "../game/SpinCurse";
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import { FRENZY_CURSE_DURATION_SECONDS } from "../game/FrenzyCurse";
import { SLOW_CURSE_DURATION_SECONDS } from "../game/SlowCurse";
import { MOBILITY_BOOST_DURATION_SECONDS } from "../game/MobilityBoost";
import { CULL_BRAND_DURATION_SECONDS } from "../game/CullBrand";
import { ANNIHILATION_PULSE_DURATION_SECONDS } from "../game/AnnihilationPulse";
import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import { CHEST_REVEAL_SECONDS } from "../world/ChestPresentation";
import { PLAYER_COMBAT_EYE_HEIGHT } from "./CombatPose";
import * as THREE from "three";
import { TIME_FREEZE_DURATION_SECONDS } from "../game/TimeFreeze";
import { traceInk } from "../systems/MapInk";
import type { PovPostFx } from "../systems/PovPostFx";
import type { DungeonWorld, WorldUpdate } from "../world/DungeonWorld";
import { KEY_ORDER } from "../ui/copy";

export class PowerMoment {
  private readonly anchor = new THREE.Vector3();
  private elapsed = 0;
  constructor(private readonly power: PovPostFx["power"]) {
    this.reset();
  }
  reset() {
    const p = this.power;
    p.clock.z = 0;
    for (const block of [p.blessings, p.afflictions, p.omens, p.objects, p.impacts])
      block.elements.fill(-1);
    this.power.clock.x = this.power.clock.y = -1;
    this.power.relic.w = 0;
  }
  revive(position: THREE.Vector3) {
    this.power.clock.y = 0;
    this.power.pyre.copy(position);
    this.power.pyre.y -= PLAYER_COMBAT_EYE_HEIGHT;
  }
  step(
    camera: THREE.PerspectiveCamera,
    world: DungeonWorld,
    update: WorldUpdate | null,
    delta: number,
    reduced: boolean,
    inWorld: boolean,
  ) {
    const { relic, clock } = this.power;
    this.elapsed += delta;
    const pickup = update?.collectedPickup;
    if (pickup?.kind === "time-freeze") {
      const { x, y, z } = pickup.position;
      relic.set(x, y, z, 0);
    }
    if (world.timeFreezeRemaining > 0) {
      if (clock.x < 0 && pickup?.kind !== "time-freeze")
        relic.set(camera.position.x, camera.position.y, camera.position.z, 0);
      clock.x = TIME_FREEZE_DURATION_SECONDS - world.timeFreezeRemaining;
    } else if (clock.x >= 0) {
      clock.x = Math.max(TIME_FREEZE_DURATION_SECONDS, clock.x + delta);
      if (clock.x > TIME_FREEZE_DURATION_SECONDS + 0.65) clock.x = -1;
    }
    if (clock.y >= 0) {
      clock.y += delta;
      if (clock.y > 2.65) clock.y = -1;
    }
    clock.w = reduced ? 0 : 1;
    relic.w = 0;
    if (clock.x < 0) {
      let closest = 8;
      for (const chest of world.getActiveFloorRuntime()?.chests ?? []) {
        const reward = chest.reward;
        if (!reward.timeFreezeSignal || reward.collected) continue;
        reward.object.getWorldPosition(this.anchor);
        const distance = this.anchor.distanceTo(camera.position);
        if (distance >= closest) continue;
        closest = distance;
        const pulse = 0.72 + Math.cos(this.elapsed * 3.7) * 0.28;
        const charge = chest.opened
          ? 0.05 + Math.sin(Math.min(1, reward.revealTime / CHEST_REVEAL_SECONDS) * Math.PI) * 0.22
          : 0.02;
        relic.set(
          this.anchor.x,
          this.anchor.y,
          this.anchor.z,
          charge * pulse * Math.min(1, 8 - distance),
        );
      }
    }
    const previous = this.power.afflictions.elements[11]!;
    this.updateStone(world, update, camera.position, delta);
    // Only natural expiry breaks the glass. Pause, death, floor changes and
    // replacement by spin must never leave a fragment in the following view.
    let mirror = -1;
    if (inWorld && world.mirrorCurseRemaining > 0) {
      // The last positive double can otherwise round up to the break frame
      // in a float uniform while the canvas is still horizontally reflected.
      mirror = MIRROR_CURSE_DURATION_SECONDS - Math.max(0.0001, world.mirrorCurseRemaining);
    } else if (
      inWorld &&
      !world.spinCurseRemaining &&
      previous >= MIRROR_CURSE_DURATION_SECONDS - 0.15 &&
      previous < MIRROR_CURSE_DURATION_SECONDS + (reduced ? 0.2 : 0.86)
    ) {
      mirror = Math.max(MIRROR_CURSE_DURATION_SECONDS, previous + delta);
    }
    this.power.afflictions.elements[11] = mirror;
    // Screen-only silver needs the composite but no world or depth samples.
    if (mirror >= 0 && clock.z === 0 && clock.x < 0 && clock.y < 0 && relic.w === 0) clock.z = 2;
    else if (mirror >= 0) clock.z = 1;
  }

  // Each column carries the source in world space and its age. A negative
  // age means dormant. Independent columns let curses coexist with powers.
  private updateStone(w: DungeonWorld, u: WorldUpdate | null, eye: THREE.Vector3, dt: number) {
    const { blessings, afflictions, omens, objects, impacts, clock } = this.power;
    const pickup = u?.collectedPickup;
    // Keep the swarm on the warmed depth target when other powers expire.
    clock.z = w.isSwarmCurseActive ? 1 : 0;
    const track = (
      block: THREE.Matrix4,
      index: number,
      origin: THREE.Vector3Like | undefined,
      end: number,
      remaining?: number | boolean,
    ) => {
      const slot = index * 4;
      const a = block.elements;
      let age = a[slot + 3]!;
      if (remaining === 0 || remaining === false) age = -1;
      else if (origin || (remaining !== undefined && age < 0)) {
        const pos = origin ?? eye;
        a[slot] = pos.x;
        a[slot + 1] = pos.y;
        a[slot + 2] = pos.z;
        age = origin ? 0 : 1; // Restored permanent charges begin past their pickup flash.
      } else if (age >= 0) age += dt;
      if (typeof remaining === "number" && remaining > 0) age = Math.max(0, end - remaining);
      if (age >= end && remaining === undefined) age = -1;
      a[slot + 3] = age;
      if (age >= 0) clock.z = 1;
    };
    const at = (kind: NonNullable<WorldUpdate["collectedPickup"]>["kind"]) =>
      pickup?.kind === kind ? pickup.position : undefined;
    // Use the freshest contact for the short flash on the player and props.
    const ward = blessings.elements;
    ward[3] = -1;
    if (w.luminousWardRemaining) {
      const birth = LUMINOUS_WARD_DURATION_SECONDS - w.luminousWardRemaining;
      if (birth < 0.66) {
        ward[0] = eye.x;
        ward[1] = eye.y - 0.8;
        ward[2] = eye.z;
        ward[3] = birth;
      }
      for (const a of w.getActiveEnemyRuntime()?.actors ?? []) {
        const f = response(a);
        if (f.event !== "ward" || f.age < 0 || f.age > 0.83 || (ward[3]! >= 0 && f.age >= ward[3]!))
          continue;
        ward[0] = f.contact.x;
        ward[1] = 1;
        ward[2] = f.contact.z;
        ward[3] = f.age;
      }
      if (ward[3]! >= 0) clock.z = 1;
    }
    track(
      blessings,
      1,
      at("annihilation-pulse"),
      ANNIHILATION_PULSE_DURATION_SECONDS,
      w.annihilationPulseRemaining,
    );
    track(blessings, 2, at("cull-brand"), CULL_BRAND_DURATION_SECONDS, w.cullBrandRemaining);
    track(blessings, 3, at("mobility"), MOBILITY_BOOST_DURATION_SECONDS, w.mobilityBoostRemaining);
    track(afflictions, 0, at("slow-curse"), SLOW_CURSE_DURATION_SECONDS, w.slowCurseRemaining);
    track(
      afflictions,
      1,
      at("frenzy-curse"),
      FRENZY_CURSE_DURATION_SECONDS,
      w.frenzyCurseRemaining,
    );
    blessings.elements[12] = w.windDirection.x;
    blessings.elements[13] = w.windSpeed;
    blessings.elements[14] = w.windDirection.y;
    const tracks = this.power.paws.elements;
    tracks.fill(999);
    if (w.spinCurseRemaining || w.gloomCurseRemaining) {
      let j = 0;
      for (const a of w.getActiveEnemyRuntime()?.actors ?? []) {
        const d = (a.position.x - eye.x) ** 2 + (a.position.z - eye.z) ** 2;
        if (a.defeated || d > 100 || d < 0.04) continue;
        let slot = j;
        if (j === 16) {
          slot = 0;
          for (let i = 4; i < 16; i += 4) if (tracks[i + 2]! > tracks[slot + 2]!) slot = i;
          if (tracks[slot + 2]! <= d) continue;
        } else j += 4;
        tracks[slot] = a.position.x;
        tracks[slot + 1] = a.position.z;
        tracks[slot + 2] = d;
        tracks[slot + 3] = a.phase + response(a).stride * 8;
      }
    }
    const spin = at("spin-curse");
    track(afflictions, 3, spin, SPIN_CURSE_DURATION_SECONDS, w.spinCurseRemaining);
    if (spin) {
      // Put the eye of the vortex beside the chest, on the player's side.
      const dx = spin.x - eye.x,
        dz = spin.z - eye.z;
      const reach = 3.7 / Math.max(0.1, Math.hypot(dx, dz));
      afflictions.elements[12] = eye.x - dz * reach + dx * 0.37;
      afflictions.elements[14] = eye.z + dx * reach + dz * 0.37;
    }
    track(omens, 0, at("gloom-curse"), GLOOM_CURSE_DURATION_SECONDS, w.gloomCurseRemaining);

    track(omens, 2, at("clarity"), FOG_CLEAR_DURATION_SECONDS, w.fogClearRemaining);
    track(omens, 3, at("hand-torch"), HAND_TORCH_DURATION_SECONDS, w.handTorchRemaining);
    track(objects, 0, at("resolve"), 0.38);
    track(objects, 1, at("map"), 1.75);
    if (pickup?.kind === "map") {
      const route = pickup.route ?? [];
      traceInk(this.power.ink, this.power.tile, route);
      if (route[0]) {
        objects.elements[4] = route[0].x;
        objects.elements[6] = route[0].z;
      }
    }
    track(objects, 2, at("phoenix-egg"), Infinity, w.isPhoenixArmed);
    const lid = u?.chestSound;
    track(
      objects,
      3,
      lid?.rewardKind === "shotgun" || lid?.rewardKind === "time-freeze"
        ? undefined
        : lid?.position,
      0.96,
    );
    track(impacts, 0, at("key"), 1.1);
    if (u?.collectedKeyId) impacts.elements[1] = KEY_ORDER.indexOf(u.collectedKeyId);
    track(impacts, 1, u?.collectedKeyId && u.gateOpen ? w.gatePosition : undefined, 2.1);
    if (u?.collectedKeyId && u.gateOpen) impacts.elements[5] = w.gateYaw;
    track(impacts, 2, u?.annihilationPulse?.position, 0.95);
    track(impacts, 3, u?.cullBrandKill?.position, 0.62);
  }
}
