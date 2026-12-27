import * as THREE from "three";
import type { StaticChestActor, StaticFireEffect, StaticPickupActor } from "./StaticDungeonScene";
import { shotSurface, shotScenery, type ShotgunRoom } from "./ShotgunSurface";
import { pickupBody, POSES, TURN } from "./PickupMotionPresentation";
import { isFlatPickup } from "./ItemShape";
import { ensurePickupMaterialOwnership, setPickupDormant } from "./ItemFactory";
import { extinguishTakenWallTorch } from "./WallTorchTake";

type Take = {
  id: string;
  pickup?: StaticPickupActor;
  fire?: StaticFireEffect;
  chest?: StaticChestActor;
  brief: boolean;
  shown?: boolean;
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
    height: Math.max(0.05, size.y, size.x * 0.64, size.z * 0.64),
  };
}

export class ItemMotion {
  private readonly pending: Take[] = [];
  private readonly seen = new Set<string>();
  private age = 0;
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
  clear() {
    this.pending.length = 0;
    this.seen.clear();
    this.body = this.contact = this.hold = undefined;
    this.hands = this.impulse = 0;
  }
  snapshot() {
    return { seen: [...this.seen], reserved: this.pending.map((p) => p.id) };
  }
  restoreSeen(ids: readonly string[]) {
    for (const id of ids) this.seen.add(id);
  }
  reserve(pickup: StaticPickupActor, chest?: StaticChestActor) {
    if (pickup.reserved || pickup.collected) return;
    pickup.reserved = true;
    this.pending.push({ id: pickup.id!, pickup, chest, brief: false });
  }
  takeTorch(fire: StaticFireEffect, index: number) {
    extinguishTakenWallTorch(fire);
    this.pending.push({ id: "torch:" + index, fire, brief: false });
  }
  get waiting() {
    return this.pending.length > 0;
  }
  private begin(take: Take, look: Point) {
    const { pickup: p, fire } = take;
    const body = (this.body = p ? pickupBody(p) : new THREE.Object3D());
    if (fire) {
      body.position.set(0, fire.itemLift ?? 0, fire.flame.position.z);
      fire.root.localToWorld(body.position);
      body.scale.copy(fire.root.scale);
    }
    const lantern = fire && fire.flame.position.z < 0.5;
    const size = p
      ? shape(body)
      : { height: lantern ? 0.86 : 1.2, center: new THREE.Vector3(0, lantern ? 0 : 0.32, 0) };
    this.center.copy(size.center);
    this.origin.copy(this.center);
    body.localToWorld(this.origin);
    this.startScale = body.getWorldScale(this.offset).x;
    this.height = size.height;
    if (p?.shotgunSignal) {
      // Only the handoff group travels. Extinguish the stationary shrine at take-off.
      p.shotgunSignal.light.intensity = 0;
      p.shotgunSignal.glow.visible = false;
      const spill = p.object.getObjectByName("Shotgun amber spill");
      if (spill) spill.visible = false;
      // The display gun uses baked vertex colours, so a point light alone cannot lift the metal.
      ensurePickupMaterialOwnership(p.object);
      body.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial)
          child.material.color.setRGB(4.4, 3.7, 3.2);
      });
    }
    const eye = take.chest?.eye;
    if (eye?.bitten) {
      body.add(eye.drop);
      eye.drop.visible = true;
      eye.drop.position
        .copy(this.center)
        .addScaledVector(
          this.offset.set(0.11, p?.shotgunSignal ? -0.125 : -0.33, p?.shotgunSignal ? 0.07 : 0.34),
          this.height,
        );
      eye.drop.scale.setScalar(this.height * 1.45);
    }
    this.age = 0;
    this.look.copy(look);
    this.announced = false;
    const kind = p?.kind ?? "hand-torch";
    this.full = !!take.chest || kind === "key" || kind === "shotgun" || !this.seen.has(kind);
    this.holdEnd = this.full ? 1.22 : 0;
    this.seen.add(kind);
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
    if (!settle && take.pickup && !take.pickup.available) return;
    const forward = aim ?? defaultForward;
    if (!this.body) {
      this.begin(take, forward);
      // The reveal consumed this frame's delta. Keep the last pose above the lid.
      if (take.chest && !settle) return;
    }
    const body = this.body!;
    const t = (this.age += delta);
    const approach = this.full ? 0.22 : 0;
    if (take.brief) this.holdEnd = Math.min(this.holdEnd, Math.max(0.42, t - delta));
    if (this.full && !this.announced && t >= approach && !settle) {
      this.hold = take;
      take.shown = true;
      this.announced = true;
    }
    const finish = ease(t, this.holdEnd, this.holdEnd + 0.3);
    const p = take.pickup;
    const drop = take.chest?.eye?.drop;
    if (settle || finish >= 1) {
      this.pending.shift();
      this.body = undefined;
      this.contact = take;
      this.impulse = 1;
      if (drop) drop.visible = false;
      if (p) {
        p.reserved = false;
        if (p.keySignal) p.keySignal.keyAssembly.visible = false;
        else setPickupDormant(p.object, true);
      }
      if (take.fire) take.fire.runtimeFixture?.poseTorch?.(0, 0, hidden);
      return take;
    }
    const reach = this.full ? ease(t, 0, approach) : ease(t, 0, 0.26);
    this.hands = reach * (1 - finish);
    this.look.lerp(forward, reduced ? 1 : 1 - Math.exp(-delta * 18)).normalize();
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
    const pull = reduced ? 0 : finish * finish;
    const distance = Math.max(0.115, depth * (1 - 0.57 * pull));
    const target = this.target
      .copy(player)
      .addScaledVector(look, distance)
      .addScaledVector(this.up, -distance * half * (0.046 + 0.804 * pull))
      .addScaledVector(this.side, distance * 0.115 * pull);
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
    if (!reduced) point.addScaledVector(this.up, 0.085 * Math.sin(arrival * Math.PI));
    const angle = Math.atan2(-look.x, -look.z);
    body.rotation.set(Math.asin(THREE.MathUtils.clamp(look.y, -1, 1)), angle, 0, "YXZ");
    if (!reduced && (!p || !isFlatPickup(body)))
      body.rotateY((Math.floor(t * POSES) - 6) * TURN * (p?.shotgunSignal ? 0.32 : 0.66));
    const scale =
      THREE.MathUtils.lerp(this.startScale, (depth * half * 0.4) / this.height, arrival) *
      (1 - 0.97 * pull);
    const parent = body.parent;

    if (parent) {
      body.quaternion.premultiply(parent.getWorldQuaternion(this.parentRotation).invert());
      parent.worldToLocal(point);
      body.scale.setScalar(scale / parent.getWorldScale(this.offset).x);
    } else body.scale.setScalar(scale);
    body.position
      .copy(point)
      .sub(this.offset.copy(this.center).multiply(body.scale).applyQuaternion(body.quaternion));
    if (take.fire) {
      // Instance matrices are relative to the resident floor.
      take.fire.root.parent?.worldToLocal(body.position);
      body.updateMatrix();
      take.fire.runtimeFixture?.poseTorch?.(0, 0, body.matrix);
    }
  }
}
const defaultForward = new THREE.Vector3(0, 0, -1);
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
