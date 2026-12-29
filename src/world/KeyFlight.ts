import { KEY_ORDER, type KeyId } from "../ui/copy";
import { keyField, KeyRoute } from "./KeyRoute";
import { keyBiomeFlightEmissive, keyBiomeHoldEmissive } from "./KeyBiomeFinish";
import * as T from "three";
import type { StaticPickupActor } from "./StaticDungeonScene";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

const smooth = T.MathUtils.smoothstep;
const up = new T.Vector3(),
  side = new T.Vector3(),
  forward = new T.Vector3();
const ray = new T.Vector3(),
  normal = new T.Vector3(),
  eye = new T.Vector3(),
  destination = new T.Vector3();
const euler = new T.Euler();
const rotation = new T.Quaternion(),
  from = new T.Quaternion();

// The same key leaves the socket, turns in reach of the right hand, then
// tips teeth-first into the bearing of its lock. All positions are local
// to the stationary plinth. The camera and the player's input stay free.
export class KeyHand {
  readonly velocity = new T.Vector3();
  readonly eye = new T.Vector3();
  readonly aim = new T.Vector3();
  time = 0;
  connection = 1;
  reset() {
    this.time = 0;
    this.velocity.setScalar(0);
    this.connection = 1;
  }
}
const impulse = new T.Vector3();
const handEye = new T.Vector3(),
  handAim = new T.Vector3();
const turn = new T.Quaternion(),
  partial = new T.Quaternion();
export function holdKey(
  hand: KeyHand,
  dt: number,
  p: StaticPickupActor,
  t: number,
  player: T.Vector3Like,
  aim: T.Vector3Like,
  room: ShotgunRoom | undefined,
  fov: number,
  field: ReturnType<typeof keyField> | undefined,
  rank: number,
  urgency: number,
  reduced: boolean,
  elapsed: number,
) {
  // Integrate the hand at the same cadence as flight. A sharp input
  // turns along the shortest arc, even when the direction crosses -Z.
  if (!hand.time) {
    hand.eye.copy(player);
    hand.aim.copy(aim);
  }
  turn.setFromUnitVectors(hand.aim, forward.copy(aim));
  const steps = Math.max(1, Math.ceil(dt * 120 - 1e-8));
  // A release can split a frame. Only follow the player up to that
  // instant; the remainder already belongs to the airborne key.
  const share = elapsed > 0 ? dt / (dt + elapsed) : 1;
  let pull = 0;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    if (hand.eye.distanceToSquared(player) > 9) handEye.copy(player);
    else handEye.copy(hand.eye).lerp(player, u * share);
    handAim.copy(hand.aim).applyQuaternion(partial.identity().slerp(turn, u * share));
    pull = poseKey(
      hand,
      dt / steps,
      p,
      T.MathUtils.lerp(hand.time, t, u),
      handEye,
      handAim,
      room,
      fov,
      field,
      rank,
      urgency,
      reduced,
      i === steps,
    );
  }
  hand.eye.copy(handEye);
  hand.aim.copy(handAim);
  hand.time = t;
  return pull;
}

function poseKey(
  hand: KeyHand,
  dt: number,
  p: StaticPickupActor,
  t: number,
  player: T.Vector3Like,
  aim: T.Vector3Like,
  room: ShotgunRoom | undefined,
  fov: number,
  field: ReturnType<typeof keyField> | undefined,
  rank: number,
  urgency: number,
  reduced: boolean,
  present: boolean,
) {
  const key = p.keySignal!;
  const body = key.keyAssembly;
  const { light, glow, finish, burst } = key;
  const lift = smooth(t, 0.015, 0.19);
  const draw = smooth(t, 0.11, 0.41);
  const swing = smooth(t, 0.16, 0.55);
  const cast = smooth(t, 0.5, 0.67);
  const pull = draw * (1 - cast);
  const catchLight = Math.sin(Math.PI * smooth(t, 0.2, 0.58));
  const final = rank === 4;
  const strength = rank * 0.16 + (final ? 0.56 : 0);
  if (key.beam && t > 0.09) key.beam.visible = false;
  key.root.getWorldPosition(eye);
  eye.negate().add(player);
  forward.copy(aim).normalize();
  side.set(-forward.z, 0, forward.x).normalize();
  up.crossVectors(side, forward);
  const half = Math.tan((fov * Math.PI) / 360);
  const extension = 0.47 + urgency * 0.24;
  const rise = reduced
    ? -0.16
    : -0.2 + 0.18 * Math.sin(Math.PI * smooth(t, 0.18, 0.54)) + 0.34 * cast;
  ray
    .copy(forward)
    .addScaledVector(side, extension * half)
    .addScaledVector(up, rise * half);
  const length = ray.length();
  ray.normalize();
  const hit = room
    ? Math.min(
        shotSurface(room, player, ray, 1.3, normal),
        shotScenery(room, player, ray, 1.3, normal),
      )
    : 1.3;
  let depth = Math.max(0.12, Math.min(0.76, (hit * 0.64) / length));
  // Leave room for the bow beside walls, even looking steeply up or down.
  while (
    field &&
    depth > 0.01 &&
    !field.clearance.clear(
      player,
      player.x + ray.x * depth * length,
      player.z + ray.z * depth * length,
      0.2,
    )
  ) {
    depth *= 0.75;
  }
  destination.copy(eye).addScaledVector(ray, depth * length);
  destination.y = T.MathUtils.clamp(destination.y, 1.26, 1.88);
  const point = body.position;
  before.copy(point);

  point.set(0, 1.39 + 0.15 * lift, 0);
  const startDepth = ray.subVectors(point, eye).dot(forward);
  const behind =
    startDepth < 0.2 ||
    ray.lengthSq() > 9 ||
    (draw < 1 &&
      field &&
      !field.clearance.clear(
        key.root.position,
        key.root.position.x + destination.x,
        key.root.position.z + destination.z,
        0.2,
      ));
  point.lerp(destination, draw);
  // Exact critically damped response to a moving target. Retain velocity
  // across changes of aim, shoulder clearance and camera side.
  const rate = 39;
  const decay = Math.exp(-rate * dt);
  position.subVectors(before, point);
  impulse.copy(hand.velocity).addScaledVector(position, rate);
  point.addScaledVector(position, decay).addScaledVector(impulse, dt * decay);
  hand.velocity.addScaledVector(impulse, -rate * dt).multiplyScalar(decay);
  // A dash, a sharp turn or a second pickup can put the hand on the
  // other side of a corner. Cast from the last reachable pose.
  if (field) {
    position.addVectors(before, key.root.position);
    ahead.addVectors(point, key.root.position);
    if (
      before.distanceToSquared(point) > (dt * 50) ** 2 ||
      !field.clearance.clear(position, ahead.x, ahead.z, 0.2)
    ) {
      point.copy(before);
      hand.velocity.setScalar(0);
    }
    hand.connection = T.MathUtils.damp(
      hand.connection,
      field.clearance.clear(
        key.root.position,
        point.x + key.root.position.x,
        point.z + key.root.position.z,
        0.16,
      )
        ? 1
        : 0,
      30,
      dt,
    );
  }
  const yaw = Math.atan2(-forward.x, -forward.z);
  const pitch = Math.asin(T.MathUtils.clamp(forward.y, -1, 1));
  euler.set(pitch, yaw, 0, "YXZ");
  rotation.setFromEuler(euler);
  if (!reduced) {
    euler.set(0, key.restYaw, 0);
    from.setFromEuler(euler);
    rotation.slerp(from, 1 - draw);
  }
  from.copy(body.quaternion);
  body.quaternion.copy(rotation);
  if (!reduced) {
    body.rotateZ(-0.53 * swing + 0.13 * Math.sin(t * 11) * draw - cast * 0.48);
    // The last key turns face-on with the second beat instead of vanishing edge-on.
    body.rotateY((final ? -0.52 : -1.45) * Math.sin(Math.PI * swing) + 0.12 * swing);
    body.rotateX(-0.18 * draw);
  }
  body.quaternion.slerp(from, Math.exp(-dt * 42));
  const height = T.MathUtils.lerp(final && !reduced ? 0.46 : 0.32 + 0.014 * rank, 0.235, urgency);
  const aperture = (half * height * 2) / 0.84;
  const scale = depth * aperture;
  // A turn can bring the key back across the lens at arm's length
  // before the hand catches up. Bound its apparent height by the same
  // framing as the held pose, easing out to the full plinth silhouette.
  const separation = point.distanceTo(eye);
  const limit = T.MathUtils.lerp(aperture, 2.1, smooth(separation, 0.36, 0.76));
  const size = T.MathUtils.lerp(behind ? 0.01 : Math.min(1, startDepth * 1.22), scale, draw);
  body.scale.setScalar(
    Math.min(
      T.MathUtils.damp(body.scale.x, size * (1 - 0.34 * cast), 42, dt),
      Math.max(0.001, (separation - 0.08) * limit),
    ),
  );
  if (!present) return 0;
  key.gaze?.(-0.16 * (1 - draw));
  glow.material.opacity = key.baseGlowOpacity;
  glow.scale.y = 0.01 * (1 - 0.99 * smooth(t, 0.09, 0.35));
  glow.visible = t < 0.33;
  finish.emissiveIntensity = keyBiomeHoldEmissive(key.biome, draw, catchLight, cast, rank, reduced);
  light.position
    .set(0, 1.16, 0)
    .lerp(point, draw)
    .addScaledVector(side, (-0.44 + swing * 0.77) * depth * (1 - cast))
    .addScaledVector(forward, -0.42 * depth * (1 - cast));
  light.intensity =
    key.baseLightIntensity + (reduced ? 0 : strength + catchLight * (final ? 3.8 : 0.47));
  burst.play(t + 0.33 * smooth(t, 0.26, 0.67), rank, point, reduced, hand.connection, eye);
  return reduced ? 0 : pull;
}

const position = new T.Vector3(),
  before = new T.Vector3(),
  ahead = new T.Vector3();
export class KeyFlights {
  readonly arrived = new Set<KeyId>();
  private readonly front = new T.Vector3();
  private yaw = 0;
  field?: ReturnType<typeof keyField>;
  private readonly flights = KEY_ORDER.map(() => ({
    upcoming: Array.from({ length: 5 }, () => new T.Vector3()),
    probes: 0,
    route: new KeyRoute(),
    pickup: undefined as StaticPickupActor | undefined,
    distance: 0,
    speed: 0,
    carry: 0,
    scale: 0,
    order: 0,
    start: new T.Quaternion(),
    point: new T.Vector3(),
  }));

  private readonly viewer = new T.Vector3();
  private readonly previous = new T.Vector3();
  private serial = 0;
  private following?: (typeof this.flights)[number];

  follow() {
    // Keep the oldest airborne key through seating, even on rapid pickups.
    if (this.following?.pickup && this.following.distance > 0.65) return this.following;
    let current;
    for (const f of this.flights) {
      if (f.pickup && f.distance > 0.65 && (!current || f.order < current.order)) current = f;
    }
    this.following = current;
    return current;
  }

  clear() {
    this.field = undefined;
    this.reset();
  }

  reset() {
    for (const f of this.flights) f.pickup = undefined;
    this.following = undefined;
    this.arrived.clear();
  }

  static plan(
    room: Pick<ShotgunRoom, "dungeon" | "tile" | "props">,
    gate: T.Vector3Like,
    yaw: number,
  ) {
    const front = new T.Vector3(gate.x + Math.sin(yaw) * 1.6, 1.28, gate.z + Math.cos(yaw) * 1.6);
    const field = keyField(
      room.dungeon,
      room.tile,
      room.props!.colliders,
      room.props!.doors,
      front,
    );
    return { front, yaw, field };
  }

  prepare(plan: ReturnType<typeof KeyFlights.plan>) {
    this.yaw = plan.yaw;
    this.front.copy(plan.front);
    this.field = plan.field;
  }

  launch(
    p: StaticPickupActor,
    settle: boolean,
    hand: Readonly<KeyHand>,
    elapsed: number,
    reduced: boolean,
  ) {
    const i = KEY_ORDER.indexOf(p.keyId!);
    const f = this.flights[i]!;
    const body = p.keySignal!.keyAssembly;
    const x = i % 2 ? 0.54 : -0.54;
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    destination.copy(this.front);
    destination.x += c * x - s * 0.72;
    destination.z -= s * x + c * 0.72;
    destination.y = i < 2 ? 2.02 : 1.1;
    f.point.copy(body.position).add(p.object.position);
    // Carry the hand's velocity through release. An advancing player
    // can otherwise overtake the bow before it clears the first bend.
    const { aim, velocity } = hand;
    const carry = Math.min(8, velocity.length());
    if (
      settle ||
      !this.field ||
      !f.route.plan(this.field, f.point, this.front, destination, aim, velocity)
    ) {
      this.seat(p);
      return;
    }
    f.pickup = p;
    f.order = ++this.serial;
    f.probes = 0;
    f.distance = 0;
    f.speed = f.carry = carry;
    f.route.viewer = this.viewer;
    f.scale = body.scale.x;
    f.start.copy(body.quaternion);
    if (elapsed > 1e-8) this.integrate(elapsed, reduced, false, f);
  }

  private seat(p: StaticPickupActor) {
    this.arrived.add(p.keyId!);
    const k = p.keySignal!;
    k.keyAssembly.visible = k.burst.root.visible = k.glow.visible = false;
    k.light.intensity = k.glow.material.opacity = 0;
    k.finish.emissiveIntensity = 0.42;
  }

  doorDistance(door: T.Vector3Like, distance: number) {
    for (const f of this.flights)
      if (f.pickup) {
        // Give the leaves time to swing away even at full cruising speed.
        distance = Math.min(distance, Math.hypot(f.point.x - door.x, f.point.z - door.z));
        for (let i = 0; i < f.probes; i++) {
          const target = f.upcoming[i]!;
          distance = Math.min(distance, Math.hypot(target.x - door.x, target.z - door.z));
        }
      }
    return distance;
  }

  // Bound the swept chord even at low frame rates. The integrator uses
  // the same 120 Hz steps at 30, 60 and 120 Hz, including banking.
  step(dt: number, reduced: boolean, settle: boolean, player: T.Vector3Like) {
    this.previous.copy(this.viewer);
    this.viewer.copy(player);
    if (this.flights.some((f) => f.pickup)) this.integrate(dt, reduced, settle, undefined, player);
  }
  private integrate(
    dt: number,
    reduced: boolean,
    settle: boolean,
    only?: (typeof this.flights)[number],
    player?: T.Vector3Like,
  ) {
    const steps = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < steps; i++) {
      if (player) this.viewer.copy(this.previous).lerp(player, (i + 1) / steps);
      this.advance(dt / steps, reduced, settle, i === steps - 1, only);
    }
  }

  private advance(
    dt: number,
    reduced: boolean,
    settle: boolean,
    present: boolean,
    only?: (typeof this.flights)[number],
  ) {
    if (!settle && dt <= 0) return;
    for (const f of this.flights) {
      const p = f.pickup;
      if (!p || (only && only !== f)) continue;
      const k = p.keySignal!,
        body = k.keyAssembly;
      const r = f.route,
        d = f.distance,
        remaining = r.length - d;
      const dir = forward.subVectors(r.at(d + 0.64, ahead), f.point).normalize();
      before.subVectors(f.point, r.at(d - 0.64, before)).normalize();
      const turn = before.z * dir.x - before.x * dir.z;
      const speed = Math.min(18, 8 + r.length * 0.09) * (1 - 0.42 * Math.abs(turn));
      const launch = Math.max(f.carry, 2.2 + 2.4 * Math.sqrt(d));
      const brake = 1.12 + 4.9 * Math.sqrt(remaining);
      const target = Math.min(speed, launch + smooth(d, 3, 9) * speed, brake);
      f.speed = T.MathUtils.damp(f.speed, target, 32, dt);
      let travel = Math.min(r.length, d + dt * f.speed);
      r.at(travel, position);
      // Never skip a corner between frames. If a latched door is still
      // opening, approach its threshold and wait on the normal door policy.
      if (!settle) {
        const clear = this.field!.clearance;
        while (!clear.clear(f.point, position.x, position.z, 0.18)) {
          if (travel - d < 0.001) {
            f.speed = 0;
            // Keep tracking the viewer and wake while the door opens.
            travel = d;
            r.at(d, position);
            break;
          }
          travel = (d + travel) * 0.5;
          r.at(travel, position);
        }
      }
      if (settle || travel === r.length) {
        this.seat(p);
        f.pickup = undefined;
        continue;
      }
      f.point.copy(position);
      f.distance = travel;
      body.position.subVectors(position, p.object.position);
      const air = smooth(travel, 0, 1.45);
      const seat = 1 - smooth(r.length - travel, 0, 1.32);
      const roll = reduced ? 0 : 0.13 * Math.sin(travel * 2.3) + turn * 0.85;
      // The teeth point down local Y. Bank about this shaft, keeping
      // the bow in profile on straights and pointing into the lock at rest.
      euler.set(Math.PI * 0.5 - (reduced ? 0 : 0.31), Math.atan2(-dir.x, -dir.z), 0, "YXZ");
      rotation.setFromEuler(euler);
      euler.set(0, roll, 0);
      rotation.multiply(from.setFromEuler(euler));
      euler.set(Math.PI * 0.5, this.yaw, 0, "YXZ");
      rotation.slerp(from.setFromEuler(euler), seat);
      rotation.slerp(f.start, 1 - air);
      body.quaternion.slerp(rotation, 1 - Math.exp(-dt * 42) * (1 - seat));
      body.scale.setScalar(T.MathUtils.lerp(f.scale, 0.4, air));
      k.light.position.copy(body.position);
      k.light.intensity = k.baseLightIntensity * (1 + 0.45 * air) * (1 - seat);
      k.finish.emissiveIntensity = keyBiomeFlightEmissive(k.biome, air, seat);
      if (!present) continue;
      // Cache the approach once per flight, shared by every door test.
      f.probes = 0;
      for (let look = 1.6; look <= f.speed * 0.36 + 1.6; look += 1.6) {
        r.at(travel + look, f.upcoming[f.probes++]!);
        if (travel + look >= r.length) break;
      }

      k.burst.trail(r, travel, p.object.position, reduced ? 0 : air * (1 - seat) * 0.85);
    }
  }
}
