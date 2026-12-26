import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import { response, type CreatureReaction } from "./PowerReactions";
import type { EnemyPresentationActor } from "./EnemyPresentation";

const ease = THREE.MathUtils.smoothstep;
const noise = (i: number) => THREE.MathUtils.euclideanModulo(Math.sin(i * 17.43 + 7) * 7143, 1);

// One chipped, tapered section for the palm, phalanges, roots and ejecta.
// Light catches the broken bevels even in the black beyond the lantern.
function carving() {
  const xyz: number[] = [],
    uv: number[] = [],
    rgb: number[] = [];
  const corners = [
    [-0.64, -1],
    [0.68, -1],
    [1, -0.51],
    [1, 0.64],
    [0.59, 1],
    [-0.7, 1],
    [-1, 0.58],
    [-1, -0.65],
  ];
  const sections = [
    [0, 0.68],
    [0.14, 1],
    [0.78, 0.94],
    [1, 0.62],
  ];
  function vertex(i: number, j: number, u: number, v: number, shade: number) {
    const [x, z] = corners[i % 8]!,
      [y, r] = sections[j]!;
    const w = r! * (0.92 + 0.14 * noise((i % 8) + j * 8));
    xyz.push(x! * w, y!, z! * w);
    uv.push(u, v);
    rgb.push(shade, shade, shade);
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 3; j++) {
      const shade =
        (j === 0 ? 0.31 : j === 2 ? 1.48 : 0.77) *
        [0.37, 0.59, 1.24, 1.08, 0.67, 0.41, 0.34, 0.42][i]!;
      const add = (u: number, v: number) => vertex(i + u, j + v, u, (j + v) / 3, shade);
      add(0, 0);
      add(0, 1);
      add(1, 1);
      add(0, 0);
      add(1, 1);
      add(1, 0);
    }
    if (i > 0 && i < 7)
      for (const j of [0, 3]) {
        vertex(0, j, 0, 0, 1);
        vertex(j ? i + 1 : i, j, 1, 0, 1);
        vertex(j ? i : i + 1, j, 0, 1, 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function mortar() {
  const data = new Uint8Array(32 * 32 * 4);
  for (let j = 0; j < 1024; j++) {
    const x = j % 32,
      y = j >> 5;
    const grain =
      noise((x >> 2) + 8 * (y >> 2)) * 0.47 +
      noise(j) * 0.32 +
      noise((x >> 1) + 16 * (y >> 1)) * 0.21;
    const value = grain < 0.28 ? 85 : grain < 0.45 ? 149 : grain < 0.66 ? 205 : 255;
    data.set([value, value, value, 255], 4 * j);
  }
  const map = new THREE.DataTexture(data, 32, 32);
  map.needsUpdate = true;
  return map;
}

export class LuminousWardVfx {
  readonly root = new THREE.Group();
  private readonly map = mortar();
  private readonly mesh = new THREE.InstancedMesh(
    carving(),
    new THREE.MeshBasicMaterial({ map: this.map, vertexColors: true, toneMapped: false }),
    320,
  );
  private readonly pose = new THREE.Object3D();
  private readonly frame = new THREE.Object3D();
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly hands: (CreatureReaction | null)[] = [null, null];
  private warming = false;
  private gesture = 0;
  private readonly gestures = [0, 0];
  constructor(private readonly sink?: SceneTextureSink) {
    this.sink?.register(this.map);
    this.root.name = "Hands of the dungeon";
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tint);
    this.mesh.count = 0;
    this.root.add(this.mesh);
  }
  setWarmupVisible(visible: boolean) {
    this.warming = visible;
    this.root.visible = visible;
    // A zero instance count is skipped by the WebGPU compiler.
    this.mesh.count = visible ? 1 : 0;
  }
  private part(
    x: number,
    y: number,
    z: number,
    rx: number,
    h: number,
    rz: number,
    pitch: number,
    roll: number,
    color: number,
    light = 1,
  ) {
    const p = this.pose;
    p.position.set(x, y, z);
    p.rotation.set(pitch, 0, roll, "ZXY");
    p.scale.set(rx, h, rz);
    p.updateMatrix();
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, this.matrix.multiplyMatrices(this.frame.matrix, p.matrix));
    this.mesh.setColorAt(i, this.tint.setHex(color).multiplyScalar(light));
  }
  private strike(f: CreatureReaction, gesture: number, remaining: number) {
    const t = f.age;
    const up = ease(t, 0.055, 0.18),
      sink = ease(t, 0.42, 0.91);
    const force = up * (1 - sink) * ease(remaining, 0, 0.24);
    const sweep = gesture === 1,
      fist = gesture === 2;
    const slam = fist ? ease(t, 0.23, 0.34) : 0;
    const light = 1 + 1.18 * Math.exp(-Math.abs(t - 0.18) * 12);
    const base = this.frame;
    const side = -f.sign * (0.82 + (sweep ? 1.51 * (0.5 - ease(t, 0.07, 0.35)) : 0));
    base.position.set(
      f.contact.x - f.dx * 1.21 + f.dz * side,
      -0.17 - (1 - force) * 4.1 - slam * 0.44,
      f.contact.z - f.dz * 1.21 - f.dx * side,
    );
    base.rotation.set(
      -0.08 * up - 0.14 * slam,
      Math.atan2(-f.dx, -f.dz) + f.sign * (sweep ? 1.34 - 2.27 * ease(t, 0.09, 0.38) : 0.48),
      -f.sign * (0.31 + 0.28 * sink),
      "YXZ",
    );
    base.updateMatrix();
    this.part(0.04, -0.72, 0, 0.74, 1.73, 0.57, 0.02, 0.03, 0x655648, light);
    this.part(0, 0.55, 0, 0.93, 1.53, 0.42, 0, -0.025, 0x665648, light);
    for (let i = 0; i < 5; i++) {
      const thumb = i === 0;
      let x = thumb ? -0.56 : (i - 2.5) * 0.435,
        y = thumb ? 1.02 : 1.9 - 0.14 * Math.abs(i - 2),
        z = thumb ? -0.12 : 0;
      const reach = thumb ? 0.85 : [0, 0.94, 1, 0.91, 0.73][i]!;
      const splay = thumb ? 0.94 : (2.5 - i) * 0.198;
      for (let j = 0; j < 3; j++) {
        const angle = -(fist
          ? 0.67 + j * 1.32
          : 0.17 + j * 0.5 + 0.27 * sink - 0.19 * up + 0.22 * ease(t, 0.18, 0.42));
        const roll = splay * (fist ? 0.44 : 1);
        const size = (thumb ? 0.268 : 0.223) * (1 - j * 0.09);
        const len = reach * [0.86, 0.62, 0.47][j]!;
        this.part(x, y, z, size, len + 0.046, size, angle, roll, 0x82705b, light);
        this.part(
          x,
          y - 0.018,
          z,
          size * 0.97,
          0.11,
          size * 0.98,
          angle,
          roll,
          0xffa22a,
          light * 4.2,
        );
        x -= Math.sin(roll) * Math.cos(angle) * len;
        y += Math.cos(roll) * Math.cos(angle) * len;
        z += Math.sin(angle) * len;
      }
    }
    for (let i = 0; i < 4; i++) {
      let x = (i - 1.5) * 0.33;
      for (let j = 0; j < 7; j++) {
        const dx = 0.126 * Math.sin(i * 1.6 + j * 0.97) + x * 0.055;
        this.part(
          x,
          j * 0.34 - 0.27,
          0.49 - 0.021 * j,
          0.065,
          0.42,
          0.073,
          0,
          -Math.atan2(dx, 0.34),
          0xa7652b,
          light,
        );
        x += dx;
      }
    }
    // Tangled root collar around the wrist.
    for (let i = 0; i < 9; i++) {
      const a = i * 0.36 - 1.54;
      this.part(
        0.73 * Math.sin(a),
        0.38 + 0.17 * Math.sin(2 * a),
        0.52 * Math.cos(a),
        0.081,
        0.36,
        0.082,
        -a,
        -1.44,
        0x975321,
        light,
      );
    }
    base.position.y = 0;
    base.rotation.set(0, 0, 0);
    base.updateMatrix();
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        r = 0.78 + 0.18 * Math.sin(i * 4.3);
      this.part(
        r * Math.cos(a),
        -0.44 + 0.28 * force,
        r * Math.sin(a),
        0.24,
        0.17 + force * (0.18 + 0.22 * noise(i)),
        0.22,
        0.43 * Math.sin(a),
        -0.54 * Math.cos(a),
        i % 3 ? 0x704830 : 0xe98a2a,
        light * force,
      );
    }
    for (let i = 0; i < 76; i++) {
      const age = t - 0.11 * noise(i);
      if (age <= 0) continue;
      const y = age * (2 + noise(i + 8) * 6.3) - age * age * 9;
      if (y < 0) continue;
      const r = 0.53 + age * (1 + noise(i + 81) * 4),
        size = 0.014 + 0.079 * noise(i + 52) ** 4;
      this.part(
        r * Math.cos(i * 2.4),
        y,
        r * Math.sin(i * 2.4),
        size,
        size * 1.68,
        size,
        age * 11,
        i + age * 6,
        i % 4 ? 0xffaa3a : 0x925223,
        light * (1 - sink),
      );
    }
  }
  update(
    remaining: number,
    actors: readonly EnemyPresentationActor[],
    reduced: boolean,
    viewer: THREE.Vector3Like,
    yaw: number,
  ) {
    if (this.warming) return;
    this.mesh.count = 0;
    this.root.visible = false;
    for (let i = 0; i < 2; i++) {
      const f = this.hands[i];
      if (!remaining || reduced || f?.event !== "ward" || f.age > 0.97) this.hands[i] = null;
    }
    if (!remaining || reduced) return;
    for (const a of actors) {
      const f = response(a);
      if (f.event !== "ward" || f.age < 0 || f.age > 0.1 || this.hands.includes(f)) continue;
      const slot = this.hands.indexOf(null);
      if (slot === -1) break;
      this.hands[slot] = f;
      this.gestures[slot] = this.gesture++ % 3;
    }
    for (let i = 0; i < 2; i++) {
      const f = this.hands[i];
      if (f) this.strike(f, this.gestures[i]!, remaining);
    }
    // Three fingers drum softly just inside the lantern's reach.
    if (!this.hands.some(Boolean)) {
      const t = LUMINOUS_WARD_DURATION_SECONDS - remaining;
      const life = ease(t, 0, 0.24) * ease(remaining, 0, 0.45);
      this.frame.position.set(viewer.x, 0, viewer.z);
      this.frame.rotation.set(0, yaw, 0);
      this.frame.updateMatrix();
      for (let i = 0; i < 3; i++) {
        const x = 2.4 - i * 0.18,
          y = (0.27 + 0.085 * Math.sin(t * 3 + i)) * life - 0.11;
        this.part(x, -0.28, -2.74, 0.105, 0.4 + y, 0.119, -0.36, -0.21, 0x645447, 0.56);
        this.part(x + 0.07, 0.07 + y, -2.91, 0.099, 0.046, 0.1, -0.34, -0.2, 0xffb74c, 0.58);
        this.part(x + 0.08, 0.1 + y, -2.92, 0.097, 0.19, 0.099, -0.78, -0.24, 0x786552, 0.6);
      }
    }
    if (this.mesh.count) {
      this.root.visible = true;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }
  dispose() {
    this.sink?.unregister(this.map);
    this.map.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.root.clear();
  }
}
