import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import {
  fillShotgunPelletDirections,
  SHOTGUN_RANGE,
  SHOTGUN_PELLET_TRAVEL_SECONDS,
  type ShotgunVec3,
} from "../game/Shotgun";
import { ThreeResourceDisposer } from "./ThreeResourceDisposer";

type Point = THREE.Vector3Like;
export interface ShotgunImpact extends ShotgunVec3 {
  pursuer?: boolean;
}
interface Blast {
  origin: Point;
  eye?: Point;
  direction: Point;
  impacts?: readonly ShotgunImpact[];
  seed: number;
  reduced?: boolean;
  room?: { dungeon: DungeonData; tile: number; height: number; floor?: number };
}

const Y = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 0, 1);
const box = new THREE.Object3D();
const tint = new THREE.Color();
const position = new THREE.Vector3();
const normal = new THREE.Vector3();

// Walk exact grid boundaries rather than putting a decal at maximum range.
export function shotSurface(
  room: NonNullable<Blast["room"]>,
  o: Point,
  d: Point,
  limit: number,
  n: THREE.Vector3,
) {
  const { dungeon: map, tile, height } = room;
  const x = o.x / tile + map.width / 2,
    z = o.z / tile + map.height / 2;
  let i = Math.floor(x),
    j = Math.floor(z);
  const sx = Math.sign(d.x),
    sz = Math.sign(d.z);
  const stepX = tile / Math.abs(d.x),
    stepZ = tile / Math.abs(d.z);
  let tx = sx === 0 ? Infinity : stepX * (sx > 0 ? 1 + i - x : x - i);
  let tz = sz === 0 ? Infinity : stepZ * (sz > 0 ? 1 + j - z : z - j);
  const plane = d.y === 0 ? Infinity : ((room.floor ?? 0) + (d.y > 0 ? height : 0) - o.y) / d.y;
  while (Math.min(tx, tz) <= Math.min(plane, limit)) {
    const t = Math.min(tx, tz);
    if (tx < tz) {
      i += sx;
      tx += stepX;
      n.set(-sx, 0, 0);
    } else {
      j += sz;
      tz += stepZ;
      n.set(0, 0, -sz);
    }
    if (!isFloorCell(map, i, j)) return t;
  }
  if (plane >= 0 && plane <= limit) {
    n.set(0, -Math.sign(d.y), 0);
    return plane;
  }
  return Infinity;
}

function pool(
  name: string,
  count: number,
  opacity = 1,
  geometry: THREE.BufferGeometry = new THREE.BoxGeometry(),
) {
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({ transparent: opacity < 1, opacity, depthWrite: opacity === 1 }),
    count,
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.setColorAt(0, tint.set(0xffffff));
  return mesh;
}

type Kind = "chip" | "ember" | "mark" | "smoke" | "trace" | "shadow";
function particle() {
  return {
    kind: "chip" as Kind,
    age: 0,
    life: 0,
    start: new THREE.Vector3(),
    speed: new THREE.Vector3(),
    size: 0,
    color: 0,
  };
}

export class ShotgunBlastVfx {
  readonly root = new THREE.Group();
  private readonly grit = pool("Shotgun fragments", 256);
  private readonly haze = pool("Shotgun smoke", 64, 0.087, new THREE.IcosahedronGeometry(0.53));
  private readonly stains = pool("Shotgun stone scars", 96);
  private readonly shadows = pool("Shotgun cast shadows", 32, 0.59);
  private readonly pools = [this.grit, this.haze, this.stains, this.shadows];
  private readonly pieces = Array.from({ length: 480 }, particle);
  private readonly directions: ShotgunVec3[] = [];
  private readonly shellSlots = Array.from({ length: 4 }, () => {
    const hull = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.067, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xc63417, side: THREE.DoubleSide }),
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.018, 10),
      new THREE.MeshBasicMaterial({ color: 0xffbd48 }),
    );
    cap.position.y = -0.034;
    hull.scale.setScalar(0.79);
    hull.add(body, cap);
    hull.visible = false;
    hull.name = "Spent shell";
    this.root.add(hull);
    return {
      hull,
      age: 10,
      start: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      eye: new THREE.Vector3(),
      floor: 0,
      bounces: 0,
    };
  });
  private cursor = 0;
  private nextShell = 0;
  private elapsed = 10;
  private frames = 3;
  private warm = false;
  private disposed = false;
  private readonly disposer = new ThreeResourceDisposer();

  constructor() {
    this.root.name = "Shotgun blast field";
    this.root.add(...this.pools);
    this.root.visible = false;
  }
  get flash() {
    return this.frames < 2 && this.elapsed < 0.08;
  }
  private emit(
    kind: Kind,
    p: Point,
    dir: Point,
    size: number,
    color: number,
    life: number,
    delay = 0,
  ) {
    const bit = this.pieces[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.pieces.length;
    bit.kind = kind;
    bit.start.copy(p);
    bit.speed.copy(dir);
    bit.size = size;
    bit.color = color;
    bit.age = -delay;
    bit.life = life;
  }

  triggerBlast({ origin, eye, direction, impacts = [], room, seed, reduced }: Blast) {
    this.elapsed = 0;
    this.frames = 0;
    const forward = new THREE.Vector3().copy(direction);
    const right = new THREE.Vector3().crossVectors(forward, Y).normalize();
    const shell = this.shellSlots[this.nextShell++ % this.shellSlots.length]!;
    shell.eye.copy(eye ?? origin);
    shell.age = -0.336;
    shell.hull.visible = false;
    shell.bounces = 0;
    shell.start.copy(origin).addScaledVector(forward, -0.1).addScaledVector(right, 0.112);
    shell.start.y -= 0.046;
    shell.floor = (room?.floor ?? 0) + 0.018;
    shell.velocity.copy(right).multiplyScalar(-1.9).addScaledVector(forward, 0.84);
    shell.velocity.y = 2.06;
    let state = (seed * 65536) | 0;
    const rnd = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const v = new THREE.Vector3();
    const outward = new THREE.Vector3();
    const smoke = (point: Point, count: number, radius: number, delay: number) => {
      for (let i = 0; i < count; i++) {
        v.set((rnd() - 0.5) * 0.36, 0.21 + rnd() * 0.42, (rnd() - 0.5) * 0.36);
        this.emit(
          "smoke",
          point,
          v,
          radius * (0.5 + rnd()),
          i % 2 ? 0x9a8880 : 0xd9c6a1,
          0.78 + rnd() * 0.64,
          delay + rnd() * 0.082,
        );
      }
    };
    const scatter = (
      p: Point,
      axis: Point,
      num: number,
      force: number,
      hot: number,
      delay: number,
    ) => {
      for (let i = 0; i < (reduced ? num * 0.34 : num); i++) {
        const chip = i % 3 === 0;
        v.set(rnd() - 0.5, rnd() - 0.25, rnd() - 0.5)
          .addScaledVector(axis, 0.48)
          .multiplyScalar(force * (0.42 + rnd()));
        this.emit(
          chip ? "chip" : "ember",
          p,
          v,
          chip ? 0.012 + rnd() * 0.028 : 0.008 + rnd() * 0.012,
          chip ? (i % 2 ? 0x918178 : 0x5b504e) : i % 2 ? hot : 0xffdb85,
          chip ? 0.51 : 0.12 + rnd() * 0.24,
          delay,
        );
      }
    };
    const mouth = new THREE.Vector3().copy(origin);
    if (room) {
      const distance = shotSurface(room, origin, direction, 1, normal);
      if (Number.isFinite(distance)) mouth.addScaledVector(forward, Math.min(0.2, distance * 0.5));
    }
    smoke(mouth, reduced ? 3 : 10, 0.066, 0.018);
    scatter(mouth, forward, 14, 3.4, 0xff8623, 0);
    for (const impact of impacts) {
      v.copy(impact).sub(origin);
      const d = v.length();
      v.normalize();
      const close = d < 4.25;
      const count = impact.pursuer ? 48 : close ? 32 : 18;
      scatter(
        impact,
        outward.copy(v),
        count,
        close ? 6 : 3.5,
        impact.pursuer ? 0xff2312 : 0xff8a28,
        0.018,
      );
      smoke(impact, 5, close ? 0.21 : 0.16, 0.02);
      v.copy(impact).sub(origin);
      v.y = 0;
      v.normalize();
      position.copy(impact);
      position.y = (room?.floor ?? 0) + 0.024;
      this.emit("shadow", position, v, Math.min(2, 4 / Math.max(1, d)), 0x110f12, 0.073);
    }
    if (room) {
      for (const dir of fillShotgunPelletDirections(direction, seed, this.directions)) {
        const distance = shotSurface(room, origin, dir, SHOTGUN_RANGE, normal);
        const travel = Math.min(distance, SHOTGUN_RANGE);
        const delay = (SHOTGUN_PELLET_TRAVEL_SECONDS * travel) / SHOTGUN_RANGE;
        v.copy(dir).multiplyScalar(SHOTGUN_RANGE / SHOTGUN_PELLET_TRAVEL_SECONDS);
        this.emit("trace", origin, v, 0.005, 0xffbb72, delay);
        if (!Number.isFinite(distance)) continue;
        position.copy(origin).addScaledVector(dir, distance).addScaledVector(normal, 0.012);
        const near = distance < 3;
        this.emit("mark", position, normal, 0.045 + rnd() * 0.047, 0x231b19, 6 + rnd() * 2, delay);
        scatter(position, normal, near ? 9 : 5, near ? 3.2 : 2, 0xff9d34, delay);
        smoke(position, near ? 3 : 1, 0.13, delay);
      }
    }
    this.draw();
  }

  setWarmupVisible(on: boolean, p: Point) {
    this.warm = on;
    this.root.visible = on;
    box.position.copy(p);
    box.scale.setScalar(0.1);
    box.updateMatrix();
    for (const m of this.pools) {
      m.count = on ? 1 : 0;
      m.setMatrixAt(0, box.matrix);
      m.instanceMatrix.needsUpdate = true;
    }
    const shell = this.shellSlots[0]!.hull;
    shell.visible = on;
    shell.position.copy(p);
  }

  update(dt: number, viewer?: Point) {
    if (this.warm || !this.root.visible) return;
    this.elapsed += dt;
    this.frames++;
    for (const item of this.pieces) if (item.age < item.life) item.age += dt;
    for (const s of this.shellSlots) {
      if (s.age >= 2.8) continue;
      const step = Math.min(dt, Math.max(0, s.age + dt));
      s.age += dt;
      if (s.age < 0) continue;
      const { hull, velocity } = s;
      if (!hull.visible) {
        hull.position.copy(s.start);
        if (viewer) hull.position.add(viewer).sub(s.eye);
      }
      hull.visible = s.age < 2.8;
      if (s.bounces >= 3) continue;
      hull.rotation.set(s.age * 19, s.age * 7, s.age * 13);
      hull.position.addScaledVector(velocity, step);
      hull.position.y -= 4.905 * step * step;
      velocity.y -= 9.81 * step;
      if (hull.position.y <= s.floor) {
        hull.position.y = s.floor;
        velocity.multiplyScalar(0.53);
        velocity.y *= -0.73;
        if (++s.bounces === 3) hull.rotation.set(0, s.age * 7, Math.PI / 2);
      }
    }
    this.draw();
  }

  private draw() {
    for (const m of this.pools) m.count = 0;
    for (const bit of this.pieces) {
      const { age: t, life, kind, speed, size } = bit;
      if (t < 0 || t >= life) continue;
      const f = t / life;
      const mesh =
        kind === "mark"
          ? this.stains
          : kind === "smoke"
            ? this.haze
            : kind === "shadow"
              ? this.shadows
              : this.grit;
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      box.position.copy(bit.start);
      box.rotation.set(0, 0, 0);
      switch (kind) {
        case "shadow":
          box.position.addScaledVector(speed, size * 0.54);
          box.rotation.y = Math.atan2(speed.x, speed.z);
          box.scale.set(0.65, 0.005, size * 1.6);
          break;
        case "mark": {
          const width = size * Math.min(1, (1 - f) * 5);
          box.quaternion.setFromUnitVectors(UP, speed);
          box.rotateZ(size * 100);
          box.scale.set(width, width * 0.76, 0.007);
          break;
        }
        case "smoke":
          box.position.addScaledVector(speed, t);
          box.rotation.set(f * 1.6, size * 32, f + size * 60);
          box.scale.setScalar(size * (0.31 + Math.sin(Math.PI * f)) * (1 - f * f));
          break;
        case "trace":
          box.position.addScaledVector(speed, Math.max(0, t - 0.002));
          box.lookAt(position.copy(box.position).add(speed));
          box.scale.set(size, size, Math.min(0.35, t * 135));
          break;
        default:
          box.position.addScaledVector(speed, t);
          box.position.y -= 4.905 * t * t;
          box.scale.setScalar(size * (1 - f * f));
          if (kind === "ember") {
            box.lookAt(position.copy(box.position).add(speed));
            box.scale.z *= 4;
          } else box.rotation.set(t * 17, size * 61, t * 11);
      }
      box.updateMatrix();
      mesh.setMatrixAt(mesh.count, box.matrix);
      mesh.setColorAt(mesh.count++, tint.set(bit.color));
    }
    let active = this.elapsed < 3.2;
    for (const mesh of this.pools)
      if (mesh.count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        active = true;
      }
    this.root.visible = active;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.pools) m.dispose();
    this.disposer.dispose(this.root);
  }
}
