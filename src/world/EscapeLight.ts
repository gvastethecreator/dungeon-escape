import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import { gateRoute } from "./GatePassage";

// Carry light along the same connected floor as the compass. A wall between
// two nearby rooms can put their wave fronts several seconds apart.
const smooth = THREE.MathUtils.smoothstep;
const reach = 10;
const cuts = 9;
const spans = reach * (cuts + 6);
const profile = [-1, -0.14, 0, 0.14, 1];
const energy = [0, 0.065, 1, 0.065, 0];

export class EscapeLight {
  private readonly distance: Int32Array;
  private readonly exit: number;
  readonly tint = new THREE.Color();
  readonly crest = new THREE.Vector3();
  flash = 0;
  private readonly arrival: Float32Array;
  private readonly bounce: Float32Array;
  private readonly position = new THREE.BufferAttribute(new Float32Array(spans * 30), 3);
  private readonly color = new THREE.BufferAttribute(new Float32Array(spans * 30), 3);
  private readonly along = new Float32Array(spans);
  private readonly mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  private start = -1;
  private cell = -1;
  private count = 0;
  private pace = 0;

  constructor(
    private readonly dungeon: DungeonData,
    private readonly tile: number,
    private readonly size: number,
    private readonly step: number,
    root: THREE.Group,
  ) {
    this.distance = gateRoute(dungeon).distances;
    this.exit = dungeon.exit.y * dungeon.width + dungeon.exit.x;
    this.arrival = new Float32Array(size * size);
    this.bounce = new Float32Array(size * size);
    // One prewarmed draw. Only rebuild the nearby forks on a tile crossing.
    const indices = new Uint16Array(spans * 24);
    for (let i = 0; i < spans; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 10 + j;
        indices.set([a, a + 1, a + 5, a + 5, a + 1, a + 6], i * 24 + j * 6);
      }
    const { mesh } = this;
    mesh.name = "Escape fissures";
    mesh.userData.warmupVariant = "escape-fissures";
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.material.forceSinglePass = true;
    mesh.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    mesh.geometry.setAttribute("position", this.position.setUsage(THREE.DynamicDrawUsage));
    mesh.geometry.setAttribute("color", this.color.setUsage(THREE.DynamicDrawUsage));
    mesh.geometry.setDrawRange(0, 0);
    root.add(mesh);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private window(left: number, top: number) {
    const { width, height } = this.dungeon;
    const ratio = this.step / this.tile;
    const x0 = left / this.tile + width * 0.5 + ratio * 0.5;
    const y0 = top / this.tile + height * 0.5 + ratio * 0.5;
    const d = this.distance;
    this.bounce.fill(0);
    for (let j = 1; j < this.size - 1; j++) {
      const y = y0 + j * ratio;
      const row = Math.floor(y);
      const dy = y - row - 0.5;
      for (let i = 1; i < this.size - 1; i++) {
        const x = x0 + i * ratio;
        const col = Math.floor(x);
        if (col < 0 || col >= width) continue;
        const cell = row * width + col;
        const here = d[cell] ?? -1;
        if (here < 0) continue;
        // Interpolate on open sides only. Give the wall foot a stronger
        // return than the centre of a room.
        const dx = x - col - 0.5;
        const a = d[cell + (dx > 0 ? 1 : -1)]!;
        const b = d[cell + (dy > 0 ? width : -width)]!;
        const depth =
          here +
          1 +
          (a >= 0 ? (a - here) * Math.abs(dx) : 0) +
          (b >= 0 ? (b - here) * Math.abs(dy) : 0);
        const edge = Math.max(a < 0 ? Math.abs(dx) : 0, b < 0 ? Math.abs(dy) : 0);
        const k = j * this.size + i;
        this.arrival[k] = depth * this.pace;
        this.bounce[k] = (39 + 76 * edge + 13 * Math.sin(x * 2.9 + y * 1.8)) * smooth(depth, 0, 3);
      }
    }
  }

  update(
    gate: THREE.Group | null,
    viewer: THREE.Vector3Like,
    time: number,
    calm: boolean,
    moved: boolean,
    origin: THREE.Vector3,
    data: Uint8ClampedArray,
  ) {
    this.flash = 0;
    if (!gate?.userData.charged) {
      if (this.start >= 0) {
        this.start = -1;
        this.cell = -1;
        this.mesh.geometry.setDrawRange(0, 0);
      }
      return;
    }
    const { width, height } = this.dungeon;
    const cell =
      Math.floor(viewer.z / this.tile + height / 2) * width +
      Math.floor(viewer.x / this.tile + width / 2);
    if (this.start < 0) {
      this.start = time;
      // The last key can be on the other side of a very long floor.
      this.pace = Math.min(0.22, 2.25 / Math.max(1, this.distance[cell]!));
      this.tint.copy(gate.userData.tunnel.light);
      this.tint.multiplyScalar(0.8 / Math.max(0.35, this.tint.r, this.tint.g, this.tint.b));
      this.tint.addScalar(0.22);
      moved = true;
    }
    if (moved) this.window(origin.x, origin.y);
    const t = calm ? Infinity : time - this.start - 1.48;
    const { r, g, b } = this.tint;
    for (let k = 0; k < this.bounce.length; k++) {
      const base = this.bounce[k]!;
      if (!base) continue;
      const age = t - this.arrival[k]!;
      if (age <= 0) continue;
      const gain =
        age >= 0.87 ? base : smooth(age, 0, 0.09) * (base + 184 * (1 - smooth(age, 0.12, 0.87)));
      data[k * 4] = gain * r;
      data[k * 4 + 1] = gain * g;
      data[k * 4 + 2] = gain * b;
    }

    if (cell !== this.cell) this.trace(cell);
    for (let i = 0; i < this.count; i++) {
      const dist = this.along[i]!;
      const age = t - dist * this.pace;
      const inward = calm ? 0 : Math.max(0, Math.cos(dist * 1.84 + t * 4.2)) ** 5;
      const echo = calm ? 0 : Math.max(0, Math.cos(dist * 1.84 - t * 3.8)) ** 6;
      const front = smooth(age, 0, 0.14) * (1 - smooth(age, 0.14, 0.62));
      if (front > this.flash) {
        this.flash = front;
        this.crest.fromBufferAttribute(this.position, i * 10 + 2);
        this.crest.y = 0.56;
      }
      const strength = smooth(age, 0, 0.23) * (0.55 + 1.82 * inward + 0.57 * echo) + front * 1.4;
      for (let j = 0; j < 10; j++) {
        const value = strength * energy[j % 5]!;
        this.color.setXYZ(i * 10 + j, value * (r + 0.35), value * (g + 0.2), value * (b + 0.08));
      }
    }
    this.color.needsUpdate = true;
  }

  // Deterministic fractures remain rooted in the same stones as the camera moves.
  private trace(cell: number) {
    this.cell = cell;
    this.count = 0;
    const d = this.distance;
    const { width, height } = this.dungeon;
    let previous = -1;
    for (let n = 0; n < reach && cell !== this.exit && d[cell]! >= 0; n++) {
      const left = d[cell]! - 1;
      const next =
        left < 0
          ? this.exit
          : d[cell - 1] === left
            ? cell - 1
            : d[cell + 1] === left
              ? cell + 1
              : d[cell - width] === left
                ? cell - width
                : cell + width;
      const x = ((cell % width) + 0.5 - width / 2) * this.tile;
      const z = (Math.floor(cell / width) + 0.5 - height / 2) * this.tile;
      const dx = (next % width) - (cell % width);
      const dz = Math.floor(next / width) - Math.floor(cell / width);
      let px = x,
        pz = z;
      for (let j = 1; j <= cuts; j++) {
        const u = j / cuts;
        const phase = cell * 11.73 + j * 47.89;
        const offset =
          (0.17 * Math.sin(phase) + 0.25 * Math.sin(phase * 0.15)) * Math.sin(u * Math.PI);
        const run = u * this.tile;
        const qx = x + dx * run - dz * offset;
        const qz = z + dz * run + dx * offset;
        const distance = d[cell]! + 1 - u;
        previous = this.cut(
          px,
          pz,
          qx,
          qz,
          distance,
          0.106 + 0.058 * Math.sin(phase * 0.41),
          previous,
        );
        if (j === 2 || j === 6) {
          const sign = Math.sin(phase) > 0 ? 1 : -1;
          let bx = qx,
            bz = qz;
          let fork = -1;
          for (let f = 0; f < 3; f++) {
            const step = 0.11 + 0.18 * Math.sin(phase + f * 8);
            const side = sign * (0.22 - f * 0.04);
            const tx = bx + dx * step - dz * side;
            const tz = bz + dz * step + dx * side;
            fork = this.cut(bx, bz, tx, tz, distance - 0.05 * f, 0.067 - 0.03 * f, fork);
            bx = tx;
            bz = tz;
          }
        }
        px = qx;
        pz = qz;
      }
      cell = next;
    }
    this.position.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.count * 24);
  }

  private cut(
    x: number,
    z: number,
    tx: number,
    tz: number,
    distance: number,
    width: number,
    previous: number,
  ) {
    const dx = tx - x,
      dz = tz - z;
    const scale = width / Math.hypot(dx, dz);
    const start = this.count * 10;
    this.along[this.count++] = distance;
    for (let j = 0; j < 5; j++) {
      const side = scale * profile[j]!;
      let ax = x - dz * side,
        az = z + dx * side;
      // Share the joint across a turn so the soft edges never overlap.
      if (previous >= 0) {
        ax = (ax + this.position.getX(previous + j)) * 0.5;
        az = (az + this.position.getZ(previous + j)) * 0.5;
        this.position.setXYZ(previous + j, ax, 0.024, az);
      }
      this.position.setXYZ(start + j, ax, 0.024, az);
      this.position.setXYZ(start + j + 5, tx - dz * side, 0.024, tz + dx * side);
    }
    return start + 5;
  }
}
