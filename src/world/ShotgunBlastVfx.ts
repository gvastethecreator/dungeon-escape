import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { EnemyKind } from "./EnemyArchetypes";
import { FlashShadows } from "./ShotgunShadows";
import { ShotgunFragments } from "./ShotgunFragments";
import { shotSurface, shotScenery, type ShotgunRoom } from "./ShotgunSurface";
export { shotSurface } from "./ShotgunSurface";
import {
  fillShotgunPelletDirections,
  SHOTGUN_RANGE,
  SHOTGUN_PELLET_COUNT,
  SHOTGUN_PELLET_TRAVEL_SECONDS,
  type ShotgunVec3,
} from "../game/Shotgun";
import { plumeMap } from "./ShotgunPlume";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "./ThreeResourceDisposer";

type Point = THREE.Vector3Like;
export interface ShotgunImpact extends ShotgunVec3 {
  pursuer?: boolean;
  kind?: EnemyKind;
  actor?: EnemyPresentationActor;
}
export interface Blast {
  origin: Point;
  eye?: Point;
  direction: Point;
  impacts?: readonly ShotgunImpact[];
  seed: number;
  reduced?: boolean;
  room?: ShotgunRoom;
}

const Y = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 0, 1);
const box = new THREE.Object3D();
const tint = new THREE.Color();
const position = new THREE.Vector3();
const normal = new THREE.Vector3();
const hot = new THREE.Color(0xff5809),
  fire = new THREE.Color(0xffb548);

const blood = { dark: 0x500504, bright: 0xb91208, bone: 0xe3bb8f, mist: 0xa61b0d };
const slime = { dark: 0x293908, bright: 0x98b53a, bone: 0xdbc383, mist: 0x739828 };
const dust = { dark: 0x543523, bright: 0xc09a65, bone: 0xede5c6, mist: 0xe1c388 };
const spirit = { dark: 0x39284c, bright: 0xc3bde7, bone: 0xfff6cc, mist: 0xaf97cd };
const cinder = { dark: 0x451a05, bright: 0xff5905, bone: 0xffdd68, mist: 0xe86a2b };
const tissue: Record<EnemyKind, typeof blood> = {
  carrion: blood,
  ratling: blood,
  goblin: blood,
  "zombie-orc": blood,
  "carrion-stalker": blood,
  spider: slime,
  "bone-slime": slime,
  husk: dust,
  ghost: spirit,
  "white-eyed-shadow": spirit,
  imp: cinder,
};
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
    0.32,
    new THREE.PlaneGeometry(),
    plumeMap("smoke"),
  );
  private readonly shards = pool("Shotgun debris", 256, 1, new THREE.TetrahedronGeometry(0.75));
  private readonly viewer = new THREE.Vector3();

  private readonly stains = pool(
    "Shotgun stone scars",
    256,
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
  private readonly pieces = Array.from({ length: 860 }, particle);
  private readonly directions: ShotgunVec3[] = Array.from(
    { length: SHOTGUN_PELLET_COUNT },
    () => new THREE.Vector3(),
  );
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

  private readonly silhouettes?: FlashShadows;
  private readonly columns = new FlashShadows();
  private readonly fragments?: ShotgunFragments;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly outward = new THREE.Vector3();
  private readonly mouth = new THREE.Vector3();
  private readonly surfaceDir = new THREE.Vector3();

  private readonly axis = new THREE.Vector3();
  constructor(atlas?: THREE.Texture) {
    this.root.add(this.columns.mesh);
    if (atlas) {
      this.fragments = new ShotgunFragments(atlas);
      this.silhouettes = new FlashShadows(atlas);
      this.root.add(this.fragments.mesh, this.silhouettes.mesh);
    }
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

  private readonly seedPoint = new THREE.Vector3();
  private readonly surface = { wood: false };
  private seed = 0;
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private puff(p: Point, count: number, radius: number, delay: number, color: number) {
    const v = this.velocity;
    for (let i = 0; i < count; i++) {
      v.set(this.random() - 0.5, this.random() * 0.7, this.random() - 0.5);
      this.emit(
        "dust",
        p,
        v,
        radius * (0.65 + this.random()),
        color,
        0.39 + 0.42 * this.random(),
        delay + 0.05 * this.random(),
      );
    }
  }
  private scatter(p: Point, axis: Point, count: number, force: number, delay: number) {
    const v = this.velocity;
    for (let i = 0; i < (this.reduced ? count * 0.4 : count); i++) {
      const chip = i % 3 === 0;
      v.set(this.random() - 0.5, this.random() - 0.28, this.random() - 0.5)
        .addScaledVector(axis, 0.57)
        .multiplyScalar(force * (0.6 + this.random()));
      this.emit(
        chip ? "chip" : "ember",
        this.seedPoint.copy(p).addScaledVector(v, 0.008 + this.random() * 0.051),
        v,
        chip ? 0.007 + this.random() * 0.009 : 0.002 + 0.003 * this.random(),
        chip ? (i % 2 ? 0xb3a596 : 0x756359) : 0xffebae,
        chip ? 0.53 : 0.105 + this.random() * 0.22,
        delay,
      );
    }
  }

  triggerBlast({ origin, eye, direction, impacts = [], room, seed, reduced }: Blast) {
    this.elapsed = 0;
    this.reduced = !!reduced;

    this.viewer.copy(eye ?? origin);
    const forward = this.forward.copy(direction);
    const right = this.right.crossVectors(forward, Y).normalize();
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
    this.seed = (seed * 65536) | 0;
    const v = this.velocity;
    const outward = this.outward;
    const mouth = this.mouth.copy(origin);
    if (room) {
      const distance = shotSurface(room, origin, direction, 1, normal);
      mouth.addScaledVector(forward, Math.min(0.15, distance * 0.5));
    }
    for (let i = 0; i < (reduced ? 4 : 14); i++) {
      v.set(this.random() - 0.5, this.random() * 0.85 - 0.4, this.random() - 0.5).addScaledVector(
        forward,
        0.68 + this.random() * 2.8,
      );
      this.emit(
        "smoke",
        mouth,
        v,
        0.092 + this.random() * 0.135,
        0x897b6d,
        0.78 + 0.64 * this.random(),
        0.06 * this.random(),
      );
    }
    this.scatter(mouth, forward, 33, 8.2, 0);
    // The wad overtakes the radial pressure front. Dust peels off the ring as it expands.
    this.axis.crossVectors(right, forward);
    for (let i = 0; i < (reduced ? 4 : 19); i++) {
      // The muzzle vents unevenly. Leave two clear gaps in the pressure wave
      // instead of painting a full smoke circle around every victim.
      const a = (i % 2) * Math.PI + Math.sin(seed * 15) * 0.52 + (this.random() - 0.5) * 2.32;
      const spread = 2.7 + this.random() * 4.1;
      v.copy(forward)
        .multiplyScalar(4 + this.random() * 2)
        .addScaledVector(right, Math.sin(a) * spread)
        .addScaledVector(this.axis, Math.cos(a) * spread);
      this.emit(
        "smoke",
        mouth,
        v,
        0.09 + this.random() * 0.175,
        0x8a7667,
        0.2 + this.random() * 0.43,
        0.013 * this.random(),
      );
      if (i % 8 === 0)
        this.emit(
          "debris",
          mouth,
          v
            .copy(forward)
            .multiplyScalar(12 + this.random() * 6)
            .addScaledVector(right, this.random() * 3 - 1.5),
          0.052,
          0xe9cb96,
          0.45,
        );
    }
    for (const bit of this.pieces) {
      if ((bit.kind !== "smoke" && bit.kind !== "dust") || bit.age <= 0 || bit.age >= bit.life)
        continue;
      v.subVectors(bit.start, mouth);
      if (v.lengthSq() < 16) bit.speed.addScaledVector(v, 2.2);
    }
    let bodies = 0;
    for (const impact of impacts) {
      outward.copy(impact).sub(origin);
      const d = outward.length(),
        close = d < 4.25;
      outward.normalize();
      if (++bodies > 10) break;
      if (impact.actor && room)
        this.fragments?.launch(
          impact.actor,
          impact,
          this.surfaceDir.copy(outward).lerp(forward, 0.5),
          room,
          close,
          !!reduced,
        );
      const stuff = impact.kind ? tissue[impact.kind] : blood;
      const count = reduced ? 8 : close ? 62 : 34;
      for (let i = 0; i < count; i++) {
        const fleck = i % 11 === 0;
        v.set(this.random() - 0.5, this.random() - 0.21, this.random() - 0.5)
          .addScaledVector(outward, 0.38 + this.random() * 0.65)
          .multiplyScalar((close ? 9 : 6) * (0.45 + this.random()));
        const kind =
          stuff === cinder
            ? "ember"
            : stuff === spirit
              ? "smoke"
              : stuff === dust || stuff === slime
                ? "chip"
                : "debris";
        const size =
          stuff === spirit ? 0.32 : stuff === cinder ? 0.006 : 0.021 + this.random() * 0.058;
        this.emit(
          kind,
          impact,
          v,
          size,
          fleck ? stuff.bone : i % 3 ? stuff.dark : stuff.bright,
          0.29 + 0.37 * this.random(),
          0.02 * this.random(),
        );
        if (room && impact.kind && i % 3 === 0 && stuff !== cinder && stuff !== spirit) {
          // Project droplets along their travel; falling drops also reach the paving.
          const ray = this.surfaceDir.copy(v);
          ray.y -= i % 2 ? 3.8 : 1.35;
          ray.normalize();
          const distance = shotSurface(room, impact, ray, 6, normal);
          if (Number.isFinite(distance)) {
            position
              .copy(impact)
              .addScaledVector(ray, distance)
              .addScaledVector(normal, 0.009 + this.random() * 0.009);
            this.emit(
              "mark",
              position,
              normal,
              (i % 9 === 0 ? 0.6 : 0.23) * (0.36 + this.random()),
              i % 4 ? stuff.dark : stuff.bright,
              3.8 + 2.2 * this.random(),
              distance / 13,
            );
          }
        }
      }
      this.puff(impact, close ? 8 : 5, 0.51, 0, stuff.mist);
      outward.y = 0;
      outward.normalize();
      position.copy(impact);
      position.y = (room?.floor ?? 0) + 0.025;
      this.emit("shadow", position, outward, Math.min(2.8, 7 / Math.max(1, d)), 0x100907, 0.108);
    }
    this.fragments?.update(0);
    this.columns.begin();
    this.silhouettes?.begin();
    if (room?.props && !reduced) {
      const floor = room.floor ?? 0;
      for (const actor of room.props.enemyRuntime?.actors ?? []) {
        if (actor.defeated || actor.phaseVisibility < 0.2 || actor.spawnReveal < 0.3) continue;
        const p = actor.position;
        this.silhouettes?.project(
          room,
          mouth,
          p.x,
          p.y + floor,
          p.z,
          actor.baseScale.x,
          actor.baseScale.y,
          actor,
        );
      }
      for (const impact of impacts) {
        const a = impact.actor;
        if (a)
          this.silhouettes?.project(
            room,
            mouth,
            impact.x,
            impact.y,
            impact.z,
            a.baseScale.x,
            a.baseScale.y,
            a,
          );
      }
      for (const c of room.props.colliders) {
        const h = c.maxY ?? room.height;
        if (h < 1.7) continue;
        const w = c.maxX - c.minX,
          d = c.maxZ - c.minZ;
        if (Math.max(w, d) > room.tile || Math.min(w, d) < 0.23) continue;
        this.columns.project(
          room,
          mouth,
          (c.minX + c.maxX) * 0.5,
          floor + h * 0.5,
          (c.minZ + c.maxZ) * 0.5,
          Math.max(w, d),
          h,
        );
      }
    }
    this.columns.end();
    this.silhouettes?.end();
    if (room) {
      for (const dir of fillShotgunPelletDirections(direction, seed, this.directions)) {
        const boundary = shotSurface(room, origin, dir, SHOTGUN_RANGE, normal);
        const distance = shotScenery(room, origin, dir, boundary, normal, this.surface);

        const wood = this.surface.wood;

        const metal = !wood && room.metal;
        const travel = Math.min(distance, SHOTGUN_RANGE);
        const delay = (SHOTGUN_PELLET_TRAVEL_SECONDS * travel) / SHOTGUN_RANGE;
        v.copy(dir).multiplyScalar(SHOTGUN_RANGE / SHOTGUN_PELLET_TRAVEL_SECONDS);
        this.emit("trace", origin, v, 0.0016, 0xffbb72, delay);
        if (!Number.isFinite(distance)) continue;
        position.copy(origin).addScaledVector(dir, distance).addScaledVector(normal, 0.012);
        const near = distance < 3;
        this.emit(
          "mark",
          position,
          normal,
          0.045 + this.random() * 0.047,
          0x231b19,
          6 + this.random() * 2,
          delay,
        );
        if (wood) {
          for (let j = 0; j < 9; j++) {
            v.set(this.random() - 0.5, this.random() - 0.35, this.random() - 0.5)
              .addScaledVector(normal, 0.6)
              .multiplyScalar(4.7);
            this.emit(
              "debris",
              position,
              v,
              0.065 + this.random() * 0.065,
              j % 2 ? 0x864720 : 0xe4a762,
              0.36 + this.random() * 0.4,
              delay,
            );
          }
        } else
          this.scatter(
            position,
            normal,
            metal ? 19 : near ? 11 : 6,
            metal ? 8 : near ? 4.7 : 3,
            delay,
          );
        this.puff(position, near ? 4 : 2, 0.29, delay, wood ? 0x93623c : 0xc8b49d);
      }
    }
    this.draw();
  }

  setWarmupVisible(on: boolean, p: Point) {
    this.fragments?.warmup(on);
    this.columns.warmup(on);
    this.silhouettes?.warmup(on);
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
    this.fragments?.update(dt);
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
    this.silhouettes?.update(this.illumination);
    this.columns.update(this.illumination);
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
            box.scale.z = Math.min(0.115, speed.length() * 0.011) * (1 - f);
          } else if (kind === "debris") {
            box.lookAt(position.copy(box.position).add(speed));
            box.scale.x *= 0.5;
            box.scale.y *= 0.38;
            box.scale.z *= 1.7;
          } else box.rotation.set(t * 17, size * 61, t * 11);
      }
      box.updateMatrix();
      mesh.setMatrixAt(mesh.count, box.matrix);
      tint.set(bit.color);
      if (kind === "ember")
        tint
          .setRGB(1, 0.76, 0.32)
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
