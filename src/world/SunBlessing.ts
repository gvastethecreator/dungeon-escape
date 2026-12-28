import * as THREE from "three";
import { sunMedallion } from "./SunMedallion";
import { isLuminousWardActive } from "../game/LuminousWard";
import type { ResidentEnemyActor } from "./ResidentEnemyRuntime";
import { shotScenery, shotSurface, type ShotgunRoom } from "./ShotgunSurface";

const radius = 6.4;
const interval = 2.5;
const contact = 0.33;
const retry = 0.12;
const fade = THREE.MathUtils.smoothstep;

function luminous(geometry: THREE.BufferGeometry) {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.material.forceSinglePass = true;
  return mesh;
}

// Cross section of the ray, with a hot centre and uneven slivers at its edges.
// Vertex colour controls the falloff on both renderers.
function sunlight() {
  const positions: number[] = [],
    colors: number[] = [];
  const indices: number[] = [];
  const samples = [0, 0.09, 0.15, 0.16, 0.22, 0.34, 0.36, 0.38, 0.55, 0.79, 0.8, 0.82, 1.3];
  const energy = [3, 2.6, 1.3, 1.75, 0.78, 0.25, 0.6, 0.2, 0.1, 0.053, 0.27, 0.05, 0];
  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length; i++) {
      const index = positions.length / 3;
      const x = side * samples[i]!;
      const e = energy[i]!;
      positions.push(x, 0, 0, x * 0.55, 1, 0);
      colors.push(1.4 * e, 0.86 * e, 0.32 * e, 1.2 * e, 1.04 * e, 0.61 * e);
      if (i) indices.push(index - 2, index - 1, index, index, index - 1, index + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return luminous(g);
}

function sunburst() {
  const positions: number[] = [],
    colors: number[] = [];
  function point(angle: number, r: number, e: number) {
    positions.push(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    colors.push(1.25 * e, 0.78 * e, 0.22 * e);
  }
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI) / 32,
      b = a + Math.PI / 32;
    point(a, 0, 1.9);
    point(a, 1.14, 0);
    point(b, 1.14, 0);
    point(a, 0.71, 1);
    point(b, 0.71, 1);
    point(b, 0.74, 0.8);
    point(a, 0.71, 1);
    point(b, 0.74, 0.8);
    point(a, 0.74, 0.8);
    if (i % 4 === 0) {
      point(a - 0.087, 0.77, 1.7);
      point(a, i % 8 === 0 ? 1.36 : 1.04, 0.17);
      point(a + 0.087, 0.77, 1.7);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return luminous(g);
}

const count = 68;
function cinders() {
  const g = new THREE.BufferGeometry();
  const colors = new Float32Array(count * 9);
  for (let i = 0; i < count; i++) {
    const strength = 0.7 + 0.5 * Math.sin(i * 9.9);
    colors.set([2, strength, 0.18, 1.5, strength, 0.14, 0.44, 0.11, 0.01], 9 * i);
  }
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(count * 9), 3).setUsage(THREE.DynamicDrawUsage),
  );
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return luminous(g);
}

export class SunBlessing {
  readonly root = new THREE.Group();
  readonly position = this.root.position;
  radiance = 0;
  private readonly crown = sunMedallion();
  private readonly corona = sunburst();
  private readonly column = sunlight();
  private readonly seal = sunburst();
  private readonly ash = cinders();
  private readonly ray = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly parts = [this.column, this.seal, this.ash, this.crown, this.corona];
  private victim?: ResidentEnemyActor;
  private age = interval;
  private interruptedAt = -1;
  private releaseTime = 0;
  private height = 0;
  private body = 0;
  private warm = false;

  constructor() {
    this.root.add(...this.parts);
    this.root.visible = false;
    this.crown.geometry.translate(0, -0.73, 0);
    this.crown.material.transparent = true;
    this.crown.material.depthWrite = false;
    this.crown.renderOrder = 5;
    this.corona.name = "Solar corona";
    this.seal.name = "Sun seal";
    this.seal.position.y = 0.038;
  }

  setWarmupVisible(on: boolean) {
    this.warm = on;
    this.root.visible = on;
    if (on) for (const part of this.parts) part.visible = true;
  }

  private clear(a: ResidentEnemyActor, eye: THREE.Vector3, room: ShotgunRoom) {
    if (
      a.defeated ||
      a.scaleX <= 0.001 ||
      a.scaleY <= 0.001 ||
      a.phaseVisibility < 0.5 ||
      a.spawnReveal < 0.35
    )
      return false;
    const ray = this.ray.copy(a.position);
    ray.y += room.floor ?? 0;
    ray.sub(eye);
    const d = ray.length();
    if (d < 0.001) return true;
    ray.multiplyScalar(1 / d);
    return (
      shotSurface(room, eye, ray, d, this.normal) >= d &&
      shotScenery(room, eye, ray, d, this.normal) >= d
    );
  }

  tick(
    dt: number,
    left: number,
    eye: THREE.Vector3,
    room: ShotgunRoom,
    actors: readonly ResidentEnemyActor[],
    aim?: THREE.Vector3Like,
  ) {
    if (!isLuminousWardActive(left)) {
      this.victim = undefined;
      this.age = interval;
      this.interruptedAt = -1;
      return;
    }
    this.age += dt;
    if (this.interruptedAt >= 0) this.releaseTime += dt;
    if (this.age >= interval && left > contact) {
      this.interruptedAt = -1;
      // Prefer a target the player can see. The blessing also protects the
      // flanks when the view ahead is clear.
      let best = Infinity;
      for (const a of actors) {
        const x = a.position.x - eye.x,
          z = a.position.z - eye.z;
        const distance = x * x + z * z;
        if (distance > radius * radius) continue;
        const dot = aim ? x * aim.x + z * aim.z : 0;
        const rank = dot > 0 && dot * dot > 0.42 * distance ? distance : distance + radius * radius;
        if (rank >= best || !this.clear(a, eye, room)) continue;
        best = rank;
        this.victim = a;
      }
      // Stay ready when the room is empty, without raycasting every frame.
      this.age = this.victim ? 0 : interval - retry;
    }
    const a = this.victim;
    if (!a) return;
    // Fade from the last pose without advancing the strike or the next target.
    if (
      this.interruptedAt >= 0 ||
      a.defeated ||
      (this.age >= contact && !this.clear(a, eye, room))
    ) {
      if (this.interruptedAt < 0) {
        this.interruptedAt = Math.max(0, this.age - dt);
        this.releaseTime = dt;
      }
      if (this.age >= contact) {
        this.victim = undefined;
        this.age = interval - retry;
      }
      return;
    }
    this.position.set(a.position.x, room.floor ?? 0, a.position.z);
    this.height = room.height;
    this.body = a.baseScale.y;
    if (this.age < contact) return;
    this.victim = undefined;
    return a;
  }

  update(left: number, reduced: boolean, camera?: THREE.PerspectiveCamera) {
    if (this.warm) return;
    const age = this.interruptedAt < 0 ? this.age : this.interruptedAt;
    const t = age - contact;
    const cancel = this.interruptedAt < 0 ? 1 : 1 - fade(this.releaseTime, 0, retry);
    this.radiance = 0;
    this.root.visible = left > 0 && cancel > 0 && t < 1.12 && !!camera;
    if (!this.root.visible || !camera) return;
    const dx = camera.position.x - this.position.x,
      dz = camera.position.z - this.position.z;
    const near = fade(dx * dx + dz * dz, 0.05, 3);
    // The last strike can land just before the ward expires. Release the
    // seal, shaft and reflected light together within the remaining time.
    const ending = fade(left, 0, 0.24) * cancel;
    const charge = fade(age, 0, 0.17) * ending;
    const strike = fade(t, -0.05, 0.04) * (1 - fade(t, 0.055, 0.41));
    this.radiance = reduced
      ? 0.25 * charge * (1 - fade(t, 0, 0.7))
      : (0.19 * charge + strike * 0.93 * ending) * (1 - fade(t, 0.23, 0.9)) * (0.45 + 0.55 * near);

    // The eye opens over the marked creature, then the rays separate
    // from the metal on contact. A blocked hit cancels the whole cue in tick.
    const crown = this.crown,
      corona = this.corona;
    const height = Math.min(this.height - 0.48, Math.max(1.6, this.body + 0.49));
    const distance = Math.sqrt(dx * dx + dz * dz);
    // Bound angular coverage even when a creature rushes into the camera.
    const size = Math.min(0.61, distance * 0.16);
    const open = fade(age, 0, 0.19);
    const release = fade(t, 0, 0.52);
    crown.visible = t < 0.48 && distance > 0.5;
    crown.position.set(0, height + (reduced ? 0 : 0.18 * (1 - open) + 0.18 * release), 0);
    crown.quaternion.copy(camera.quaternion);
    crown.scale.setScalar(size * (reduced ? 1 : 0.38 + 0.62 * open + 0.14 * strike));
    const face = charge * fade(distance, 0.5, 0.95);
    crown.material.opacity = face * (1 - fade(t, 0.04, 0.48));
    crown.material.color.setScalar(0.78 + 0.55 * charge + (reduced ? 0 : strike * 0.76));
    corona.visible = crown.visible || (t >= 0 && t < 0.73 && distance > 0.5);
    corona.position.copy(crown.position);
    corona.quaternion.copy(camera.quaternion);
    corona.rotateX(Math.PI / 2);
    if (!reduced) corona.rotateY(0.34 * open + 0.52 * release);
    corona.scale.setScalar(size * (reduced ? 1.18 : 1.18 - 0.21 * open + 0.57 * release));
    corona.material.opacity =
      face * (reduced ? 0.19 : 0.18 + 0.25 * strike) * (1 - fade(t, 0.08, 0.73));
    const seal = this.seal;
    seal.material.opacity =
      charge * (reduced ? 0.46 : 0.55 + strike * 0.46) * (1 - fade(t, 0.31, 1.03));
    seal.scale.setScalar(
      reduced ? 0.85 : 1 - 0.37 * fade(age, 0, contact) + 0.74 * fade(t, 0, 0.31),
    );

    const shaft = this.column;
    const drop = reduced ? 1 : fade(t, -0.22, 0);
    shaft.visible = drop > 0 && t < 0.61;
    shaft.rotation.y = Math.atan2(dx, dz);
    shaft.position.y = this.height * (1 - drop);
    shaft.scale.set(
      Math.min(
        distance * 0.27,
        reduced ? 0.36 : (0.19 + 0.74 * strike + 0.21 * drop) * (0.31 + 0.69 * near),
      ),
      this.height * drop,
      1,
    );
    shaft.material.opacity =
      (reduced ? 0.21 * charge : (0.44 + 0.32 * strike) * ending) *
      (0.21 + 0.79 * near) *
      (1 - fade(t, 0.09, 0.61));

    this.ash.visible = !reduced && t >= 0;
    if (!this.ash.visible) return;
    this.ash.rotation.y = shaft.rotation.y;
    this.ash.material.opacity = ending * (0.37 + 0.63 * near) * (1 - fade(t, 0.45, 1.12));
    const buffer = this.ash.geometry.getAttribute("position");
    const spread = 1 - Math.exp(-4 * t);
    for (let i = 0; i < count; i++) {
      const u = i / count,
        angle = i * 2.39996;
      const r = 0.05 + 0.23 * u + spread * (0.18 + 1.46 * u * u);
      const x = Math.cos(angle) * r,
        z = Math.sin(angle) * r;
      const y =
        (0.1 + (0.86 * ((i * 37) % count)) / count) * this.body + t * (1.4 + 2.4 * u) - t * t * 3.8;
      const w = y < 0 ? 0 : (0.003 + 0.014 * (1 - u)) * (1 - fade(t, 0.25, 1));
      buffer.setXYZ(i * 3, x - w, y, z);
      buffer.setXYZ(i * 3 + 1, x + w, y + 1.8 * w * Math.sin(angle), z);
      buffer.setXYZ(i * 3 + 2, x - (6 - 4 * t) * w * Math.cos(angle), y - (5.1 - 9 * t) * w, z);
    }
    buffer.needsUpdate = true;
  }

  dispose() {
    for (const part of this.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.root.clear();
  }
}
