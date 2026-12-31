import * as THREE from "three";
import { holdKey, KeyHand, KeyFlights } from "./KeyFlight";
import { PACE } from "../game/PaceTuning";
import { isSupply, ITEM_RULES } from "../game/ItemRules";
import { applyPickupToRunPowers, type RunPowerRuntimeState } from "../game/RunPowerRuntime";
import type { StaticChestActor, StaticPickupActor } from "./StaticDungeonScene";
import { shotSurface, shotScenery, type ShotgunRoom } from "./ShotgunSurface";
import { pickupBody } from "./PickupMotionPresentation";
import { isFlatPickup } from "./ItemShape";
import { setPickupDormant } from "./ItemFactory";

type Take = {
  id: string;
  pickup: StaticPickupActor;
  chest: boolean;
  brief: boolean;
  credited?: boolean;
  shown?: boolean;
  rank?: number;
};
type Point = THREE.Vector3Like;
const ease = THREE.MathUtils.smoothstep;

// Measure the solid model once at take-off, excluding glow cards and stands.
function shape(body: THREE.Object3D) {
  body.updateWorldMatrix(true, true);
  const local = body.matrixWorld.clone().invert(),
    transform = new THREE.Matrix4();
  const bounds = new THREE.Box3(),
    part = new THREE.Box3();
  const flat = isFlatPickup(body);
  body.traverseVisible((child) => {
    if (
      !(child instanceof THREE.Mesh) ||
      child.userData.vfxOnly ||
      (!flat && child.geometry.type === "PlaneGeometry")
    )
      return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    bounds.union(
      part
        .copy(child.geometry.boundingBox)
        .applyMatrix4(transform.multiplyMatrices(local, child.matrixWorld)),
    );
  });
  const size = bounds.getSize(new THREE.Vector3());
  return {
    center: bounds.getCenter(new THREE.Vector3()),
    width: size.x,
    height: Math.max(0.05, size.y, size.x * 0.64, size.z * 0.64),
  };
}

export class ItemMotion {
  readonly keys = new KeyFlights();
  private readonly keyHand = new KeyHand();
  private readonly pending: Take[] = [];
  private readonly seen = new Set<string>();
  private age = 0;
  private urgency = 0;
  private holdEnd = 0;
  private body?: THREE.Object3D;
  private readonly origin = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly parentRotation = new THREE.Quaternion();
  private readonly center = new THREE.Vector3();
  private height = 1;
  private startScale = 1;
  private full = false;
  private announced = false;
  hold?: Take;
  contact?: Take;
  hands = 0;
  impulse = 0;
  fov = 70;
  aspect = 16 / 9;
  clear(carry?: RunPowerRuntimeState) {
    // An intermediate floor switch retires the actors before the next update.
    // Only the carried pouch survives. Use the same cap as a normal pickup.
    if (carry) {
      for (const { pickup } of this.pending) {
        if (isSupply(pickup.kind)) applyPickupToRunPowers(carry, pickup.kind);
      }
    }
    this.keys.clear();
    this.pending.length = 0;
    this.seen.clear();
    this.body = this.contact = this.hold = undefined;
    this.hands = this.impulse = 0;
  }
  snapshot() {
    return {
      seen: [...this.seen],
      reserved: this.pending.filter((p) => !p.credited).map((p) => p.id),
    };
  }
  restoreSeen(ids: readonly string[]) {
    for (const id of ids) this.seen.add(id);
  }
  reserve(pickup: StaticPickupActor, chest?: StaticChestActor, rank = 1) {
    if (pickup.reserved || pickup.collected) return;
    pickup.reserved = true;
    // Extra boxes have their own save ID. They rise after the main prize,
    // including on resume, so they don't arrive with the chest argument.
    const fromChest = !!chest || (pickup.kind === "shell-box" && !!pickup.autoCollect);
    this.pending.push({ id: pickup.id!, pickup, chest: fromChest, brief: false, rank });
  }
  get reservedShells() {
    let count = 0;
    for (const { pickup } of this.pending) {
      if (pickup.kind === "shell-box") count += ITEM_RULES.box;
      if (pickup.kind === "shell") count += ITEM_RULES.shell;
    }
    return count;
  }
  get waiting() {
    return this.pending.length > 0;
  }
  private begin(take: Take, look: Point) {
    const p = take.pickup;
    const body = (this.body = pickupBody(p));
    this.age = 0;
    this.urgency = 0;
    const kind = p.kind;
    // Repeated boxes still announce at contact, without an extra grip sound.
    this.announced = kind === "shell-box" && this.seen.has(kind);
    this.full =
      !!p.abandonedHeart ||
      take.chest ||
      kind === "key" ||
      kind === "shotgun" ||
      !this.seen.has(kind);
    this.holdEnd = this.full ? PACE.pickupHold : 0;
    // The permanent heart shares the heal effect, but isn't the first blood flask.
    if (!p.abandonedHeart) this.seen.add(kind);
    if (p.keySignal) {
      this.keyHand.reset();
      this.urgency = take.brief ? 1 : 0;
      return;
    }
    const size = shape(body);
    this.center.copy(size.center);
    this.origin.copy(this.center);
    body.localToWorld(this.origin);
    this.startScale = body.getWorldScale(this.offset).x;
    this.height = p.shotgunSignal ? size.width / (2 * this.aspect) : size.height;
    if (p.shotgunSignal) {
      // Only the handoff group travels. Extinguish the stationary shrine at take-off.
      p.shotgunSignal.light.intensity = 0;
      p.shotgunSignal.glow.visible = false;
      const spill = p.object.getObjectByName("Shotgun amber spill");
      if (spill) spill.visible = false;
    }
    this.look.copy(look);
  }
  step(
    delta: number,
    player: Point,
    aim: Point | undefined,
    room: ShotgunRoom | undefined,
    reduced: boolean,
    urgent: boolean,
    settle = false,
  ) {
    this.hold = this.contact = undefined;
    this.impulse = Math.max(0, this.impulse - delta * 6);
    this.hands = 0;
    const take = this.pending[0];
    if (!take) return;
    if (urgent) take.brief = true;
    if (!settle && !take.pickup.available) return;
    const forward = aim ?? defaultForward;
    if (!this.body) {
      this.begin(take, forward);
      // The reveal consumed this frame's delta. Keep the last pose above the lid.
      if (take.chest && !settle) return;
    }
    const body = this.body!;
    const p = take.pickup;
    const key = p.keySignal;
    const box = take.chest && p.kind === "shell-box";
    const t = (this.age += delta * (key && take.brief ? 1.32 : 1));
    const approach = this.full ? 0.22 : 0;
    if (!key && !box && take.brief)
      this.holdEnd = Math.min(this.holdEnd, Math.max(0.42, t - delta));
    if (!key && this.full && !this.announced && t >= approach && !settle) {
      this.hold = take;
      take.shown = true;
      this.announced = true;
    }
    // Keep the original combat deadline independent of the chest inspection.
    const visualHold = take.chest ? PACE.pickupHold : this.holdEnd;
    const finish = settle
      ? 1
      : key
        ? t / 0.67
        : ease(t, visualHold, visualHold + PACE.pickupFinish);
    if (key) {
      if (take.brief) this.urgency = Math.min(1, this.urgency + delta * 7);
      const elapsed = Math.max(0, t - 0.67) / (take.brief ? 1.32 : 1);
      this.hands = holdKey(
        this.keyHand,
        Math.max(0, delta - elapsed),
        p,
        Math.min(t, 0.67),
        player,
        forward,
        room,
        this.fov,
        this.keys.field,
        take.rank!,
        this.urgency,
        reduced,
        elapsed,
      );
      if (finish < 1) return;
      this.keys.launch(p, settle, this.keyHand, elapsed, reduced);
    }
    if (settle || finish >= 1) {
      this.pending.shift();
      this.body = undefined;
      p.reserved = false;
      if (!key) setPickupDormant(p.object, true);
      if (!take.credited) return this.credit(take);
      return;
    }
    const reach = this.full ? ease(t, 0, approach) : ease(t, 0, 0.26);
    this.hands = reach * (1 - finish);
    this.look.lerp(forward, reduced || box ? 1 : 1 - Math.exp(-delta * 18)).normalize();
    if (this.look.dot(forward) < 0.93) this.look.copy(forward);
    const look = this.look;
    this.side.set(-look.z, 0, look.x).normalize();
    this.up.crossVectors(this.side, look);
    const hit = room
      ? Math.min(
          shotSurface(room, player, look, 1.2, this.normal),
          shotScenery(room, player, look, 1.2, this.normal),
        )
      : Infinity;
    const depth = Math.max(0.16, hit >= 1.2 ? 0.8 : Math.min(0.8, hit * 0.68));
    const half = Math.tan((this.fov * Math.PI) / 360);
    const pull = reduced ? 0 : finish;
    const sun = !!p.luminousWardSignal;
    const weapon = !!p.shotgunSignal;
    const chart = p.kind === "map";
    const ammo = p.kind === "shell" || p.kind === "shell-box" || p.kind === "fire-shell";
    const toHud = chart || ammo;
    // With a live aim, clear the firing lane as a threat closes. Keep the
    // same pickup timing and let a real shot interrupt the inspection.
    if (aim && take.brief) this.urgency = reduced ? 1 : Math.min(1, this.urgency + delta * 9);
    const heart = p.abandonedHeart && !reduced;
    const distance = Math.max(0.115, depth * (1 - 0.57 * pull));
    // The sun finishes where the active blessing begins, above the left hand.
    // Sweep toward the matching HUD corner and shrink into the icon.
    // The weapon still lands in the hands and the heart keeps its own pulse.
    const across = toHud
      ? Math.min(this.aspect * (chart ? 0.78 : 0.62), chart ? 1.55 : 1.2) * pull
      : heart
        ? -1.04 * pull
        : sun
          ? -this.aspect * 0.24 * pull
          : weapon
            ? 0.65 * pull
            : 0.16 * Math.sin(Math.PI * pull);
    const drop = chart
      ? -0.81 * pull
      : sun
        ? 0.164 * pull
        : (heart || ammo ? 0.78 : 1.48) * pull * pull;
    // Keep the open lid below the sight and the compass even as the player turns.
    const lower = box ? 0.32 * (1 - pull) : 0.22 * this.urgency;
    const target = this.target
      .copy(player)
      .addScaledVector(look, distance)
      .addScaledVector(this.up, -distance * half * (0.046 + drop + lower))
      .addScaledVector(
        this.side,
        distance * half * (across + Math.min(0.76, this.aspect * 0.58) * this.urgency * (1 - pull)),
      );
    // Preserve the clearance won during the reveal. A centred handoff
    // projects the item straight back onto the convex side of an open lid.
    // Hold it above the caption, then lower it on the way to the hand.
    if (take.chest && !box) target.addScaledVector(this.up, distance * half * 0.718 * (1 - pull));
    // Start off-screen pickups below the hands to keep the path clear of walls and the near plane.
    const arrival = reduced ? 1 : reach;
    if (arrival < 1) {
      const ray = this.offset.subVectors(this.origin, player);
      const path = ray.length();
      if (
        ray.dot(forward) < 0.18 ||
        path > 3 ||
        (room && shotSurface(room, player, ray.normalize(), path, this.normal) < path - 0.02)
      ) {
        this.origin.copy(target).addScaledVector(this.up, -distance * half);
        this.startScale = 0.01;
      }
    }
    const point = this.position.lerpVectors(this.origin, target, arrival);
    let clearance = 1;
    if (box && arrival < 1) {
      // Round the sight on the way down from the chest.
      const viewDepth = this.offset.subVectors(point, player).dot(look);
      const arc = Math.sin((Math.PI * arrival * distance) / viewDepth);
      const bend = Math.min(0.39, this.aspect * 0.5) * arc;
      point.addScaledVector(this.side, viewDepth * half * bend);
      clearance -= Math.max(0, 1 - this.aspect / 0.72) * arc;
    }
    // Chest items have already arced up out of the bowl.
    if (!reduced && !take.chest)
      point.addScaledVector(this.up, 0.085 * Math.sin(arrival * Math.PI));
    const angle = Math.atan2(-look.x, -look.z);
    body.rotation.set(Math.asin(THREE.MathUtils.clamp(look.y, -1, 1)), angle, 0, "YXZ");
    if (sun && !reduced) {
      const turn = ease(t, 0, 0.54);
      const present = ease(t, 0.54, 1.17);
      body.rotateY(THREE.MathUtils.lerp(-0.11 + 1.16 * turn - 1.22 * present, 0.22, pull));
      body.rotateX(-0.39 * turn * (1 - present) * (1 - pull));
    } else if (!reduced && !isFlatPickup(body))
      body.rotateY(weapon ? (t - 0.72) * 0.57 : (t - 0.59) * 1.04);
    // Catch, rock back in the palm, settle. The timing matches the grip sound.
    const catchAge = t - approach;
    const catchBeat =
      reduced || !this.full || catchAge <= 0
        ? 0
        : Math.sin(catchAge * 23) * Math.exp(-9 * catchAge);
    body.rotateZ(catchBeat * 0.26 + (toHud ? 0.41 * Math.sin(Math.PI * pull) : 0));
    const scale =
      clearance *
      (toHud ? 1 - 0.95 * pull : 1) *
      THREE.MathUtils.lerp(
        this.startScale,
        (distance *
          half *
          (heart
            ? 0.4 * (1 + 0.12 * Math.pow(Math.max(0, Math.sin(t * 12)), 3) - 0.84 * pull)
            : sun
              ? THREE.MathUtils.lerp(take.chest ? 0.315 : 0.63, 0.29, pull)
              : ((box ? 0.25 : take.chest ? 0.315 : 0.45) - this.urgency * (box ? 0.115 : 0.18)) *
                (1 + 0.22 * pull + 0.35 * catchBeat))) /
          this.height,
        arrival,
      );
    const parent = body.parent;

    if (parent) {
      body.quaternion.premultiply(parent.getWorldQuaternion(this.parentRotation).invert());
      parent.worldToLocal(point);
      body.scale.setScalar(scale / parent.getWorldScale(this.offset).x);
    } else body.scale.setScalar(scale);
    body.position
      .copy(point)
      .sub(this.offset.copy(this.center).multiply(body.scale).applyQuaternion(body.quaternion));
    if (take.chest && !take.credited && !isSupply(p.kind) && t >= this.holdEnd + PACE.pickupFinish)
      return this.credit(take);
  }
  private credit(take: Take) {
    take.credited = true;
    this.impulse = 1;
    this.contact = take;
    return take;
  }
}
const defaultForward = new THREE.Vector3(0, 0, -1);
