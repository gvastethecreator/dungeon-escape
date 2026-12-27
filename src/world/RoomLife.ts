import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ScenePlace } from "./ScenePlaces";

const { sin, cos } = Math;
const smooth = THREE.MathUtils.smoothstep;

// One batch per resident floor. The hearth has first claim on the pool.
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
      if (kind === "camp") {
        for (let i = 0; i < 21; i++) {
          const a = i * 2.4,
            r = 0.043 * Math.sqrt(i);
          this.fleck(
            x + r * cos(a),
            0.159 + 0.021 * cos(i * 7),
            z + r * sin(a),
            0.044,
            0.024,
            0.021,
            i % 4 ? 0xe64811 : 0xffaf45,
            a,
            0,
            0.75 + 0.48 * sin(i + u * 2),
          );
        }
        if (!reduced)
          for (let i = 0; i < 7; i++) {
            const v = (u * 0.54 + i * 0.397) % 1;
            const r = 0.013 * (1 - v);
            this.fleck(
              x + 0.13 * sin(i * 17 + v * 4) + v * 0.23,
              0.18 + v * v * (0.55 + 0.11 * i),
              z + 0.14 * cos(i + v * 2),
              r,
              2 * r,
              r,
              0xffb457,
              i,
              v,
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
