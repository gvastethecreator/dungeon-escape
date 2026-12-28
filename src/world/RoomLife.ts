import type { GroundContact } from "./GroundContact";
import type { StaticFireEffect } from "./StaticDungeonScene";
import { roomLight, tubeStrength } from "../systems/LivingLight";
import { fallingLeaves, shedSpores } from "./CanopyLife";
import { gateDraft, vent } from "./RoomDrafts";
import { RoomMotes } from "./RoomMotes";
import { furnaceSparks } from "./IronFurnace";
import { chestLight } from "./ChestPresentation";
import type { StaticChestActor } from "./StaticDungeonActorTypes";
import { grateSparks } from "./PassageLights";
import { flurry, splash, spillway } from "./ColdDrafts";
import { moltenSeam, type FireTraces } from "./FireTraces";
import type { LocalLightGrid } from "./LocalLightGrid";
import * as THREE from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ScenePlace } from "./ScenePlaces";

const { sin, cos } = Math;
const smooth = THREE.MathUtils.smoothstep;
// Point one icosahedron vertex up before stretching the flame along Y.
const wickTip = new THREE.Matrix4().makeRotationZ(Math.atan(2 / (1 + Math.sqrt(5))));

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
// Ambient effects only: no occupancy, target, minimap or shadow caster.
export class RoomLife {
  groundContact?: GroundContact;
  fungalCaps?: readonly THREE.Matrix4[];
  fire?: FireTraces;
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
  readonly corners: {
    site: Pick<ScenePlace, "x" | "z" | "yaw">;
    rim?: boolean;
    passage?: number;
    wall?: boolean;
    position: THREE.Vector3;
    gain: number;
    overhead: boolean;
    fracture: boolean;
  }[] = [];
  private readonly pose = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private coals?: ReturnType<typeof coalBed>;
  private lastTick = -1;
  private lastTime = -1;
  private ambientCount = 0;
  private impulse = 0;
  private readonly beamReactions = new Map<THREE.Object3D, { near: boolean; startled: number }>();
  private lastDrop = -1;
  private lit = false;
  private impact?: THREE.Vector3Like;
  private readonly gaze = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly motes = new RoomMotes(this.eye, this.gaze);
  private chips?: THREE.InstancedMesh;
  private moving = false;
  private lastX = 0;
  private lastZ = 0;

  // Keep disturbances until the room is next drawn.
  disturb(radius: number) {
    this.impulse = Math.max(this.impulse, radius);
  }

  takeDrip() {
    const impact = this.impact;
    this.impact = undefined;
    return impact;
  }

  constructor(
    private readonly mood: DungeonMoodId,
    private readonly beams: readonly THREE.Object3D[],
    private readonly ceiling: number,
  ) {
    this.mesh.add(this.motes.mesh);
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
      if (this.mood === "ash") this.coals.scale.set(0.83, 0.86, 0.71);
      this.mesh.add(this.coals);
    }
    const tips: readonly THREE.Vector3[] =
      this.mood === "backrooms" ? [] : (object.userData.wicks ?? []);
    if (tips.length) object.updateMatrix();
    for (const [index, tip] of tips.entries()) {
      if (index % 3 === 1) continue;
      wicks.push(tip.clone().applyMatrix4(object.matrix));
    }
    const { kind, x, z, yaw } = place;
    // Only the final prop seat owns a pool. Skip existing fires, wicks and
    // openings, including the luminous nest in the fungal rooms.
    if (
      !wicks.length &&
      kind !== "camp" &&
      kind !== "arrival" &&
      !(this.mood === "iron" && kind === "workshop") &&
      !(this.mood === "ancient" && kind === "cell") &&
      !(this.mood === "fungal" && (kind === "nest" || kind === "remains"))
    ) {
      const forward = kind === "cell" ? 1.05 : kind === "store" ? 0.74 : 0.89;
      const side = kind === "nest" ? -0.48 : kind === "workshop" ? 0.58 : 0.36;
      const overhead = roomLight[this.mood].height >= 3.5;
      const fracture = this.mood === "obsidian" || this.mood === "molten";
      this.corners.push({
        position: new THREE.Vector3(
          x + forward * sin(yaw) + side * cos(yaw),
          overhead ? 1.78 : fracture ? -0.18 : 0.63,
          z + forward * cos(yaw) - side * sin(yaw),
        ),
        site: place,
        overhead,
        fracture,
        gain: 0,
      });
    }
    // The Grim plinth sits back against the wall, away from the floor scatter.
    const flame = this.mood === "grim" && kind === "arrival" && wicks[0];
    this.sites.push({
      ...place,
      ...(flame && { x: flame.x, z: flame.z }),
      y: wicks.length ? wicks[0]!.y + 0.085 : place.kind === "camp" ? 0.32 : 0.48,
      phase: Math.abs(sin(place.x * 12.73 + place.z * 3.41)) * 37,
      wicks,
      startled: -100,
      near: false,
      glow: 0,
      tint: 0xff863e,
    });
  }

  // Grazing light at the room boundary and behind secondary furniture.
  // Reuse the biome's openings, seams and growth in the existing mote batch.
  rim(x: number, z: number, yaw: number) {
    if (this.corners.some((c) => (c.position.x - x) ** 2 + (c.position.z - z) ** 2 < 2.4 ** 2))
      return;
    const overhead = roomLight[this.mood].height >= 3.5;
    const fracture = this.mood === "obsidian" || this.mood === "molten";
    this.corners.push({
      site: { x, z, yaw },
      position: new THREE.Vector3(x, overhead ? 2.25 : fracture ? -0.18 : 0.63, z),
      overhead,
      fracture,
      gain: 0,
      rim: true,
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
    luminous = false,
    orientation?: THREE.Matrix4,
  ) {
    const mesh = this.mesh;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    if (this.moving) {
      const fade = this.motes.visibility(x, y, z);
      if (!fade) return;
      w *= fade;
      h *= fade;
      d *= fade;
    }
    const pose = this.pose;
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(0, yaw, roll, "YXZ");
    pose.updateMatrix();
    if (orientation) pose.matrix.multiply(orientation);
    mesh.setMatrixAt(mesh.count, pose.matrix);
    this.color.setHex(tint).multiplyScalar(gain);
    if (this.moving && !luminous) this.motes.illuminate(x, z, this.color);
    mesh.setColorAt(mesh.count++, this.color);
  }

  private reaction(
    state: { near: boolean; startled: number },
    t: number,
    dist: number,
    torch: number,
    impulse: number,
    step: boolean,
  ) {
    const near = dist < 1.95 + torch * 1.9;
    if (
      (near && !state.near) ||
      dist < impulse ||
      (step && dist < 2.65 && t - state.startled > 3.2)
    )
      state.startled = t;
    state.near = near;
    const age = t - state.startled;
    return smooth(age, 0, 0.58) * (1 - smooth(age, 2.8, 6.4));
  }

  // The free stones use the coloured salvage material but are instanced
  // directly, bypassing the vertex tint and contact of the static batch.
  registerChips(mesh: THREE.InstancedMesh) {
    const g = mesh.geometry,
      p = g.getAttribute("position");
    const attr = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const v = 0.21 + 0.77 * smooth(p.getY(i), 0, 0.035);
      attr.setXYZ(i, v, v * 0.91, v * 0.84);
    }
    g.setAttribute("color", attr);
    this.chips = mesh;
  }

  // Publish emitters before the spill grid is drawn. Animate only after the
  // completed grid contains both the room lights and the player's torch.
  light(time: number, reduced: boolean, frozen: boolean) {
    const tick = reduced ? -2 : Math.floor(time * 12);
    if ((frozen && this.lastTick >= 0 && !reduced) || tick === this.lastTick) return;
    for (const s of this.sites) {
      const { kind } = s;
      const u = (reduced ? 0 : tick / 12) + s.phase;
      const heat = 0.85 + 0.1 * sin(u * 2.2) + 0.05 * sin(u * 5);
      const fungus =
        this.mood === "fungal" && (kind === "nest" || kind === "remains" || kind === "arrival");
      s.tint = fungus
        ? 0xa7e457
        : kind === "arrival" && (this.mood === "sunken" || this.mood === "frost")
          ? 0x8accff
          : kind === "arrival" && this.mood === "obsidian"
            ? 0xffbe88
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
      if (this.mood === "backrooms") s.glow = 0;
      // A raised lantern throws its pool much farther down than a floor votive.
      if ((this.mood === "grim" || this.mood === "ancient") && kind === "vigil" && s.y > 2)
        s.glow = (s.wicks.length > 6 ? 18 : 10) * heat;
    }
  }
  update(
    viewer: THREE.Vector3Like,
    time: number,
    reduced: boolean,
    frozen: boolean,
    torch: number,
    camera?: THREE.PerspectiveCamera,
    floorY = 0,
    grid?: LocalLightGrid,
    chests?: readonly StaticChestActor[],
    gate?: THREE.Group | null,
    fires?: readonly StaticFireEffect[],
  ) {
    const tick = reduced ? -2 : Math.floor(time * 12);
    if (reduced || frozen) {
      this.impulse = 0;
      this.impact = undefined;
    }
    if (frozen && this.lastTick >= 0 && !reduced) {
      // A time-freeze reward can be collected while the other flecks are paused.
      this.mesh.count = this.ambientCount;
      return;
    }
    if (tick === this.lastTick && (reduced || time === this.lastTime)) return;
    // Keep the stride threshold on its original 12 Hz clock. A fast drop
    // travels over half a metre in that interval, so draw motion every frame.
    const previous = this.lastTime;
    let step = false;
    if (tick !== this.lastTick) {
      const stride = Math.hypot(viewer.x - this.lastX, viewer.z - this.lastZ);
      step = previous >= 0 && stride > 0.085 && stride < 1.5;
      this.lastX = viewer.x;
      this.lastZ = viewer.z;
    }
    this.eye.copy(viewer);
    this.eye.y -= floorY;
    if (camera) this.gaze.set(0, 0, -1).applyQuaternion(camera.quaternion);
    else this.gaze.set(0, 0, 0);
    this.lastTick = tick;
    this.lastTime = reduced ? -1 : time;
    const impulse = Math.max(this.impulse, !this.lit && torch > 0.1 ? 3.85 : 0);
    this.lit = torch > 0.1;
    this.impulse = 0;
    const t = reduced ? 0 : time;
    const mesh = this.mesh;
    mesh.count = 0;
    this.motes.begin(grid);
    if (gate && !reduced) gateDraft(this.motes, gate);
    this.fire?.draw(this.motes, t, reduced);
    this.moving = false;
    for (const source of this.corners) {
      if (!source.fracture && !reduced && source.gain <= 0) continue;
      const {
        position: { x, z },
        site: { yaw },
        overhead,
      } = source;
      if (source.passage && (this.mood === "frost" || this.mood === "sunken")) {
        if (!reduced && (x - viewer.x) ** 2 + (z - viewer.z) ** 2 < 196) {
          if (this.mood === "frost") flurry(this.motes, x, z, yaw, t);
          else spillway(this.motes, x, source.position.y, z, yaw, t, viewer.x, viewer.z);
        }
        continue;
      }
      if (source.wall) {
        if (reduced || source.gain <= 0) continue;
        if (this.mood === "iron")
          furnaceSparks(
            this.motes,
            source.site.x,
            source.position.y,
            source.site.z,
            yaw,
            overhead,
            t,
            source.gain,
          );
        else {
          this.moving = true;
          this.glints(x, z, t + x - z, 0, 7, source.position.y, source.gain);
          this.moving = false;
        }
        continue;
      }
      // The opening stays cut into the stone even in torchlight.
      if (source.fracture) {
        const deep = source.rim && this.mood === "obsidian";
        const fade = reduced
          ? 1
          : 1 - smooth(Math.hypot(x - viewer.x, z - viewer.z), deep ? 14 : 12, deep ? 18.5 : 16);
        if (!fade) continue;
        if (source.passage && !reduced && this.mood === "obsidian" && fade === 1) {
          this.moving = true;
          this.glints(x, z, t + x * 0.73 - z, 0, 5);
          this.moving = false;
        }
        if (this.mood === "molten") {
          moltenSeam(this.motes, x, z, yaw, reduced ? 0.84 : 0.65 * fade + 0.35 * source.gain, t);
          continue;
        }
        const direction = sin(x * 3.7 + z) > 0 ? 1 : -1;
        this.motes.add(
          "seam",
          x,
          0.003,
          z,
          direction * 0.64,
          0.32,
          yaw + 0.36 * sin(x + z * 3.7),
          0,
          0xd59aff,
          reduced ? 0.84 : 0.65 * fade + 0.35 * source.gain,
        );
        continue;
      }
      const gain = reduced ? 0.76 : source.gain;
      const color = roomLight[this.mood].shaft;
      const slot = overhead ? "skylight" : this.mood === "iron" ? "vent" : null;
      const growth = this.mood === "fungal" || this.mood === "grim";
      this.motes.add(
        slot ?? "lichen",
        x,
        overhead ? this.ceiling - 0.018 : 0.012,
        z,
        slot ? 0.29 : 0.49,
        slot ? 0.33 : 0.26,
        yaw,
        0,
        color,
        gain,
      );
      if (source.passage && !reduced && this.mood === "iron") grateSparks(this.motes, x, z, t);
      if (source.passage && !reduced && this.mood === "verdant")
        fallingLeaves(this.motes, x, z, t, gain);
      if (growth)
        for (let i = 0; i < 5; i++) {
          const a = i * 2.4;
          this.motes.add(
            "lichen",
            x + 0.23 * cos(a),
            0.026,
            z + 0.087 * sin(a),
            0.062,
            0.016 + 0.03 * cos(a) ** 2,
            a,
            1.32,
            color,
            gain * 0.78,
          );
        }
    }
    if (this.chips) {
      const poses = this.chips.instanceMatrix.array;
      for (let i = 0; i < this.chips.count; i++) {
        const x = poses[16 * i + 12]!,
          z = poses[16 * i + 14]!,
          h = poses[16 * i + 13]!;
        const fade = reduced ? 1 : 1 - smooth((x - viewer.x) ** 2 + (z - viewer.z) ** 2, 36, 64);
        if (!fade) continue;
        this.motes.add("contact", x, 0.008, z, 0.137, 0.108, 0, 0, 0x100c07, (0.8 - 5 * h) * fade);
      }
    }
    for (const s of this.sites) {
      this.moving = false;
      const { x, z, yaw, kind } = s;
      const dist = Math.hypot(x - viewer.x, z - viewer.z);
      const u = t + s.phase;
      if (!reduced && dist > 15) {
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
        if (!reduced) vent(this.motes, x, 0.155, z, t, this.mood === "ash" ? 0.83 : 1, "smoke");
      }
      for (const wick of s.wicks) {
        // A narrow tip leans away from the steady core at the wick.
        const phase = u * 5.7 + wick.z * 21 + wick.x * 13;
        const draft = 0.26 * sin(u * 2.3) + 0.16 * cos(phase);
        const h = 0.057 + 0.013 * sin(phase) + 0.009 * sin(phase * 1.73);
        if (!reduced) {
          // Light caught in soot just above the wick follows the leaning tip.
          const r = 0.115 + h * 0.82;
          this.motes.add(
            "ember",
            wick.x,
            wick.y + h,
            wick.z,
            r,
            r * 1.46,
            this.motes.facing(wick.x, wick.z),
            Math.PI / 2,
            0xff8c32,
            0.16 + 0.06 * sin(phase),
          );
        }
        const lean = h * draft;
        this.fleck(
          wick.x + lean * cos(yaw),
          wick.y + 0.009 + h,
          wick.z - lean * sin(yaw),
          0.021,
          h,
          0.021,
          0xff8824,
          yaw,
          -draft,
          1.88 + 0.18 * sin(phase),
          true,
          wickTip,
        );
        this.fleck(
          wick.x,
          wick.y + 0.017,
          wick.z,
          0.024,
          0.035,
          0.024,
          0xffe590,
          yaw,
          0,
          1,
          true,
          wickTip,
        );
      }
      if (reduced) continue;
      this.moving = true;
      const entry = kind === "arrival" || kind === "camp";
      const alarm = this.reaction(s, t, dist, torch, impulse, step);
      const age = t - s.startled;
      const damp = this.mood === "sunken" || this.mood === "verdant" || this.mood === "backrooms";
      const hot = this.mood === "molten" || this.mood === "ash";
      if (
        (entry || kind === "store" || kind === "barricade") &&
        !hot &&
        this.mood !== "frost" &&
        this.mood !== "obsidian"
      ) {
        this.beetles(x, z, yaw, u, age, damp, dist);
      }
      if (
        (kind === "remains" || kind === "nest" || (entry && this.mood === "grim")) &&
        !hot &&
        this.mood !== "frost"
      ) {
        for (let i = 0; i < 3; i++) {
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
      const px = x + sin(yaw) * 1.03,
        pz = z + cos(yaw) * 1.03;
      if (
        (damp && (entry || kind === "store" || kind === "nest")) ||
        (this.mood === "backrooms" && kind === "barricade") ||
        ((this.mood === "ancient" || this.mood === "iron") &&
          (kind === "cell" || kind === "workshop"))
      ) {
        this.drip(px, pz, u, t, previous, dist, floorY);
      }
      if ((this.mood === "backrooms" || this.mood === "verdant") && (entry || kind === "barricade"))
        this.litter(px, pz, u, age, yaw);
      if (this.mood === "frost" && (entry || kind === "workshop")) this.rime(px, pz, u);
      if (this.mood === "obsidian" && s.wicks.length) this.glints(px, pz, u, alarm);
      if ((this.mood === "grim" || this.mood === "obsidian") && s.wicks.length)
        this.moths(x, z, u, alarm, s.y);
      // Short bursts of disturbed grit settle before the next step.
      if (age < 1.1) this.grit(px, pz, age);
    }
    this.moving = true;
    if (!reduced)
      for (const beam of this.beams) {
        const { x, z } = beam.position;
        const dist = Math.hypot(x - viewer.x, z - viewer.z);
        if (dist > 14) {
          this.beamReactions.delete(beam);
          continue;
        }
        let state = this.beamReactions.get(beam);
        if (!state) {
          state = { near: false, startled: -100 };
          this.beamReactions.set(beam, state);
        }
        const alarm = this.reaction(state, t, dist, torch, impulse, step);
        const u = t + Math.abs(x + z);
        if (this.mood === "iron" && beam.position.y < 0.2)
          vent(this.motes, x, 0.06, z, t, 0.95, "steam");
        if (beam.position.y > 3.5) this.dust(x, z, u, alarm, beam.position.y);
        if (this.mood === "obsidian") this.glints(x, z, u, alarm, 7, 1.35);
        if (this.mood === "verdant") fallingLeaves(this.motes, x, z, u, 1);
        if (this.mood === "frost" && dist < 13) {
          this.rime(x, z, u);
          if (!beam.userData.leak) flurry(this.motes, x, z, beam.rotation.y, t);
        }
        if (beam.userData.leak) continue;
        if (this.mood === "sunken") {
          this.drip(x, z, u, t, previous, dist, floorY);
          spillway(this.motes, x, beam.position.y, z, beam.rotation.y, t, viewer.x, viewer.z);
        }
        if (this.mood === "verdant" || this.mood === "ancient") this.moths(x, z, u, alarm, 2.23);
        else if (this.mood === "ash" || this.mood === "molten" || this.mood === "frost")
          this.drift(x, z, u, t - state.startled);
      }
    // The office has no skylights. Follow the actual fixture, including
    // the hanging tube, and let the dust go dark during a brownout.
    if (!reduced && this.mood === "backrooms" && fires) {
      for (let i = 0; i < fires.length; i++) {
        const lamp = fires[i]!.flame;
        if (!(lamp.material instanceof THREE.MeshStandardMaterial)) continue;
        const p = lamp.getWorldPosition(this.pose.position);
        if (this.motes.inReach(p.x, p.z))
          this.dust(p.x, p.z, t + i, 0, p.y - floorY, tubeStrength(t, i, false));
      }
    }
    if (!reduced && this.fungalCaps) shedSpores(this.motes, this.fungalCaps, viewer, t);
    this.motes.end();
    this.ambientCount = mesh.count;
    this.moving = false;
    if (!reduced && !frozen && chests) this.chestSparks(chests, t);
    if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private chestSparks(chests: readonly StaticChestActor[], time: number) {
    for (const chest of chests) {
      if (chest.opened) continue;
      const { x, z } = chest.root.position;
      const distance = Math.hypot(this.eye.x - x, this.eye.z - z);
      if (distance >= 14) continue;
      const tint = chestLight(chest);
      const scale = (1 + 0.8 * smooth(distance, 3, 10)) * (1 - smooth(distance, 11, 14));
      for (let i = 0; i < 7; i++) {
        const phase = i * 2.4 + x + z;
        const age = (time * (0.32 + 0.055 * (i % 3)) + i * 0.618 + Math.abs(x * 0.17)) % 1;
        const glint = Math.max(0, sin(phase + age * 10)) ** 6;
        const r = scale * (0.009 + 0.009 * glint) * sin(age * Math.PI);
        this.fleck(
          x + 0.58 * cos(phase + age * 0.65),
          0.82 + age * (0.65 + 0.16 * cos(phase)),
          z + 0.51 * sin(phase + age),
          r,
          r * (1.2 + glint),
          r,
          tint,
          phase,
          0.22,
          1.9 + 4 * glint,
          true,
        );
      }
    }
  }

  private beetles(
    x: number,
    z: number,
    yaw: number,
    t: number,
    age: number,
    damp: boolean,
    dist: number,
  ) {
    const facing = sin(yaw),
      side = cos(yaw);
    for (let i = 0; i < 4; i++) {
      const sign = i % 2 ? 1 : -1;
      const flight =
        smooth(age, 0.054 * i, 0.46 + 0.067 * i) * (1 - smooth(age, 3 + 0.29 * i, 6.2));
      const run =
        sign * (0.14 + 0.119 * i + (0.51 + 0.083 * i) * flight + 0.09 * sin(t * 1.84 + i));
      const depth = 1.03 + 0.17 * sin(i * 5.4 + t * 0.84) - 0.46 * flight;
      const bx = x + run * side + depth * facing,
        bz = z - run * facing + depth * side;
      const a = yaw + sign * (1.64 + 0.48 * flight + 0.31 * sin(t * 4 + i));
      const dx = sin(a),
        dz = cos(a),
        s = 0.85 + 0.115 * (i % 3);
      this.motes.add("contact", bx, 0.008, bz, 0.088 * s, 0.108 * s, a, 0, 0x120c09, 0.8);
      this.fleck(bx, 0.031, bz, 0.036 * s, 0.03, 0.055 * s, damp ? 0x536862 : 0x5e5047, a);
      this.fleck(bx, 0.036, bz, 0.003, 0.029, 0.05 * s, 0x1b1211, a);
      this.fleck(bx + 0.055 * s * dx, 0.028, bz + 0.055 * s * dz, 0.027, 0.024, 0.027, 0x463126, a);
      this.fleck(
        bx - 0.008 * dz,
        0.058,
        bz + 0.008 * dx,
        0.012,
        0.005,
        0.03 * s,
        damp ? 0xbad6b5 : 0xd2b998,
        a,
        0,
        0.56 + 0.33 * cos(a + t),
      );
      const legs = 1 - smooth(dist, 4, 5);
      if (!legs) continue;
      // Three opposing pairs of legs swing in alternating tripods.
      for (let leg = -1; leg <= 1; leg++) {
        const swing = 0.014 * sin(t * 11 + i + leg * Math.PI);
        for (let side = -1; side <= 1; side += 2) {
          const d = leg * 0.031 * s + side * swing,
            offset = side * 0.04 * s;
          this.fleck(
            bx + d * dx + offset * dz,
            0.014,
            bz + d * dz - offset * dx,
            0.026 * s * legs,
            0.005,
            0.005,
            0x493421,
            a - side * leg * 0.49,
            -side * 0.46,
          );
        }
      }
    }
  }

  private moths(x: number, z: number, t: number, alarm: number, flight: number) {
    const wing = this.mood === "obsidian" ? 0xb79fdb : this.mood === "grim" ? 0xaba774 : 0xdad5bc;
    for (let i = 0; i < 2; i++) {
      const a = t * (1.57 + i * 0.27) + i * 3.1;
      const px = x + (0.38 + i * 0.14 + 0.33 * alarm) * sin(a),
        pz = z + (0.51 + alarm * 0.53) * cos(a * 1.2);
      const py = flight + alarm * 0.48 + 0.46 * sin(a * 0.71) + 0.12 * cos(a * 3);
      const scale = 0.68 + i * 0.15;
      const flap = 0.47 + sin(t * (19 + i * 4) + i) * 0.91;
      this.fleck(px, py, pz, 0.012 * scale, 0.012 * scale, 0.046 * scale, 0x4d3728, -a);
      for (let side = -1; side <= 1; side += 2) {
        const span = side * 0.041 * scale * cos(flap);
        this.fleck(
          px + span * cos(a),
          py + 0.041 * scale * sin(flap),
          pz + span * sin(a),
          0.05 * scale,
          0.006 * scale,
          0.033 * scale,
          wing,
          -a,
          side * flap,
          0.74 + 0.59 * cos(a) ** 2,
          true,
        );
      }
    }
  }

  private drip(
    x: number,
    z: number,
    u: number,
    t: number,
    previous: number,
    dist: number,
    floorY: number,
  ) {
    const period = (this.mood === "sunken" ? 2.32 : 3.87) + 0.29 * sin(x + z);
    const age = u % period;
    const fall = Math.sqrt(this.ceiling / 4.9);
    if (age < fall) {
      this.motes.add(
        "drop",
        x,
        this.ceiling - age * age * 4.9,
        z,
        0.022,
        0.018 + age * 0.106,
        Math.atan2(this.eye.x - x, this.eye.z - z),
        Math.PI / 2,
        0xe1f7ff,
        0.96 * smooth(age, 0, 0.1),
      );
      return;
    }
    if (
      age - fall < t - previous &&
      previous >= 0 &&
      t - previous < 0.3 &&
      t - this.lastDrop > 1.3 &&
      dist < 6.5
    ) {
      this.lastDrop = t;
      this.impact = { x, y: floorY + 0.025, z };
    }
    const water = this.mood === "sunken";
    const scale = water ? 1 : this.mood === "backrooms" ? 0.38 : 0.65;
    splash(this.motes, x, z, age - fall, scale, water);
  }

  private grit(x: number, z: number, age: number) {
    for (let i = 0; i < 6; i++) {
      const f = age / (0.61 + 0.04 * i);
      if (f > 1) continue;
      const a = i * 2.4,
        r = 0.14 + f * 0.56,
        s = 0.017 * (1 - f);
      this.motes.add(
        "ash",
        x + r * sin(a),
        0.019 + f * (1 - f) * (0.91 + 0.72 * sin(i)),
        z + r * cos(a),
        s,
        s * 0.7,
        a,
        a + f * 4,
        0xad8864,
        0.7,
      );
    }
  }

  private dust(x: number, z: number, t: number, alarm: number, height = 3.94, power = 1) {
    const yaw = Math.atan2(this.gaze.x, this.gaze.z);
    for (let i = 0; i < 15; i++) {
      const seed = i * 7.37 + x * 0.31 - z * 0.53;
      const clock = t * (0.65 + 0.31 * cos(seed));
      const f = (clock * 0.048 + i * 0.381) % 1;
      const sway = 0.52 + 0.21 * sin(clock * 0.45 + i) + alarm * 0.23;
      const dx = sway * sin(seed + clock * 0.81);
      const dz = 0.58 * cos(i * 11 + clock * 0.72);
      const y = height - 0.08 - (height - 0.32) * f + 0.14 * sin(clock + i) + alarm * 0.16;
      // Light falls off across the shaft. An eddy can lift a grain back
      // through the same beam before it settles. Fade at both ends.
      const beam = 1 - smooth(dx * dx + dz * dz, 0.09, 0.65);
      const gain = power * beam * sin(Math.PI * f) * (0.68 + 0.32 * cos(i + clock) ** 2);
      const size = (this.mood === "frost" ? 0.048 : 0.028) + 0.014 * sin(seed);
      this.motes.add(
        "ember",
        x + 0.29 + dx,
        y,
        z + dz,
        size,
        size * (0.82 + 0.24 * sin(clock + i)),
        yaw,
        Math.PI / 2,
        roomLight[this.mood].shaft,
        gain,
      );
    }
  }

  private litter(x: number, z: number, t: number, age: number, yaw: number) {
    const paper = this.mood === "backrooms";
    for (let i = 0; i < 3; i++) {
      const s = i % 2 ? 1 : -1;
      const f = Math.max(0, Math.min(1, (age - i * 0.045) / 1.36));
      const lift = Math.sin(Math.PI * f) ** 2;
      const flutter = 0.5 + 0.5 * sin(t * 2.3 + i * 11);
      const h = 0.018 + lift * (0.31 + 0.08 * i) + 0.047 * flutter ** 4;
      const u = (0.14 + 0.116 * i + 0.34 * lift) * s,
        v = 0.23 * cos(i * 7) + 0.29 * lift;
      const px = x + u * cos(yaw) + v * sin(yaw),
        pz = z - u * sin(yaw) + v * cos(yaw);
      const angle = yaw + i + lift * 3;
      if (h < 0.16)
        this.motes.add(
          "contact",
          px,
          0.009,
          pz,
          0.091,
          0.065,
          angle,
          0,
          0x211708,
          0.42 * (1 - h / 0.16),
        );
      this.motes.add(
        paper ? "paper" : "leaf",
        px,
        h,
        pz,
        paper ? 0.064 : 0.056,
        paper ? 0.042 : 0.03,
        angle,
        flutter * 0.38 + lift * 6.28,
        paper ? (i % 2 ? 0xb59166 : 0xe3d2af) : i % 2 ? 0xc0a14d : 0x91ae4f,
        0.91,
        0.014 * (1 + 0.4 * sin(t * 3 + i)),
      );
    }
  }

  private drift(x: number, z: number, t: number, age: number) {
    const cold = this.mood === "frost",
      hot = this.mood === "molten";
    const kick = age < 1.4 ? sin(age * 2.24) : 0;
    // Each source sheds a short, irregular plume. Hot cores slow down,
    // cool and turn to ash instead of looping at one speed across the room.
    const yaw = Math.atan2(this.gaze.x, this.gaze.z);
    const heat = 0.5 + 0.5 * sin(2.3 * t + x - z + 0.68 * sin(t * 4.7));
    for (let i = 0; i < (cold ? 6 : hot ? 9 : 7); i++) {
      const a = i * 2.39996 + x * 0.7 - z * 0.17;
      const spark = !cold && (hot ? i % 3 !== 0 : i % 7 === 0);
      const speed = (spark ? 0.34 : cold ? 0.15 : 0.09) * (1 + 0.39 * sin(17 * a));
      const f = (t * speed + i * 0.61803) % 1;
      const rising = 1 - (1 - f) * (1 - f);
      const life = smooth(f, 0, 0.12) * (1 - smooth(f, 0.52, 1));
      const gain = life * (spark ? 0.38 + 0.55 * heat : 0.91);
      const size = (0.015 + 0.019 * cos(i) ** 2) * (spark ? 1.2 - f : 1);
      const r = spark ? 0.075 + 0.39 * rising : 0.39 + 0.44 * f;
      const turn = a + f * (2.1 + sin(a)) + 0.36 * sin(t * 1.82 + a);
      const dx = r * sin(turn) + 0.23 * f * sin(t * 1.1 + f) + kick * sin(a) * 0.32;
      const dz = r * cos(turn) + 0.18 * f * cos(t * 0.67 + f) + kick * cos(a) * 0.32;
      const y = 0.08 + (spark ? rising * (1.84 + 0.86 * sin(a)) : (1 - f) * 3.75) + 0.23 * kick;
      this.motes.add(
        spark ? "ember" : cold ? "ice" : "ash",
        x + dx,
        y,
        z + dz,
        size,
        size * (spark ? 1.2 + 1.9 * (1 - f) : 1),
        spark ? yaw : a,
        spark ? 1.57 + 0.25 * cos(turn) : t * 2 + i,
        cold ? 0xcde7fa : spark ? (f < 0.28 ? 0xffad55 : f < 0.55 ? 0xf56722 : 0xa43a18) : 0xe0cab5,
        gain,
        spark ? 0 : size * 0.36,
      );
    }
  }

  private glints(x: number, z: number, t: number, alarm: number, count = 6, height = 0, gain = 1) {
    // Spinning dust catches the purple reflection only at grazing angles.
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + t * 0.47;
      const r = 0.24 + (0.67 * (i % 5)) / 4 + alarm * 0.44;
      const shine = Math.pow(Math.abs(cos(i * 7 + t * 1.62)), 8);
      this.fleck(
        x + sin(a) * r,
        height
          ? height + 0.49 * sin(a * 1.8) - 0.24 * cos(i + t)
          : 0.19 + 0.13 * cos(i + t * 2) + alarm * 0.35,
        z + cos(a) * r,
        0.049,
        0.009,
        0.017,
        0xd6afff,
        a,
        t * 1.6 + i,
        gain * (0.09 + 2.6 * shine),
        height > 0,
      );
    }
  }

  private rime(x: number, z: number, t: number) {
    // A short draft carries ice needles out of the crack before they settle.
    for (let i = 0; i < 6; i++) {
      const f = ((t + 0.14 * i) % 4.3) / 2.1;
      if (f > 1) continue;
      const a = i * 2.4,
        r = f * (0.16 + i * 0.01),
        s = 0.016 * sin(Math.PI * f);
      this.motes.add(
        "ice",
        x + 0.78 * f + r * sin(a),
        0.23 + 0.45 * f + r * cos(a),
        z + r * cos(2 * a),
        1.57 * s,
        0.62 * s,
        a,
        a + t,
        0xc0e0f4,
        0.68,
      );
    }
  }
}
