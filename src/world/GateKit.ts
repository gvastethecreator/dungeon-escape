import * as THREE from "three";
import { gateVista } from "./GateVista";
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

export function createGate(biome: BiomeId, m: DungeonMaterials) {
  const root = new THREE.Group(),
    stone: THREE.BufferGeometry[] = [];
  const lightColor = inlay[biome];
  const trim = new THREE.MeshStandardMaterial({
    map: m.iron.map,
    color: lightColor,
    emissive: lightColor,
    emissiveIntensity: 0.52,
  });
  const vista = gateVista();
  vista.paint(false, lightColor);
  root.name = "Descent gate";
  root.add(vista.mesh);
  stone.push(
    box(3.84, 4.4, 0.08, 0, 2.2, -1.13),
    box(3.84, 1.16, 1.52, 0, 3.82, -0.39),
    box(2.45, 0.08, 1.89, 0, 0.01, -0.16),
  );
  // Corbels carry the arch out into the ceiling. A staggered bond breaks
  // up the blind face without making a second opening at the back.
  stone.push(box(5.12, 0.21, 2.11, 0, 4.29, -0.29), box(0.46, 0.8, 0.35, 0, 3.5, 0.45));
  for (let i = 0; i < 10; i++) {
    const shift = i % 2 ? 0.32 : -0.32;
    for (let j = -1; j <= 1; j++)
      stone.push(box(1.12, 0.422, 0.082, 1.13 * j + shift * 0.6, 0.22 + i * 0.44, -1.17));
  }
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.342;
    stone.push(
      new THREE.BoxGeometry(0.49, 0.56, 0.36)
        .rotateZ(-a)
        .translate(1.45 * Math.sin(a), 1.95 + 1.45 * Math.cos(a), 0.38),
    );
  }
  const leaves: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++)
      stone.push(box(0.77, 0.435, 1.62, side * 1.535, 0.22 + i * 0.44, -0.35));
    for (const y of [0.16, 1.94, 3.91]) stone.push(box(0.84, 0.18, 1.71, side * 1.52, y, -0.33));
    for (let j = 0; j < 3; j++)
      stone.push(box(0.74, 0.18, 1.91, side * (1.66 + 0.15 * j), 3.78 + 0.16 * j, -0.31));
    const insets: THREE.BufferGeometry[] = [];
    for (const rise of [-1, 1]) {
      for (const r of [0.09, 0.044])
        insets.push(
          new THREE.BoxGeometry(0.028, 2.84 * r, 0.03)
            .rotateZ((side * rise * Math.PI) / 4)
            .translate(side * r, 3.49 + rise * r, 0.638),
        );
      for (const x of [1.29, 1.59])
        insets.push(box(0.22, 0.038, 0.14, side * x, 1.08 + rise * 0.69, 0.49));
    }
    for (let i = 1; i <= 4; i++) {
      const a = side * i * 0.342;
      insets.push(
        new THREE.BoxGeometry(0.38, 0.036, 0.035)
          .rotateZ(-a)
          .translate(1.34 * Math.sin(a), 1.95 + 1.34 * Math.cos(a), 0.569),
      );
    }
    const leaf = new THREE.Group();
    leaves.push(leaf);
    const steel: THREE.BufferGeometry[] = [],
      brass: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++)
      steel.push(box(0.236, 3.28, 0.18, side * (i + 0.5) * 0.236, 1.66, 0.01));
    for (const y of [0.55, 2.58]) {
      steel.push(box(1.18, 0.185, 0.08, side * 0.59, y, 0.14));
      for (let i = 0; i < 4; i++)
        brass.push(box(0.07, 0.07, 0.05, side * (0.21 + i * 0.26), y, 0.2));
    }
    for (const y of [1.1, 2.02]) {
      brass.push(box(0.49, 0.49, 0.07, side * 0.54, y, 0.15));
      steel.push(
        new THREE.CylinderGeometry(0.164, 0.164, 0.08, 10)
          .rotateX(Math.PI / 2)
          .translate(side * 0.54, y, 0.211),
      );
      brass.push(new THREE.TorusGeometry(0.149, 0.024, 4, 10).translate(side * 0.54, y, 0.267));
    }
    brass.push(box(0.05, 3.2, 0.09, side * 0.036, 1.61, 0.137));
    const panel = batch(steel, m.iron);
    panel.name = side === 1 ? "East leaf" : "West leaf";
    leaf.add(panel, batch(brass, m.brass));
    root.add(
      leaf,
      batch(
        [
          ...insets,
          box(0.044, 1.72, 0.13, side * 1.31, 1.08, 0.49),
          box(0.082, 0.032, 1.68, side * 1.05, 0.061, -0.09),
        ],
        trim,
      ),
    );
  }
  root.add(batch(stone, m.stone));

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
  metal.emissive.set(0xffb655);
  metal.emissiveIntensity = 0.42;
  const mechanism = batch(parts, metal);
  const geo = mechanism.geometry;
  const positions = geo.getAttribute("position"),
    normals = geo.getAttribute("normal");
  const original = positions.clone(),
    facing = normals.clone();
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
  geo.setAttribute("color", colors);
  const offsets = [0];
  for (const [i, g] of parts.entries()) {
    const start = offsets[i]!,
      end = start + g.getAttribute("position").count;
    const color = new THREE.Color(
      [0xfff5cd, 0xaccfff, 0xff5945, 0xffcc45][i] ?? 0xffdf98,
    ).multiplyScalar(2.5);
    for (let j = start; j < end; j++) colors.setXYZ(j, color.r, color.g, color.b);
    offsets.push(end);
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.56, 0.4), 2);
  root.add(mechanism);
  const v = new THREE.Vector3();
  function pose(t: number, travel: number, calm: boolean) {
    const gap = 1.2 * travel;
    leaves[0]!.position.x = -gap;
    leaves[1]!.position.x = gap;
    for (const leaf of leaves) leaf.scale.x = 1 - 0.54 * travel;
    trim.emissiveIntensity = 0.32 + travel * 1.44;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const age = t - i * 0.31;
      const key = i < 4;
      const turn = key ? (ease(age, 0.21, 0.38) - 0.22) * Math.PI * 0.5 : 0;
      const c = Math.cos(turn),
        s = Math.sin(turn);
      const scale = key ? ease(age, 0, 0.09) : 1;
      const x = key
        ? side * (0.54 + gap * 0.76)
        : side * (0.51 * ease(t, 1.28 + (i - 4) * 0.12, 1.48 + (i - 4) * 0.12) + gap * 0.88);
      const y = key ? (i < 2 ? 2.02 : 1.1) : i === 4 ? 2.58 : 0.55;
      const z = key ? 0.52 - 0.34 * travel + (calm ? 0 : 0.58) * (1 - ease(age, 0, 0.23)) : 0.265;
      for (let j = offsets[i]!; j < offsets[i + 1]!; j++) {
        v.fromBufferAttribute(original, j);
        positions.setXYZ(
          j,
          x + scale * (key ? 1 : 1 - 0.38 * travel) * (v.x * c - v.y * s),
          y + scale * (v.y * c + v.x * s),
          z + scale * v.z,
        );
        v.fromBufferAttribute(facing, j);
        normals.setXYZ(j, v.x * c - v.y * s, v.y * c + v.x * s, v.z);
      }
    }
    positions.needsUpdate = normals.needsUpdate = true;
  }
  pose(0, 0, false);
  root.userData.pose = pose;
  root.userData.vista = vista.paint;
  root.userData.advance = (t: number) => {
    // Keep the distant landscape in view once the jambs are behind the eye.
    vista.mesh.scale.setScalar(1 - 0.33 * ease(t, 0.86, 1.76));
  };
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
  root.userData.advance(t);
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
