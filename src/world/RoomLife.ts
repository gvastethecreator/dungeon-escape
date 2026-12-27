import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ScenePlace } from "./ScenePlaces";

const { sin, cos } = Math;
const smooth = THREE.MathUtils.smoothstep;

// Each lump has a hot core behind broken plates of carbon. Leave narrow
// gaps of varying width between plates and pick out a few plates with ash.
function coalBed() {
  const shell = new THREE.IcosahedronGeometry(1, 0);
  const faces = shell.getAttribute("position");
  const points: number[] = [],
    colors: number[] = [];
  const color = new THREE.Color();
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone(),
    center = a.clone();
  function face(inset: number, radius: number, tint: number, heat = 1) {
    color.setHex(tint).multiplyScalar(heat);
    for (const v of [a, b, c]) {
      const point = v.clone().lerp(center, inset).multiplyScalar(radius);
      points.push(point.x, point.y, point.z);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let i = 0; i < faces.count; i += 3) {
    a.fromBufferAttribute(faces, i);
    b.fromBufferAttribute(faces, i + 1);
    c.fromBufferAttribute(faces, i + 2);
    for (const v of [a, b, c]) v.multiplyScalar(1 + 0.16 * sin(15 * v.x + 9 * v.y + 5 * v.z));
    center
      .copy(a)
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    face(0, 1, i % 4 === 0 ? 0xffa43a : 0xff510a, 2.6);
    face(0.127 + 0.07 * sin(i), 1.025, 0x8c300f);
    face(0.21 + 0.09 * sin(i), 1.065, i % 5 === 0 ? 0x897366 : i % 2 ? 0x412619 : 0x211714);
  }
  shell.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true }),
    13,
  );
  mesh.name = "Hearth coals";
  const pose = new THREE.Object3D();
  for (let i = 0; i < mesh.count; i++) {
    const angle = i * 2.4,
      radius = 0.036 * Math.sqrt(i);
    pose.position.set(
      radius * cos(angle),
      0.125 - radius * 0.19 + 0.009 * sin(7 * i),
      radius * sin(angle),
    );
    pose.rotation.set(i * 0.46, angle, 0.37 * cos(i));
    pose.scale.set(0.042 + 0.009 * sin(i), 0.035, 0.036 + 0.007 * cos(i));
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, color.setHex(0xffffff));
  }
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

// One batch per resident floor for transient sparks, insects and drips.
// Life is purely visual: no occupancy, target, minimap or shadow caster.
export class RoomLife {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial(),
    256,
  );
  readonly sites: (ScenePlace & {
    y: number;
    phase: number;
    wicks: THREE.Vector3[];
    startled: number;
    near: boolean;
    glow: number;
    tint: number;
  })[] = [];
  private readonly pose = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private coals?: ReturnType<typeof coalBed>;
  private last = -1;
  private readonly detailed: boolean;

  constructor(
    private readonly mood: DungeonMoodId,
    private readonly beams: readonly THREE.Object3D[],
  ) {
    this.detailed = mood === "ancient" || mood === "iron" || mood === "fungal";
    this.mesh.name = "Hearth and room life";
    this.mesh.userData.warmupVariant = "room-life";
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color);
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }

  // Register the final seat after late chests, loot and hazards have moved
  // or removed any colliding scene. Never light an abandoned candidate.
  registerPlace(place: ScenePlace, object: THREE.Object3D) {
    const wicks: THREE.Vector3[] = [];
    if (place.kind === "camp") {
      this.coals = coalBed();
      this.coals.position.set(place.x, 0, place.z);
      this.mesh.add(this.coals);
    }
    const tips: readonly THREE.Vector3[] = object.userData.wicks ?? [];
    if (tips.length) object.updateMatrix();
    for (const [index, tip] of tips.entries()) {
      if (index % 3 === 1) continue;
      wicks.push(tip.clone().applyMatrix4(object.matrix));
    }
    this.sites.push({
      ...place,
      y: wicks.length ? wicks[0]!.y + 0.085 : place.kind === "camp" ? 0.32 : 0.48,
      phase: Math.abs(sin(place.x * 12.73 + place.z * 3.41)) * 37,
      wicks,
      startled: -100,
      near: false,
      glow: 0,
      tint: 0xff863e,
    });
  }

  hearth(floorY: number) {
    const camp = this.sites.find((site) => site.kind === "camp");
    return camp && { x: camp.x, y: camp.y + floorY, z: camp.z };
  }

  private fleck(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    yaw = 0,
    roll = 0,
    gain = 1,
  ) {
    const mesh = this.mesh;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    const pose = this.pose;
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(0, yaw, roll, "YXZ");
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, pose.matrix);
    mesh.setColorAt(mesh.count++, this.color.setHex(tint).multiplyScalar(gain));
  }

  update(
    viewer: THREE.Vector3Like,
    time: number,
    reduced: boolean,
    frozen: boolean,
    torch: number,
  ) {
    const tick = reduced ? -2 : Math.floor(time * 12);
    if ((frozen && this.last >= 0 && !reduced) || tick === this.last) return;
    this.last = tick;
    const t = reduced ? 0 : tick / 12;
    const mesh = this.mesh;
    mesh.count = 0;
    for (const s of this.sites) {
      const { x, z, yaw, kind } = s;
      const dist = Math.hypot(x - viewer.x, z - viewer.z);
      const u = t + s.phase;
      const heat = 0.85 + 0.1 * sin(u * 2.2) + 0.05 * sin(u * 5);
      const fungus =
        this.mood === "fungal" && (kind === "nest" || kind === "remains" || kind === "arrival");
      s.tint = fungus
        ? 0xa7e457
        : kind === "arrival" && (this.mood === "sunken" || this.mood === "frost")
          ? 0x8accff
          : kind === "arrival" && this.mood === "obsidian"
            ? 0xb2a0ff
            : 0xff813a;
      s.glow =
        kind === "arrival"
          ? this.mood === "iron"
            ? 11 * heat
            : 7
          : kind === "camp"
            ? 11 * heat
            : s.wicks.length
              ? 6 * heat
              : fungus
                ? 4
                : 0;
      if (!reduced && dist > 12) {
        s.near = false;
        continue;
      }
      if (kind === "camp" && this.coals) {
        const bed = this.coals;
        for (let i = 0; i < bed.count; i++) {
          const pulse = 0.82 + 0.29 * sin(u * 1.37 + i * 3.8) + 0.18 * sin(u * 2.1 + i * 0.7);
          bed.setColorAt(i, this.color.setRGB(pulse, pulse * pulse, pulse * pulse));
        }
        bed.instanceColor!.needsUpdate = true;
        if (!reduced)
          for (let i = 0; i < 3; i++) {
            const v = (u * 0.43 + i * 0.37) % 1;
            if (v > 0.62) continue;
            const r = 0.005 * (1 - v);
            this.fleck(
              x + 0.061 * sin(i * 17 + v * 5),
              0.15 + v * (0.42 + 0.11 * i),
              z + 0.07 * cos(i + v * 3),
              r,
              1.84 * r,
              r,
              0xff9236,
              i,
              v,
              1.2 - v,
            );
          }
      }
      for (const wick of s.wicks) {
        const phase = u * 6 + wick.z * 21;
        const h = 0.041 + 0.009 * sin(phase);
        this.fleck(
          wick.x,
          wick.y + h * 0.78,
          wick.z,
          0.021,
          h,
          0.021,
          0xff912a,
          phase,
          0.11 * cos(phase),
          1.65,
        );
        this.fleck(wick.x, wick.y + 0.021, wick.z, 0.022, 0.024, 0.022, 0xffed94);
      }
      if (!this.detailed || reduced) continue;
      const near = dist < 2 + torch * 1.3;
      if (near && !s.near) s.startled = t;
      s.near = near;
      const alarm = smooth(t - s.startled, 0, 0.58) * (1 - smooth(t - s.startled, 2.8, 6.4));
      if (kind === "camp" || kind === "store" || kind === "barricade") {
        // Beetles scatter sideways into debris. Heads point along the escape.
        for (let i = 0; i < 4; i++) {
          const side = i % 2 ? 1 : -1,
            a = yaw + side * 1.28 + 0.18 * sin(u * 5 + i);
          const run =
            side * (0.21 + 0.109 * i + (0.57 + 0.08 * i) * alarm + 0.08 * sin(u * 1.8 + i));
          const depth = 0.72 + 0.13 * sin(i + u * 0.94) - 0.24 * alarm;
          const bx = x + run * cos(yaw) + depth * sin(yaw),
            bz = z - run * sin(yaw) + depth * cos(yaw);
          this.fleck(bx, 0.024, bz, 0.027, 0.021, 0.053, 0x261811, a);
          this.fleck(
            bx + 0.043 * sin(a),
            0.025,
            bz + 0.043 * cos(a),
            0.021,
            0.018,
            0.017,
            0x0c0806,
            a,
          );
          this.fleck(bx, 0.043, bz, 0.009, 0.004, 0.026, 0x966340, a);
        }
      }
      if (kind === "remains" || kind === "nest") {
        for (let i = 0; i < 8; i++) {
          const a = u * (3 + i * 0.18) + i * 13;
          this.fleck(
            x + (0.32 + 0.2 * alarm) * sin(a),
            0.37 + 0.17 * cos(a * 1.28) + alarm * 0.48,
            z + 0.3 * cos(a * 0.92),
            0.013,
            0.01,
            0.022,
            0x191411,
            a,
          );
        }
      }
      if (fungus) this.spores(x, z, u);
      if ((kind === "cell" || kind === "workshop") && this.mood !== "fungal")
        this.drip(x + sin(yaw) * 0.88, z + cos(yaw) * 0.88, u);
    }
    if (this.detailed && !reduced)
      for (const beam of this.beams) {
        const { x, z } = beam.position;
        if (beam.userData.leak || Math.hypot(x - viewer.x, z - viewer.z) > 12) continue;
        if (this.mood === "fungal") this.spores(x, z, t + Math.abs(x));
        else this.moths(x, z, t + Math.abs(z));
      }
    if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private moths(x: number, z: number, t: number) {
    const iron = this.mood === "iron";
    for (let i = 0; i < 4; i++) {
      const a = t * (1.57 + i * 0.27) + i * 3.1;
      const px = x + (0.38 + i * 0.14) * sin(a),
        pz = z + 0.51 * cos(a * 1.2);
      const py = (iron ? 0.85 : 2.23) + 0.46 * sin(a * 0.71) + 0.12 * cos(a * 3);
      const flap = 0.47 + sin(t * 24 + i) * 0.91;
      this.fleck(px, py, pz, 0.012, 0.012, 0.046, 0x4d3728, -a);
      for (const side of [-1, 1]) {
        const span = side * 0.041 * cos(flap);
        this.fleck(
          px + span * cos(a),
          py + 0.041 * sin(flap),
          pz + span * sin(a),
          0.05,
          0.006,
          0.033,
          iron ? 0xf8aa67 : 0xdad5bc,
          -a,
          side * flap,
          0.66 + 0.31 * cos(a),
        );
      }
    }
  }

  private spores(x: number, z: number, t: number) {
    for (let i = 0; i < 28; i++) {
      const age = (t + 0.016 * i) % 5.3;
      if (age >= 3.6) continue;
      const a = i * 2.4 + age * 0.63;
      const reach = 0.1 + (0.15 + i * 0.024) * smooth(age, 0, 2.5);
      const r = (0.011 + 0.002 * (i % 5)) * sin(age * 0.87);
      this.fleck(
        x + sin(a) * reach,
        0.2 + (0.28 + 0.12 * (i % 4)) * age,
        z + cos(a) * reach,
        r,
        r,
        r,
        0xcbe973,
      );
    }
  }

  private drip(x: number, z: number, t: number) {
    const age = t % 3.72;
    if (age < 0.9) this.fleck(x, 4 - age * age * 4.9, z, 0.012, 0.056, 0.012, 0xa5c2ce);
    else if (age < 1.28) {
      const f = (age - 0.9) / 0.38;
      for (let i = 0; i < 7; i++)
        this.fleck(
          x + 0.25 * f * cos(i * 2.4),
          0.012 + f * (1 - f) * 0.38,
          z + 0.25 * f * sin(i * 2.4),
          0.009,
          0.017,
          0.009,
          0x809ba9,
        );
    }
  }
}
