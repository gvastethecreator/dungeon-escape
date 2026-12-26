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
    new THREE.MeshStandardMaterial({ metalness: 0.26, roughness: 0.205 }),
    96 * 17,
  );
  private carapaces = 0;
  private readonly die = new THREE.Object3D();
  private readonly tone = new THREE.Color();
  private readonly ironMap = scaledIron();
  private readonly jaws = [jaw(true, this.ironMap), jaw(false, this.ironMap)];
  private readonly anvil = new THREE.Vector3();
  private readonly fragments: SpriteFragments;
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
  private clock = 0;
  private pull = 0;
  private angle = 0;
  private ironTime = 2;
  private swarmTime = 0;
  private nest = { x: 0, z: 0 };
  private count = 0;
  private warming = false;
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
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
    this.shells.frustumCulled = false;
    this.shells.setColorAt(0, this.tone);
    this.shells.count = 1;
    this.mesh.add(this.fragments.mesh, this.shells, ...this.jaws);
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
    if (visible) this.mesh.count = this.shells.count = 1;
    this.mesh.visible = visible;
    this.shells.visible = visible;
    for (const part of this.jaws) part.visible = visible;
  }
  reset() {
    this.ironTime = 2;
    this.swarmTime = 0;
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
  ) {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    const i = this.count++;
    this.die.position.set(x, y, z);
    this.die.rotation.set(0, yaw, tilt, "YXZ");
    this.die.scale.set(sx, sy, sz);
    this.die.updateMatrix();
    this.mesh.setMatrixAt(i, this.die.matrix);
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
  ) {
    this.die.position.set(x, y, z);
    this.die.rotation.set(0, yaw, tilt, "YXZ");
    this.die.scale.set(w, h, length);
    this.die.updateMatrix();
    this.shells.setMatrixAt(this.carapaces, this.die.matrix);
    this.shells.setColorAt(this.carapaces++, this.tone.setHex(color));
  }
  private beetles(player: WorldPoint, time: number, actors: readonly Actor[]) {
    const emerge = smoothstep(0, 0.43, this.swarmTime);
    for (let i = 0; i < 96; i++) {
      // A cluster flows past either side of the boot. Keep individual steps
      // out of phase while neighbouring insects follow the same turn.
      const brood = i % 3,
        theta = 1.19 + (brood * tau) / 3 + time * 0.32;
      const run = time * 1.74 + brood * 2.4 + 0.55 * noise(i);
      const length = 2.54 + 1.41 * Math.cos(run) + 2.14 * noise(i);
      const lateral = (noise(i + 10) - 0.5) * 2.54 + 0.23 * Math.sin(time * 3 + i);
      const dx = this.nest.x - player.x + Math.sin(theta) * length + Math.cos(theta) * lateral;
      const dz = this.nest.z - player.z + Math.cos(theta) * length - Math.sin(theta) * lateral;
      const near = 1 - smoothstep(0.42, 2.24, Math.hypot(dx, dz));
      const turn = lateral < 0 ? -1 : 1;
      const yaw = theta + Math.PI + 0.31 * Math.sin(time * 4.1 + i) + near * turn * 1.67;
      const scale = (0.21 + 0.46 * noise(i + 20)) * emerge;
      let x = player.x + dx + near * turn * 0.73 * Math.cos(theta);
      let z = player.z + dz - near * turn * 0.73 * Math.sin(theta);
      for (const a of actors) {
        if (a.defeated) continue;
        const vx = x - a.position.x,
          vz = z - a.position.z;
        if (vx * vx + vz * vz > 0.87) continue;
        const r = Math.max(0.001, Math.hypot(vx, vz));
        const slide = ((1 - smoothstep(0.17, 0.93, r)) * 0.48) / r;
        x += slide * (vx + 0.28 * vz * turn);
        z += slide * (vz - 0.28 * vx * turn);
      }
      const c = Math.cos(yaw) * scale,
        s = Math.sin(yaw) * scale;
      this.shell(x, 0.002, z, yaw, 0.106 * scale, 0.003, 0.169 * scale, 0x010103);
      this.shell(x, 0.069 * scale, z, yaw, 0.092 * scale, 0.065 * scale, 0.132 * scale, 0x20191a);
      this.shell(
        x + s * 0.123,
        0.073 * scale,
        z + c * 0.123,
        yaw,
        0.069 * scale,
        0.058 * scale,
        0.064 * scale,
        0x292628,
      );
      const shellColor = i % 3 === 0 ? 0x323338 : i % 3 === 1 ? 0x24273b : 0x273831;
      for (let side = -1; side <= 1; side += 2) {
        this.shell(
          x + c * 0.044 * side,
          0.101 * scale,
          z - s * 0.044 * side,
          yaw,
          0.047 * scale,
          0.057 * scale,
          0.116 * scale,
          shellColor,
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
            0.083 * scale,
            kneeZ + side * Math.sin(bend) * 0.043 * scale,
            bend,
            0.069 * scale,
            0.013 * scale,
            0.014 * scale,
            0x473736,
            side * 0.49,
          );
          this.shell(
            kneeX + side * Math.cos(foot) * 0.031 * scale,
            0.052 * scale,
            kneeZ - side * Math.sin(foot) * 0.031 * scale,
            foot,
            0.077 * scale,
            0.012 * scale,
            0.011 * scale,
            0x392f2a,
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
  // Tension pulls a thin strand out of a wider pool. Sag is largest
  // immediately behind the paw, where the tar still touches the floor.
  private strand(x: number, z: number, dx: number, dz: number, height: number) {
    const length = Math.hypot(dx, dz);
    if (height < 0.015 || length > 0.86) return;
    const yaw = Math.atan2(-dz, dx);
    for (let i = 0; i < 4; i++) {
      const a = i / 4,
        b = a + 0.25,
        mid = a + 0.125;
      const rise = height * (b * b - a * a);
      const tilt = Math.atan2(rise, length * 0.25);
      const span = Math.hypot(rise, length * 0.25) + 0.009;
      const y = 0.016 + height * (a * a + b * b) * 0.5;
      const thick = 0.014 + 0.041 * (1 - mid) ** 3;
      this.piece(x + dx * mid, y, z + dz * mid, span, thick, thick * 1.45, yaw, 0x1c0c0b, tilt);
      this.piece(
        x + dx * mid,
        y + thick * 0.49,
        z + dz * mid,
        span,
        0.006,
        0.009,
        yaw,
        0xae755a,
        tilt,
        0.74,
      );
    }
  }
  private traces(
    dt: number,
    viewer: WorldPoint,
    actors: readonly Actor[],
    world: DungeonWorld,
    reduced: boolean,
  ) {
    this.clock += dt;
    if (
      !world.slowCurseRemaining &&
      !world.frenzyCurseRemaining &&
      !world.mobilityBoostRemaining &&
      !world.mirrorCurseRemaining &&
      !actors.some((a) => response(a).event) &&
      this.prints.every((p) => p.time >= 1.04)
    ) {
      this.fragments.begin();
      this.fragments.end();
      return;
    }
    const slow = world.slowCurseRemaining > 0;
    const fast = world.frenzyCurseRemaining > 0;
    const wind = world.mobilityBoostRemaining > 0;
    const mirror = world.mirrorCurseRemaining;
    const motion = reduced ? 0.12 : 1;
    let slot = 0;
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
      if (!a.defeated && mirror && slot < 3 && gap < 10 && gap > 0.1)
        this.fragments.mirror(a, viewer, mirror, slot++);
      if (
        !a.defeated &&
        ((slow && gap < 3.4) || (fast && gap < 10 && fx.coat.w > 0.08)) &&
        fx.speed > 0.18
      ) {
        const step = Math.floor(fx.stride / 0.46);
        if (step !== fx.lastFoot) {
          fx.lastFoot = step;
          const mark = this.prints[this.cursor++ % this.prints.length]!;
          const side = step % 2 ? 0.19 : -0.19;
          mark.time = 0;
          mark.yaw = yaw;
          mark.claw = fast;
          mark.paw = slow ? a : null;
          mark.side = side;
          mark.x = x + c * side;
          mark.z = z - sn * side;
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
            0.026 * (1 - age * 3),
            0.007 + 0.011 * noise(j),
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
      const sand = !ice && !fire && !blast;
      for (let i = 0; i < (sand ? 9 : 22); i++) {
        const seed = i + Math.floor(25 * a.phase),
          q = noise(seed),
          angle = i * 2.4;
        const age = t - 0.13 * q - (blast ? 0.35 : fire ? 0.44 * q : 0);
        if (age < 0) continue;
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
          this.strand(
            mark.x,
            mark.z,
            dx,
            dz,
            (0.16 + fx.offset.y) * Math.sin((t * Math.PI) / 0.49) * motion,
          );
        }
      }
      const w = 1 - smoothstep(0.32, 1.04, t);
      const c = Math.cos(mark.yaw),
        s = Math.sin(mark.yaw);
      for (let j = -1; j <= 1; j++) {
        const x = mark.x + c * j * 0.079,
          z = mark.z - s * j * 0.079;
        if (mark.claw) {
          const reach = (0.49 + 0.08 * j) * smoothstep(0, 0.115, t);
          this.piece(
            x - s * reach * 0.5,
            0.013,
            z - c * reach * 0.5,
            0.045 * w,
            0.018,
            reach,
            mark.yaw,
            0x180f0c,
          );
          this.piece(
            x - s * reach * 0.5 + 0.022 * c,
            0.024,
            z - c * reach * 0.5 - 0.022 * s,
            0.017 * w,
            0.012,
            reach,
            mark.yaw,
            0xff3a0e,
            0,
            2.1 * w,
          );
          if (t < 0.32 && !reduced)
            this.piece(
              x - s * t,
              0.06 + 1.67 * t - 5 * t * t,
              z - c * t,
              0.04,
              0.071,
              0.03,
              mark.yaw,
              0xd8834f,
              t * 10,
            );
        } else {
          this.piece(x, 0.016, z, 0.068 * w, 0.014, 0.14 + 0.038 * j, mark.yaw, 0x0c0608);
          this.piece(x, 0.027, z, 0.017 * w, 0.012, 0.076, mark.yaw, 0x694039);
        }
      }
    }
    if (slow) {
      const pace = Math.min(1, world.windSpeed / 3) * motion;
      this.pull += pace * dt * 2;
      for (let i = 0; i < 12; i++) {
        const u = (this.pull + noise(i)) % 1,
          angle = i * 2.4;
        const dx = Math.sin(angle),
          dz = Math.cos(angle),
          r = 1.45 + noise(i + 7) * 0.47;
        const stretch = u * 0.72;
        this.strand(
          viewer.x + dx * r,
          viewer.z + dz * r,
          -dx * stretch,
          -dz * stretch,
          pace * 0.21 * Math.sin(Math.PI * u),
        );
      }
    }
    if (wind) {
      const speed = Math.min(1, world.windSpeed / 9);
      for (let i = 0; i < 56; i++) {
        const u = (this.clock * (0.57 + speed) * motion + noise(i)) % 1,
          angle = i * 2.4;
        const r = 0.51 + u * (1.34 + speed * 1.28);
        const h = 0.04 + 0.36 * u * u * speed;
        this.piece(
          viewer.x + Math.sin(angle) * r,
          h,
          viewer.z + Math.cos(angle) * r,
          0.021,
          0.022,
          0.032 + speed * u * 0.19,
          angle,
          0xbb9763,
          0,
          (1 - u) * (0.42 + speed),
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
    this.count = 0;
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
    if (swarm) this.beetles(viewer, this.swarmTime * (reduced ? 0.12 : 1), actors);
    if (!reduced && ward > 14) this.chips(viewer, LUMINOUS_WARD_DURATION_SECONDS - ward);
    this.traces(dt, viewer, actors, world, reduced);
    this.shells.visible = this.carapaces > 0;
    if (this.carapaces) {
      this.shells.count = this.carapaces;
      this.shells.instanceMatrix.needsUpdate = true;
      this.shells.instanceColor!.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0 || this.carapaces > 0 || this.fragments.mesh.visible;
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
    this.ironMap.dispose();
    for (const part of this.jaws) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.shells.dispose();
    this.shells.geometry.dispose();
    this.shells.material.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
