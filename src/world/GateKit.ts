import { GateRhythm } from "./GateRhythm";
import { livingEyes, part } from "./LivingEye";
import * as THREE from "three";
import { createPassage } from "./GateTunnel";
import { KEY_ORDER, type KeyId } from "../ui/copy";

import type { BiomeId } from "../systems/BiomeIdentity";
import type { DungeonMaterials } from "./MaterialLibrary";
import { inlay } from "./KeyKit";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// In metres. The clear aperture is 67.7% of the outer lid width.
const sealSize = { center: 1.56, diameter: 0.9, lensWidth: 0.42, lensHeight: 0.26 };
const ease = THREE.MathUtils.smoothstep;
export const GATE_STRIKE = 2.35;
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function batch(parts: THREE.BufferGeometry[], material: THREE.Material) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  for (const g of parts) g.dispose();
  return mesh;
}

// Keep the painted registration of the lock atlas but machine the
// silhouette of the boss and the slot. Four ten-sided strips and four
// peened heads replace the irregular scan inside the gate triangle budget.
function lockFace() {
  const positions: number[] = [],
    uvs: number[] = [];
  type Point = [number, number, number];
  function triangle(a: Point, b: Point, c: Point) {
    for (const [x, y, z] of [a, b, c]) {
      positions.push(x, y, z);
      // A small offset across thickness gives even the returns real UV area.
      uvs.push(0.42 + x * 1.81 + 0.17 * (z - 0.055), 0.5 - y * 1.9 + 0.21 * (z - 0.055));
    }
  }
  const slot: [number, number][] = [
    [-0.011, -0.049],
    [0.011, -0.049],
    [0.011, 0.018],
    [0.021, 0.029],
    [0.019, 0.045],
    [0.009, 0.055],
    [-0.009, 0.055],
    [-0.019, 0.045],
    [-0.021, 0.029],
    [-0.011, 0.018],
  ];
  function section(i: number): Point[] {
    const angle = ((i - 0.5) * Math.PI) / 5;
    const ring = (r: number, z: number): Point => [r * Math.sin(angle), -r * Math.cos(angle), z];
    const [x, y] = slot[i]!;
    return [
      ring(0.094, 0.027),
      ring(0.09, 0.064),
      ring(0.079, 0.079),
      [x, y, 0.079],
      [x * 0.84, y * 0.88, 0.026],
    ];
  }
  const loops = slot.map((_, i) => section(i));
  for (let i = 0; i < loops.length; i++) {
    const a = loops[i]!,
      b = loops[(i + 1) % loops.length]!;
    for (let j = 1; j < a.length; j++) {
      triangle(a[j - 1]!, b[j - 1]!, b[j]!);
      triangle(a[j - 1]!, b[j]!, a[j]!);
    }
  }
  for (const x of [-0.139, 0.139])
    for (const y of [-0.154, 0.154]) {
      const edge = (j: number): Point => [
        x + 0.021 * Math.cos((j * Math.PI) / 3),
        y + 0.021 * Math.sin((j * Math.PI) / 3),
        0.026,
      ];
      for (let j = 0; j < 6; j++) triangle(edge(j), edge(j + 1), [x, y, 0.053]);
    }
  const face = new THREE.BufferGeometry();
  face.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  face.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  face.computeVertexNormals();
  const base = box(0.373, 0.394, 0.098, 0, 0, -0.022);
  const uv = base.getAttribute("uv");
  // The flat plate carries the dark bottom of the recessed keyway.
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.081 + 0.678 * uv.getX(i), 0.88 - 0.76 * uv.getY(i));
  const flat = base.toNonIndexed();
  const g = mergeGeometries([flat, face]);
  base.dispose();
  flat.dispose();
  face.dispose();
  return g;
}

export function createGate(
  biome: BiomeId,
  m: DungeonMaterials,
  wall?: THREE.MeshStandardMaterial,
  seed = 0,
) {
  const root = new THREE.Group(),
    stone: THREE.BufferGeometry[] = [];
  const lightColor = inlay[biome];
  const tunnel = createPassage(m);
  root.name = "Descent gate";
  root.add(tunnel.root);
  root.userData.tunnel = tunnel;
  const rhythm = new GateRhythm();
  root.userData.rhythm = rhythm;
  stone.push(box(3.84, 4.4, 0.08, 0, 2.2, -1.13), box(2.32, 0.91, 1.4, 0, 3.94, -0.4));
  const arch: THREE.BufferGeometry[] = [];
  // Taper each voussoir around the spring line. Stagger the front faces.
  for (let i = -6; i <= 6; i++) {
    const a = (i * Math.PI) / 13;
    const h = i === 0 ? 0.64 : 0.49;
    const brick = new THREE.BoxGeometry(0.33, h, 1.31);
    const v = brick.getAttribute("position");
    for (let j = 0; j < v.count; j++) v.setX(j, v.getX(j) * (1 + v.getY(j) / 1.38));
    arch.push(
      brick
        .rotateZ(-a)
        .translate(
          1.39 * Math.sin(a),
          2 + 1.39 * Math.cos(a),
          0.014 * Math.sin(i * 21) + (i ? -0.085 : 0.03),
        ),
    );
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const edge =
        i < 5 ? 1.14 : Math.max(0.3, Math.sqrt(Math.max(0, 1.39 ** 2 - ((i - 5) * 0.42) ** 2)));
      const w = 1.9 - edge;
      stone.push(box(w, 0.429, 1.49, side * (edge + w / 2), 0.22 + i * 0.439, -0.34));
      if (i < 5)
        arch.push(
          box(0.52, 0.389, 0.32, side * 1.4, 0.2 + 0.4 * i, 0.39 + Math.sin(i * 7) * 0.025),
        );
      if (i < 7) stone.push(box(0.31, 0.425, 1.64, side * 1.78, 0.219 + i * 0.44, -0.29));
    }
    for (const y of [0.19, 0.47, 1.96, 3.58, 4.16])
      arch.push(box(0.9, y === 0.19 ? 0.38 : 0.138, 1.81, side * 1.53, y, -0.24));
    for (let j = 0; j < 3; j++)
      stone.push(box(0.83, 0.198, 1.72, side * (1.62 + 0.17 * j), 3.75 + j * 0.2, -0.29));
  }
  // Sample different patches of the room stone at the same scale, even
  // across the thin projecting courses and the deep reveals of the arch.
  const blocks = [...arch, ...stone];
  const edge = new THREE.Vector3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  for (const [index, block] of blocks.entries()) {
    block.computeBoundingBox();
    const bounds = block.boundingBox!;
    bounds.getCenter(center);
    bounds.getSize(size);
    // The backing slab fills a whole tile. Limit the patch offset before
    // reducing the texel density of a block too large to fit in one tile.
    const scale = Math.min(0.39, 1 / size.x, 1 / size.y);
    const offsetX = Math.min(0.56 * scale, (1 - size.x * scale) / 2) * Math.cos(index);
    const offsetY = Math.min(0.036, (1 - size.y * scale) / 2) * Math.sin(index);
    const uv = block.getAttribute("uv");
    const pos = block.getAttribute("position");
    const normal = block.getAttribute("normal");
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j),
        y = pos.getY(j),
        z = pos.getZ(j);
      if (index < arch.length) pos.setZ(j, z + 0.027 * Math.sin(x * 19 + y * 8));
      // Round the shading towards the worn edges. Each block still owns
      // its joint, so a grazing source picks out the separate courses.
      if (normal.getZ(j) > 0.99) {
        edge.set(x - center.x, y - center.y, 0).normalize();
        normal.setXYZ(j, edge.x * 0.48, edge.y * 0.48, 0.877);
      }
      // Use metres on both axes, including the long inside face of a wedge.
      const side = Math.abs(normal.getX(j)) > 0.707;
      const cap = Math.abs(normal.getY(j)) > 0.707;
      uv.setXY(
        j,
        0.5 + (side ? scale * (z + 0.21) : scale * (x - center.x) + offsetX),
        0.5 + scale * (cap ? z + 0.21 : y - center.y) + offsetY,
      );
    }
  }
  const frame = batch(blocks, wall ?? m.stone);
  // The gate uses local stone UVs with the same shader as tiled room walls.
  if (wall) {
    const count = frame.geometry.getAttribute("position").count;
    frame.geometry.setAttribute(
      "aTileUvOffset",
      new THREE.BufferAttribute(new Float32Array(count * 2), 2),
    );
  }
  frame.name = "Vaulted masonry";
  root.add(frame);
  const leaf = new THREE.Group();
  leaf.name = "Portcullis";
  root.add(leaf);

  const bars = part("Bars"),
    ring = part("Ring"),
    bolt = part("Bolt");
  const grid = new THREE.Mesh(bars.geometry, bars.material);
  grid.name = "Forged bars";
  grid.position.y = 1.77;
  const seal = new THREE.Mesh(ring.geometry, ring.material.clone());
  delete seal.material.userData.sharedDungeonMaterial;
  seal.material.emissive.setHex(0xff8529);
  seal.name = "Iron seal";
  seal.scale.setScalar(sealSize.diameter / 0.86);
  seal.position.set(0, sealSize.center, 0.232);
  const locks = new THREE.InstancedMesh(lockFace(), bolt.material, 4);
  const bolts = new THREE.InstancedMesh(bolt.geometry, bolt.material, 4);
  locks.name = "Locks";
  bolts.name = "Sliding bolts";
  const mount = new THREE.Matrix4();
  for (let i = 0; i < 4; i++) {
    mount.makeTranslation(i % 2 ? 0.54 : -0.54, i < 2 ? 2.02 : 1.1, 0.165);
    locks.setMatrixAt(i, mount);
  }
  const eye = livingEyes(
    [
      {
        position: new THREE.Vector3(0, sealSize.center, 0.218),
        orientation: new THREE.Quaternion(),
        width: sealSize.lensWidth / 0.677,
        openingHeight: sealSize.lensHeight,
        seed,
      },
    ],
    true,
  );
  const local = new THREE.Vector3();
  root.userData.look = (
    dt: number,
    head: THREE.Vector3Like,
    torch: boolean,
    calm: boolean,
    t: number,
  ) => {
    local.copy(head);
    leaf.worldToLocal(local);
    eye.update(dt, local, torch, calm, t, rhythm.breath);
  };
  leaf.add(grid, seal, locks, bolts, eye.root);
  // Keep the four turning key silhouettes in one dynamic draw.
  const parts: THREE.BufferGeometry[] = [];
  const stones: number[] = [];
  const enamel = new THREE.Color(lightColor);
  for (let i = 0; i < 4; i++) {
    const bow = new THREE.TorusGeometry(0.136, 0.036, 4, [6, 4, 10, 8][i]!);
    const rim = bow.getAttribute("position");
    for (let j = 0; j < rim.count; j++) {
      const x = rim.getX(j),
        y = rim.getY(j);
      if (i === 0) rim.setX(j, x * (y < 0 ? 0.68 : 1));
      if (i === 2) rim.setY(j, y * (0.62 - 0.9 * Math.abs(x)));
      if (i === 3) rim.setY(j, y * 0.56);
    }
    bow.rotateY(0.39).computeVertexNormals();
    const key: THREE.BufferGeometry[] = [
      bow.toNonIndexed(),
      box(0.056, 0.056, 0.43, 0, 0, -0.208).toNonIndexed(),
      box(0.06, 0.126, 0.077, 0, -0.06, -0.398).toNonIndexed(),
    ];
    bow.dispose();
    // The crown's outer points flank its taller, lozenge-cut centre.
    if (i === 3)
      for (const s of [-1, 1]) {
        key.push(
          new THREE.ConeGeometry(0.043, 0.123, 3)
            .rotateZ(-s * 0.32)
            .translate(s * 0.112, 0.107, -s * 0.044)
            .toNonIndexed(),
        );
      }
    stones.push(key.reduce((n, g) => n + g.getAttribute("position").count, 0));
    function gem(x: number, y: number, w: number, h: number) {
      key.push(new THREE.OctahedronGeometry(1).scale(w, h, 0.055).translate(x, y, 0.026));
    }
    if (i === 0) for (const s of [-1, 1]) gem(s * 0.055, 0.025, 0.054, 0.061);
    if (i === 1) gem(0, 0, 0.062, 0.137);
    if (i === 2) gem(0, 0, 0.04, 0.098);
    if (i === 3) {
      gem(0, 0, 0.103, 0.069);
      gem(0, 0.143, 0.045, 0.083);
    }
    parts.push(mergeGeometries(key));
    for (const g of key) g.dispose();
  }

  const metal = m.iron.clone();
  metal.userData.sharedDungeonMaterial = false;
  metal.vertexColors = true;
  metal.emissive.set(0x43210a);
  const mechanism = batch(parts, metal);
  mechanism.name = "Turning keys";
  const geo = mechanism.geometry;
  const positions = geo.getAttribute("position"),
    normals = geo.getAttribute("normal");
  const original = positions.clone(),
    facing = normals.clone();
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
  geo.setAttribute("color", colors);
  const offsets = [0];
  for (const g of parts) offsets.push(offsets.at(-1)! + g.getAttribute("position").count);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.56, 0.4), 2);
  leaf.add(mechanism);
  const v = new THREE.Vector3();
  const seated = new Float32Array(KEY_ORDER.length);
  root.userData.seated = seated;
  root.userData.keyCharge = 0;
  function pose(t: number, travel: number, calm: boolean) {
    // Pull against the bolts twice before the counterweight releases.
    const tension = ease(t, 0.26, 1.48) * (1 - ease(t, 1.55, 1.93));
    const kick = calm
      ? 0
      : Math.sin(Math.PI * ease(t, 0.86, 1.18)) * 0.115 +
        Math.sin(Math.PI * ease(t, 1.24, 1.58)) * 0.19;
    seal.material.emissiveIntensity = tension * (calm ? 0.05 : 0.13) + kick * 0.87;
    root.userData.stopFlash = calm ? 0 : Math.max(0, 1 - Math.abs(t - GATE_STRIKE) * 5);
    seal.rotation.z = calm ? 0 : tension * 0.62 - kick * 2.1;
    seal.position.z = 0.232 + tension * 0.035;
    leaf.position.y = 3.19 * travel + kick;
    root.userData.opening = leaf.position.y;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      const age = t - i * 0.31;
      const seat = seated[i]!;
      const twist = calm ? 0 : (1 - ease(seat, 0.14, 0.75)) * 0.83;
      const turn = (ease(age, 0.21, 0.38) - 0.22) * Math.PI * 0.5 - twist;
      const c = Math.cos(turn),
        s = Math.sin(turn);
      // Each bow stays in its own lock, regardless of pickup order. The
      // staggered turns still follow the bolt sounds when the set is complete.
      const scale = seat ? 0.62 + 0.38 * ease(seat, 0, 0.32) : 0;
      const x = side * 0.54,
        y = i < 2 ? 2.02 : 1.1;
      const z =
        0.54 + 0.34 * (1 - ease(seat, 0, 0.7)) + 0.036 * Math.sin(Math.PI * ease(seat, 0.7, 1));
      const pulse = calm
        ? 0
        : Math.max(0, 1 - Math.abs(age - 0.31) * 6, 1 - Math.abs(seat - 0.72) * 4);
      mount.makeRotationZ(side < 0 ? Math.PI : 0);
      mount.setPosition(x - side * 0.14 * ease(age, 0.28, 0.5), y, 0.165);
      bolts.setMatrixAt(i, mount);
      for (let j = offsets[i]!; j < offsets[i + 1]!; j++) {
        const glint = 1 + 0.45 * facing.getY(j) - 0.25 * facing.getX(j) + pulse * 1.8;
        if (j >= offsets[i]! + stones[i]!)
          colors.setXYZ(
            j,
            (18 * enamel.r + 2) * glint,
            (18 * enamel.g + 2) * glint,
            (18 * enamel.b + 2) * glint,
          );
        else colors.setXYZ(j, 12 * glint, 6.7 * glint, 2.1 * glint);
        v.fromBufferAttribute(original, j);
        positions.setXYZ(
          j,
          x + scale * (v.x * c - v.y * s),
          y + scale * (v.y * c + v.x * s),
          z + scale * v.z,
        );
        v.fromBufferAttribute(facing, j);
        normals.setXYZ(j, v.x * c - v.y * s, v.y * c + v.x * s, v.z);
      }
    }
    bolts.instanceMatrix.needsUpdate = true;
    colors.needsUpdate = positions.needsUpdate = normals.needsUpdate = true;
  }
  pose(0, 0, false);
  root.userData.pose = pose;
  root.userData.travel = 0;
  root.userData.access = 0;
  return { root, profile: { lightColor, beamColor: lightColor } };
}

export function setGateOpen(root: THREE.Group, open: boolean) {
  root.userData.open = open;
}
export function updateGate(
  root: THREE.Group,
  dt: number,
  calm = false,
  head?: THREE.Vector3Like,
  torch = false,
  keys?: ReadonlySet<KeyId>,
) {
  const data = root.userData;
  // Passage and collision keep their gameplay clock even if a distant key
  // is still flying. Near the threshold the bars must be out of the way.
  data.access = THREE.MathUtils.clamp(data.access + (data.open ? dt : -dt), 0, 2.85);
  data.charged = data.open && (!keys || keys.size === KEY_ORDER.length);
  const distance = head ? Math.hypot(head.x - root.position.x, head.z - root.position.z) : Infinity;
  const advance = data.charged || data.travel > 0 || distance < 12;
  const t = data.open
    ? Math.min(
        data.access,
        Math.max(data.travel + (advance ? dt : 0), data.access * (1 - ease(distance, 3, 12))),
      )
    : data.access;
  const seated: Float32Array = data.seated;
  let charge = 0;
  let changed = false;
  for (let i = 0; i < seated.length; i++) {
    const found = keys ? keys.has(KEY_ORDER[i]!) : data.open;
    const last = seated[i]!;
    seated[i] = found ? (calm ? 1 : Math.min(1, last + dt * 4)) : 0;
    if (last !== seated[i]) changed = true;
    charge += ease(seated[i]!, 0.58, 1);
  }
  data.rhythm.advance(dt, distance, Math.floor(charge), data.open, data.charged);
  if (dt > 0 && head) data.look(dt, head, torch, calm, t);
  if (t === data.travel && !changed) return;
  data.keyCharge = charge;
  data.travel = t;
  // Accelerate into the iron stops, drop back, then settle under tension.
  const lift = THREE.MathUtils.clamp((t - 1.56) / (GATE_STRIKE - 1.56), 0, 1);
  const recoil = Math.max(0, t - GATE_STRIKE);
  data.pose(
    t,
    calm
      ? ease(t, 1.56, GATE_STRIKE)
      : lift * lift * (1.72 - 0.72 * lift) -
          0.145 * Math.sin(21 * recoil) * Math.exp(-7 * recoil) * (1 - ease(t, 2.7, 2.85)),
    calm,
  );
}
export function closeGate(root: THREE.Group, t: number) {
  root.userData.pose(2.85, 1 - ease(t, 1.32, 1.86), true);
}

/** The shaft the player fell through seals in the ceiling of each new floor. */
export function createEntryHatch(m: DungeonMaterials) {
  const root = new THREE.Group();
  root.name = "Entry hatch";
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.03, 2.4),
    new THREE.MeshBasicMaterial({ color: 0x080504 }),
  );
  root.add(shaft);
  const plate = new THREE.BoxGeometry(1.2, 0.12, 2.4);
  const rail = new THREE.BoxGeometry(4.96, 0.22, 0.16);
  const leaves: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const guide = new THREE.Mesh(rail, m.darkStone);
    guide.position.set(0, -0.13, side * 1.23);
    const leaf = new THREE.Mesh(plate, m.iron);
    leaf.position.set(side * 1.8, -0.09, 0);
    root.add(guide, leaf);
    leaves.push(leaf);
  }
  return {
    root,
    close(elapsed: number) {
      const travel = Math.min(1, elapsed / 0.62);
      const offset = 1.8 - 1.2 * travel * travel;
      leaves[0]!.position.x = -offset;
      leaves[1]!.position.x = offset;
    },
  };
}
