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

/** One depth-tested batch for small, solid details. Warm the same vertex
 * colours and instance attributes used during play, even in an empty room. */
export class PowerMatter {
  private readonly shells = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 12, 7),
    new THREE.MeshStandardMaterial({ metalness: 0.34, roughness: 0.31, emissive: 0x4c2115 }),
    96,
  );
  private carapaces = 0;
  private readonly die = new THREE.Object3D();
  private readonly tone = new THREE.Color();
  private readonly path: WorldPoint[] = [];
  private readonly anvil = new THREE.Vector3();
  readonly scratchOrigin = new THREE.Vector3();
  private lastRake = -1;
  private angle = 0;
  private ironTime = 2;
  private mapTime = 2;
  private swarmTime = 0;
  private nest = { x: 0, z: 0 };
  private count = 0;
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
      1600,
    );
    this.shells.frustumCulled = false;
    this.shells.setColorAt(0, this.tone);
    this.shells.count = 1;
    this.mesh.add(this.shells);
    this.mesh.name = "Relic fragments";
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tone);
    this.mesh.count = 1;
    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.mesh.visible = visible;
    this.shells.visible = visible;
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
  private ink(t: number) {
    // Split each visible step into a ragged quill stroke and a capillary fringe.
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1]!,
        b = this.path[i]!;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      for (let j = 0; j < 6; j++) {
        const id = i * 6 + j,
          u = (j + 0.5) / 6;
        const age = t - 0.11 - (i - 1 + u) * 0.065;
        if (age <= 0) continue;
        const wet = 1 - smoothstep(0.023, 0.39, age);
        const width = (0.057 + noise(id) * 0.092) * (1 - smoothstep(1.02, 1.75, t));
        const bend =
          0.104 * Math.sin(id * 0.65 + 0.4 * Math.sin(id * 0.47)) +
          0.111 * Math.sin(id * 0.21) +
          0.063 * noise(id);
        const slope = 0.091 * Math.cos(id * 0.65) + 0.018 * Math.cos(id * 0.21);
        const angle = Math.atan2(dx + dz * slope * 6, dz - dx * slope * 6);
        const x = a.x + dx * u + dz * bend,
          z = a.z + dz * u - dx * bend;
        this.piece(x, 0.006, z, width, 0.008, len * 0.25, angle, 0x170b0a);
        this.piece(
          x,
          0.013,
          z,
          width * 0.61,
          0.005,
          len * 0.235,
          angle,
          0x713816,
          0,
          0.39 + wet * 1.4,
        );
        this.piece(
          x + dz * 0.052,
          0.018,
          z - dx * 0.052,
          width * 0.23,
          0.004,
          len * 0.226,
          angle,
          0xffb869,
          0,
          0.14 + wet * 1.91,
        );
        if (noise(id + 5) > 0.43) {
          this.piece(
            x + 0.18 * Math.cos(id),
            0.005,
            z + 0.18 * Math.sin(id),
            width * 0.45,
            0.006,
            width * 0.74,
            angle,
            0x371810,
          );
          const spill = noise(id + 1) - 0.5;
          this.piece(
            x + dz * spill * 0.34,
            0.008,
            z - dx * spill * 0.34,
            width * 0.22,
            0.005,
            len * 0.21,
            angle + spill * 2.71,
            0x905626,
            0,
            0.21 + wet,
          );
        }
      }
    }
  }
  private teeth(t: number, reduce: boolean) {
    const { x, z } = this.anvil,
      c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const rise =
          smoothstep(0.018 + i * 0.042, 0.26 + i * 0.044, t) *
          (1 - smoothstep(0.59 + i * 0.042, 1.08, t));
        const clamp = smoothstep(0.34, 0.48, t);
        const offset = side * (0.98 - i * 0.055 - clamp * 0.54);
        const depth = i * 0.21 - 0.34;
        const xx = x + c * offset + s * depth,
          zz = z - s * offset + c * depth;
        const h = (1.56 - i * 0.24) * rise;
        this.piece(xx, h - 0.94, zz, 0.205, 1.88, 0.185, this.angle, 0x383438);
        this.piece(xx, h - 0.14, zz, 0.24, 0.24, 0.21, this.angle, 0x494545);
        this.piece(
          xx - side * c * 0.122,
          h - 0.086,
          zz + side * s * 0.122,
          0.22,
          0.129,
          0.185,
          this.angle,
          0x897e71,
        );
        this.piece(
          xx + s * 0.107,
          h - 0.15,
          zz + c * 0.107,
          0.069,
          0.069,
          0.036,
          this.angle,
          0xb29367,
          0.75,
        );
        this.piece(xx, h - 0.027, zz, 0.246, 0.025, 0.213, this.angle, 0x948679);
        for (let j = 0; j < 4; j++)
          this.piece(
            xx,
            h - 0.34 - j * 0.22,
            zz,
            0.23,
            0.048,
            0.208,
            this.angle,
            j === 0 ? 0x9d682b : 0x5b5758,
          );
      }
      if (!reduce)
        for (let i = 0; i < 19; i++) {
          const dt = t - 0.419 - noise(i) * 0.105;
          if (dt < 0 || dt > 0.39) continue;
          const reach = side * (0.44 + dt * (0.4 + noise(i + 4) * 3.2));
          this.piece(
            x + c * reach,
            1.24 + dt * (noise(i) * 4 - 1) - 7 * dt * dt,
            z - s * reach,
            0.026 + dt * 0.19,
            0.012,
            0.012,
            this.angle,
            0xffab4a,
            side * (i * 0.51 - dt * 6),
            4 - 9 * dt,
          );
        }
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
  ) {
    this.die.position.set(x, y, z);
    this.die.rotation.set(0, yaw, 0);
    this.die.scale.set(w, h, length);
    this.die.updateMatrix();
    this.shells.setMatrixAt(this.carapaces, this.die.matrix);
    this.shells.setColorAt(this.carapaces++, this.tone.setHex(color));
  }
  private beetles(player: WorldPoint, time: number) {
    // Three broods move across the floor. Bend the run around each boot.
    for (let i = 0; i < 32; i++) {
      const brood = i % 3,
        theta = (brood * tau) / 3 + time * 0.39;
      const length = 2.7 + 1.74 * Math.cos(time * 1.75 + brood * 2.4) + 1.64 * noise(i);
      const lateral = (noise(i + 10) - 0.5) * 2.6 + 0.28 * Math.sin(time * 3 + i);
      const dx = this.nest.x - player.x + Math.sin(theta) * length + Math.cos(theta) * lateral;
      const dz = this.nest.z - player.z + Math.cos(theta) * length - Math.sin(theta) * lateral;
      const near = 1 - smoothstep(1.3, 2.4, Math.hypot(dx, dz));
      const yaw = theta + Math.PI + 0.52 * Math.sin(time * 4.1 + i) + near * (i % 2 ? 1.9 : -1.9);
      const scale = (0.48 + 0.91 * noise(i + 20)) * smoothstep(0, 0.43, this.swarmTime);
      const x = player.x + dx + near * 0.54 * Math.sin(yaw),
        z = player.z + dz + near * 0.54 * Math.cos(yaw);
      const c = Math.cos(yaw) * scale,
        s = Math.sin(yaw) * scale;
      this.piece(x, 0.007, z, 0.224 * scale, 0.009, 0.33 * scale, yaw, 0x040204);
      this.shell(x, 0.078 * scale, z, yaw, 0.094 * scale, 0.081 * scale, 0.137 * scale, 0x381426);
      this.piece(
        x + s * 0.144,
        0.067 * scale,
        z + c * 0.144,
        0.119 * scale,
        0.098 * scale,
        0.108 * scale,
        yaw,
        0x23161e,
      );
      for (const side of [-1, 1]) {
        this.shell(
          x + c * 0.043 * side,
          0.108 * scale,
          z - s * 0.043 * side,
          yaw,
          0.047 * scale,
          0.055 * scale,
          0.111 * scale,
          i % 2 ? 0x853f18 : 0x433238,
        );
        this.piece(
          x + c * 0.092 * side + s * 0.208,
          0.102 * scale,
          z - s * 0.092 * side + c * 0.208,
          0.012 * scale,
          0.009 * scale,
          0.131 * scale,
          yaw + side * 0.73,
          0xc27939,
        );
        this.piece(
          x + c * 0.05 * side,
          0.157 * scale,
          z - s * 0.05 * side,
          0.013 * scale,
          0.011 * scale,
          0.106 * scale,
          yaw,
          0xc07b37,
        );

        this.piece(
          x + c * 0.043 * side + s * 0.187,
          0.086 * scale,
          z - s * 0.043 * side + c * 0.187,
          0.024 * scale,
          0.025 * scale,
          0.022 * scale,
          yaw,
          0xffbc54,
          0,
          2,
        );
        for (let leg = -1; leg <= 1; leg++) {
          const gait = Math.sin(time * 24 + leg * 3 + i) * side;
          const f = leg * 0.093 + 0.024 * gait;
          this.piece(
            x + c * side * 0.129 + s * f,
            0.064 * scale,
            z - s * side * 0.129 + c * f,
            0.123 * scale,
            0.016 * scale,
            0.017 * scale,
            yaw - side * (leg * 0.48 + 0.28 * gait),
            0x864124,
            side * 0.19,
          );
          this.piece(
            x + c * side * 0.187 + s * f * 1.27,
            0.042 * scale,
            z - s * side * 0.187 + c * f * 1.27,
            0.114 * scale,
            0.014 * scale,
            0.016 * scale,
            yaw - side * (leg * 0.42 + 0.23 * gait),
            0xb36b35,
            -side * 0.86,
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
    this.count = 0;
    this.carapaces = 0;
    if (this.ironTime < 1.1) this.teeth((this.ironTime += dt), reduced);
    if (this.mapTime < 1.75) this.ink((this.mapTime += dt));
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
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
    this.mesh.instanceColor!.clearUpdateRanges();
    this.mesh.instanceColor!.addUpdateRange(0, this.count * 3);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.shells.dispose();
    this.shells.geometry.dispose();
    this.shells.material.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
