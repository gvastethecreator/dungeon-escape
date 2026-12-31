import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import { markDrawnRange } from "./DrawRange";
import { gateCurrent, spacing } from "./GateCurrent";
import type { GateRhythm } from "./GateRhythm";
import { gateRoute } from "./GatePassage";

// Carry light along the same connected floor as the compass. A wall between
// two nearby rooms can put their wave fronts several seconds apart.
const smooth = THREE.MathUtils.smoothstep;
const upstream = 4;
const reach = 10 + upstream;
const cuts = 18;
const sparks = 6;
// Keep room for both sides of a fork and an interrupted turn in the same draw.
const capacity = 3 * reach;
const strips = cuts * 2 + 12;
const spans = capacity * (strips + sparks);
const crossing = 0.4;
type Stretch = {
  cell: number;
  next: number;
  active: boolean;
  level: number;
  origin: number;
  outgoing: boolean;
  tip: number;
  end: number;
};

// Reveal towards the gate. Reversing a turn retraces the same envelope.
function brightness(edge: Stretch, depth: number) {
  if (edge.level === crossing) return 1;
  const travel = THREE.MathUtils.clamp((edge.origin - depth) * 0.046, 0, 0.2);
  const delay = edge.outgoing ? 0.2 - travel : travel;
  return smooth(edge.level, delay, delay + 0.2);
}
const profile = [-1, -0.17, 0, 0.17, 1];

export class EscapeLight {
  private readonly distance: Int32Array;
  private readonly route: Int32Array;
  private readonly exit: number;
  private readonly surface: number;
  private readonly front: number;
  private originDistance = 0;
  readonly tint = new THREE.Color();
  readonly crest = new THREE.Vector3();
  flash = 0;
  private readonly arrival: Float32Array;
  private readonly bounce: Float32Array;
  private readonly position = new THREE.BufferAttribute(new Float32Array(spans * 30), 3);
  private readonly color = new THREE.BufferAttribute(new Float32Array(spans * 30), 3);
  private readonly along = new Float32Array(spans);
  private readonly thread = new Float32Array(spans);
  private readonly spine = new Uint16Array(capacity * cuts);
  private path: Stretch[] = [];
  private lastTime = 0;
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
    const { front, distances } = gateRoute(dungeon);
    // The iron bars across the kiln stand 82 mm above the stone.
    this.surface = dungeon.options.biome === "molten" ? 0.09 : 0.042;
    this.distance = distances;
    this.route = new Int32Array(distances.length).fill(-1);
    this.front = front.y * dungeon.width + front.x;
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
    // Water and ice blend at order 2 without writing depth. Composite the
    // current above them, still depth-tested against pillars and solid rims.
    mesh.renderOrder = 3;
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
        this.arrival[k] = depth;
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
        this.path.length = 0;
        this.mesh.geometry.setDrawRange(0, 0);
      }
      return;
    }
    const { width, height } = this.dungeon;
    const tileIndex =
      Math.floor(viewer.z / this.tile + height / 2) * width +
      Math.floor(viewer.x / this.tile + width / 2);
    const cell = tileIndex === this.exit ? this.front : tileIndex;
    if (this.start < 0) {
      this.start = time;
      // The last key can be on the other side of a very long floor.
      this.originDistance = this.distance[cell]! + 1;
      this.pace = Math.min(0.22, 2.25 / Math.max(1, this.distance[cell]!));
      this.tint.copy(gate.userData.tunnel.light);
      this.tint.multiplyScalar(0.8 / Math.max(0.35, this.tint.r, this.tint.g, this.tint.b));
      this.tint.addScalar(0.22);
      moved = true;
    }
    if (moved) this.window(origin.x, origin.y);
    const rhythm: GateRhythm = gate.userData.rhythm;
    const flow = calm ? 0 : rhythm.flow;
    const pulse = calm ? 0 : rhythm.strength;
    const t = calm ? Infinity : time - this.start;
    const { r, g, b } = this.tint;
    for (let k = 0; k < this.bounce.length; k++) {
      const base = this.bounce[k]!;
      if (!base) continue;
      const depth = this.arrival[k]!;
      const age = t - Math.max(0, this.originDistance - depth) * this.pace;
      if (age <= 0) continue;
      const returnLight =
        base * (0.45 + 0.39 * pulse + 0.59 * gateCurrent(depth * this.tile, flow));
      const gain =
        age >= 0.87
          ? returnLight
          : smooth(age, 0, 0.09) * (returnLight + 72 * (1 - smooth(age, 0.12, 0.87)));
      data[k * 4] = gain * r;
      data[k * 4 + 1] = gain * g;
      data[k * 4 + 2] = gain * b;
    }

    const dt = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    let redraw = false;
    for (const edge of this.path) {
      edge.level = calm
        ? edge.active
          ? crossing
          : 0
        : THREE.MathUtils.clamp(edge.level + (edge.active ? dt : -dt), 0, crossing);
      if (!edge.active && !edge.level) redraw = true;
    }
    if (cell !== this.cell) {
      this.trace(cell, calm || !this.path.length);
      redraw = true;
    }
    if (redraw) {
      this.path = this.path.filter((edge) => edge.active || edge.level > 0);
      this.draw();
    }
    const depthAtEye = this.viewerDepth(viewer);
    const fade = smooth(time - this.start, 0, calm ? 0.01 : 0.38);
    // A single travelling air light accompanies the first surge only.
    // Subsequent pulses use the continuous floor grid, never a nearest-wave switch.
    let nearest = 16;
    for (let i = 0; i < this.count; i++) {
      const edge = this.path[Math.floor(i / strips)]!;
      const dist = this.along[i]!;
      const age = t - Math.max(0, this.originDistance - dist) * this.pace;
      const front = smooth(age, 0, 0.14) * (1 - smooth(age, 0.14, 0.62));
      const near = 1 - smooth(dist, 0, 5);
      const width = this.thread[i]!;
      const first = i * 10;
      for (let end = 0; end < 2; end++) {
        const depth = dist - end / cuts;
        const tail = this.taper(depth, depthAtEye, edge.tip);
        const light = fade * brightness(edge, depth);
        const wave = gateCurrent(depth * this.tile, flow);
        const strength =
          light * tail * width * (1 + 0.57 * near) * (0.32 + 0.43 * pulse + 2.85 * wave + front);
        const j = first + 5 * end;
        const halo = strength * tail * tail * (0.16 + 0.22 * wave);
        this.color.setXYZ(j + 1, halo * r, halo * g, halo * b);
        this.color.setXYZ(j + 3, halo * r, halo * g, halo * b);
        const core = strength * (0.91 + 0.37 * wave);
        this.color.setXYZ(j + 2, core * (r + 0.28), core * (g + 0.17), core * (b + 0.07));
        if (end || !front || width < 0.9) continue;
        const distance = Math.hypot(
          viewer.x - this.position.getX(j + 2),
          viewer.z - this.position.getZ(j + 2),
        );
        const flash = front * light * tail;
        const cost = distance + 4 * (1 - flash);
        if (cost < nearest && flash > 0) {
          nearest = cost;
          this.flash = flash;
          this.crest.fromBufferAttribute(this.position, j + 2);
          this.crest.y = 0.38;
        }
      }
    }
    const tails = calm ? 0 : this.motes(flow, fade, pulse, viewer, depthAtEye);
    const visible = this.count + tails;
    this.mesh.geometry.setDrawRange(0, visible * 24);
    if (visible) {
      if (redraw || tails) markDrawnRange(this.position, visible * 10);
      markDrawnRange(this.color, visible * 10);
    }
  }

  // Each ember follows the actual fracture through corners. Use the same
  // prewarmed draw as the floor, with a raised centre and transparent wings.
  private motes(
    flow: number,
    fade: number,
    pulse: number,
    viewer: THREE.Vector3Like,
    depthAtEye: number,
  ) {
    const { position: p, color: c, tint } = this;
    let count = 0;
    for (let i = 0; i < this.path.length * sparks; i++) {
      const lane = i % sparks;
      const seed = lane * 37.73;
      // One train per lane. A tile is shorter than the pulse spacing.
      const n = Math.floor(i / sparks);
      const edge = this.path[n]!;
      const start = (this.distance[edge.cell]! + 1) * this.tile;
      const phase = 0.09 * lane - (flow % 1);
      const at = (Math.floor(start / spacing - phase) + phase) * spacing;
      const index = ((start - at) * cuts) / this.tile;
      if (index < 0 || index >= cuts) continue;
      const part = this.spine[n * cuts + Math.floor(index)]! * 10 + 2;
      const u = index % 1;
      const lift = 0.5 + 0.5 * Math.sin(at * 3.24 + seed);
      const x =
        THREE.MathUtils.lerp(p.getX(part), p.getX(part + 5), u) + 0.12 * Math.sin(at * 2.41 + seed);
      const z =
        THREE.MathUtils.lerp(p.getZ(part), p.getZ(part + 5), u) + 0.12 * Math.cos(at * 1.95 + seed);
      const y = this.surface + 0.036 + lift * (0.055 + lane * 0.046);
      const radius = (0.032 + 0.016 * lift) * (lane === 0 ? 1.6 : 1);
      const power =
        fade *
        (1.1 + 1.6 * pulse + lift) *
        (1.7 - lane * 0.25) *
        smooth(at - edge.end * this.tile, 0, 0.45) *
        brightness(edge, at / this.tile) *
        this.taper(at / this.tile, depthAtEye, edge.tip);
      // Fold the strip into a small diamond fan facing the player.
      const size = radius / Math.max(0.01, Math.hypot(viewer.x - x, viewer.z - z));
      const dx = size * (viewer.z - z),
        dz = size * (x - viewer.x);
      const j = (this.count + count++) * 10;
      for (let k = 0; k < 5; k++) {
        const side = k === 1 ? 1 : k === 3 ? -1 : 0;
        const up = k === 2 ? -1 : side ? 0 : 1;
        p.setXYZ(j + k, x + dx * side, y + up * radius * 1.4, z + dz * side);
        p.setXYZ(j + 5 + k, x, y, z);
        c.setXYZ(j + k, 0, 0, 0);
        c.setXYZ(
          j + 5 + k,
          power * (tint.r + 0.32),
          power * (tint.g + 0.21),
          power * (tint.b + 0.12),
        );
      }
    }
    return count;
  }

  // Interpolate the same distance field between cell centres. Ignore walls,
  // so the tail follows the viewer continuously even at a right-angle turn.
  private viewerDepth(viewer: THREE.Vector3Like) {
    const { width, height } = this.dungeon;
    const x = viewer.x / this.tile + (width - 1) / 2;
    const z = viewer.z / this.tile + (height - 1) / 2;
    const col = Math.floor(x),
      row = Math.floor(z);
    let weight = 0,
      sum = 0;
    for (let i = 0; i < 4; i++) {
      const u = col + (i & 1),
        v = row + (i >> 1);
      const cell = u + v * width;
      const depth = cell === this.exit ? 0 : this.distance[cell]! + 1;
      if (depth <= 0 && cell !== this.exit) continue;
      const w = (1 - Math.abs(x - u)) * (1 - Math.abs(z - v));
      sum += w * depth;
      weight += w;
    }
    return weight ? sum / weight : 0;
  }

  private taper(depth: number, eye: number, tip: number) {
    // Let the halo die before the core. Even a short dead end fades to a point.
    return (1 - smooth(depth - eye, 1.45, upstream - 1)) * smooth(tip - depth, 0, 0.62);
  }

  // Cache one connected cell per distance, preserving the selected fork when
  // walking back over equal-length alternatives. Extend straight when possible.
  private neighbor(cell: number, depth: number, straight: number) {
    const width = this.dungeon.width;
    const saved = this.route[depth]!;
    const delta = Math.abs(saved - cell);
    if (saved >= 0 && (delta === 1 || delta === width)) return saved;
    const d = this.distance;
    if (d[straight] === depth) return straight;
    if (d[cell - 1] === depth) return cell - 1;
    if (d[cell + 1] === depth) return cell + 1;
    if (d[cell - width] === depth) return cell - width;
    if (d[cell + width] === depth) return cell + width;
    return -1;
  }

  private trace(cell: number, instant: boolean) {
    this.cell = cell;
    const d = this.distance;
    const depth = d[cell]!;
    if (depth < 0) {
      this.path.length = 0;
      return;
    }
    this.route[depth] = cell;
    let toward = depth === 0 ? this.exit : this.neighbor(cell, depth - 1, -1);
    for (let i = 1; i <= upstream; i++) {
      const back = this.neighbor(cell, depth + i, 2 * cell - toward);
      if (back < 0) break;
      this.route[depth + i] = back;
      toward = cell;
      cell = back;
    }
    const tip = d[cell]! + 1;
    const end = Math.max(0, tip - reach);
    const path: Stretch[] = [];
    for (let n = 0; n < reach && cell !== this.exit; n++) {
      const left = d[cell]! - 1;
      const next = left < 0 ? this.exit : this.neighbor(cell, left, -1);
      if (next < 0) break;
      if (left >= 0) this.route[left] = next;
      // Match directed edges, not distance alone: equal-depth branches can
      // be on opposite sides of a wall. Common stones stay at full strength.
      const index = this.path.findIndex((edge) => edge.cell === cell && edge.next === next);
      const edge =
        index < 0
          ? { cell, next, level: 0, origin: depth + 2, outgoing: false, active: true, tip, end }
          : this.path.splice(index, 1)[0]!;
      if (instant) edge.level = crossing;
      edge.active = true;
      edge.tip = tip;
      edge.end = end;
      path.push(edge);
      cell = next;
    }
    if (!instant)
      for (const edge of this.path) {
        // Mirror the new front at each depth. An interrupted stretch keeps
        // its original ramp, so it reverses from the exact visible intensity.
        if (edge.active && edge.level === crossing) {
          edge.origin = depth + 2;
          edge.outgoing = true;
        }
        edge.active = false;
        if (edge.level > 0 && path.length < capacity) path.push(edge);
      }
    this.path = path;
  }

  // Deterministic fractures remain rooted in the same stones as the camera moves.
  private draw() {
    this.count = 0;
    const d = this.distance;
    const { width, height } = this.dungeon;
    let previous = -1,
      vein = -1,
      length = 0,
      last = -1;
    for (const { cell, next } of this.path) {
      if (cell !== last) previous = vein = -1;
      last = next;
      const x = ((cell % width) + 0.5 - width / 2) * this.tile;
      const z = (Math.floor(cell / width) + 0.5 - height / 2) * this.tile;
      const dx = (next % width) - (cell % width);
      const dz = Math.floor(next / width) - Math.floor(cell / width);
      let vx = x,
        vz = z;
      let px = x,
        pz = z;
      for (let j = 1; j <= cuts; j++) {
        const u = j / cuts;
        const phase = cell * 11.73 + j * 47.89;
        const offset =
          (0.039 * Math.sin(phase) +
            0.21 * Math.sin(cell * 5.7 + u * 7.4) +
            0.07 * Math.sin(u * 14.8)) *
          Math.sin(u * Math.PI);
        const run = u * this.tile;
        const qx = x + dx * run - dz * offset;
        const qz = z + dz * run + dx * offset;
        const distance = d[cell]! + 1 - u + 1 / cuts;
        this.spine[length++] = this.count;
        previous = this.cut(
          px,
          pz,
          qx,
          qz,
          distance,
          0.205 + 0.065 * Math.sin(phase * 0.41),
          previous,
        );
        const veinOffset = Math.sin(u * Math.PI) * (0.11 + 0.14 * Math.cos(cell + u * 10));
        const wx = qx - dz * veinOffset,
          wz = qz + dx * veinOffset;
        vein = this.cut(vx, vz, wx, wz, distance, 0.077, vein, 0.43);
        vx = wx;
        vz = wz;
        if (j === 3 || j === 9 || j === 15) {
          const sign = Math.sin(phase) > 0 ? 1 : -1;
          let bx = qx,
            bz = qz;
          let fork = -1;
          for (let f = 0; f < 4; f++) {
            const step = 0.12 + 0.12 * Math.sin(phase + f * 8);
            const side = sign * (0.22 - f * 0.04);
            const tx = bx + dx * step - dz * side;
            const tz = bz + dz * step + dx * side;
            fork = this.cut(
              bx,
              bz,
              tx,
              tz,
              distance - (f + 1) / cuts,
              0.086 - 0.022 * f,
              fork,
              0.6 - f * 0.14,
            );
            bx = tx;
            bz = tz;
          }
        }
        px = qx;
        pz = qz;
      }
    }
  }

  private cut(
    x: number,
    z: number,
    tx: number,
    tz: number,
    distance: number,
    width: number,
    previous: number,
    strength = 1,
  ) {
    const dx = tx - x,
      dz = tz - z;
    const tip = smooth(this.path[Math.floor(this.count / strips)]!.tip - distance, 0, 0.55);
    const scale = (width * tip) / Math.hypot(dx, dz);
    const start = this.count * 10;
    this.thread[this.count] = strength;
    this.along[this.count++] = distance;
    // A previously moving ember may now be part of the static vein.
    for (const i of [0, 4, 5, 9]) this.color.setXYZ(start + i, 0, 0, 0);
    for (let j = 0; j < 5; j++) {
      const side = scale * profile[j]!;
      let ax = x - dz * side,
        az = z + dx * side;
      // Share the joint across a turn so the soft edges never overlap.
      if (previous >= 0) {
        ax = (ax + this.position.getX(previous + j)) * 0.5;
        az = (az + this.position.getZ(previous + j)) * 0.5;
        this.position.setXYZ(previous + j, ax, this.surface, az);
      }
      this.position.setXYZ(start + j, ax, this.surface, az);
      this.position.setXYZ(start + j + 5, tx - dz * side, this.surface, tz + dx * side);
    }
    return start + 5;
  }
}
