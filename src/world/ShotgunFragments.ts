import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { ShotgunRoom } from "./ShotgunSurface";
import { shotSurface, shotScenery } from "./ShotgunSurface";

// Every adjacent cell shares the exact same broken boundary until separation.
const indices = [
  0, 1, 4, 4, 1, 5, 1, 2, 5, 5, 2, 6, 2, 3, 6, 6, 3, 7, 4, 5, 8, 8, 5, 9, 5, 6, 9, 9, 6, 10, 6, 7,
  10, 10, 7, 11,
];
function fragment() {
  return {
    uv: new THREE.Vector4(),
    center: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    wall: new THREE.Vector3(),
    room: null as ShotgunRoom | null,
    color: new THREE.Color(),
    width: 0,
    height: 0,
    age: 3,
    life: 0,
    spin: 0,
    turn: 0,
    split: 0,
    floor: 0,
    ceiling: 0,
    bounced: false,
    settled: false,
    left: 0,
    rightEdge: 0,
    bottom: 0,
    top: 0,
    slant: 0,
    near: false,
  };
}
type Piece = ReturnType<typeof fragment>;
const limit = 96;
const hitNormal = new THREE.Vector3(),
  tangent = new THREE.Vector3(),
  projected = new THREE.Vector3(),
  face = new THREE.Vector3();
const rotation = new THREE.Quaternion(),
  euler = new THREE.Euler();
const decay = new THREE.Color();

// Snapshot the atlas rectangle before defeat recycles the instance. Each piece has its
// own flight, wall plane, first bounce and settling time. One draw for all victims.
export class ShotgunFragments {
  private readonly pieces = Array.from({ length: limit }, fragment);
  private cursor = 0;
  private readonly positions = new THREE.BufferAttribute(
    new Float32Array(limit * indices.length * 3),
    3,
  );
  private readonly uvs = new THREE.BufferAttribute(new Float32Array(limit * indices.length * 2), 2);
  private readonly colors = new THREE.BufferAttribute(
    new Float32Array(limit * indices.length * 3),
    3,
  );
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private count = 0;

  constructor(atlas: THREE.Texture) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("uv", this.uvs);
    geometry.setAttribute("color", this.colors);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        map: atlas,
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaTest: 0.34,
      }),
    );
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
    near: boolean,
    reduced: boolean,
  ) {
    const frame = actor.batch.geometry.getAttribute("aEnemyAtlasFrame"),
      index = actor.instanceIndex;
    const width = actor.baseScale.x,
      height = actor.baseScale.y;
    const yaw = Math.atan2(dir.x, dir.z);
    const forwardX = Math.sin(yaw),
      forwardZ = Math.cos(yaw);
    const acrossX = -forwardZ,
      acrossZ = forwardX;
    const cols = near ? 3 : 2,
      rows = near ? 3 : 2;
    tangent.set(forwardX, 0, forwardZ);
    const contact = shotScenery(
      room,
      center,
      tangent,
      shotSurface(room, center, tangent, 12, hitNormal),
      hitNormal,
    );
    for (let i = 0; i < rows * cols; i++) {
      const p = this.pieces[this.cursor++ % limit]!;
      p.uv.set(frame.getX(index), frame.getY(index), frame.getZ(index), frame.getW(index));
      const col = i % cols,
        row = Math.floor(i / cols);
      p.left = col / cols;
      p.rightEdge = (col + 1) / cols;
      p.bottom = row / rows;
      p.top = (row + 1) / rows;
      p.slant = 0.13 * Math.sin(actor.phase + 1);
      p.width = width;
      p.height = height;
      const x = (col + 0.5) / cols - 0.5,
        y = (row + 0.5) / rows - 0.5;
      p.center.set(
        center.x + x * width * acrossX,
        center.y + y * height,
        center.z + x * width * acrossZ,
      );
      p.age = 0;
      p.room = reduced ? null : room;
      p.life = reduced ? 0.4 : 1.16 + Math.random() * 0.67;
      p.floor = (room.floor ?? 0) + 0.018 + 0.023 * Math.random();
      p.ceiling = (room.floor ?? 0) + room.height - 0.065;
      p.split = near ? 0.077 : 0.156;
      p.bounced = p.settled = false;
      p.turn = Math.atan2(-forwardX, -forwardZ);
      p.spin = reduced ? 0 : (i % 2 ? 1 : -1) * (3 + Math.random() * 7);
      p.near = near;
      const thrust = reduced ? 0.75 : near ? 10.5 : 8.4;
      p.velocity.set(forwardX * thrust, reduced ? 0 : near ? 4.4 : 3.7, forwardZ * thrust);
      p.color.setHex(actor.pursuer ? 0x967475 : 0xffffff);
      p.right.set(acrossX, 0, acrossZ);
      p.up.set(0, 1, 0);
      p.normal.copy(hitNormal);
      if (Number.isFinite(contact))
        p.wall.copy(center).addScaledVector(tangent, Math.max(0, contact - 0.12));
      else p.normal.setScalar(0);
    }
  }
  private step(p: Piece, dt: number) {
    p.age += dt;
    if (!dt) return;
    const { center, velocity } = p;
    if (p.room && p.age >= p.split) {
      const scatter = (p.left + p.rightEdge - 1) * (p.near ? 9.8 : 5.2) + Math.sin(p.spin) * 1.5;
      velocity.multiplyScalar(0.39 + Math.random() * 0.41).addScaledVector(p.right, scatter);
      velocity.y += (p.top + p.bottom - 1) * 4.3;
      // Drag leaves the horizontal heading unchanged until collision. Cast once
      // for each new trajectory, so fragments also hit the sides of a corridor.
      tangent.set(velocity.x, 0, velocity.z).normalize();
      const distance = shotScenery(
        p.room,
        center,
        tangent,
        shotSurface(p.room, center, tangent, 10, p.normal),
        p.normal,
      );
      if (Number.isFinite(distance))
        p.wall.copy(center).addScaledVector(tangent, Math.max(0, distance - 0.045));
      else p.normal.setScalar(0);
      p.room = null;
    }
    if (!p.settled) velocity.y -= 16 * dt;
    center.addScaledVector(velocity, dt);
    if (center.y >= p.ceiling) {
      center.y = p.ceiling;
      velocity.y = -Math.abs(velocity.y) * 0.39;
    }
    if (p.normal.lengthSq() && projected.subVectors(center, p.wall).dot(p.normal) < 0) {
      center.addScaledVector(p.normal, -projected.dot(p.normal));
      velocity.reflect(p.normal).multiplyScalar(0.32);
      p.split = Math.min(p.split, p.age);
      p.normal.setScalar(0);
      p.spin *= -1.5;
    }
    if (center.y < p.floor) {
      center.y = p.floor;
      if (p.bounced || velocity.y > -1.5) {
        velocity.y = 0;
        p.settled = true;
      } else {
        velocity.y *= -0.24;
        p.bounced = true;
        velocity.multiplyScalar(0.66);
      }
    }
    velocity.multiplyScalar(Math.exp(-(p.settled ? 7.5 : 1.15) * dt));
  }
  private draw(p: Piece) {
    const age = Math.max(0, p.age - p.split);
    const f = p.age / p.life;
    const scale =
      (1 - THREE.MathUtils.smoothstep(f, 0.68, 1)) *
      (1 - 0.19 * THREE.MathUtils.smoothstep(age, 0, 0.19));
    const roll = p.spin * Math.min(0.65, age);
    const tilt = p.settled ? -Math.PI / 2 : Math.sin(roll) * 0.79;
    rotation.setFromEuler(euler.set(tilt, p.turn + roll * 0.38, roll, "YXZ"));
    face.set(1, 0, 0).applyQuaternion(rotation);
    p.up.set(0, 1, 0).applyQuaternion(rotation);
    const light =
      (1.08 + 1.35 * (1 - THREE.MathUtils.smoothstep(p.age, 0.035, 0.27))) * (1 - 0.66 * f);
    decay.copy(p.color).multiplyScalar(light);
    const heat = Math.exp(-p.age * 12);
    for (const j of indices) {
      const a = p.left + ((j % 4) / 3) * (p.rightEdge - p.left);
      const b = p.bottom + Math.floor(j / 4) * 0.5 * (p.top - p.bottom);
      const u = a + (a === 0 || a === 1 ? 0 : Math.cos(b * 59 + a * 14) * 0.036);
      const v =
        b + (b === 0 || b === 1 ? 0 : p.slant * (a - 0.5) + Math.sin(a * 51 + b * 41) * 0.042);
      const x = (u - (p.left + p.rightEdge) * 0.5) * scale * p.width;
      const y = (v - (p.top + p.bottom) * 0.5) * scale * p.height;
      projected.copy(p.center).addScaledVector(face, x).addScaledVector(p.up, y);
      const id = this.count++;
      this.positions.setXYZ(id, projected.x, Math.max(p.floor, projected.y), projected.z);
      this.uvs.setXY(id, p.uv.x + u * p.uv.z, p.uv.y + v * p.uv.w);
      this.colors.setXYZ(id, decay.r, decay.g * (1 - 0.42 * heat), decay.b * (1 - 0.82 * heat));
    }
  }
  update(dt: number) {
    this.count = 0;
    for (const p of this.pieces)
      if (p.age < p.life) {
        this.step(p, dt);
        if (p.age < p.life) this.draw(p);
      }
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, this.count);
    if (this.count)
      this.positions.needsUpdate = this.uvs.needsUpdate = this.colors.needsUpdate = true;
  }
}
