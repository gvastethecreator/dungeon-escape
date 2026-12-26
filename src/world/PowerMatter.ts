import { SLOW_CURSE_DURATION_SECONDS } from "../game/SlowCurse";
import { hasGridLineOfSight } from "./LightOcclusion";
import { gateLift } from "./GateKit";
import { WORLD_WALL_HEIGHT, WORLD_TILE_SIZE } from "./WorldMetrics";
import { Footprints, GUST_COUNT } from "./Footprints";
import type { DungeonWorld } from "./DungeonWorld";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import { response } from "./PowerReactions";
import { SpriteFragments } from "./SpriteFragments";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { WorldPoint } from "../dungeon/gridCollision";
import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";

const smoothstep = (start: number, end: number, t: number) =>
  THREE.MathUtils.smoothstep(t, start, end);
const tau = Math.PI * 2;
const noise = (i: number) => 0.5 + 0.5 * Math.sin(17.81 * i + 3.7 * Math.cos(5.41 * i));

// The hooked cheek and shorter sliding bolt fit around the key shaft.
// Bevels expose clean steel beneath the dark scale.
function jaw(left: boolean, map: THREE.DataTexture) {
  const outline = left
    ? [
        [-0.76, -0.24],
        [-0.76, 0.67],
        [-0.89, 0.83],
        [-0.89, 1.16],
        [-0.65, 1.42],
        [-0.43, 1.5],
        [-0.12, 1.5],
        [-0.06, 1.42],
        [-0.06, 1.29],
        [-0.34, 1.29],
        [-0.49, 1.08],
        [-0.49, 0.95],
        [-0.19, 0.95],
        [-0.19, 0.79],
        [-0.48, 0.73],
        [-0.48, -0.24],
      ]
    : [
        [0.42, -0.24],
        [0.42, 0.74],
        [0.26, 0.85],
        [0.26, 1.02],
        [0.055, 1.02],
        [0.055, 1.21],
        [0.65, 1.21],
        [0.84, 1.05],
        [0.84, 0.78],
        [0.69, 0.65],
        [0.69, -0.24],
      ];
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const bore = new THREE.Path();
  bore.absarc(left ? -0.686 : 0.595, left ? 1.087 : 0.95, left ? 0.091 : 0.112, 0, tau, true);
  shape.holes.push(bore);
  const depth = left ? 0.28 : 0.34;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelSegments: 1,
    bevelSize: 0.022,
    bevelThickness: 0.03,
    curveSegments: 6,
  }).translate(0, 0, -depth / 2);
  const n = geo.getAttribute("normal"),
    pos = geo.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(n.count * 3), 3);
  for (let i = 0; i < n.count; i++) {
    const up = n.getY(i),
      front = n.getZ(i);
    const edge = front > 0.01 && front < 0.99;
    const k = edge ? 3.75 + 2.35 * up : 0.26 + 0.16 * front + 0.19 * up;
    colors.setXYZ(i, k, k, k);
    geo
      .getAttribute("uv")
      .setXY(i, pos.getX(i) + pos.getZ(i) * 0.64, pos.getY(i) + pos.getZ(i) * 0.56);
  }
  geo.setAttribute("color", colors);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true }));
  mesh.name = left ? "Iron lock hook" : "Iron lock bolt";
  mesh.frustumCulled = false;
  return mesh;
}
function scaledIron() {
  const size = 96,
    data = new Uint8Array(size * size * 4);
  let seed = 35417;
  for (let i = 0; i < size * size; i++) {
    const x = i % size,
      y = Math.floor(i / size),
      grain = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const oxide =
      Math.sin(x * 0.22 + Math.sin(y * 0.56)) + Math.sin(y * 0.21 + x * 0.07) + grain * 1.63;
    const scale = grain < 0.07 ? 0.27 : grain * 0.53 + 0.53;
    const rust = oxide > 2.44;
    const shade = 53;
    data.set(
      [
        (rust ? 105 : shade) * scale,
        (rust ? 53 : shade + 4) * scale,
        (rust ? 27 : shade + 9) * scale,
        255,
      ],
      i * 4,
    );
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Depth-tested details. Warm the same vertex
 * colours and instance attributes used during play, even in an empty room. */
export class PowerMatter {
  private readonly shells = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 5),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
    96 * 21 + 240,
  );
  private carapaces = 0;
  private readonly die = new THREE.Matrix4();

  // Each chip needs only yaw and tilt. Write YXZ with X fixed at zero
  // without updating an Object3D and its quaternion for every ember.
  private pose(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    tilt: number,
  ) {
    const a = Math.cos(yaw),
      b = Math.sin(yaw),
      c = Math.cos(tilt),
      s = Math.sin(tilt);
    return this.die.set(
      a * c * w,
      -a * s * h,
      b * d,
      x,
      s * w,
      c * h,
      0,
      y,
      -b * c * w,
      b * s * h,
      a * d,
      z,
      0,
      0,
      0,
      1,
    );
  }
  private readonly tone = new THREE.Color();
  private readonly ironMap = scaledIron();
  private readonly jaws = [jaw(true, this.ironMap), jaw(false, this.ironMap)];
  private readonly anvil = new THREE.Vector3();
  private readonly fragments: SpriteFragments;
  private readonly ground = new Footprints();
  private readonly prints = Array.from({ length: 40 }, () => ({
    x: 0,
    z: 0,
    yaw: 0,
    time: 2,
    claw: false,
    paw: null as Actor | null,
    side: 0,
  }));
  private cursor = 0;

  private haul = 3;
  private gateAngle = 0;
  private readonly gate = new THREE.Vector3();
  lift(p: THREE.Vector3Like, yaw: number) {
    this.gate.copy(p);
    this.gateAngle = yaw;
    this.haul = 0;
  }
  private airborne(dt: number, world: DungeonWorld, viewer: WorldPoint, reduced: boolean) {
    this.haul += dt;
    if (reduced) return;
    if (this.haul < 1.2) {
      const t = this.haul;
      const lift = gateLift(t);
      const c = Math.cos(this.gateAngle),
        s = Math.sin(this.gateAngle);
      for (const side of [-1, 1])
        for (let i = 0; i < 18; i++) {
          const h = 1.53 + i * 0.162 + lift;
          if (h > WORLD_WALL_HEIGHT) break;
          for (const sign of [-1, 1]) {
            const u = side * 0.96 + sign * (i % 2 ? 0.027 : 0.069);
            const x = this.gate.x + c * u + s * 0.21,
              z = this.gate.z - s * u + c * 0.21;
            this.piece(
              x,
              h,
              z,
              0.035,
              0.18,
              0.049,
              this.gateAngle,
              sign === 1 ? 0xa57539 : 0x694322,
            );
            this.piece(
              x - c * (u - side * 0.96),
              h + 0.092 * sign,
              z + s * (u - side * 0.96),
              i % 2 ? 0.074 : 0.143,
              0.039,
              0.042,
              this.gateAngle,
              0xb48448,
            );
          }
        }
    }
    if (this.haul < 2.1)
      for (let i = 0; i < 105; i++) {
        const age = this.haul - [0.14, 0.67, 1.11][i % 3]! - noise(i) * 0.24;
        if (age < 0 || age > 0.8) continue;
        const u = (i % 2 ? 1 : -1) * (0.86 + noise(i + 35) * 0.48),
          v = (noise(i + 13) - 0.5) * (1 + age);
        const c = Math.cos(this.gateAngle),
          s = Math.sin(this.gateAngle);
        const h = WORLD_WALL_HEIGHT - 7.73 * age * age;
        if (h > 0)
          this.piece(
            this.gate.x + c * u + s * v,
            h,
            this.gate.z - s * u + c * v,
            0.033,
            0.048,
            0.031,
            i,
            0xc49556,
            age * 8,
          );
      }
    const spin = world.spinCurseRemaining;
    if (spin > 0)
      for (let i = 0; i < 114; i++) {
        const t = (10 - spin) * (0.42 + 0.38 * noise(i));
        const f = (t + noise(i + 24)) % 1;
        const a = 2.4 * i - t * 6.1;
        const r = 0.49 + f * 1.6 + noise(i) * 0.68;
        const size =
          (0.018 + 0.056 * noise(i + 6)) *
          Math.sin(Math.PI * f) *
          Math.min(1, spin, Math.max(0, t * 4));
        this.piece(
          world.spinCenter.x + Math.sin(a) * r,
          3.46 * f * f,
          world.spinCenter.y + Math.cos(a) * r,
          size,
          size * 0.67,
          size * 1.34,
          a,
          i % 3 ? 0x88664c : 0xcb9762,
          t * 12,
        );
      }
    const clarity = world.fogClearRemaining;
    if (clarity > 0)
      for (let i = 0; i < 71; i++) {
        const t = ((40 - clarity) * (0.37 + 0.34 * noise(i))) % 1;
        const x = Math.floor(viewer.x / 2) * 2 + noise(i + 29) * 16 - 8,
          z = Math.floor(viewer.z / 2) * 2 + noise(i + 12) * 16 - 8;
        if (t < 0.71)
          this.shell(
            x,
            3.63 - 7.16 * t * t,
            z,
            i,
            0.014,
            0.023 + 0.11 * t,
            0.014,
            0xb5e5f7,
            0,
            0.86,
          );
        else if (t < 0.89)
          for (let j = 0; j < 6; j++) {
            const r = t - 0.71;
            this.piece(
              x + r * Math.sin(j * 1.047),
              0.018 + r * (0.81 - 4.1 * r),
              z + r * Math.cos(j * 1.047),
              0.014,
              0.012,
              0.024,
              j,
              0x91b5be,
            );
          }
      }
  }
  private shock = 2;
  private ash = 6;
  private readonly fault = { x: 0, z: 0 };
  private readonly pyre = { x: 0, z: 0 };
  strike(p: WorldPoint, fire: boolean) {
    const point = fire ? this.pyre : this.fault;
    point.x = p.x;
    point.z = p.z;
    if (fire) this.ash = 0;
    else this.shock = 0;
  }
  private eruption(dt: number, reduced: boolean, age: number, viewer: WorldPoint) {
    this.shock += dt;
    this.ash += dt;
    if (reduced) return;
    if (age < 1.45) {
      for (let i = 0; i < 94; i++) {
        const angle = i * 2.4,
          q = noise(i + 32);
        const at = 0.36 + 8 * q;
        const t = age - at / 11.5;
        const inward = age < 0;
        if (!inward && (t < 0 || t > 0.55)) continue;
        const r = inward ? at * Math.max(0, -age) ** 0.86 : at + 1.68 * t;
        const y = inward
          ? 0.08 + noise(i) * 1.49
          : 0.06 + (0.8 + noise(i) * 3.92) * t - 8.7 * t * t;
        if (y < 0 || r < 0.42) continue;
        const size = inward
          ? 0.014 + 0.019 * q
          : (0.027 + 0.109 * q) * (1 - smoothstep(0.24, 0.54, t));
        const p = inward ? viewer : this.pyre;
        this.piece(
          p.x + r * Math.sin(angle),
          y,
          p.z + r * Math.cos(angle),
          size,
          0.58 * size,
          size * (inward ? 3.68 : 1.5),
          angle,
          inward ? 0xff6619 : i % 3 ? 0x453232 : 0xf48028,
          inward ? 0 : t * 17,
          1,
          inward,
        );
      }
    }
    if (this.shock < 1 && this.ash > 1.35) {
      for (let i = -6; i <= 6; i++)
        for (let j = -6; j <= 6; j++) {
          const x = Math.round(this.fault.x / 0.6) * 0.6 + 0.6 * i,
            z = Math.round(this.fault.z / 0.6) * 0.6 + 0.6 * j;
          const seed = 400 + i * 37 + j * 17;
          const r = Math.hypot(x - this.fault.x, z - this.fault.z);
          const u = (this.shock - r / 18 - 0.028 * noise(seed)) / 0.43;
          if (u <= 0 || u >= 1 || r > 3.9) continue;
          const rise = Math.sin(Math.PI * Math.sqrt(u));
          const height = rise * (0.07 + 0.28 * noise(seed + 6));
          this.piece(x, 0.005, z, 0.604, 0.008, 0.604, 0, 0x120a0b);
          this.piece(x, 0.011, z, 0.567, 0.009, 0.567, 0, 0xf33c04, 0, rise * 1.38);
          const tilt = (noise(seed) - 0.5) * rise * 0.36;
          this.piece(
            x,
            height - 0.063,
            z,
            0.569,
            0.123,
            0.558,
            0.045 * (noise(seed + 8) - 0.5),
            0x36262b,
            tilt,
          );
          this.piece(
            x - 0.061 * Math.sin(tilt),
            height - 0.006,
            z,
            0.558,
            0.031,
            0.552,
            0.045 * (noise(seed + 8) - 0.5),
            noise(seed + 4) > 0.52 ? 0x644e45 : 0x5b4342,
            tilt,
          );
        }
    }
    if (this.ash < 4.8)
      for (let i = 0; i < 147; i++) {
        const t = this.ash - 0.12 - 0.51 * noise(i),
          a = i * 2.4;
        if (t <= 0) continue;
        const r = (0.6 + noise(i + 2) * 3) * smoothstep(0, 0.81, t);
        const h =
          (1.4 + 2.95 * noise(i + 22)) * smoothstep(0, 0.73, t) - 0.94 * Math.max(0, t - 0.74);
        if (h <= 0) continue;
        this.piece(
          this.pyre.x + Math.cos(a) * r + 0.19 * Math.cos(t * 3 + i),
          h,
          this.pyre.z + Math.sin(a) * r,
          0.021,
          0.043,
          0.012,
          a,
          t < 1.15 ? 0xffb731 : 0x977e72,
          t * 4 + i,
          t < 1 ? 2.4 : 0.61,
          true,
        );
      }
  }
  private sandTravel = 0;
  private pull = 0;
  private angle = 0;
  private ironTime = 2;
  private swarmTime = 0;
  private nest = { x: 0, z: 0 };
  private count = 0;
  private warming = false;
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sparks: THREE.InstancedMesh;
  constructor(atlas: THREE.Texture) {
    this.fragments = new SpriteFragments(atlas);
    const geometry = new RoundedBoxGeometry(1, 1, 1, 1, 0.14);
    const normals = geometry.getAttribute("normal");
    const shade = new THREE.BufferAttribute(new Float32Array(normals.count * 3), 3);
    for (let i = 0; i < normals.count; i++) {
      const l = 0.64 + 0.36 * normals.getY(i) + 0.21 * normals.getX(i) - 0.12 * normals.getZ(i);
      shade.setXYZ(i, l, l, l);
    }
    geometry.setAttribute("color", shade);
    this.mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      1024,
    );
    // Eight triangles per spark. A ragged hot core tapers to an ember
    // instead of carrying the rounded stone bevels on every particle.
    const spark = new THREE.OctahedronGeometry(0.62);
    const points = spark.getAttribute("position");
    const heat = new THREE.BufferAttribute(new Float32Array(points.count * 3), 3);
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i);
      points.setY(i, y > 0 ? 1.14 : y * 0.57);
      heat.setXYZ(i, 1, y > 0 ? 0.052 : 0.89, y > 0 ? 0.006 : 0.38);
    }
    spark.setAttribute("color", heat);
    this.sparks = new THREE.InstancedMesh(spark, this.mesh.material, 640);
    this.sparks.setColorAt(0, this.tone);
    this.sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparks.frustumCulled = false;
    this.sparks.count = 0;
    this.mesh.add(this.sparks);
    const shell = this.shells.geometry;
    const surfaceNormals = shell.getAttribute("normal");
    const enamel = new THREE.BufferAttribute(new Float32Array(surfaceNormals.count * 3), 3);
    for (let i = 0; i < surfaceNormals.count; i++) {
      const light = Math.max(0, surfaceNormals.getY(i) * 0.86 + surfaceNormals.getZ(i) * 0.41);
      const value = 0.085 + 0.9 * light + Math.pow(light, 18) * 2;
      enamel.setXYZ(i, value, value, value);
    }
    shell.setAttribute("color", enamel);
    this.shells.frustumCulled = false;
    this.shells.setColorAt(0, this.tone);
    this.shells.count = 1;
    this.mesh.add(this.ground.mesh, this.fragments.mesh, this.shells, ...this.jaws);
    this.mesh.name = "Relic fragments";
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tone);
    this.mesh.count = 1;
    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.warming = visible;
    this.fragments.warmup(visible);
    this.ground.mesh.visible = visible;
    if (visible) this.ground.mesh.geometry.setDrawRange(0, 3);
    this.sparks.visible = visible;
    if (visible) this.mesh.count = this.shells.count = this.sparks.count = 1;
    this.mesh.visible = visible;
    this.shells.visible = visible;
    for (const part of this.jaws) part.visible = visible;
  }
  reset() {
    this.haul = this.ash = this.shock = 6;
    this.sandTravel = this.pull = 0;
    this.ironTime = 2;
    this.swarmTime = 0;
    this.flight = 1;
    for (const p of this.prints) {
      p.time = 2;
      p.paw = null;
    }
    this.mesh.visible = false;
  }
  private piece(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    color: number,
    tilt = 0,
    shine = 1,
    spark = false,
  ) {
    if (spark) {
      if (this.sparks.count >= this.sparks.instanceMatrix.count) return;
      const i = this.sparks.count++;
      this.sparks.setMatrixAt(i, this.pose(x, y, z, sx, sy, sz, yaw, tilt));
      this.sparks.setColorAt(i, this.tone.setHex(color).multiplyScalar(shine));
      return;
    }
    if (this.count >= this.mesh.instanceMatrix.count) return;
    const i = this.count++;
    this.mesh.setMatrixAt(i, this.pose(x, y, z, sx, sy, sz, yaw, tilt));
    this.mesh.setColorAt(i, this.tone.setHex(color).multiplyScalar(shine));
  }
  takeIron(origin: THREE.Vector3Like, player: WorldPoint) {
    this.anvil.copy(origin);
    this.angle = Math.atan2(player.x - origin.x, player.z - origin.z);
    this.ironTime = 0;
  }
  private teeth(t: number, reduce: boolean) {
    const { x, z } = this.anvil,
      c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    for (const [i, part] of this.jaws.entries()) {
      const side = i === 0 ? -1 : 1;
      const rise =
        smoothstep(0.018 + i * 0.084, 0.26 + i * 0.088, t) *
        (1 - smoothstep(0.59 + i * 0.084, 1.08, t));
      const slam = smoothstep(0.34 + 0.034 * i, 0.454, t);
      const bounce = reduce ? 0 : 0.046 * Math.sin(smoothstep(0.454, 0.58, t) * Math.PI);
      const shift = side * ((1 - slam) * (i ? 0.53 : 0.32) + bounce);
      part.rotation.set(0, this.angle, -side * 0.17 * (1 - slam), "YXZ");
      part.position.set(x + c * shift, -1.6 * (1 - rise), z - s * shift);
      // Dark transverse collars bed both feet in the slab.
      const r = shift + side * (i ? 0.555 : 0.62);
      this.piece(x + c * r, 0.6 * rise - 0.19, z - s * r, 0.4, 0.32, 0.47, this.angle, 0x1a1819);
      this.piece(
        x + c * r,
        0.6 * rise - 0.037,
        z - s * r,
        0.411,
        0.035,
        0.48,
        this.angle,
        0x30241b,
      );
    }
    if (reduce) return;
    for (let i = 0; i < 32; i++) {
      const dt = t - 0.427 - 0.036 * noise(i + 71);
      const lifetime = 0.074 + 0.194 * noise(i + 6);
      if (dt < 0 || dt > lifetime) continue;
      const dir = i % 3 === 0 ? i * 2.399 : 1.42 * noise(i + 207) - 0.67;
      const speed = 1.2 + noise(i + 31) * 3.8;
      const vx = Math.cos(dir) * speed + 0.78,
        vy = Math.sin(dir) * speed * 0.71;
      const across = 0.031 + vx * dt,
        depth = 0.21 + dt * noise(i + 14);
      this.piece(
        x + c * across + s * depth,
        1.26 + dt * (vy - 6 * dt),
        z - s * across + c * depth,
        0.019 + 0.093 * noise(i + 23),
        0.01,
        0.012,
        this.angle,
        i % 3 ? 0xff8824 : 0xffdf8c,
        Math.atan2(vy - 12 * dt, vx),
        4.8 * (1 - dt / lifetime),
      );
    }
    for (let i = 0; i < 53; i++) {
      const dt = t - 0.44 - noise(i) * 0.12;
      if (dt < 0 || dt > 0.39) continue;
      const dir = i * 2.4,
        r = 0.42 + dt * (0.73 + noise(i + 7) * 1.86);
      const size = (0.012 + 0.056 * noise(i + 11)) * (1 - dt / 0.39);
      this.piece(
        x + r * Math.cos(dir),
        0.04 + dt * (0.38 + noise(i + 19) * 1.43),
        z + r * Math.sin(dir),
        size,
        size * 0.61,
        size,
        this.angle,
        0xba8c66,
        dir + dt * 9,
      );
    }
  }
  private shell(
    x: number,
    y: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
    length: number,
    color: number,
    tilt = 0,
    brightness = 1,
  ) {
    if (this.carapaces >= this.shells.instanceMatrix.count) return;
    this.shells.setMatrixAt(this.carapaces, this.pose(x, y, z, w, h, length, yaw, tilt));
    this.shells.setColorAt(this.carapaces++, this.tone.setHex(color).multiplyScalar(brightness));
  }
  private readonly colony = new Float32Array(78 * 3);
  private flight = 1;
  private beetles(
    player: WorldPoint,
    time: number,
    actors: readonly Actor[],
    world: DungeonWorld,
    reduced: boolean,
  ) {
    const emerge = smoothstep(0, 0.43, this.swarmTime);
    const chests = world.getActiveFloorRuntime()?.chests ?? [];
    for (let i = 0; i < 78; i++) {
      // A cluster flows past either side of the boot. Keep individual steps
      // out of phase while neighbouring insects follow the same turn.
      const brood = i % 5,
        theta = 1.19 + (brood * tau) / 5 + time * 0.32 + 0.45 * (noise(i + 32) - 0.5);
      const run = time * (1.06 + noise(i) * 0.92) + brood * 2.4 + 5.39 * noise(i);
      const length = 2.32 + 1.31 * Math.cos(run) + 1.74 * noise(i);
      const lateral = (noise(i + 10) - 0.5) * 2.54 + 0.23 * Math.sin(time * 3 + i);
      const dx = this.nest.x - player.x + Math.sin(theta) * length + Math.cos(theta) * lateral;
      const dz = this.nest.z - player.z + Math.cos(theta) * length - Math.sin(theta) * lateral;
      const near = 1 - smoothstep(0.42, 2.24, Math.hypot(dx, dz));
      const turn = lateral < 0 ? -1 : 1;
      const yaw =
        theta +
        Math.PI * (0.5 + 0.5 * Math.tanh(Math.sin(run) * 4)) +
        0.31 * Math.sin(time * 4.1 + i) +
        near * turn * 1.67;
      const scale = (0.56 + 0.94 * noise(i + 20)) * emerge;
      let x = player.x + dx + near * turn * 0.73 * Math.cos(theta);
      let z = player.z + dz - near * turn * 0.73 * Math.sin(theta);
      let gleam = 0.34 + 0.68 * near;
      for (const a of actors) {
        if (a.defeated) continue;
        const vx = x - a.position.x,
          vz = z - a.position.z;
        gleam = Math.max(gleam, 1.62 / (0.77 + vx * vx + vz * vz));
        if (vx * vx + vz * vz > 0.87) continue;
        const r = Math.max(0.001, Math.hypot(vx, vz));
        const slide = ((1 - smoothstep(0.17, 0.93, r)) * 0.48) / r;
        x += slide * (vx + 0.28 * vz * turn);
        z += slide * (vz - 0.28 * vx * turn);
      }
      // A beetle rides up over the curved back of the one ahead of it.
      let ground = 0;
      for (const { root } of chests) {
        const u = x - root.position.x,
          v = z - root.position.z;
        if (Math.abs(u) > 1.2 || Math.abs(v) > 1.2) continue;
        const rot = 2 * Math.atan2(root.quaternion.y, root.quaternion.w);
        const across = Math.abs(u * Math.cos(rot) - v * Math.sin(rot)),
          along = u * Math.sin(rot) + v * Math.cos(rot);
        const climb =
          (1 - smoothstep(0.57, 0.84, across)) * (1 - smoothstep(0.32, 0.61, Math.abs(along)));
        ground = Math.max(ground, climb * (0.59 + 0.48 * (1 - smoothstep(-0.32, -0.19, along))));
      }
      const elapsed = this.flight - 0.13 * noise(i + 16);
      const launch =
        smoothstep(0, 0.17, elapsed) * (1 - smoothstep(0.23, 0.68 + 0.17 * noise(i), elapsed));
      const open = reduced
        ? 0
        : Math.max(launch, smoothstep(0.77, 1, Math.cos(time * 3 + i * 1.7)));
      let level = ground;
      for (let j = 0; j < i * 3; j += 3) {
        const u = x - this.colony[j]!,
          v = z - this.colony[j + 1]!;
        const rr = u * u + v * v;
        if (rr < 0.112)
          level = Math.max(
            level,
            Math.min(ground + 0.31, this.colony[j + 2]! + 0.168) *
              (1 - smoothstep(0.009, 0.112, rr)),
          );
      }
      this.colony[i * 3] = x;
      this.colony[i * 3 + 1] = z;
      this.colony[i * 3 + 2] = level;
      const lift = level + launch * (0.46 + noise(i + 9) * 1.11);
      const c = Math.cos(yaw) * scale,
        s = Math.sin(yaw) * scale;
      const contact = scale * (1 - smoothstep(0.01, 0.23, lift - ground));
      if (contact > 0.015)
        this.shell(x, ground + 0.004, z, yaw, 0.119 * contact, 0.006, 0.156 * contact, 0x110b0f);
      this.shell(
        x,
        lift + 0.069 * scale,
        z,
        yaw,
        0.092 * scale,
        0.065 * scale,
        0.132 * scale,
        0x20191a,
      );
      this.shell(
        x + s * 0.123,
        lift + 0.073 * scale,
        z + c * 0.123,
        yaw,
        0.069 * scale,
        0.058 * scale,
        0.064 * scale,
        0x503924,
      );
      const shellColor = i % 3 === 0 ? 0x855027 : i % 3 === 1 ? 0x2e4266 : 0x20504a;
      for (let side = -1; side <= 1; side += 2) {
        this.shell(
          x + c * (0.044 + 0.042 * open) * side,
          lift + (0.101 + 0.043 * open) * scale,
          z - s * (0.044 + 0.042 * open) * side,
          yaw,
          0.047 * scale,
          0.057 * scale,
          0.116 * scale,
          shellColor,
          side * open * 0.69,
        );
        if (open > 0.1)
          this.shell(
            x + c * 0.114 * side,
            lift + (0.115 + 0.071 * open) * scale,
            z - s * 0.114 * side,
            yaw,
            0.151 * scale * open,
            0.007,
            0.089 * scale,
            0xf2bc63,
            side * (0.41 + 0.43 * Math.sin(time * 48 + i)),
            0.69,
          );
        const shine = gleam * (0.52 + 0.43 * Math.cos(yaw + side * 1.35));
        this.shell(
          x + c * (0.052 + 0.042 * open) * side + s * 0.031,
          lift + (0.156 + 0.043 * open) * scale,
          z - s * (0.052 + 0.042 * open) * side + c * 0.031,
          yaw,
          0.013 * scale,
          0.006 * scale,
          0.059 * scale,
          i % 3 ? 0xa8d6ce : 0xffcd76,
          0,
          shine,
        );
        this.shell(
          x + c * 0.051 * side + s * 0.197,
          lift + 0.083 * scale,
          z - s * 0.051 * side + c * 0.197,
          yaw + side * (0.52 + 0.21 * Math.sin(time * 13 + i)),
          0.009 * scale,
          0.009 * scale,
          0.072 * scale,
          0xa66a3c,
        );
        for (let leg = -1; leg <= 1; leg++) {
          const gait = Math.sin(time * 22 + leg * 3 + i) * side;
          const f = 0.085 * leg + gait * 0.027;
          const spread = leg * 0.57 + gait * 0.29;
          const kneeX = x + side * c * 0.139 + s * f,
            kneeZ = z - side * s * 0.139 + c * f;
          // Both tapered halves share a knee. The outer segment reaches down
          // to the stone and sweeps back on alternate steps.
          const bend = yaw - side * spread;
          const foot = bend + side * (0.82 + 0.14 * gait);
          this.shell(
            kneeX - side * Math.cos(bend) * 0.043 * scale,
            lift + 0.083 * scale,
            kneeZ + side * Math.sin(bend) * 0.043 * scale,
            bend,
            0.069 * scale,
            0.013 * scale,
            0.014 * scale,
            0x553529,
            side * 0.49,
          );
          this.shell(
            kneeX + side * Math.cos(foot) * 0.031 * scale,
            lift + 0.052 * scale,
            kneeZ - side * Math.sin(foot) * 0.031 * scale,
            foot,
            0.077 * scale,
            0.012 * scale,
            0.011 * scale,
            0x332025,
            -side * 1.02,
          );
        }
      }
    }
  }
  private chips(view: WorldPoint, ward: number) {
    for (let i = 0; i < 68; i++) {
      const phase = i * 2.399;
      const age = ward - 0.08 - 0.34 * noise(i);
      if (age > 0 && age < 0.62) {
        const r = 2.86 + (noise(i + 2) - 0.5) * age * 3;
        const y = age * (2.37 + noise(i + 5) * 3.3) - 8.8 * age * age;
        if (y > 0)
          this.piece(
            view.x + r * Math.sin(phase),
            y,
            view.z + r * Math.cos(phase),
            0.043,
            0.09,
            0.058,
            phase,
            0xbc8651,
            age * 13,
          );
      }
    }
  }
  private hoard(world: DungeonWorld, reduced: boolean) {
    for (const { root, lid, opened, reward: r } of world.getActiveFloorRuntime()?.chests ?? []) {
      if (!opened || r.shotgunSignal || r.object.userData.pickupDormant || r.collectTime >= 0.48)
        continue;
      const bad = r.kind.endsWith("-curse"),
        t = r.revealTime + r.collectTime;
      const a = 2 * Math.atan2(root.quaternion.y, root.quaternion.w),
        c = Math.cos(a),
        s = Math.sin(a);
      const fade = (1 - smoothstep(0.27, 0.48, r.collectTime)) * smoothstep(0, 0.075, t);
      const burst = fade * (1 + (reduced ? 0 : 1.45) * Math.exp(-Math.abs(t - 0.163) * 39));
      const gold = bad ? 0xd32376 : 0xf59424,
        light = bad ? 0xff67af : 0xffdf71;
      const part = (
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        b: number,
        col: number,
        e: number,
        tilt = 0,
      ) => {
        this.piece(
          root.position.x + 0.92 * (x * c + z * s),
          y * 0.92,
          root.position.z + 0.92 * (z * c - x * s),
          w * 0.92,
          h * 0.92,
          b * 0.92,
          a,
          col,
          tilt,
          e * burst,
        );
      };
      const angle = -lid.rotation.x;
      const top = 0.6 + 0.73 * Math.sin(angle),
        front = -0.37 + 0.73 * Math.cos(angle);
      part(0, 0.595, 0.375, 1.24, 0.024, 0.03, light, 2.1);
      if (t < 0.12) continue;
      if (angle > 1) part(0, top + 0.03, front, 1.27, 0.026, 0.03, gold, 0.75);
      part(0, 0.574, 0, 1.14, 0.024, 0.62, bad ? 0x640739 : 0x951625, 0.87);
      for (let j = -9; j <= 9; j++) {
        const x = j * 0.057;
        const arc = Math.cos(j * 1.33) * 0.026;
        part(
          x,
          0.577 + arc,
          0.021,
          0.072,
          0.05,
          0.56,
          bad ? 0x470323 : 0x850d1b,
          0.58 + 0.26 * noise(j),
        );
      }
      for (const sign of [-1, 1]) {
        part(0.61 * sign, 0.603, 0, 0.04, 0.042, 0.76, gold, 1.42);
        part(0.4 * sign, 0.338, 0.382, 0.068, 0.475, 0.045, gold, 0.47);
        for (let i = 0; i < 4; i++)
          part(0.4 * sign, 0.17 + 0.12 * i, 0.412, 0.025, 0.025, 0.02, light, 1.08);
        if (bad)
          for (let i = 0; i < 4; i++) {
            const x = sign * (0.525 - 0.098 * i),
              size = 0.15 - 0.028 * i;
            for (let j = 0; j < 5; j++) {
              const w = 0.078 * (1 - j * 0.19);
              part(
                x - sign * j * j * 0.002,
                0.597 + j * size * 0.23,
                0.288,
                w,
                size * 0.26,
                w,
                0xffccaf,
                0.84 + j * 0.13,
              );
              part(
                x - sign * j * j * 0.002,
                top - j * size * 0.25,
                front + 0.034,
                w,
                size * 0.27,
                w,
                0xffccaf,
                0.73 + j * 0.14,
              );
            }
          }
      }
      if (!bad)
        for (let i = 0; i < 51; i++) {
          const x = (noise(i) - 0.5) * 0.87,
            z = (noise(i + 31) - 0.5) * 0.43;
          const y = 0.611 + 0.104 * (1 - Math.abs(x * 1.85)) + 0.046 * noise(i + 12);
          const tilt = 0.34 * Math.sin(i);
          const coin = (h: number, r: number, col: number, e: number) =>
            this.shell(
              root.position.x + 0.92 * (x * c + z * s),
              0.92 * y + h,
              root.position.z + 0.92 * (z * c - x * s),
              a,
              r,
              0.012,
              r,
              col,
              tilt,
              burst * e,
            );
          coin(0, 0.068, 0xc7650a, 1.12);
          coin(0.013, 0.069, light, 0.56 + 0.52 * noise(i + 12));
          coin(0.019, 0.049, 0xc86c0e, 0.85);
          part(x - 0.031, y + 0.03, z, 0.019, 0.013, 0.019, 0xfff09a, 1.54);
        }
      if (!reduced)
        for (let i = 0; i < 58; i++) {
          const f = t - 0.108 - 0.32 * noise(i + 21);
          if (f <= 0 || f > 0.62) continue;
          const fall = i % 3 === 0;
          const y = fall
            ? 0.63 + f * (0.52 - 4 * f)
            : 0.59 + f * (1.36 + noise(i) * 2.73 - 3.73 * f);
          const w = (0.009 + 0.021 * noise(i + 5)) * (1 - smoothstep(0.28, 0.62, f));
          if (y > 0)
            part(
              (noise(i + 2) - 0.5) * (1.05 + f),
              y,
              fall ? 0.42 + f * 0.31 : noise(i + 9) * 0.61 - 0.29,
              w,
              w,
              w,
              fall ? 0xc58e62 : light,
              fall ? 0.59 : 2.48,
              12 * f,
            );
        }
    }
  }
  private traces(
    dt: number,
    viewer: WorldPoint,
    actors: readonly Actor[],
    world: DungeonWorld,
    reduced: boolean,
  ) {
    if (
      !world.slowCurseRemaining &&
      !world.frenzyCurseRemaining &&
      !world.mobilityBoostRemaining &&
      !actors.some((a) => response(a).event) &&
      this.prints.every((p) => p.time >= 1.04)
    ) {
      this.fragments.begin();
      this.fragments.end();
      return;
    }
    const slow = world.slowCurseRemaining > 0;
    const fast = world.frenzyCurseRemaining > 0;
    // Share the ember budget in a crowd. The coat and contact light still
    // follow every body, even at the outer edge of the pressure wave.
    let burning = 0;
    if (world.phoenixAge >= 0 && world.phoenixAge < 3.25) {
      for (const actor of actors) {
        const fx = response(actor);
        if (fx.event === "fire" && fx.age < 1.6) burning++;
      }
    }
    const tongues = Math.max(1, Math.min(12, Math.floor(96 / Math.max(1, burning))));

    const motion = reduced ? 0.12 : 1;

    this.fragments.begin();
    for (const a of actors) {
      const fx = response(a),
        t = fx.age,
        p = a.position;
      const gap = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (gap > 16 || (a.defeated && !fx.event)) continue;
      const x = p.x + fx.offset.x,
        z = p.z + fx.offset.z;
      const yaw = a.yaw,
        c = Math.cos(yaw),
        sn = Math.sin(yaw);
      if (
        !a.defeated &&
        ((slow && gap < 4.6) || (fast && gap < 10 && fx.coat.w > 0.08)) &&
        fx.speed > 0.18
      ) {
        const step = Math.floor(fx.stride / 0.46);
        if (step !== fx.lastFoot) {
          fx.lastFoot = step;
          const mark = this.prints[this.cursor++ % this.prints.length]!;
          const side = (step % 2 ? 1 : -1) * a.baseScale.x * 0.19;
          mark.time = 0;
          mark.yaw = fx.heading;
          mark.claw = fast;
          mark.paw = slow ? a : null;
          mark.side = side;
          mark.x = x + c * side + sn * 0.13;
          mark.z = z - sn * side + c * 0.13;
        }
      }
      if (fx.event === "brand") {
        this.fragments.cut(fx, reduced);
        const bright = 1 - smoothstep(0.16, 0.44, t);
        const w = a.baseScale.x;
        for (let j = 0; j < 22; j++) {
          const u = (j / 21 - 0.5) * 0.85;
          const age = t - 0.11 * (u + 0.5);
          if (age < 0 || age > 0.3) continue;
          const fall = (age * age * 6 - age * 2.21 * noise(j + 2)) * motion;
          this.piece(
            x + c * u * w + fx.dx * 0.18,
            p.y + fx.sign * u * w * 0.56 - fall,
            z - sn * u * w + fx.dz * 0.18,
            0.042 * (1 - age * 2),
            0.022 + 0.016 * noise(j),
            0.009,
            yaw,
            j % 3 ? 0xffaa36 : 0xfff2bd,
            fx.sign * 0.51,
            bright * 3,
          );
        }
      }
      if (fx.event === "blast" && t > -0.46 && t < 0.43) {
        const r = Math.max(0, fx.distance + Math.min(0, t) * 18);
        for (let j = 0; j < 19; j++) {
          const u = j / 18,
            off = 0.039 * Math.sin(j * 1.58 + a.phase);
          this.piece(
            viewer.x + fx.dx * r * u + fx.dz * off,
            0.012,
            viewer.z + fx.dz * r * u - fx.dx * off,
            0.015 + 0.026 * noise(j),
            0.008,
            r / 16,
            Math.atan2(fx.dx, fx.dz),
            0xff631b,
            0,
            2.6 * (1 - smoothstep(0.04, 0.43, t)),
          );
        }
        if (t >= 0) {
          const h = Math.max(0, 3.85 * t - 10 * t * t) * motion;
          for (let j = -1; j <= 1; j++)
            this.piece(
              p.x + j * 0.34 * c,
              h * 0.6,
              p.z - j * 0.34 * sn,
              0.36,
              0.13,
              0.67,
              yaw,
              0x67412f,
              h * j,
            );
        }
      }
      if (!fx.event || t < 0 || fx.event === "brand") continue;
      const ice = fx.event === "thaw",
        fire = fx.event === "fire",
        blast = fx.event === "blast";
      if (fx.event === "wind") {
        for (let j = 0; j < 32; j++) {
          const q = noise(j + Math.floor(a.phase * 41));
          const f = t - 0.16 * q;
          if (f < 0 || f > 0.52) continue;
          const distance = (f * 5 - 0.64) * motion;
          const side = (0.23 + 0.49 * q) * (j % 2 ? 1 : -1);
          const height = 0.03 + Math.sin(f * 6) * (0.28 + 0.99 * noise(j + 19)) * motion;
          const size = (0.011 + 0.027 * noise(j + 6)) * Math.sin(f * 6);
          const dir = world.windDirection;
          this.piece(
            x + dir.x * distance + dir.y * side,
            height,
            z + dir.y * distance - dir.x * side,
            size,
            size * 0.7,
            size,
            yaw,
            0xc7a171,
            j + f * 9,
          );
        }
        continue;
      }
      if (fire && t > 1.61) continue;
      if (fire && !a.defeated && t < 1.37) {
        for (let j = 0; j < tongues; j++) {
          const q = noise(j + Math.floor(a.phase * 16));
          const rise = (t * (reduced ? 0.7 : 2.12) + q) % 1;
          const hot = (1 - smoothstep(0.56, 1.37, t)) * (1 - rise * 0.76);
          const width = (0.069 + 0.074 * q) * hot;
          const h = a.baseScale.y * (0.24 + 0.41 * noise(j + 8) + 0.68 * rise);
          const spread = (tongues === 1 ? q - 0.5 : j / (tongues - 1) - 0.5) * a.baseScale.x * 0.76;
          const drift = rise * rise * 0.51 - 0.27;
          this.piece(
            x + fx.dz * spread + fx.dx * drift,
            h + fx.offset.y,
            z - fx.dx * spread + fx.dz * drift,
            width,
            width * (1.82 + 0.58 * rise),
            width,
            yaw,
            rise < 0.26 ? 0xffdf6d : rise < 0.61 ? 0xff6716 : 0xb42309,
            0.64 * Math.sin(q * 13 + rise * 4),
            2.22 * hot,
            true,
          );
        }
      }
      const sand = !ice && !fire && !blast;
      const debris = sand ? 9 : fire ? 2 * tongues - 2 : 22;
      for (let i = 0; i < debris; i++) {
        const seed = i + Math.floor(25 * a.phase),
          q = noise(seed),
          angle = i * 2.4;
        const age = t - 0.13 * q - (blast ? 0.35 : fire ? 0.44 * q : 0);
        if (age < 0 || (fire && age >= 1.04)) continue;
        const r = 0.14 + 0.29 * q + age * motion * (sand ? 1.73 : 0.85);
        const y = fire
          ? 0.21 + age * (0.54 + q)
          : ice
            ? 0.24 + q * 1.1 - 5.4 * age * age
            : age * (1.28 + noise(seed + 6) * 3.7) - 6.4 * age * age;
        if (y <= 0) continue;
        const size = (0.025 + 0.054 * q) * (1 - smoothstep(0.41, fire ? 1.04 : 0.69, age));
        const tint = ice
          ? i % 3
            ? 0x94daf5
            : 0x377db1
          : blast
            ? i % 3
              ? 0x281a19
              : 0xff691e
            : fire
              ? i % 3
                ? 0x44373a
                : 0xe45b19
              : 0xa58559;
        this.piece(
          x + r * Math.cos(angle),
          y,
          z + r * Math.sin(angle),
          size,
          size * (ice ? 2.1 : 0.83),
          size,
          yaw,
          tint,
          angle + age * 9 * motion,
          blast && i % 3 === 0 ? 3 : 1,
          fire,
        );
      }
    }
    this.fragments.end();
    for (const mark of this.prints) {
      if (mark.time >= 1.04) continue;
      const t = (mark.time += dt);
      if (mark.paw) {
        const a = mark.paw;
        if (!slow || t > 0.49 || a.defeated) mark.paw = null;
        else {
          const fx = response(a);
          const dx = a.position.x + fx.offset.x + Math.cos(a.yaw) * mark.side - mark.x;
          const dz = a.position.z + fx.offset.z - Math.sin(a.yaw) * mark.side - mark.z;
          this.ground.tar(
            mark.x,
            mark.z,
            dx,
            dz,
            (0.37 + fx.offset.y) * Math.sin((t * Math.PI) / 0.49) * motion,
            a.yaw,
            t / 0.49,
          );
        }
      }
      if (mark.claw) {
        this.ground.scratch(mark.x, mark.z, mark.yaw, t, mark.side);
        if (t < 0.27 && !reduced)
          for (let j = 0; j < 3; j++) {
            const angle = mark.yaw + 2 * j + 0.4;
            this.piece(
              mark.x + Math.sin(angle) * t,
              0.018 + t * (1.2 + j * 0.31) - 5 * t * t,
              mark.z + Math.cos(angle) * t,
              0.026,
              0.03,
              0.022,
              angle,
              0xbf7841,
              t * 12,
            );
          }
      } else this.ground.paw(mark.x, mark.z, mark.yaw, t);
    }
    if (world.mobilityBoostRemaining && !reduced) {
      const { x: dx, y: dz } = world.windDirection;
      const speed = Math.min(1, world.windSpeed / 13);
      const dungeon = world.getActiveEnemyRuntime()?.dungeon;
      this.sandTravel += dt * (0.83 + speed * 3.4);
      if (speed > 0.04)
        for (let i = 0; i < GUST_COUNT; i++) {
          const side = i % 2 ? 1 : -1;
          const phase = (this.sandTravel * (0.66 + 0.53 * noise(i + 16)) + noise(i + 72)) % 1;
          const ahead = 4.82 - 5.39 * phase;
          const width = side * (0.29 + noise(i + 2) * 0.74 + 0.28 * phase);
          const x = viewer.x + dx * ahead + dz * width,
            z = viewer.z + dz * ahead - dx * width;
          let size = (0.47 + 0.57 * noise(i)) * Math.sin(phase * Math.PI) * (0.46 + speed);
          for (const a of actors) {
            const dx = a.position.x - x;
            if (Math.abs(dx) >= 1.12 || a.defeated) continue;
            const dz = a.position.z - z;
            if (Math.abs(dz) >= 1.12) continue;
            size *= smoothstep(0.36, 1.12, Math.sqrt(dx * dx + dz * dz));
            if (size < 0.03) break;
          }
          if (
            size < 0.03 ||
            (dungeon && !hasGridLineOfSight(dungeon, viewer, { x, z }, WORLD_TILE_SIZE))
          )
            continue;
          this.ground.gust(x, z, dx, dz, side, i, size, 0.48 + 0.49 * speed);
          for (let j = 0; j < 2; j++) {
            const q = noise(i * 7 + j),
              w = (0.021 + 0.046 * q) * size;
            this.piece(
              x + dz * side * q * 0.31 + dx * q,
              size * (0.055 + q * 0.34) * Math.sin(phase * Math.PI),
              z - dx * side * q * 0.31 + dz * q,
              w,
              w * 0.77,
              w * 0.9,
              i,
              0xa37a4e,
              phase * 14,
            );
          }
        }
    }
    if (slow) {
      const elapsed = SLOW_CURSE_DURATION_SECONDS - world.slowCurseRemaining;
      const life = smoothstep(0.11, 0.4, elapsed) * smoothstep(0, 0.77, world.slowCurseRemaining);
      const radiusAt = (a: number) =>
        2.46 +
        0.23 * Math.sin(a * 7 + elapsed * 0.6 * motion) +
        0.16 * Math.cos(a * 13) +
        0.075 * Math.sin(a * 27);
      const delta = tau / 148;
      let radius = radiusAt(0);
      for (let j = 0; j < 148; j++) {
        const next = radiusAt((j + 1) * delta);
        this.ground.lip(viewer.x, viewer.z, j * delta, radius, next, delta, life);
        radius = next;
      }
      for (let i = 0; i < 49; i++) {
        const bx = Math.floor(viewer.x) + (i % 7) - 3,
          bz = Math.floor(viewer.z) + Math.floor(i / 7) - 3,
          seed = bx * 17 + bz * 61;
        const x = bx + noise(seed) * 0.87,
          z = bz + noise(seed + 18) * 0.87;
        const r = Math.hypot(x - viewer.x, z - viewer.z);
        if (r > 2.21) continue;
        const t = (elapsed * 0.61 * motion + noise(seed + 25)) % 1;
        const radius =
          (0.057 + 0.131 * noise(bx * 7 + bz)) *
          (1 - smoothstep(1.78, 2.21, r)) *
          smoothstep(0, 0.46, t) *
          life;
        if (radius < 0.005) continue;
        const blow = smoothstep(0.64, 0.72, t);
        const y = radius * (0.33 + 0.52 * t) * (1 - blow);
        if (blow < 1) {
          this.shell(x, 0.012, z, seed, radius, y, radius, 0x241829);
          this.shell(
            x - 0.23 * radius,
            y + 0.009,
            z + 0.16 * radius,
            seed,
            0.29 * radius,
            0.003,
            0.083 * radius,
            0xa07858,
            0,
            0.68,
          );
        } else this.shell(x, 0.031, z, seed, radius, 0.013, radius, 0x060309);
        this.ground.crater(x, z, radius * (1 + 0.47 * blow), smoothstep(0.69, 1, t));
      }
      const pace = Math.min(1, world.windSpeed / 2.6) * motion;
      this.pull += pace * dt * 2.1;
      for (let i = 0; i < 5; i++) {
        const u = (this.pull + i * 0.384) % 1,
          angle = i * 2.4;
        const dx = Math.sin(angle),
          dz = Math.cos(angle);
        if (pace > 0.06)
          this.ground.tar(
            viewer.x + dx * 1.17,
            viewer.z + dz * 1.17,
            -dx * u * 0.65,
            -dz * u * 0.65,
            0.22 * pace * Math.sin(Math.PI * u),
            angle,
            u,
          );
      }
    }
  }
  update(
    dt: number,
    viewer: WorldPoint,
    swarm: boolean,
    ward: number,
    reduced: boolean,
    actors: readonly Actor[],
    world: DungeonWorld,
  ) {
    // Keep both batches present for the warmup draw. Frames can run
    // while the renderer is still awaiting its asynchronous compile.
    if (this.warming) return;
    this.count = this.sparks.count = 0;
    this.carapaces = 0;
    if (this.ironTime < 1.08) this.ironTime += dt;
    for (const part of this.jaws) part.visible = this.ironTime < 1.08;
    if (this.ironTime < 1.08) this.teeth(this.ironTime, reduced);
    if (swarm) {
      if (!this.swarmTime) {
        this.nest.x = viewer.x;
        this.nest.z = viewer.z;
      }
      const chase = 1 - Math.exp(-dt * 1.62);
      this.nest.x += (viewer.x - this.nest.x) * chase;
      this.nest.z += (viewer.z - this.nest.z) * chase;
    }
    this.swarmTime = swarm ? this.swarmTime + dt : 0;
    if (swarm) {
      this.flight = !reduced && world.windSpeed > 8 && this.flight > 0.9 ? 0 : this.flight + dt;
      this.beetles(viewer, this.swarmTime * (reduced ? 0.12 : 1), actors, world, reduced);
    }
    if (!reduced && ward > 14) this.chips(viewer, LUMINOUS_WARD_DURATION_SECONDS - ward);
    this.ground.begin();
    this.airborne(dt, world, viewer, reduced);
    this.eruption(dt, reduced, world.phoenixAge, viewer);
    this.hoard(world, reduced);
    this.traces(dt, viewer, actors, world, reduced);
    this.ground.end();
    this.shells.visible = this.carapaces > 0;
    if (this.carapaces) {
      this.shells.count = this.carapaces;
      this.shells.instanceMatrix.clearUpdateRanges();
      this.shells.instanceMatrix.addUpdateRange(0, this.carapaces * 16);
      this.shells.instanceColor!.clearUpdateRanges();
      this.shells.instanceColor!.addUpdateRange(0, this.carapaces * 3);
      this.shells.instanceMatrix.needsUpdate = true;
      this.shells.instanceColor!.needsUpdate = true;
    }
    this.sparks.visible = this.sparks.count > 0;
    if (this.sparks.visible) {
      this.sparks.instanceMatrix.needsUpdate = true;
      this.sparks.instanceColor!.needsUpdate = true;
    }
    this.mesh.visible =
      this.sparks.visible ||
      this.count > 0 ||
      this.carapaces > 0 ||
      this.fragments.mesh.visible ||
      this.ground.mesh.visible;
    this.mesh.count = this.count;
    if (!this.count) return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
    this.mesh.instanceColor!.clearUpdateRanges();
    this.mesh.instanceColor!.addUpdateRange(0, this.count * 3);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.fragments.dispose();
    this.ground.dispose();
    this.ironMap.dispose();
    for (const part of this.jaws) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.sparks.dispose();
    this.sparks.geometry.dispose();
    this.shells.dispose();
    this.shells.geometry.dispose();
    this.shells.material.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
