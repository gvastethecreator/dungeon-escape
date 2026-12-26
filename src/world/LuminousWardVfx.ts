import { LUMINOUS_WARD_DURATION_SECONDS } from "../game/LuminousWard";
import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";
import type { RoomSurfaceSet } from "./RoomSurfaceMaterials";
import { response, type CreatureReaction } from "./PowerReactions";
import type { EnemyPresentationActor } from "./EnemyPresentation";

const ease = THREE.MathUtils.smoothstep;
const noise = (i: number) => THREE.MathUtils.euclideanModulo(Math.sin(i * 17.43 + 7) * 7143, 1);

// A split wall block. The chipped faces share planar UVs across each bevel.
function carving() {
  const xyz: number[] = [],
    uv: number[] = [],
    rgb: number[] = [];
  const corners = [
    [-0.77, -1],
    [0.65, -1],
    [1, -0.64],
    [0.96, 0.81],
    [0.57, 0.92],
    [-0.65, 1],
    [-1, 0.59],
    [-0.97, -0.55],
  ];
  function vertex(i: number, j: number, shade: number, side: number) {
    const k = i % 8,
      p = corners[k]!,
      rand = noise(k + 8 * j);
    const w = (j === 0 ? 0.73 : j === 3 ? 0.66 : 1) * (0.9 + 0.17 * rand);
    const x = p[0]! * w,
      z = p[1]! * w;
    const y =
      [0, 0.09, 0.89, 1][j]! +
      (j === 1 ? 0.09 : j === 2 ? -0.14 : 0.05) * (noise(k + j * 11) - 0.5);
    xyz.push(x, y, z);
    const front = side === 0 || side === 4 || side === 5 || side === 1;
    uv.push(
      0.402 + 0.084 * (front || side < 0 ? x : z),
      0.35 + 0.19 * (side < 0 ? z * 0.5 + 0.5 : y),
    );
    const bevel = j === 2 || j === 3;
    rgb.push(shade, shade * (bevel ? 0.77 : 0.86), shade * (bevel ? 0.49 : 0.71));
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 3; j++) {
      const s = [0.29, 0.53, 1, 0.58, 0.74, 0.96, 0.4, 0.24][i]! * [0.28, 1, 1.9][j]!;
      for (const [u, v] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [0, 0],
        [1, 1],
        [1, 0],
      ] as const)
        vertex(i + u, j + v, s, i);
    }
    if (i > 0 && i < 7)
      for (const j of [0, 3]) {
        const shade = j ? 1.48 : 0.24;
        vertex(0, j, shade, -1);
        vertex(j ? i + 1 : i, j, shade, -1);
        vertex(j ? i : i + 1, j, shade, -1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function dustMask() {
  const data = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const d = Math.hypot((i % 16) - 7.5, Math.floor(i / 16) - 7.5);
    data.set([255, 255, 255, d < 5 + noise(i) * 3 ? Math.floor(4 * (1 - d / 9)) * 46 : 0], 4 * i);
  }
  const map = new THREE.DataTexture(data, 16, 16);
  map.needsUpdate = true;
  return map;
}

function batch(
  geometry: THREE.BufferGeometry,
  count: number,
  options: THREE.MeshBasicMaterialParameters,
) {
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({ toneMapped: false, ...options }),
    count,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color());
  mesh.count = 0;
  return mesh;
}

export class LuminousWardVfx {
  readonly root = new THREE.Group();
  private readonly rock = carving();
  private readonly mesh: THREE.InstancedMesh;
  private readonly paving: THREE.InstancedMesh;
  private readonly joints = batch(this.rock, 160, { vertexColors: true });
  private readonly map = dustMask();
  private readonly dust = batch(new THREE.PlaneGeometry(), 64, {
    map: this.map,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly batches: THREE.InstancedMesh[];
  private readonly pose = new THREE.Object3D();
  private readonly frame = new THREE.Object3D();
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly hands: (CreatureReaction | null)[] = [null, null];
  private readonly falls = Array.from({ length: 6 }, () => ({
    origin: new THREE.Vector3(),
    start: Infinity,
  }));
  private fallIndex = 0;
  private warming = false;
  private gesture = 0;
  private readonly gestures = [0, 0];
  constructor(
    private readonly sink?: SceneTextureSink,
    surfaces?: RoomSurfaceSet,
  ) {
    this.sink?.register(this.map);
    this.mesh = batch(this.rock, 384, { map: surfaces?.wall.map ?? null, vertexColors: true });
    this.paving = batch(this.rock, 112, { map: surfaces?.floor.map ?? null, vertexColors: true });
    this.root.name = "Hands of the dungeon";
    this.batches = [this.mesh, this.paving, this.joints, this.dust];
    this.root.add(...this.batches);
  }
  setWarmupVisible(visible: boolean) {
    this.warming = visible;
    this.root.visible = visible;
    for (const m of this.batches) m.count = visible ? 1 : 0;
  }
  private part(
    m: THREE.InstancedMesh,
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
    yaw = 0,
  ) {
    const p = this.pose;
    p.position.set(x, y, z);
    p.rotation.set(pitch, yaw, roll, "YXZ");
    p.scale.set(rx, h, rz);
    p.updateMatrix();
    if (m === this.mesh) light *= 0.136;
    else if (m === this.paving) light *= 0.094;
    const i = m.count++;
    m.setMatrixAt(i, this.matrix.multiplyMatrices(this.frame.matrix, p.matrix));
    m.setColorAt(i, this.tint.setHex(color).multiplyScalar(light));
  }
  private fingers(
    t: number,
    force: number,
    fist: boolean,
    sweep: boolean,
    sign: number,
    light: number,
  ) {
    for (let i = 0; i < 5; i++) {
      const thumb = i === 0;
      let x = sign * (thumb ? -0.91 : (i - 2.5) * 0.61),
        y = thumb ? 1.61 : 2.21 - 0.14 * Math.abs(i - 2),
        z = thumb ? -0.17 : 0;
      const reach = [0.87, 0.96, 1.08, 0.94, 0.72][i]!;
      const curl = ease(t, 0.093 + i * 0.024, 0.287 + i * 0.036);
      const spread = (thumb ? 0.95 : (2.42 - i) * 0.23) * sign;
      for (let j = 0; j < 3; j++) {
        const angle = -(fist
          ? 0.81 + j * 1.4
          : 0.08 + j * 0.385 + 0.05 * i + 0.08 * force + curl * (0.19 + j * 0.41));
        const roll = spread * (fist ? 0.35 : sweep ? 0.7 : 1) - 0.07 * j * sign;
        const thick = (thumb ? 0.365 : 0.319) * (1 - 0.084 * j);
        const len = reach * [0.92, 0.64, 0.5][j]!;
        const shade = light * (0.86 + 0.26 * noise(i * 7 + j));
        this.part(
          this.mesh,
          x,
          y,
          z,
          thick,
          len + 0.035,
          thick * 0.99,
          angle,
          roll,
          0xffffff,
          shade,
          0.16 * Math.sin(i + j),
        );
        if (j > 0 || i % 2 === 0)
          this.part(
            this.joints,
            x,
            y,
            z,
            thick * (0.79 + 0.14 * noise(i + j)),
            0.082,
            thick * 0.91,
            angle,
            roll + 0.16 * Math.cos(3 * i),
            0xffab3c,
            1.52 * light,
          );
        x -= Math.sin(roll) * len;
        y += Math.cos(roll) * Math.cos(angle) * len;
        z += Math.sin(angle) * Math.cos(roll) * len;
      }
    }
  }
  private strike(f: CreatureReaction, gesture: number, remaining: number) {
    const t = f.age,
      sign = f.sign,
      sweep = gesture === 1,
      fist = gesture === 2;
    const up = ease(t, 0.03, 0.17),
      sink = ease(t, 0.47, 0.88);
    const force = up * (1 - sink) * ease(remaining, 0, 0.24);
    const swing = ease(t, 0.15, 0.43),
      slam = fist ? ease(t, 0.19, 0.32) : 0;
    const light = 1.15 + 1.37 * Math.exp(-Math.abs(t - 0.21) * 9);
    const base = this.frame;
    const side = sign * (1.66 + (sweep ? 0.27 - 0.94 * swing : 0));
    base.position.set(
      f.contact.x - f.dx * 0.78 - f.dz * side,
      -0.076 - (1 - force) * 5.3 - slam * 0.59,
      f.contact.z - f.dz * 0.78 + f.dx * side,
    );
    base.rotation.set(
      -0.016 - 0.25 * swing,
      Math.atan2(-f.dx, -f.dz) + sign * (sweep ? -0.18 - 0.72 * swing : -0.285),
      sign * (sweep ? 0.58 + 0.67 * swing : fist ? 0.205 : 0.41 + 0.16 * swing),
      "YXZ",
    );
    base.scale.set(1.16, 1.07, 1);
    base.updateMatrix();
    this.part(this.mesh, 0, -1.17, 0, 0.99, 2.31, 0.7, 0.08, -0.07 * sign, 0xffffff, light * 0.58);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 3; i++) {
        this.part(
          this.mesh,
          (i - 1) * 0.78,
          0.32 + j * 0.89,
          0.05 * noise(j + i),
          0.46,
          0.99,
          0.54,
          0.04 * i,
          0.055 * Math.sin(i + j),
          0xffffff,
          light * (0.62 + 0.23 * noise(i + j * 3)),
        );
      }
    this.part(this.joints, 0, 0.57, 0, 1.08, 1.41, 0.46, 0.01, -0.02, 0xff8926, light * 0.37);
    this.fingers(t, force, fist, sweep, sign, light);
    for (let i = 0; i < 3; i++) {
      let x = (i - 1) * 0.47;
      for (let j = 0; j < 6; j++) {
        const dx = 0.22 * Math.sin(i * 2.1 + j * 1.22) + x * 0.096;
        this.part(
          this.joints,
          x,
          j * 0.35 - 0.31,
          0.69 - 0.016 * j + 0.026 * Math.sin(i + j),
          0.088 - 0.009 * j,
          Math.hypot(0.35, dx) + 0.06,
          0.094,
          0,
          -Math.atan2(dx, 0.35),
          0x59361b,
          light * (0.41 + 0.22 * noise(i + j)),
        );
        x += dx;
      }
    }
    base.scale.set(1, 1, 1);
    base.rotation.set(0, 0, 0);
    base.position.y = 0;
    base.updateMatrix();
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628,
        r = 1.02 + 0.18 * noise(i);
      this.part(
        this.paving,
        r * Math.cos(a),
        -0.38 + 0.15 * force,
        r * Math.sin(a),
        0.45,
        0.31 + force * (0.18 + 0.36 * noise(17 + i)),
        0.4,
        0.14 + force * 0.42,
        0.32 * force,
        0xffdab1,
        light * 1.32,
        1.57 - a,
      );
    }
    for (let i = 0; i < 28; i++) {
      const age = t - 0.09 * noise(i),
        r = 0.69 + age * (2.2 + noise(i + 81) * 3.6);
      if (age <= 0) continue;
      const a = i * 2.4;
      this.part(
        this.dust,
        r * Math.cos(a),
        0.05 + age * (0.38 + noise(i + 16) * 1.76),
        r * Math.sin(a),
        0.32 + 0.93 * age,
        0.48 + age * 0.83,
        1,
        0,
        i + age,
        0xde9955,
        force * 0.55,
        Math.atan2(-f.dx, -f.dz),
      );
    }
  }
  private rubble(t: number, origin: THREE.Vector3) {
    this.frame.position.copy(origin);
    this.frame.position.y = 0;
    this.frame.rotation.set(0, 0, 0);
    this.frame.updateMatrix();
    for (let i = 0; i < 36; i++) {
      const age = t - 0.1 * noise(i);
      if (age < 0) continue;
      const speed = 2.2 + noise(i + 8) * 5.7;
      const flight = Math.min(age, speed / 9),
        r = 0.57 + flight * (1.1 + noise(i + 81) * 4.2),
        size = 0.027 + 0.146 * noise(i + 52) ** 3;
      const y = flight * (speed - flight * 9) - 0.36 * ease(t, 2.1, 3.25);
      const tilt = 1 - ease(age - flight, 0, 0.16);
      this.part(
        this.mesh,
        r * Math.cos(i * 2.4),
        y,
        r * Math.sin(i * 2.4),
        size * 1.32,
        size * 0.83,
        size * 0.81,
        flight * 9 * tilt,
        (i + flight * 6) * tilt,
        0xffd4a6,
        1.8 - 1.41 * ease(age, 0.23, 1),
        i,
      );
    }
  }
  private ground(viewer: THREE.Vector3Like, yaw: number, t: number, remaining: number) {
    const base = this.frame,
      warning = remaining < 3;
    const wave = t * 3 + 5 * Math.max(0, 3 - remaining);
    const lift = ease(t, 0.03, 0.19) * (1 - ease(t, 0.26, 0.65));
    const sideX = Math.cos(yaw),
      sideZ = Math.sin(yaw);
    base.rotation.set(0, 0, 0);
    base.position.set(Math.round(viewer.x / 0.8) * 0.8, 0, Math.round(viewer.z / 0.8) * 0.8);
    base.updateMatrix();
    for (let x = -4; x <= 4; x++)
      for (let z = -4; z <= 4; z++) {
        const dx = base.position.x + x * 0.8 - viewer.x,
          dz = base.position.z + z * 0.8 - viewer.z;
        const r = Math.hypot(dx, dz);
        if (r > 3.7 || r < 1.16) continue;
        const lateral = dx * sideX - dz * sideZ;
        const walk = ease(Math.abs(lateral), 1.05, 1.84) * Math.max(0, Math.cos(wave - r * 3)) ** 3;
        const h =
          (0.35 * lift + (warning ? 0.19 : 0.105) * walk) *
          ease(3.7 - r, 0, 0.65) *
          ease(r, 1.16, 1.41) *
          ease(remaining, 0, 0.34);
        if (h < 0.012) continue;
        this.part(
          this.paving,
          x * 0.8,
          -0.2 + h,
          z * 0.8,
          0.404,
          0.21,
          0.404,
          h * 0.44,
          h * 0.34,
          0xffdeb5,
          0.29 + 1.84 * h,
        );
        this.part(
          this.joints,
          x * 0.8,
          -0.116,
          z * 0.8,
          0.397,
          0.12 + h * 0.91,
          0.374,
          0,
          0,
          warning ? 0xf35923 : 0xffad43,
          0.29 + h * 2.8,
        );
      }
    if (t > 0.76) return;
    const close = ease(t, 0, 0.18) * (1 - ease(t, 0.29, 0.71));
    for (const side of [-1, 1]) {
      const yawSide = yaw + side * 0.68;
      base.position.set(
        viewer.x - 3.35 * Math.sin(yawSide),
        -2.64 - (1 - close) * 2.2,
        viewer.z - 3.35 * Math.cos(yawSide),
      );
      base.rotation.set(-0.05, yawSide, -side * 0.26, "YXZ");
      base.updateMatrix();
      this.fingers(t, close, false, false, side, 1.34);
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
    this.root.visible = false;
    for (const batch of this.batches) batch.count = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.hands[i];
      if (!remaining || reduced || f?.event !== "ward" || f.age > 0.93) this.hands[i] = null;
    }
    if (!remaining || reduced) {
      for (const fall of this.falls) fall.start = Infinity;
      return;
    }
    const t = LUMINOUS_WARD_DURATION_SECONDS - remaining;
    this.ground(viewer, yaw, t, remaining);
    for (const a of actors) {
      const f = response(a);
      if (f.event !== "ward" || f.age < 0 || f.age > 0.1 || this.hands.includes(f)) continue;
      const slot = this.hands.indexOf(null);
      if (slot < 0) break;
      this.hands[slot] = f;
      this.gestures[slot] = this.gesture++ % 3;
      const fall = this.falls[this.fallIndex++ % this.falls.length]!;
      fall.origin.copy(f.contact);
      fall.origin.x -= f.dx * 0.78 + f.dz * f.sign * 1.63;
      fall.origin.z -= f.dz * 0.78 - f.dx * f.sign * 1.63;
      fall.start = t - f.age;
    }
    for (let i = 0; i < 2; i++) {
      const f = this.hands[i];
      if (f) this.strike(f, this.gestures[i]!, remaining);
    }
    for (const fall of this.falls)
      if (t >= fall.start && t - fall.start < 3.25) this.rubble(t - fall.start, fall.origin);
    for (const m of this.batches)
      if (m.count) {
        this.root.visible = true;
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor!.needsUpdate = true;
      }
  }
  dispose() {
    this.sink?.unregister(this.map);
    this.map.dispose();
    this.rock.dispose();
    this.dust.geometry.dispose();
    for (const m of this.batches) {
      m.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.root.clear();
  }
}
