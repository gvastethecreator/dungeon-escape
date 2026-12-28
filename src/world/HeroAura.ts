import * as THREE from "three";
import { MOBILITY_BOOST_DURATION_SECONDS } from "../game/MobilityBoost";
import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import { FRENZY_CURSE_DURATION_SECONDS } from "../game/FrenzyCurse";
import type { ControllerState } from "../player/FirstPersonController";
import type { DungeonWorld } from "./DungeonWorld";

const ease = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;
const sand = new THREE.Color(0xffd79c);
const sun = new THREE.Color(0xffad31);
const blood = new THREE.Color(0xff262e);
const coal = new THREE.Color(0xff601b);

function strength(left: number, duration: number, reduced: boolean) {
  const age = duration - left;
  const start = ease(age, 0, 0.21);
  const flare = 1 - ease(age, 0.19, 0.64);
  const last = 1 - ease(left, 0.42, 2.5);
  const beat = reduced ? 0 : Math.cos(left * 7.5);
  return (
    start *
    ease(left, 0, 0.48) *
    (1 + flare * (reduced ? 0.14 : 0.86) + last * (0.46 * beat - 0.19))
  );
}

// All strokes share one depth-tested draw. Each pair of vertices describes a
// cross section, so the ends can taper without a texture or a billboard.
export class HeroAura {
  // Under 4,096 vertices with all timers and both boots active.
  private readonly points = new THREE.BufferAttribute(new Float32Array(4096 * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly colors = new THREE.BufferAttribute(new Float32Array(4096 * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly geometry = new THREE.BufferGeometry();
  readonly mesh = new THREE.Mesh(
    this.geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  readonly tint = new THREE.Color();
  readonly origin = new THREE.Vector3();
  light = 0;
  private count = 0;
  private readonly trail = Array.from({ length: 32 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dz: 0,
    life: 0,
    side: 1,
    bend: 0,
  }));
  private next = 0;
  private feathers = 0;
  private readonly boot = new THREE.Vector3();
  private readonly vane = new THREE.Vector3();
  private readonly quill = new THREE.Vector3();
  private travel = 0;
  private eggAge = 0;
  constructor() {
    this.geometry.setAttribute("position", this.points);
    this.geometry.setAttribute("color", this.colors);
    this.mesh.name = "Hero aura";
    this.mesh.frustumCulled = false;
    this.mesh.material.forceSinglePass = true;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }
  warmup(on: boolean) {
    this.mesh.visible = on;
    this.geometry.setDrawRange(0, 3);
  }
  reset() {
    this.light = this.travel = this.eggAge = this.feathers = 0;
    this.mesh.visible = false;
    for (const p of this.trail) p.life = 0;
  }
  private addLight(tint: THREE.Color, scale: number) {
    this.tint.r += tint.r * scale;
    this.tint.g += tint.g * scale;
    this.tint.b += tint.b * scale;
  }
  private point(x: number, y: number, z: number, tint: THREE.Color, power: number) {
    this.points.setXYZ(this.count, x, y, z);
    this.colors.setXYZ(this.count++, power * tint.r, power * tint.g, power * tint.b);
  }
  // A thin blade with a hot spine and a softer trailing edge.
  private blade(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    wx: number,
    wy: number,
    wz: number,
    tint: THREE.Color,
    power: number,
  ) {
    this.point(x, y, z, tint, power);
    this.point(x + dx * 0.23 + wx, y + dy * 0.23 + wy, z + dz * 0.23 + wz, tint, power * 0.21);
    this.point(x + dx, y + dy, z + dz, tint, 0);
    this.point(x, y, z, tint, power);
    this.point(
      x + dx * 0.23 - wx * 0.36,
      y + dy * 0.23 - wy * 0.36,
      z + dz * 0.23 - wz * 0.36,
      tint,
      power * 0.72,
    );
    this.point(x + dx, y + dy, z + dz, tint, 0);
  }
  private curl(
    x: number,
    y: number,
    z: number,
    r: number,
    angle: number,
    sweep: number,
    rise: number,
    width: number,
    tint: THREE.Color,
    power: number,
  ) {
    let ax = x + Math.cos(angle) * r,
      az = z + Math.sin(angle) * r,
      ay = y;
    let w = 0,
      e = 0;
    for (let j = 1; j <= 16; j++) {
      const t = j / 16,
        a = angle + t * sweep;
      const radius = r * (1 + 0.24 * t);
      const bx = x + Math.cos(a) * radius,
        bz = z + Math.sin(a) * radius,
        by = y + t * rise;
      const next = width * Math.sin(t * Math.PI) * (0.85 + 0.24 * Math.cos(j * 5.73));
      const hot = power * Math.sin(t * Math.PI) * (1.5 - t) * (0.82 + 0.24 * Math.cos(j * 8.3));
      const nx = (ax - x) / r,
        nz = (az - z) / r,
        mx = (bx - x) / radius,
        mz = (bz - z) / radius;
      this.point(ax, ay, az, tint, e);
      this.point(ax + nx * w, ay + w * 0.47, az + nz * w, tint, e * 0.12);
      this.point(bx, by, bz, tint, hot);
      this.point(bx, by, bz, tint, hot);
      this.point(bx + mx * next, by + next * 0.47, bz + mz * next, tint, hot * 0.12);
      this.point(ax + nx * w, ay + w * 0.47, az + nz * w, tint, e * 0.12);
      ax = bx;
      ay = by;
      az = bz;
      w = next;
      e = hot;
    }
  }

  // Seed ahead in the direction of travel. From then on the current keeps
  // its original heading, even on a tight turn or a backwards step.
  private gusts(world: DungeonWorld, dt: number, wind: number, energy: number, low: number) {
    const { x, y, z } = this.origin;
    const { x: dx, y: dz } = world.windDirection;
    this.travel += Math.min(0.85, world.windSpeed * dt);
    while (this.travel >= 0.23) {
      this.travel -= 0.23;
      const i = this.next,
        p = this.trail[i]!;
      this.next = (i + 1) % this.trail.length;
      p.side = i % 2 ? 1 : -1;
      const width = p.side * (1.19 + 0.38 * Math.sin(i * 13.14));
      p.x = x + dx * 3.34 + dz * width;
      p.z = z + dz * 3.34 - dx * width;
      p.y = y + (0.63 + 0.54 * Math.cos(i * 9.61)) * low;
      p.dx = dx;
      p.dz = dz;
      p.life = 1;
      p.bend = 0.13 * Math.sin(i * 3.78);
    }
    for (let i = 0; i < this.trail.length; i++) {
      const p = this.trail[i]!;
      if (p.life <= 0) continue;
      p.life = Math.max(0, p.life - dt * (1.62 + wind * 0.51));
      const t = 1 - p.life,
        reach = 1.15 + wind * 0.66;
      const push = t * t * p.side * 0.83;
      const u = p.x + p.dz * push - p.dx * t * 1.86,
        v = p.z - p.dx * push - p.dz * t * 1.86;
      const close = ease((u - x) * (u - x) + (v - z) * (v - z), 0.54, 1.19);
      const glow = energy * Math.sin(t * Math.PI) * (0.47 + 0.39 * wind) * close;
      this.blade(
        u,
        p.y + t * p.bend,
        v,
        p.dx * reach,
        -p.bend,
        p.dz * reach,
        p.dz * 0.023,
        0.026,
        -p.dx * 0.023,
        sand,
        glow,
      );
      this.blade(
        u,
        p.y + t * p.bend,
        v,
        p.dx * reach,
        -p.bend,
        p.dz * reach,
        p.dz * 0.094,
        0.089,
        -p.dx * 0.094,
        sand,
        glow * 0.11,
      );
      for (let j = 1; j <= 3; j++) {
        const spread = p.side * (0.086 * j + 0.058 * t);
        const run = 0.38 + 0.24 * j;
        const lift = p.y + t * p.bend + 0.12 * Math.sin(i * 5.1 + j * 0.78);
        this.blade(
          u + p.dz * spread,
          lift,
          v - p.dx * spread,
          p.dx * run,
          -p.bend * 0.5,
          p.dz * run,
          0,
          0.014,
          0,
          sand,
          glow * (0.76 - 0.13 * j),
        );
      }
    }
  }

  // The runner solves each foot after the camera has moved. Append its
  // feathers to the same batch once the planted ankle is known.
  atBoot(foot: THREE.Object3D, side: number) {
    if (!this.feathers) return;
    foot.updateWorldMatrix(true, false);
    for (let j = 0; j < 4; j++) {
      const base = this.boot
        .set(side * 0.083, -0.051, 0.328 - j * 0.054)
        .applyMatrix4(foot.matrixWorld);
      const tip = this.vane
        .set(side * (0.376 - 0.05 * j), 0.148 - 0.051 * j, 0.276 - j * 0.059)
        .applyMatrix4(foot.matrixWorld)
        .sub(base);
      const width = this.quill
        .set(side * 0.083, -0.039, 0.365 - j * 0.054)
        .applyMatrix4(foot.matrixWorld)
        .sub(base);
      this.blade(
        base.x,
        base.y,
        base.z,
        tip.x,
        tip.y,
        tip.z,
        width.x,
        width.y,
        width.z,
        sand,
        this.feathers,
      );
      this.blade(
        base.x,
        base.y,
        base.z,
        tip.x * 1.14,
        tip.y * 1.14,
        tip.z * 1.14,
        width.x * 0.17,
        width.y * 0.17,
        width.z * 0.17,
        sun,
        this.feathers * 1.61,
      );
    }
    this.geometry.setDrawRange(0, this.count);
  }
  update(world: DungeonWorld, p: ControllerState | undefined, dt: number, reduced: boolean) {
    this.count = this.light = this.feathers = 0;
    this.mesh.visible = false;
    if (!p) return;
    const speed = world.mobilityBoostRemaining;
    const ward = world.luminousWardRemaining;
    const rage = world.frenzyCurseRemaining;
    const egg = world.isPhoenixArmed;
    const rescue = world.phoenixAge;
    this.eggAge = egg ? this.eggAge + dt : 0;
    const x = p.position.x,
      z = p.position.z,
      y = Math.max(0, p.jumpHeight) + 0.04;
    const low = 1 - 0.44 * p.slideDepth;
    const wind = Math.min(1, world.windSpeed / 10);
    const motion = reduced ? 0 : 1;
    this.origin.set(x, y, z);
    this.tint.setRGB(0, 0, 0);
    if (speed) {
      const life = strength(speed, MOBILITY_BOOST_DURATION_SECONDS, reduced);
      const t = (MOBILITY_BOOST_DURATION_SECONDS - speed) * motion;
      const step = p.stridePhase * motion;
      this.feathers = life * 1.07;
      const r =
        (reduced ? 0.78 : 0.54 + 0.24 * ease(t, 0, 0.45) + 0.06 * Math.sin(step) * wind) *
        (0.68 + 0.32 * ease(speed, 0, 1.4));
      for (let side = -1; side <= 1; side += 2) {
        const a = t * 2.61 + side * Math.PI * 0.5;
        this.curl(x, y + 0.018, z, r, a, 2.48, 0.26 * low, 0.041, sand, life * 0.66);
        this.curl(x, y + 0.046, z, r + 0.086, a - 0.14, 2.19, 0.31 * low, 0.014, sand, life * 0.74);
      }
      this.addLight(sand, life * (0.58 + 0.32 * wind));
      if (!reduced) this.gusts(world, dt, wind, life, low);
    }
    if (!speed || reduced) {
      if (this.travel || this.next || this.trail[0]!.life) {
        this.travel = this.next = 0;
        for (const trail of this.trail) trail.life = 0;
      }
    }
    if (ward) {
      const light = strength(ward, LUMINOUS_WARD_DURATION_SECONDS, reduced);
      const t = LUMINOUS_WARD_DURATION_SECONDS - ward;
      const r = 1.38 * (reduced ? 1 : ease(t, 0, 0.48)) * (0.81 + 0.19 * ease(ward, 0, 1.6));
      for (let j = 0; j < 24; j++) {
        const a = (tau * j) / 24,
          dx = Math.sin(a),
          dz = Math.cos(a);
        const length = j % 3 ? 0.28 : 0.63;
        this.blade(
          x + r * dx,
          0.031,
          z + r * dz,
          dx * length,
          0.015,
          dz * length,
          dz * 0.048,
          0,
          -dx * 0.048,
          sun,
          light * 1.28,
        );
        this.blade(
          x + r * dx,
          0.031,
          z + r * dz,
          -dx * 0.28,
          0.015,
          -dz * 0.28,
          dz * 0.037,
          0,
          -dx * 0.037,
          sun,
          light,
        );
        this.blade(
          x + r * dx,
          0.034,
          z + r * dz,
          dz * 0.36 - dx * 0.047,
          0.0,
          -dx * 0.36 - dz * 0.047,
          dx * 0.043,
          0,
          dz * 0.043,
          sun,
          light * 0.88,
        );
        if (j % 3 === 0) {
          const height = (0.74 + 0.24 * Math.cos(t * 3 * motion + a)) * low;
          this.blade(
            x + r * dx,
            0.042,
            z + r * dz,
            0,
            height,
            0,
            dz * 0.036,
            0,
            -dx * 0.036,
            sun,
            light * 0.43,
          );
        }
      }
      this.addLight(sun, light * 1.18);
    }
    if (rage) {
      const t = (FRENZY_CURSE_DURATION_SECONDS - rage) * motion;
      const beat = Math.pow(0.5 + 0.5 * Math.cos(t * 7), 5);
      const strengthRage =
        strength(rage, FRENZY_CURSE_DURATION_SECONDS, reduced) * (0.76 + 0.58 * beat * motion);
      for (let i = 0; i < 5; i++) {
        const a = (tau * i) / 5 - t * 0.36;
        for (let j = 0; j < 3; j++)
          this.curl(
            x,
            y + 0.016,
            z,
            0.94 + j * 0.066,
            a + j * 0.045,
            -0.78,
            (0.43 + 0.24 * beat - j * 0.12) * low,
            0.042,
            blood,
            strengthRage,
          );
      }
      this.addLight(blood, strengthRage * 0.74);
    }
    // The rebirth fans follow the shoulders and meet solid scenery.
    if (rescue >= 0 && rescue < 0.81 && !reduced) {
      const spread = ease(rescue, 0, 0.24);
      const burn = spread * (1 - ease(rescue, 0.24, 0.81));
      const dx = -Math.sin(p.lookYaw),
        dz = -Math.cos(p.lookYaw);
      for (let side = -1; side <= 1; side += 2) {
        for (let j = 0; j < 10; j++) {
          const beat = Math.sin(j * 13.84 + rescue * 8);
          const reach = side * spread * (1.3 - j * 0.077 + 0.17 * beat);
          const forward = 1.16 - j * 0.038 + 0.14 * beat;
          this.blade(
            x + dx * forward + dz * side * (0.78 + 0.2 * Math.sin(j * 22)),
            y + 0.52 * low,
            z + dz * forward - dx * side * (0.78 + 0.2 * Math.sin(j * 22)),
            reach * dz + dx * 0.29,
            low * (2.17 - j * 0.19 + 0.26 * beat),
            -reach * dx + dz * 0.29,
            dx * 0.047,
            0.036,
            dz * 0.047,
            j % 3 ? coal : sun,
            burn * 0.58,
          );
        }
      }
    }
    if (egg || (rescue >= 0 && rescue < 1.4)) {
      const flare = egg ? 1 - ease(this.eggAge, 0, 0.7) : 1 - ease(rescue, 0.28, 1.4);
      const t = (egg ? this.eggAge : rescue) * motion;
      const fire = egg ? 0.36 + 0.64 * flare : flare;
      for (let j = 0; j < 28; j++) {
        const a = j * 2.4 + t * 0.46,
          phase = (j * 0.381 + t * 0.61) % 1;
        const r = 0.68 + phase * (0.72 + flare * 0.54);
        const dx = Math.sin(a),
          dz = Math.cos(a);
        this.blade(
          x + r * dx,
          y + phase * low,
          z + r * dz,
          dz * 0.09,
          (0.16 + 0.47 * flare) * low,
          -dx * 0.09,
          dx * 0.038,
          0,
          dz * 0.038,
          coal,
          fire * Math.sin(phase * Math.PI) * 1.7,
        );
      }
      this.addLight(coal, fire * 0.69);
    }
    if (!this.count) return;
    this.light = Math.max(this.tint.r, this.tint.g, this.tint.b);
    if (this.light > 0) this.tint.multiplyScalar(1 / this.light);
    this.origin.y += 0.43 * low;
    this.mesh.visible = true;
    this.geometry.setDrawRange(0, this.count);
    this.points.needsUpdate = this.colors.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
