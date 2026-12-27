import * as THREE from "three";
import { createPassage } from "./GateTunnel";

import type { BiomeId } from "../systems/BiomeIdentity";
import type { DungeonMaterials } from "./MaterialLibrary";
import { inlay } from "./KeyKit";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const ease = THREE.MathUtils.smoothstep;
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function batch(parts: THREE.BufferGeometry[], material: THREE.Material) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  for (const g of parts) g.dispose();
  return mesh;
}

export function createGate(biome: BiomeId, m: DungeonMaterials, wall?: THREE.MeshStandardMaterial) {
  const root = new THREE.Group(),
    stone: THREE.BufferGeometry[] = [];
  const lightColor = inlay[biome];
  const tunnel = createPassage();
  root.name = "Descent gate";
  root.add(tunnel.root);
  root.userData.tunnel = tunnel;
  stone.push(box(3.84, 4.4, 0.08, 0, 2.2, -1.13), box(2.32, 0.91, 1.4, 0, 3.94, -0.4));
  const eye = new THREE.MeshStandardMaterial({
    color: 0xc78649,
    map: m.iron.map,
    emissive: lightColor,
    emissiveIntensity: 1.7,
    roughness: 0.77,
  });
  const seal: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const iron: THREE.BufferGeometry[] = [];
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
      stone.push(box(0.83, 0.21, 1.72, side * (1.62 + 0.17 * j), 3.75 + j * 0.2, -0.29));
  }
  // Map each voussoir to a different patch of the wall. A worn corner and
  // slightly different courses keep the radial joints visible in torchlight.
  for (const [index, block] of arch.entries()) {
    block.computeBoundingSphere();
    const uv = block.getAttribute("uv");
    const pos = block.getAttribute("position");
    const normal = block.getAttribute("normal");
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j),
        y = pos.getY(j),
        z = pos.getZ(j);
      pos.setZ(j, z + 0.027 * Math.sin(x * 19 + y * 8));
      // Use metres on both axes, including the long inside face of a wedge.
      const side = Math.abs(normal.getX(j)) > 0.707;
      const cap = Math.abs(normal.getY(j)) > 0.707;
      uv.setXY(
        j,
        0.5 +
          0.39 * (side ? z + 0.21 : x - block.boundingSphere!.center.x + 0.56 * Math.cos(index)),
        0.5 +
          0.39 * (cap ? z + 0.21 : y - block.boundingSphere!.center.y) +
          0.036 * Math.sin(index),
      );
    }
  }
  const frame = batch([...stone, ...arch], wall ?? m.stone);
  frame.name = "Vaulted masonry";
  root.add(frame);
  const leaf = new THREE.Group();
  leaf.name = "Portcullis";
  root.add(leaf);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.323;
    iron.push(
      box(0.102, 3.22, 0.115, x, 1.93, 0.01),
      new THREE.ConeGeometry(0.118, 0.38, 4).rotateX(Math.PI).translate(x, 0.2, 0.01),
    );
    for (const y of [0.67, 2.44]) trim.push(box(0.064, 0.064, 0.056, x, y, 0.169));
  }
  for (const y of [0.67, 2.44]) iron.push(box(2.28, 0.142, 0.097, 0, y, 0.097));
  for (const side of [-1, 1]) {
    iron.push(
      new THREE.BoxGeometry(0.077, 1.52, 0.102)
        .rotateZ(side * 0.785)
        .translate(side * 0.55, 1.69, 0.054),
    );
    for (const y of [1.1, 2.02]) {
      iron.push(
        new THREE.BoxGeometry(0.34, 0.34, 0.13).rotateZ(0.785).translate(side * 0.54, y, 0.115),
      );
      trim.push(new THREE.TorusGeometry(0.139, 0.028, 4, 10).translate(side * 0.54, y, 0.197));
      iron.push(box(0.05, 0.119, 0.052, side * 0.54, y, 0.204));
    }
  }
  iron.push(
    new THREE.CylinderGeometry(0.423, 0.423, 0.12, 16)
      .rotateX(Math.PI / 2)
      .translate(0, 1.56, 0.174),
  );
  for (const r of [0.388, 0.304])
    trim.push(new THREE.TorusGeometry(r, 0.024, 4, 16).translate(0, 1.56, 0.254));
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * i) / 6;
    trim.push(
      new THREE.BoxGeometry(0.049, i % 3 ? 0.06 : 0.2, 0.05)
        .rotateZ(-a)
        .translate(0.345 * Math.sin(a), 1.56 + 0.345 * Math.cos(a), 0.27),
    );
  }
  seal.push(new THREE.SphereGeometry(0.196, 12, 5).scale(1, 0.48, 0.29).translate(0, 1.56, 0.234));
  iron.push(new THREE.SphereGeometry(0.068, 8, 5).scale(0.74, 1.6, 0.47).translate(0, 1.56, 0.294));
  const rust = m.iron.clone();
  rust.userData.sharedDungeonMaterial = false;
  rust.vertexColors = true;
  rust.metalness = 0.43;
  const panel = batch(iron, rust);
  const pos = panel.geometry.getAttribute("position");
  const patina = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let j = 0; j < pos.count; j++) {
    const ox = 0.5 + 0.5 * Math.sin(41 * pos.getX(j) + 7 * pos.getY(j));
    patina.setXYZ(j, 1.3 + 1.8 * ox, 1.48 - 0.41 * ox, 1.4 - ox);
  }
  panel.geometry.setAttribute("color", patina);
  panel.name = "Forged bars";
  leaf.add(panel, batch(trim, m.brass), batch(seal, eye));
  // Each bow turns about its own shaft. Bake the six local movements into
  // one small dynamic batch so four keys and both bolts cost one draw.
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const bow = new THREE.TorusGeometry(0.135, 0.038, 4, [6, 4, 10, 8][i]!).rotateY(0.74);
    if (i === 2) bow.scale(1, 0.65, 1.3);
    const key = [
      bow,
      box(0.052, 0.052, 0.37, 0, 0, -0.29),
      box(0.06, 0.126, 0.077, 0, -0.06, -0.405),
    ];
    if (i === 0) for (const y of [-0.11, 0.11]) key.push(box(0.106, 0.089, 0.09, 0, y, 0));
    if (i === 3) for (const z of [-0.081, 0, 0.081]) key.push(box(0.046, 0.146, 0.04, 0, 0.146, z));
    parts.push(mergeGeometries(key));
    for (const g of key) g.dispose();
  }
  for (let i = 0; i < 2; i++) parts.push(box(0.94, 0.105, 0.106, 0, 0, 0));
  const metal = m.brass.clone();
  metal.userData.sharedDungeonMaterial = false;
  metal.vertexColors = true;
  metal.emissive.set(0);
  const mechanism = batch(parts, metal);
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
  function pose(t: number, travel: number, calm: boolean) {
    leaf.position.y = 3.19 * travel;
    eye.emissiveIntensity = 1.22 + ease(t, 1.22, 1.56) * 1.48;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const age = t - i * 0.31;
      const key = i < 4;
      const turn = key ? (ease(age, 0.21, 0.38) - 0.22) * Math.PI * 0.5 : 0;
      const c = Math.cos(turn),
        s = Math.sin(turn);
      const scale = key ? ease(age, 0, 0.09) : 1;
      const x = key
        ? side * 0.54
        : side * (0.51 * ease(t, 1.28 + (i - 4) * 0.12, 1.48 + (i - 4) * 0.12));
      const y = key ? (i < 2 ? 2.02 : 1.1) : i === 4 ? 2.44 : 0.67;
      const z = key ? 0.49 + (calm ? 0 : 0.58) * (1 - ease(age, 0, 0.23)) : 0.265;
      const pulse = key ? Math.max(0, 1 - Math.abs(age - 0.31) * 6) : 0;
      for (let j = offsets[i]!; j < offsets[i + 1]!; j++) {
        colors.setXYZ(j, 1.8 + pulse * 46, 1.2 + pulse * 21, 0.8 + pulse * 6);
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
    colors.needsUpdate = positions.needsUpdate = normals.needsUpdate = true;
  }
  pose(0, 0, false);
  root.userData.pose = pose;
  root.userData.travel = 0;
  return { root, profile: { lightColor, beamColor: lightColor } };
}

export function setGateOpen(root: THREE.Group, open: boolean) {
  root.userData.open = open;
}
export function updateGate(root: THREE.Group, dt: number, calm = false) {
  const data = root.userData;
  const t = THREE.MathUtils.clamp(data.travel + (data.open ? dt : -dt), 0, 2.85);
  if (t === data.travel) return;
  data.travel = t;
  const gap = ease(t, 1.56, 2.77);
  data.pose(
    t,
    gap +
      (calm
        ? 0
        : 0.027 * Math.sin(21 * (t - 2.59)) * ease(t, 2.58, 2.68) * (1 - ease(t, 2.68, 2.85))),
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
