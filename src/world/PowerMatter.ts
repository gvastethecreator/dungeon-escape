import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { WorldPoint } from "../dungeon/gridCollision";
import type { ResidentEnemyRuntime } from "./ResidentEnemyRuntime";
import { EnemyPathField } from "./EnemyPathField";
import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import { FRENZY_CURSE_DURATION_SECONDS } from "../game/FrenzyCurse";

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
  // Keep the translucent ink in the map's depth pass. The swarm can also
  // render directly to the canvas, so its shadows belong with the shells.
  private readonly inkSpots = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, vertexColors: true }),
    36 * 24 * 2,
  );
  private drops = 0;
  private readonly shells = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 5),
    new THREE.MeshStandardMaterial({ metalness: 0.26, roughness: 0.205 }),
    96 * 17,
  );
  private carapaces = 0;
  private readonly die = new THREE.Object3D();
  private readonly tone = new THREE.Color();
  private readonly path: WorldPoint[] = [];
  private readonly ironMap = scaledIron();
  private readonly jaws = [jaw(true, this.ironMap), jaw(false, this.ironMap)];
  private readonly anvil = new THREE.Vector3();
  readonly scratchOrigin = new THREE.Vector3();
  private lastRake = -1;
  private angle = 0;
  private ironTime = 2;
  private mapTime = 2;
  private swarmTime = 0;
  private nest = { x: 0, z: 0 };
  private count = 0;
  private warming = false;
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  constructor() {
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
      256,
    );
    this.shells.frustumCulled = false;
    this.shells.setColorAt(0, this.tone);
    this.shells.count = 1;
    const wash = new Float32Array(this.inkSpots.geometry.attributes.position!.count * 4).fill(1);
    for (let i = 7; i < wash.length; i += 4) wash[i] = 0.28;
    this.inkSpots.geometry.setAttribute("color", new THREE.BufferAttribute(wash, 4));
    this.inkSpots.frustumCulled = false;
    this.inkSpots.setColorAt(0, this.tone);
    this.inkSpots.count = 1;
    this.mesh.add(this.shells, this.inkSpots, ...this.jaws);
    this.mesh.name = "Relic fragments";
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tone);
    this.mesh.count = 1;
    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.warming = visible;
    if (visible) this.mesh.count = this.shells.count = this.inkSpots.count = 1;
    this.mesh.visible = visible;
    this.shells.visible = visible;
    this.inkSpots.visible = visible;
    for (const part of this.jaws) part.visible = visible;
  }
  reset() {
    this.ironTime = this.mapTime = 2;
    this.swarmTime = 0;
    this.lastRake = -1;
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
  trace(player: WorldPoint, goal: WorldPoint, runtime: ResidentEnemyRuntime, tileSize: number) {
    // Follow the actual open lanes around pillars and chest colliders.
    const flow = new EnemyPathField(runtime.dungeon, tileSize, runtime.colliders);
    flow.aimAt(goal);
    this.path.length = 0;
    let p = { x: player.x, z: player.z };
    this.path.push(p);
    while (this.path.length < 36) {
      const next = { x: 0, z: 0 };
      if (!flow.nextStepInto(p, next)) break;
      this.path.push(next);
      p = next;
    }
    this.mapTime = 0;
  }
  private blot(x: number, z: number, w: number, angle: number, color: number, elongation = 1) {
    this.die.position.set(x, 0.004, z);
    this.die.rotation.set(0, angle, 0);
    this.die.scale.set(w, 1, w * elongation);
    this.die.updateMatrix();
    this.inkSpots.setMatrixAt(this.drops, this.die.matrix);
    this.inkSpots.setColorAt(this.drops++, this.tone.setHex(color));
  }
  private ink(t: number) {
    const dry = 1 - smoothstep(1.02, 1.75, t);
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1]!,
        b = this.path[i]!,
        prev = this.path[i - 2];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const turn = prev && Math.abs((a.x - prev.x) * dz - (a.z - prev.z) * dx) > 0.01;
      const angle = Math.atan2(dx, dz);
      for (let j = 0; j < 24; j++) {
        const u = j / 24,
          id = i * 24 + j;
        const age = t - 0.11 - (i - 1 + u) * 0.065;
        if (age < 0) return;
        const bend =
          (0.13 * Math.sin(id * 0.147) + 0.064 * Math.sin(id * 0.047) + 0.028 * noise(id)) *
          Math.sin(Math.PI * u);
        const x = a.x + dx * u + dz * bend,
          z = a.z + dz * u - dx * bend;
        const w =
          dry *
          (0.044 +
            0.041 * noise(id) +
            0.028 * Math.sin(id * 0.34) +
            (turn ? 0.11 * Math.exp(-u * 8) : 0));
        this.blot(
          x,
          z,
          w,
          angle,
          age < 0.021 ? 0xffc674 : noise(id + 24) > 0.82 ? 0x674023 : 0x482815,
          1.27,
        );
        const side = noise(id + 33) - 0.5;
        if (noise(id + 11) > 0.57)
          this.blot(
            x + dz * side * 0.52,
            z - dx * side * 0.52,
            w * 0.36,
            angle + side * 2.6,
            0x774329,
            1.36,
          );
      }
    }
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
  private beetles(player: WorldPoint, time: number) {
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
      const x = player.x + dx + near * turn * 0.73 * Math.cos(theta);
      const z = player.z + dz - near * turn * 0.73 * Math.sin(theta);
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
  private chips(view: WorldPoint, ward: number, frenzy: number) {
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
      const t = (frenzy % 1.6) - 0.087 * (i % 3) - 0.12 * noise(i);
      if (t > 0 && t < 0.55 && frenzy < 16) {
        const k = Math.floor(frenzy / 1.6) * 0.34 + (Math.floor(i / 17) * Math.PI) / 2;
        const lateral = ((i % 3) - 1) * 0.245 + noise(i + 3) * 0.13 + t * Math.cos(i) * 0.88;
        const depth = 1.6 + noise(i + 6) * 2.65;
        const y = t * (1.1 + noise(i) * 3.7) - 8 * t * t;
        if (y > 0)
          this.piece(
            this.scratchOrigin.x + lateral * Math.cos(k) - depth * Math.sin(k),
            y,
            this.scratchOrigin.z - depth * Math.cos(k) - lateral * Math.sin(k),
            0.032,
            0.085,
            0.043,
            phase,
            0xcb694a,
            t * 12,
          );
      }
    }
  }
  update(
    dt: number,
    viewer: WorldPoint,
    swarm: boolean,
    ward: number,
    frenzy: number,
    reduced: boolean,
  ) {
    // Keep all three batches present for the warmup draw. Frames can run
    // while the renderer is still awaiting its asynchronous compile.
    if (this.warming) return;
    this.count = 0;
    this.carapaces = 0;
    this.drops = 0;
    if (this.ironTime < 1.08) this.ironTime += dt;
    for (const part of this.jaws) part.visible = this.ironTime < 1.08;
    if (this.ironTime < 1.08) this.teeth(this.ironTime, reduced);
    if (this.mapTime < 1.75) this.mapTime += dt;
    if (this.mapTime < 1.75) this.ink(this.mapTime);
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
    if (swarm) this.beetles(viewer, this.swarmTime * (reduced ? 0.12 : 1));
    const rake = frenzy > 0 ? Math.floor((FRENZY_CURSE_DURATION_SECONDS - frenzy) / 1.6) : -1;
    if (rake !== this.lastRake) {
      this.scratchOrigin.set(viewer.x, 0, viewer.z);
      this.lastRake = rake;
    }
    if (!reduced && (ward > 14 || frenzy > 0))
      this.chips(
        viewer,
        LUMINOUS_WARD_DURATION_SECONDS - ward,
        FRENZY_CURSE_DURATION_SECONDS - frenzy,
      );
    this.shells.visible = this.carapaces > 0;
    if (this.carapaces) {
      this.shells.count = this.carapaces;
      this.shells.instanceMatrix.needsUpdate = true;
      this.shells.instanceColor!.needsUpdate = true;
    }
    this.inkSpots.visible = this.drops > 0;
    if (this.drops) {
      this.inkSpots.count = this.drops;
      this.inkSpots.instanceMatrix.needsUpdate = true;
      this.inkSpots.instanceColor!.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0 || this.drops > 0 || this.carapaces > 0;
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
    this.ironMap.dispose();
    for (const part of this.jaws) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.inkSpots.dispose();
    this.inkSpots.geometry.dispose();
    this.inkSpots.material.dispose();
    this.shells.dispose();
    this.shells.geometry.dispose();
    this.shells.material.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
