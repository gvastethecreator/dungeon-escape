import * as THREE from "three";
import type { DungeonData } from "../dungeon/types";
import type { BiomeId } from "../systems/BiomeIdentity";
import type { DungeonMaterials } from "./MaterialLibrary";
import { WORLD_WALL_HEIGHT } from "./WorldMetrics";
import { inlay } from "./KeyKit";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function gateApproachYaw(d: DungeonData) {
  const e = d.edges.find((e) => e.left === d.exitRoomId || e.right === d.exitRoomId);
  const r = d.rooms.find((r) => r.id === (e?.left === d.exitRoomId ? e.right : e?.left));
  return r
    ? (Math.round(Math.atan2(r.center.x - d.exit.x, r.center.y - d.exit.y) / (Math.PI / 2)) *
        Math.PI) /
        2
    : 0;
}
// Discard only triangles completely inside the solid behind a rivet.
function rivet(radius: number, segments: number, protrusion: number) {
  const sphere = new THREE.SphereGeometry(radius, segments, 5);
  const positions = sphere.getAttribute("position");
  const index = sphere.getIndex()!;
  const visible: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (Math.max(positions.getZ(a), positions.getZ(b), positions.getZ(c)) >= -protrusion)
      visible.push(a, b, c);
  }
  sphere.setIndex(visible);
  return sphere;
}

export function createGate(biome: BiomeId, m: DungeonMaterials) {
  const root = new THREE.Group(),
    steel: THREE.BufferGeometry[] = [],
    frame: THREE.BufferGeometry[] = [];
  root.name = "Descent gate";
  for (const side of [-1, 1]) {
    const x = side * 1.52;
    // Split each jamb into a pair of stone piers. The passage and the
    // illuminated seal remain visible through the side at eye height.
    for (const z of [-0.34, 0.34])
      frame.push(new THREE.BoxGeometry(0.48, 3.45, 0.15).translate(x, 1.73, z));
    for (const y of [0.19, 0.56, 2.91, 3.28])
      frame.push(new THREE.BoxGeometry(0.75, 0.28, 0.9).translate(x, y, 0));
  }
  frame.push(new THREE.BoxGeometry(3.75, 0.5, 0.74).translate(0, 3.55, 0));
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.37;
    steel.push(
      new THREE.BoxGeometry(0.1, 3, 0.13).translate(x, 1.78, 0),
      new THREE.ConeGeometry(0.146, 0.38, 4).rotateX(Math.PI).translate(x, 0.2, 0),
    );
  }
  for (const y of [0.74, 2.42])
    steel.push(new THREE.BoxGeometry(2.69, 0.14, 0.22).translate(0, y, 0));
  const edging: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * 1.52;
    for (let i = 0; i < 6; i++) {
      for (const z of [-0.34, 0.34])
        frame.push(new THREE.BoxGeometry(0.595, 0.343, 0.13).translate(x, 0.927 + i * 0.36, z));
      edging.push(rivet(0.055, 7, 0.421 - 0.81 / 2).translate(x, 0.927 + i * 0.36, 0.421));
    }
    for (const y of [0.72, 2.79, 3.12])
      edging.push(new THREE.BoxGeometry(0.72, 0.092, 0.94).translate(x, y, 0));
    for (const y of [0.74, 2.42])
      for (let i = 0; i < 3; i++)
        steel.push(rivet(0.065, 6, 0.116 - 0.22 / 2).translate(side * (i + 1) * 0.37, y, 0.116));
    steel.push(
      new THREE.BoxGeometry(0.09, 1.78, 0.09)
        .rotateZ(side * 0.76)
        .translate(side * 0.61, 1.56, 0.12),
    );
    for (let i = 0; i < 3; i++) {
      const a = side * (0.32 + i * 0.46);
      frame.push(
        new THREE.BoxGeometry(0.58, 0.49, 0.98)
          .rotateZ(-a)
          .translate(Math.sin(a) * 1.43, 2.1 + Math.cos(a) * 1.43, 0),
      );
    }
  }
  frame.push(new THREE.BoxGeometry(0.47, 0.77, 1.12).translate(0, 3.46, 0));
  edging.push(new THREE.TorusGeometry(0.159, 0.043, 4, 10).translate(0, 3.48, 0.58));
  steel.push(
    new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12).rotateX(Math.PI / 2).translate(0, 1.56, 0.195),
    new THREE.TorusGeometry(0.35, 0.041, 4, 12).translate(0, 1.56, 0.27),
  );
  edging.push(new THREE.TorusGeometry(1.23, 0.088, 5, 16).rotateX(-Math.PI / 2));
  root.add(new THREE.Mesh(mergeGeometries(edging), m.iron));
  for (const g of edging) g.dispose();
  const bars = new THREE.Mesh(mergeGeometries(steel), m.iron);
  bars.name = "Portcullis";
  root.add(bars, new THREE.Mesh(mergeGeometries(frame), m.stone));
  for (const g of [...steel, ...frame]) g.dispose();
  const lightColor = inlay[biome];
  const trim = new THREE.MeshStandardMaterial({
    map: m.iron.map,
    color: lightColor,
    emissive: lightColor,
    emissiveIntensity: 0.72,
    roughness: 0.5,
  });
  // Carry the inlay around the rim of the lock, in line with both slits.
  const rim = new THREE.TorusGeometry(0.418, 0.035, 4, 12).translate(0, 0, -0.09);
  const lens = new THREE.SphereGeometry(0.21, 12, 8).scale(1, 0.61, 0.35);
  const seal = new THREE.Mesh(mergeGeometries([lens, rim]), trim);
  lens.dispose();
  rim.dispose();
  seal.position.set(0, 1.56, 0.29);
  bars.add(seal);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 5).scale(0.38, 1, 0.23), m.iron);
  pupil.position.set(0, 1.56, 0.36);
  pupil.name = "Portcullis pupil";
  bars.add(pupil);
  const channels: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    channels.push(new THREE.BoxGeometry(0.05, 2.1, 0.03).translate(side * 1.32, 1.75, 0.412));
    for (const z of [-0.34, 0.34])
      channels.push(new THREE.BoxGeometry(0.025, 1.98, 0.045).translate(side * 1.823, 1.75, z));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.034, 5, 8), m.brass);
    ring.position.set(side * 1.52, 2.53, 0.517);
    root.add(ring);
  }
  // The inlaid threshold stays in place when the portcullis rises.
  const slab = m.stone.clone();
  slab.emissiveMap = slab.map;
  slab.emissive.copy(slab.color).lerp(trim.emissive, 0.36);
  slab.emissiveIntensity = 0.14;
  const threshold = new THREE.Mesh(new THREE.CylinderGeometry(1.23, 1.23, 0.06, 12), slab);
  threshold.position.y = 0.017;
  channels.push(
    new THREE.TorusGeometry(1.13, 0.032, 4, 16).rotateX(-Math.PI / 2).translate(0, 0.031, 0),
  );
  root.add(threshold, new THREE.Mesh(mergeGeometries(channels), trim));
  for (const g of channels) g.dispose();
  return { root, profile: { lightColor, beamColor: lightColor } };
}
const view = new THREE.Vector3();
export function setGateOpen(root: THREE.Group, open: boolean) {
  root.userData.open = open;
}
export function gateLift(t: number) {
  return (
    WORLD_WALL_HEIGHT *
    (0.21 * THREE.MathUtils.smoothstep(t, 0, 0.22) +
      0.38 * THREE.MathUtils.smoothstep(t, 0.32, 0.72) +
      0.41 * THREE.MathUtils.smoothstep(t, 0.81, 1.2))
  );
}
export function updateGate(root: THREE.Group, dt: number, player?: THREE.Vector3Like) {
  const bars = root.getObjectByName("Portcullis")!;
  const t = (root.userData.travel = THREE.MathUtils.clamp(
    (root.userData.travel ?? 0) + (root.userData.open ? dt : -dt),
    0,
    1.2,
  ));
  // A tooth catches twice before the counterweight clears the arch.
  bars.position.y = gateLift(t);
  bars.visible = bars.position.y < WORLD_WALL_HEIGHT;
  if (player && bars.visible) {
    const eye = bars.getObjectByName("Portcullis pupil")!;
    const aim = bars.worldToLocal(view.copy(player));
    aim.y -= 1.56;
    aim.z -= 0.36;
    aim.normalize();
    eye.position.x = THREE.MathUtils.damp(eye.position.x, aim.x * 0.112, 8, dt);
    eye.position.y = THREE.MathUtils.damp(eye.position.y, 1.56 + aim.y * 0.031, 8, dt);
    eye.position.z = 0.36 - eye.position.x * eye.position.x * 0.89;
  }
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
