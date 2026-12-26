import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import {
  fillShotgunPelletDirections,
  SHOTGUN_RANGE,
  SHOTGUN_PELLET_TRAVEL_SECONDS,
  type ShotgunVec3,
} from "../game/Shotgun";
import { plumeMap } from "./ShotgunPlume";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "./ThreeResourceDisposer";

type Point = THREE.Vector3Like;
export interface ShotgunImpact extends ShotgunVec3 {
  pursuer?: boolean;
  kind?: string;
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
const hot = new THREE.Color(0xff5809),
  fire = new THREE.Color(0xffb548);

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
  map: THREE.DataTexture | null = null,
) {
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity === 1,
  });
  if (map) tagOwnedMaterialTextures(material, [map]);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.setColorAt(0, tint.set(0xffffff));
  return mesh;
}

type Kind = "debris" | "dust" | "chip" | "ember" | "mark" | "smoke" | "trace" | "shadow";
function particle() {
  return {
    kind: "chip" as Kind,
    age: 0,
    angle: 0,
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
  private readonly haze = pool(
    "Shotgun smoke",
    112,
    0.218,
    new THREE.PlaneGeometry(),
    plumeMap("smoke"),
  );
  private readonly shards = pool("Shotgun debris", 256, 1, new THREE.TetrahedronGeometry(0.75));
  private readonly viewer = new THREE.Vector3();

  private readonly stains = pool(
    "Shotgun stone scars",
    96,
    0.91,
    new THREE.PlaneGeometry(),
    plumeMap("scar"),
  );
  private readonly shadows = pool(
    "Shotgun cast shadows",
    32,
    0.85,
    new THREE.PlaneGeometry(),
    plumeMap("shadow"),
  );
  private readonly pools = [this.grit, this.haze, this.stains, this.shadows, this.shards];
  private readonly pieces = Array.from({ length: 480 }, particle);
  private readonly directions: ShotgunVec3[] = [];
  private readonly shellSlots = Array.from({ length: 6 }, () => {
    const hull = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.067, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xc62d12, roughness: 0.63, side: THREE.DoubleSide }),
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.018, 10),
      new THREE.MeshStandardMaterial({ color: 0xf3ac45, metalness: 0.48, roughness: 0.29 }),
    );
    cap.position.y = -0.034;
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 10), cap.material);
    lip.position.y = -0.043;
    const primer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.003, 8),
      body.material,
    );
    primer.position.y = -0.045;
    hull.scale.setScalar(0.47);
    hull.add(body, cap, lip, primer);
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
  private reduced = false;
  private warm = false;
  private disposed = false;
  private readonly disposer = new ThreeResourceDisposer();

  constructor() {
    const geometry = this.shards.geometry;
    const n = geometry.getAttribute("normal"),
      shading = [];
    for (let i = 0; i < n.count; i++) {
      const k = 0.64 + 0.34 * n.getY(i) + 0.17 * n.getX(i);
      shading.push(k, k, k);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(shading, 3));
    this.shards.material.vertexColors = true;
    this.root.name = "Shotgun blast field";
    this.root.add(...this.pools);
    this.root.visible = false;
  }
  get flash() {
    return this.elapsed < 0.083;
  }
  // This is the same pulse used by the rig and the local light grid at integration.
  get illumination() {
    return (this.reduced ? 0.14 : 1) * (1 - THREE.MathUtils.smoothstep(this.elapsed, 0.009, 0.083));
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
    bit.angle = this.cursor * 2.4;
    bit.start.copy(p);
    bit.speed.copy(dir);
    bit.size = size;
    bit.color = color;
    bit.age = -delay;
    bit.life = life;
  }

  private trailTime = 0;
  slideTrail(eye: Point, yaw: number, floor: string, dt: number, slab: number) {
    this.trailTime += dt;
    const water = floor === "water" || floor === "ice",
      metal = floor === "metal";
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    while (this.trailTime >= 1 / 55) {
      this.trailTime -= 1 / 55;
      for (let i = 0; i < 6; i++) {
        const side = (i % 2 ? 1 : -1) * (0.34 + Math.random() * 0.34);
        const d = 1.04 + Math.random() * 0.58;
        position.set(eye.x + side * x + d * z, slab + 0.08, eye.z + side * z - d * x);
        normal.set(x * side * 4 + z * 4, 1 + Math.random() * (water ? 3 : 2), z * side * 4 - x * 4);
        if (!water && i < 2) this.emit("dust", position, normal, 0.56, 0xc7a681, 0.38);
        else if (!water && (metal || i === 3))
          this.emit("ember", position, normal, 0.006, 0xffbd66, 0.16);
        else
          this.emit(
            "chip",
            position,
            normal,
            0.019 + Math.random() * 0.025,
            water ? 0xbcd4dc : 0xb1916d,
            0.26,
          );
      }
      this.root.visible = true;
    }
  }

  triggerBlast({ origin, eye, direction, impacts = [], room, seed, reduced }: Blast) {
    this.elapsed = 0;
    this.reduced = !!reduced;

    this.viewer.copy(eye ?? origin);
    const forward = new THREE.Vector3().copy(direction);
    const right = new THREE.Vector3().crossVectors(forward, Y).normalize();
    const shell = this.shellSlots[this.nextShell++ % this.shellSlots.length]!;
    shell.eye.copy(eye ?? origin);
    shell.age = -0.336;
    shell.hull.visible = false;
    shell.bounces = 0;
    shell.start.copy(origin).addScaledVector(forward, -0.1).addScaledVector(right, 0.112);
    shell.start.y -= 0.046;
    shell.floor = (room?.floor ?? 0) + 0.009;
    shell.velocity.copy(right).multiplyScalar(0.95).addScaledVector(forward, 1.23);
    shell.velocity.y = 1.97;
    let state = (seed * 65536) | 0;
    const rnd = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const v = new THREE.Vector3();
    const outward = new THREE.Vector3();
    const dust = (p: Point, count: number, radius: number, delay: number, color: number) => {
      for (let i = 0; i < count; i++) {
        v.set(rnd() - 0.5, rnd() * 0.7, rnd() - 0.5);
        this.emit(
          "dust",
          p,
          v,
          radius * (0.65 + rnd()),
          color,
          0.39 + 0.42 * rnd(),
          delay + 0.05 * rnd(),
        );
      }
    };
    const scatter = (p: Point, axis: Point, count: number, force: number, delay: number) => {
      for (let i = 0; i < (reduced ? count * 0.4 : count); i++) {
        const chip = i % 3 === 0;
        v.set(rnd() - 0.5, rnd() - 0.28, rnd() - 0.5)
          .addScaledVector(axis, 0.57)
          .multiplyScalar(force * (0.6 + rnd()));
        this.emit(
          chip ? "chip" : "ember",
          p,
          v,
          chip ? 0.009 + rnd() * 0.018 : 0.0018 + 0.002 * rnd(),
          chip ? (i % 2 ? 0xb3a596 : 0x756359) : 0xffebae,
          chip ? 0.53 : 0.105 + rnd() * 0.22,
          delay,
        );
      }
    };
    const mouth = new THREE.Vector3().copy(origin);
    if (room) {
      const distance = shotSurface(room, origin, direction, 1, normal);
      mouth.addScaledVector(forward, Math.min(0.15, distance * 0.5));
    }
    for (let i = 0; i < (reduced ? 4 : 14); i++) {
      v.set(rnd() - 0.5, rnd() * 0.85 - 0.4, rnd() - 0.5).addScaledVector(
        forward,
        0.68 + rnd() * 2.8,
      );
      this.emit(
        "smoke",
        mouth,
        v,
        0.16 + rnd() * 0.24,
        0xb7a99a,
        0.78 + 0.64 * rnd(),
        0.06 * rnd(),
      );
    }
    scatter(mouth, forward, 13, 6.5, 0);
    for (const impact of impacts) {
      outward.copy(impact).sub(origin);
      const d = outward.length(),
        close = d < 4.25;
      outward.normalize();
      const chitin = impact.kind === "spider";
      const fur = impact.kind === "ratling";
      const dark = impact.pursuer ? 0x380907 : chitin ? 0x24170f : fur ? 0x4d3023 : 0x570f0d;
      const count = reduced ? 9 : close ? 38 : 22;
      for (let i = 0; i < count; i++) {
        v.set(rnd() - 0.5, rnd() - 0.22, rnd() - 0.5)
          .addScaledVector(outward, 0.36 + rnd() * 0.52)
          .multiplyScalar((close ? 6.6 : 4) * (0.5 + rnd()));
        const fleck = i % 5 === 0;
        this.emit(
          "debris",
          impact,
          v,
          0.018 + rnd() * 0.044,
          fleck ? (chitin ? 0xa37b46 : fur ? 0xbb9170 : 0xe7cc9e) : i % 3 ? dark : 0x8c2013,
          0.31 + 0.38 * rnd(),
          0,
        );
      }
      dust(impact, close ? 8 : 5, 0.42, 0, impact.pursuer ? 0xa74332 : fur ? 0x98725b : 0x804239);
      outward.y = 0;
      outward.normalize();
      position.copy(impact);
      position.y = (room?.floor ?? 0) + 0.025;
      this.emit("shadow", position, outward, Math.min(2.8, 7 / Math.max(1, d)), 0x100907, 0.108);
    }
    if (room) {
      for (const dir of fillShotgunPelletDirections(direction, seed, this.directions)) {
        const distance = shotSurface(room, origin, dir, SHOTGUN_RANGE, normal);
        const travel = Math.min(distance, SHOTGUN_RANGE);
        const delay = (SHOTGUN_PELLET_TRAVEL_SECONDS * travel) / SHOTGUN_RANGE;
        v.copy(dir).multiplyScalar(SHOTGUN_RANGE / SHOTGUN_PELLET_TRAVEL_SECONDS);
        this.emit("trace", origin, v, 0.0016, 0xffbb72, delay);
        if (!Number.isFinite(distance)) continue;
        position.copy(origin).addScaledVector(dir, distance).addScaledVector(normal, 0.012);
        const near = distance < 3;
        this.emit("mark", position, normal, 0.045 + rnd() * 0.047, 0x231b19, 6 + rnd() * 2, delay);
        scatter(position, normal, near ? 11 : 6, near ? 4.7 : 3, delay);
        dust(position, near ? 4 : 2, 0.29, delay, 0xc8b49d);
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

  update(dt: number, viewer?: Point, frameDelta = dt) {
    if (this.warm || !this.root.visible) return;
    this.elapsed += frameDelta;
    if (viewer) this.viewer.copy(viewer);
    for (const item of this.pieces) if (item.age < item.life) item.age += dt;
    for (const s of this.shellSlots) {
      if (s.age >= 4.5) continue;
      const step = Math.min(dt, Math.max(0, s.age + dt));
      s.age += dt;
      if (s.age < 0) continue;
      const { hull, velocity } = s;
      if (!hull.visible) {
        hull.position.copy(s.start);
        if (viewer) hull.position.add(viewer).sub(s.eye);
      }
      hull.visible = s.age < 4.5;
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
        kind === "chip" || kind === "debris"
          ? this.shards
          : kind === "mark"
            ? this.stains
            : kind === "smoke" || kind === "dust"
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
          box.rotation.set(-Math.PI / 2, Math.atan2(speed.x, speed.z), 0, "YXZ");
          box.scale.set(1.13, size * 1.74 * (1 - f * f), 1);
          break;
        case "mark": {
          const width = size * Math.min(1, (1 - f) * 5);
          box.quaternion.setFromUnitVectors(UP, speed);
          box.rotateZ(size * 100);
          box.scale.set(width, width * 0.76, 0.007);
          break;
        }
        case "dust":
        case "smoke": {
          // Forward momentum drops rapidly, then the plume curls into the updraft.
          const phase = bit.angle + t * 3.8;
          box.position.addScaledVector(speed, (1 - Math.exp(-5 * t)) * 0.2);
          box.position.y += t * (kind === "dust" ? 0.22 : 0.39) + 0.045 * Math.cos(phase);
          box.position.x += Math.sin(phase) * 0.15 * f;
          box.position.z += Math.cos(phase) * 0.12 * f;
          box.lookAt(this.viewer);
          box.rotateZ(phase * 0.37);
          const r = size * (0.41 + 1.22 * Math.sin(Math.PI * f)) * (1 - f * f);
          box.scale.set(r, r * 0.89, 1);
          break;
        }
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
            position.copy(box.position).add(speed);
            position.y -= 9.81 * t;
            box.lookAt(position);
            box.scale.z = Math.min(0.17, speed.length() * 0.018) * (1 - f);
          } else if (kind === "debris") {
            box.lookAt(position.copy(box.position).add(speed));
            box.scale.x *= 0.44;
            box.scale.y *= 0.31;
          } else box.rotation.set(t * 17, size * 61, t * 11);
      }
      box.updateMatrix();
      mesh.setMatrixAt(mesh.count, box.matrix);
      tint.set(bit.color);
      if (kind === "ember")
        tint
          .setRGB(1, 0.91, 0.68)
          .lerp(hot, Math.min(1, 3 * f))
          .multiplyScalar(1 - f * f);
      if (kind === "smoke" || kind === "dust") tint.lerp(fire, this.illumination);
      mesh.setColorAt(mesh.count++, tint);
    }
    let active = this.elapsed < 4.85;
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
