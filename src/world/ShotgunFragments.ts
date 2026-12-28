import { markDrawnRange } from "./DrawRange";
import { ThrownPose } from "./BodyTurn";
import { viewHeight, viewWidth } from "./AncientTurns";
import * as THREE from "three";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { ShotgunRoom } from "./ShotgunSurface";
import { Flight } from "./ImpactReceivers";
import { shotSurface } from "./ShotgunSurface";

// The top and bottom contours are shared until the tear. The shoulders flank the trunk.
const cuts = [
  [0, 1, 0.702, 1],
  [0, 0.29, 0.315, 0.702],
  [0.29, 0.71, 0.315, 0.702],
  [0.71, 1, 0.315, 0.702],
  [0, 0.5, 0, 0.315],
  [0.5, 1, 0, 0.315],
] as const;
// Ten rim samples and one apex on either side. Until the break the two
// faces coincide and show the whole frame. After it, they share a torn rim.
const rimX = [-1, -1 / 3, 1 / 3, 1, 1, 1, 1 / 3, -1 / 3, -1, -1];
const rimY = [-1, -1, -1, -1, 0, 1, 1, 1, 1, 0];
// With a collapsed inner ring each half forms a fan. Opening the
// ring on an intact distant body punches through to the background.
const vertices = 30;
const indices: number[] = [];
for (let i = 0; i < 10; i++) {
  const next = (i + 1) % 10;
  indices.push(i, next, 10 + i, 10 + i, next, 10 + next, i, 20 + i, next, 20 + i, 20 + next, next);
}
const depthAxis = new THREE.Vector3();
const limit = 120;
const tangent = new THREE.Vector3(),
  projected = new THREE.Vector3(),
  face = new THREE.Vector3(),
  up = new THREE.Vector3();
const rotation = new THREE.Quaternion(),
  euler = new THREE.Euler();
const smooth = THREE.MathUtils.smoothstep;
function fragment() {
  return {
    uv: new THREE.Vector4(),
    pose: new ThrownPose(),
    center: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    wall: new THREE.Vector3(),
    width: 0,
    height: 0,
    age: 0,
    life: 0,
    spin: 0,
    tear: new Float64Array(10),
    turn: 0,
    split: 0,
    floor: 0,
    ceiling: 0,
    roll: 0,
    tilt: 0,
    bounced: false,
    settled: false,
    restingTime: 0,
    part: 0,
    released: false,
    reduced: false,
    seam: new THREE.Color(),
    room: null as ShotgunRoom | null,
    kind: 0,
    trail: 0,
    close: false,
    distant: false,
  };
}
type Piece = ReturnType<typeof fragment>;
type Splatter = (
  p: THREE.Vector3,
  v: THREE.Vector3,
  room: ShotgunRoom,
  kind: number,
  count: number,
) => void;
const sweep = new Flight();
function cast(p: Piece, room: ShotgunRoom) {
  tangent.copy(p.velocity).setY(0).normalize();
  const wall = shotSurface(room, p.center, tangent, 12, p.normal);
  sweep.first(room, p.center, tangent, 0, Math.min(wall, 12), 0);
  const d = sweep.support ? sweep.time : wall;
  if (sweep.support) p.normal.copy(sweep.normal);
  if (Number.isFinite(d)) p.wall.copy(p.center).addScaledVector(tangent, Math.max(0, d - 0.085));
  else p.normal.setScalar(0);
  return d;
}
// Lift detail in dark atlas texels and catch a grazing reflection on the
// turning cut. Neither term affects the room, the muzzle or the camera.
function tornMaterial(map: THREE.Texture) {
  const params = { map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.34 };
  if (getShaderProgramModeRegistry().mode === "tsl")
    return requireTslBuilder<typeof import("./ShotgunFragments.tsl").tornMaterialTsl>(
      "shotgun-torn",
    )(params);
  const material = new THREE.MeshBasicMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec2 aCatch; varying vec2 vCatch;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvCatch = aCatch;",
      );
    shader.fragmentShader =
      "varying vec2 vCatch;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
      diffuseColor.rgb += sqrt(diffuseColor.rgb) * vCatch.x + vCatch.y;`,
      );
  };
  return material;
}

export class ShotgunFragments {
  private readonly pieces = Array.from({ length: limit }, fragment);
  private cursor = 0;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(limit * vertices * 3), 3);
  private readonly uvs = new THREE.BufferAttribute(new Float32Array(limit * vertices * 2), 2);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(limit * vertices * 3), 3);
  private readonly catchLight = new THREE.BufferAttribute(
    new Float32Array(limit * vertices * 2),
    2,
  );
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, ReturnType<typeof tornMaterial>>;
  private count = 0;

  constructor(
    atlas: THREE.Texture,
    private readonly splatter: Splatter,
  ) {
    const geometry = new THREE.BufferGeometry();
    const faces = new Uint16Array(limit * indices.length);
    for (let i = 0; i < faces.length; i++)
      faces[i] = Math.floor(i / indices.length) * vertices + indices[i % indices.length]!;
    geometry.setIndex(new THREE.BufferAttribute(faces, 1));
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("uv", this.uvs);
    geometry.setAttribute("color", this.colors);
    geometry.setAttribute("aCatch", this.catchLight);
    this.mesh = new THREE.Mesh(geometry, tornMaterial(atlas));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = "Shotgun torn sprites";
  }
  warmup(on: boolean) {
    this.mesh.visible = on;
    this.mesh.geometry.setDrawRange(0, on ? 3 : 0);
  }
  launch(
    actor: EnemyPresentationActor,
    center: THREE.Vector3Like,
    dir: THREE.Vector3Like,
    room: ShotgunRoom,
    distance: number,
    order: number,
    side: number,
    reduced: boolean,
    kind: number,
    inside: number,
  ) {
    const frame = actor.batch.geometry.getAttribute("aEnemyAtlasFrame"),
      index = actor.instanceIndex;
    const yaw = Math.atan2(dir.x, dir.z);
    const distant = distance >= 6;
    const heavy = actor.baseScale.y >= 2 || actor.pursuer != null;
    const speed = reduced ? 1.4 : distant ? 5.1 : heavy ? 15.4 : 19.5;
    const floor = room.floor ?? 0;
    const start = this.pieces[this.cursor % limit]!;
    const lift = reduced ? 0 : distant ? 1.65 : (heavy ? 6.4 : 8.1) - 0.83 * (order % 3);
    const thrust = Math.hypot(dir.x, dir.z) || 1;
    start.center.copy(center);
    start.velocity.set((speed * dir.x) / thrust, lift, (speed * dir.z) / thrust);
    const contact = cast(start, room);
    const landing =
      (lift + Math.sqrt(lift * lift + 44 * Math.max(0.03, center.y - floor - 0.15))) / 22;
    const split = reduced
      ? 1
      : Math.min(
          landing,
          Math.max(0, contact - 0.12) / speed,
          distance < 4.25 ? 0.098 : distant ? Infinity : 0.182,
        );
    for (let i = 0; i < cuts.length; i++) {
      const p = this.pieces[this.cursor++ % limit]!;
      // An intact body uses only the first slot. Retire the rest of the
      // previous body when this ring buffer wraps.
      if (i > 0 && (distant || reduced)) {
        p.age = p.life;
        p.room = null;
        continue;
      }
      // Cut the pose that was on screen at impact. A prone corpse frame
      // can have transparent head and torso regions in the same cuts.
      p.uv.set(frame.getX(index), frame.getY(index), frame.getZ(index), frame.getW(index));
      p.pose.capture(actor, reduced ? 0 : side * (distant ? 9 : heavy ? 16 : 21));
      p.part = i;
      p.width = actor.baseScale.x * viewWidth(actor.turnFrame);
      p.height = actor.baseScale.y * viewHeight(actor.turnFrame);
      p.center.copy(center);
      p.center.y += (actor.frameLift ?? 0) * actor.baseScale.y;
      p.velocity.copy(start.velocity);
      p.wall.copy(start.wall);
      p.normal.copy(start.normal);
      p.age = -0.009 * (order % 3);
      p.distant = distant;
      p.close = distance < 4.25;
      p.life = reduced ? 0.36 : distant ? split + 0.44 : split + 1.38 + 0.063 * i;
      p.split = split;
      p.floor = floor + 0.018 + 0.005 * i;
      p.ceiling = floor + room.height - 0.075;
      p.restingTime = 0;
      p.bounced = p.settled = p.released = false;
      p.reduced = reduced;
      p.turn = yaw + Math.PI;
      const seed = yaw * 9 + i * 5.2 + this.cursor * 0.17;
      for (let j = 0; j < p.tear.length; j++) p.tear[j] = Math.sin(seed + j * 13.97);
      p.spin = reduced ? 0 : side * (distant ? 1.5 : 3.4 + (order % 3) * 0.55);
      p.roll = p.tilt = 0;
      p.room = room;
      p.kind = kind;
      p.seam.setHex(inside);
      p.trail = 0;
    }
  }
  private orient(p: Piece) {
    rotation.setFromEuler(euler.set(p.tilt, p.turn, p.roll, "YXZ"));
    face.set(1, 0, 0).applyQuaternion(rotation);
    up.set(0, 1, 0).applyQuaternion(rotation);
  }
  private release(p: Piece) {
    const [a, b, c, d] = cuts[p.part]!;
    const x = (a + b - 1) * 0.5,
      y = (c + d - 1) * 0.5;
    const room = p.room!;
    this.orient(p);
    if (p.part === 2) this.splatter(p.center, p.velocity, room, p.kind, p.close ? 41 : 24);
    p.center.addScaledVector(face, x * p.width).addScaledVector(up, y * p.height);
    p.center.y = Math.max(p.floor, Math.min(p.ceiling, p.center.y));
    const wall = p.normal.lengthSq() && projected.subVectors(p.center, p.wall).dot(p.normal) < 0.5;
    if (wall) {
      p.center.addScaledVector(p.normal, Math.max(0, 0.035 - projected.dot(p.normal)));
      p.velocity.reflect(p.normal).multiplyScalar(0.22);
    } else p.velocity.multiplyScalar(0.34 + 0.026 * p.part);
    // The central cut rolls off the line of fire with the lateral impulse.
    // Keep a small spread even on a square hit where the muzzle hides the fall.
    const scatter = p.part === 2 ? -Math.sign(p.spin) * 0.16 : x;
    p.velocity.addScaledVector(face, scatter * (p.close ? 21 : 13));
    p.velocity.y =
      (p.velocity.y < 0 ? p.velocity.y * 0.41 : p.velocity.y) + y * (p.close ? 12 : 7.6) - 0.85;
    // The trunk keeps the shoulder's momentum. Let only the limbs counterspin.
    if (p.part !== 2) p.spin = (p.part % 2 ? 1 : -1) * (4.4 + p.part * 0.76);
    p.released = true;
    cast(p, room);
  }
  private step(p: Piece, dt: number) {
    p.age += dt;
    if (p.age >= p.life) {
      p.room = null;
      return;
    }
    if (!dt || p.age <= 0) return;
    if (p.settled) p.restingTime += dt;
    let step = Math.min(p.age, dt);
    const { velocity: v, center: o } = p;
    if (!p.released) {
      if (!p.settled) p.pose.advance(Math.min(p.age, p.split), p.uv, p);
      const travel = Math.min(step, Math.max(0, p.split - p.age + step));
      o.addScaledVector(v, travel);
      o.y -= 11 * travel * travel;
      v.y -= 22 * travel;
      p.roll += p.spin * travel;
      p.tilt = p.reduced ? 0 : Math.min(0.91, 2.2 * p.age);
      if (o.y > p.ceiling) {
        o.y = p.ceiling;
        v.y = -0.25 * Math.abs(v.y);
      }
      if (p.age < p.split) return;
      // At range keep the silhouette intact as it buckles and falls.
      if (p.distant) {
        if (!p.settled && p.part === 0) this.splatter(o, v, p.room!, p.kind, 4);
        p.settled = true;
        p.tilt = Math.min(Math.PI / 2, 2.2 * p.split + 5 * (p.age - p.split));
        o.y = Math.max(p.floor, o.y - 3 * (step - travel));
        return;
      }
      this.release(p);
      step -= travel;
    }
    if (!p.settled) v.y -= 29 * step;
    o.addScaledVector(v, step);
    p.roll += p.spin * step;
    if (p.part === 2 && !p.settled) p.turn += step * p.spin * 0.85;
    p.tilt += step * p.spin * 0.72;
    if (o.y > p.ceiling) {
      o.y = p.ceiling;
      v.y = -Math.abs(v.y) * 0.3;
    }
    if (p.normal.lengthSq() && projected.subVectors(o, p.wall).dot(p.normal) < 0) {
      o.addScaledVector(p.normal, -projected.dot(p.normal));
      this.splatter(o, v, p.room!, p.kind, 4);
      v.reflect(p.normal).multiplyScalar(0.23);
      p.normal.setScalar(0);
      p.spin *= -0.62;
    }
    if (o.y <= p.floor) {
      o.y = p.floor;
      if (!p.settled) {
        this.splatter(o, v, p.room!, p.kind, 3);
        if (p.bounced || v.y > -2) {
          v.y = 0;
          p.settled = true;
          p.spin *= 0.18;
        } else {
          v.y *= -0.21;
          p.bounced = true;
          v.multiplyScalar(0.76);
        }
      }
    }
    if (p.trail < p.age - p.split && p.age - p.split < 0.47 && p.part % 2 === 0) {
      this.splatter(o, v, p.room!, p.kind, 1);
      p.trail += 0.082;
    }
    v.multiplyScalar(Math.exp(-(p.settled ? 8 : 1.85) * step));
  }
  private draw(p: Piece, glow: number, torch: number) {
    const split = p.released;
    if (!split && p.part !== 0) return;
    const [left, right, base, top] = cuts[p.part]!;
    const scale =
      (1 - smooth(p.age / p.life, 0.66, 1)) *
      (split ? 1 - 0.2 * smooth(p.age - p.split, 0, 0.088) : 1);
    const kick = p.reduced ? 0 : smooth(p.age, -0.026, 0) * (1 - smooth(p.age, 0, 0.1));
    if (split && p.settled) p.tilt = -Math.PI / 2;
    this.orient(p);
    const lambert = 0.75 + 0.25 * Math.abs(Math.cos(p.tilt));
    // Keep the atlas detail in the warm light after the flash, even while motion is held.
    const light =
      (1.1 + torch * 0.82 + glow * 2.2 + (p.reduced ? 0 : 2.65 * (1 - smooth(p.age, 0.16, 0.65)))) *
      lambert;
    const warmth = Math.min(1, 0.48 + torch * 0.52 + glow);
    const edge = split ? 0.86 * smooth(p.age - p.split, 0, 0.046) : 0;
    const bend = kick * 0.19 * p.height;
    const halfWidth = (split ? right - left : 1) * 0.5;
    const halfHeight = (split ? top - base : 1) * 0.5;
    const thickness = Math.min(halfWidth * p.width, halfHeight * p.height) * edge * scale * 0.68;
    depthAxis.crossVectors(face, up);
    const reflection = p.reduced
      ? 0
      : (0.18 + 0.82 * smooth(p.age, 0.11, 0.56)) * (1 - smooth(p.restingTime, 0.24, 0.73));
    const hole = p.distant && !p.reduced ? 0.22 * smooth(p.age, 0, 0.07) : 0;
    const sheen = 1.54 * (1 - smooth(p.age, 0.25, 0.73));
    for (let j = 0; j < vertices; j++) {
      const apex = j >= 10;
      // Preserve the full rectangle before separation. Pull the corners
      // inward more than the middles and stagger the torn edges in depth.
      const a = rimX[j % 10]!,
        b = rimY[j % 10]!;
      const roughness = p.tear[j % 10]!;
      const pinch = apex
        ? hole * (1 + 0.32 * roughness)
        : 1 - edge * Math.max(0, 0.105 + 0.29 * Math.abs(a * b) + 0.19 * roughness);
      const du = a * pinch * halfWidth,
        dv = b * pinch * halfHeight;
      const u = (split ? (left + right) * 0.5 : 0.5) + du;
      const v = (split ? (base + top) * 0.5 : 0.5) + dv;
      const lift = apex ? (j < 20 ? 1 : -0.84) : roughness * 0.31;
      projected
        .copy(p.center)
        .addScaledVector(face, du * p.width * scale)
        .addScaledVector(up, dv * p.height * scale * (1 - kick * 0.1))
        .addScaledVector(depthAxis, lift * thickness);
      if (!split && (apex || b === 0)) projected.addScaledVector(p.velocity, bend * 0.057);
      const id = this.count++;
      this.positions.setXYZ(id, projected.x, Math.max(p.floor, projected.y), projected.z);
      this.uvs.setXY(id, p.uv.x + u * p.uv.z, p.uv.y + v * p.uv.w);
      const rim = apex
        ? hole > 0
          ? 0.74
          : j < 20
            ? 0
            : edge * 0.48
        : edge * (0.76 + 0.19 * roughness);
      const grazing = Math.max(0, (a * face.y + b * up.y) * 0.74 + roughness * 0.28);
      this.catchLight.setXY(
        id,
        reflection * 0.68,
        reflection * (0.023 + rim * grazing ** 3 * 0.17),
      );
      const wet = glow * rim * ((j % 10) % 3 === 1 ? 1 : 0.09) + rim * sheen;
      this.colors.setXYZ(
        id,
        light * (1 - rim + rim * p.seam.r * 1.6) + wet * p.seam.r,
        light * (1 - 0.29 * warmth) * (1 - rim + rim * p.seam.g) + wet * p.seam.g,
        light * (1 - 0.51 * warmth) * (1 - rim + rim * p.seam.b) + wet * p.seam.b,
      );
    }
  }
  update(dt: number, glow: number, torch: number) {
    this.count = 0;
    let light = torch;
    for (const p of this.pieces) {
      if (p.part === 0) light = torch;
      if (p.age < p.life) {
        this.step(p, dt);
        if (p.age < p.life) {
          if (p.part === 0) {
            const props = p.room?.props;
            if (props)
              for (const fire of props.fires) {
                if (fire.taken || !fire.losOpen) continue;
                const lamp = fire.root.position;
                const d = (p.center.x - lamp.x) ** 2 + (p.center.z - lamp.z) ** 2;
                if (d < 20) light = Math.max(light, 1 - smooth(d, 1, 20));
              }
          }
          this.draw(p, glow, light);
        }
      }
    }
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, (this.count / vertices) * indices.length);
    if (this.count) {
      markDrawnRange(this.catchLight, this.count);
      markDrawnRange(this.positions, this.count);
      markDrawnRange(this.colors, this.count);
      markDrawnRange(this.uvs, this.count);
    }
  }
}
