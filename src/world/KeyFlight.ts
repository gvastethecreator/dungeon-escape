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
const goal = new T.Vector3(),
  euler = new T.Euler();
const rotation = new T.Quaternion(),
  from = new T.Quaternion();

// The same key leaves the socket, turns in reach of the right hand, then
// tips teeth-first into the bearing of its lock. All positions are local
// to the stationary plinth. The camera and the player's input stay free.
export function flyKey(
  p: StaticPickupActor,
  t: number,
  player: T.Vector3Like,
  aim: T.Vector3Like,
  room: ShotgunRoom | undefined,
  fov: number,
  gate: T.Vector3Like,
  rank: number,
  urgent: boolean,
  reduced: boolean,
) {
  const key = p.keySignal!;
  const body = key.keyAssembly;
  const { light, glow, finish, burst } = key;
  if (t >= 1) {
    body.visible = burst.root.visible = false;
    light.intensity = glow.material.opacity = 0;
    finish.emissiveIntensity = 0.42;
    return 0;
  }
  const lift = smooth(t, 0.015, 0.19);
  const draw = smooth(t, 0.11, 0.41);
  const swing = smooth(t, 0.16, 0.55);
  const cast = smooth(t, 0.625, 0.98);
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
  const extension = urgent ? 0.71 : 0.47;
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
  const depth = Math.max(0.17, Math.min(0.76, (hit * 0.64) / length));
  destination.copy(eye).addScaledVector(ray, depth * length);

  if (!reduced) {
    goal.set(gate.x - player.x, 0, gate.z - player.z).normalize();
    // Route a throw behind the player past the shoulder, clear of the near plane.
    const back = Math.max(0, -goal.dot(forward));
    destination
      .addScaledVector(goal, cast * cast * 3.1)
      .addScaledVector(side, (goal.dot(side) < -0.18 ? -1 : 1) * cast * back * 1.5)
      .addScaledVector(up, cast * 0.24);
  }
  const point = body.position;
  const arrival = reduced ? 1 : draw;
  point.set(0, 1.39 + 0.15 * lift, 0);
  const startDepth = ray.subVectors(point, eye).dot(forward);
  const behind = startDepth < 0.2 || ray.lengthSq() > 9;
  if (behind) point.copy(destination).addScaledVector(up, -depth * half * 0.54);
  point.lerp(destination, arrival);
  const yaw = Math.atan2(-forward.x, -forward.z);
  const pitch = Math.asin(T.MathUtils.clamp(forward.y, -1, 1));
  euler.set(pitch, yaw, 0, "YXZ");
  rotation.setFromEuler(euler);
  if (!reduced) {
    euler.set(0, Math.atan2(eye.x, eye.z) + 0.16, 0);
    from.setFromEuler(euler);
    rotation.slerp(from, 1 - draw);
  }
  body.quaternion.copy(rotation);
  if (!reduced) {
    body.rotateZ(-0.53 * swing + 0.13 * Math.sin(t * 11) * draw - cast * 1.06);
    body.rotateY(-1.45 * Math.sin(Math.PI * swing) + 0.12 * swing);
    body.rotateX(-0.18 * draw);
    if (cast > 0) {
      euler.set(Math.PI * 0.5, Math.atan2(-goal.x, -goal.z), 0, "YXZ");
      body.quaternion.slerp(rotation.setFromEuler(euler), cast);
    }
  }
  const height = urgent ? 0.235 : 0.32 + 0.014 * rank;
  const scale = (depth * half * height * 2) / 0.84;
  body.scale.setScalar(
    T.MathUtils.lerp(behind ? 0.01 : Math.min(1, startDepth * 1.22), scale, arrival) *
      (reduced ? 1 - 0.9 * cast : 1 - 0.77 * cast),
  );
  if (key.lens) key.lens.position.x = -1.4 * (1 - draw);
  const dim = 1 - smooth(t, 0.66, 0.98);
  glow.material.opacity = key.baseGlowOpacity * dim;
  glow.scale.y = 0.01 * (1 - 0.99 * smooth(t, 0.09, 0.35));
  glow.visible = t < 0.33;
  finish.emissiveIntensity =
    1.85 + draw * 0.95 + (reduced ? 0 : (0.9 + strength) * catchLight + cast * 1.7);
  light.position
    .set(0, 1.16, 0)
    .lerp(point, draw)
    .addScaledVector(side, (-0.44 + swing * 0.77) * depth)
    .addScaledVector(forward, -0.42 * depth);
  light.intensity = (key.baseLightIntensity + (reduced ? 0 : strength + catchLight * 0.47)) * dim;
  burst.play(t, rank, point, reduced);
  return reduced ? 0 : pull;
}
