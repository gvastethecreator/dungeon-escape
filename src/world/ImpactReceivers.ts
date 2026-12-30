import * as THREE from "three";
import type { ResidentFloorRuntime } from "./ResidentFloorRuntime";
import type { ShotgunRoom } from "./ShotgunSurface";

const axes = ["x", "y", "z"] as const;

const p = new THREE.Vector3(),
  v = new THREE.Vector3(),
  g = new THREE.Vector3(),
  test = new THREE.Vector3();
const origin = new THREE.Vector3();

// Rigid faces in the floor's coordinate system. The same hinges drive the
// rendered instances, cast profiles, fragment sweeps and attached stains.
export class Support {
  readonly pose = new THREE.Matrix4();
  readonly inverse = new THREE.Matrix4();
  readonly center = new THREE.Vector3();
  readonly half = new THREE.Vector3();
  readonly local = new THREE.Matrix4();
  radius = 0;
  readonly sweep: number;
  private lastAngle = NaN;
  constructor(
    readonly root: THREE.Object3D | null,
    readonly hinge: THREE.Object3D | null,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    readonly wood: boolean,
    readonly casts: boolean,
    tilt = 0,
  ) {
    this.half.set(w / 2, h / 2, d / 2);
    this.local.makeRotationX(tilt).setPosition(x, y, z);
    this.sync();
    this.sweep = hinge ? 2 * Math.hypot(x, y, z) * this.pose.getMaxScaleOnAxis() : 0;
  }
  sync() {
    const angle = this.hinge ? this.hinge.rotation.y + this.hinge.rotation.x : 0;
    if (this.lastAngle === angle) return;
    this.lastAngle = angle;
    this.pose.copy(this.local);
    if (this.hinge) {
      this.hinge.updateMatrix();
      this.pose.premultiply(this.hinge.matrix);
    }
    if (this.root) {
      this.root.updateMatrix();
      this.pose.premultiply(this.root.matrix);
    }
    this.inverse.copy(this.pose).invert();
    this.center.setFromMatrixPosition(this.pose);
    this.radius = this.half.length() * this.pose.getMaxScaleOnAxis();
  }
}
const tables = new WeakMap<ResidentFloorRuntime, Support[]>();
export function supports(floor: ResidentFloorRuntime) {
  let list = tables.get(floor);
  if (list) return list;
  list = [];
  for (const { root, left, right } of floor.doors) {
    for (const leaf of [left, right]) {
      const c = leaf.userData.collider;
      if (!c) continue;
      const [x, y, z] = c.center,
        [w, h, d] = c.size;
      list.push(new Support(root, leaf, x, y, z, w + 0.022, h, d, true, true));
      const side = Math.sign(leaf.position.x);
      list.push(
        new Support(
          root,
          null,
          leaf.position.x + side * 0.14,
          y,
          0,
          0.28,
          h + 0.12,
          0.42,
          false,
          true,
        ),
      );
    }
  }
  for (const { root, lid } of floor.chests) {
    const ancient = root.userData.ancientChest;
    const w = ancient ? 1.17 : 1.22,
      depth = ancient ? 0.408 : 0.36,
      rim = lid.position.y;
    list.push(
      new Support(root, null, 0, (rim + 0.08) / 2, 0, w, rim - 0.08, depth * 2, true, true),
    );
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        list.push(
          new Support(root, null, x * 0.5, 0.065, z * 0.275, 0.235, 0.13, 0.195, true, true),
        );
      }
    // Facets of the curved shell follow the actual lid pivot, including
    // the underside exposed when it swings up.
    const r = ancient ? 0.408 : 0.4;
    for (let i = 0; i < 8; i++) {
      const angle = ((i + 0.5) * Math.PI) / 8;
      list.push(
        new Support(
          root,
          lid,
          0,
          Math.sin(angle) * (r - 0.036),
          -lid.position.z + Math.cos(angle) * (r - 0.036),
          w,
          0.068,
          0.163,
          true,
          false,
          Math.PI / 2 - angle,
        ),
      );
    }
    list.push(new Support(root, lid, 0, 0.025, -lid.position.z, w, 0.055, r * 1.9, true, false));
  }
  for (const b of floor.colliders) {
    if (b.doorLeaf) continue;
    const x = (b.minX + b.maxX) / 2,
      z = (b.minZ + b.maxZ) / 2;
    // Player clearance around a chest is larger than the cabinet.
    if (floor.chests.some((c) => (c.root.position.x - x) ** 2 + (c.root.position.z - z) ** 2 < 0.1))
      continue;
    const y = b.minY ?? 0,
      h = (b.maxY ?? 4.2) - y;
    if (h <= 0) continue;
    list.push(
      new Support(null, null, x, y + h / 2, z, b.maxX - b.minX, h, b.maxZ - b.minZ, false, false),
    );
  }
  tables.set(floor, list);
  return list;
}
// A burst sends hundreds of short paths through the same few tiles.
// Keep the original contact order, including ties on adjoining faces.
const neighbourhoods = new WeakMap<
  ResidentFloorRuntime,
  { x: number; z: number; boxes: Support[] }
>();
function nearby(floor: ResidentFloorRuntime, x: number, z: number, span: number) {
  const all = supports(floor);
  if (span > 8) return all;
  let area = neighbourhoods.get(floor);
  if (area && Math.abs(area.x - x) + span <= 16 && Math.abs(area.z - z) + span <= 16)
    return area.boxes;
  if (!area) {
    area = { x, z, boxes: [] };
    neighbourhoods.set(floor, area);
  }
  area.x = x;
  area.z = z;
  area.boxes.length = 0;
  for (const b of all) {
    // Include the full sweep of a door or lid even if it turns between shots.
    const reach = 16 + b.radius + (b.hinge ? 2 + b.sweep : 0);
    if (Math.abs(b.center.x - x) <= reach && Math.abs(b.center.z - z) <= reach) area.boxes.push(b);
  }
  return area.boxes;
}

export class Flight {
  support?: Support;
  readonly localNormal = new THREE.Vector3();
  readonly normal = new THREE.Vector3();

  time = 0;
  candidates(
    room: ShotgunRoom,
    at: THREE.Vector3,
    dir: THREE.Vector3,
    time: number,
    out: Support[],
  ) {
    out.length = 0;
    if (!room.props) return;
    const dx = dir.x * time * 0.5,
      dz = dir.z * time * 0.5;
    const x = at.x + dx,
      z = at.z + dz;
    for (const b of nearby(room.props, x, z, Math.max(Math.abs(dx), Math.abs(dz)))) {
      const margin = b.radius + (b.hinge ? 2 : 0);
      if (
        Math.abs(b.center.x - at.x - dx) > Math.abs(dx) + margin ||
        Math.abs(b.center.z - at.z - dz) > Math.abs(dz) + margin
      )
        continue;
      out.push(b);
    }
  }
  // Solve each face crossing in its own coordinates, including the
  // quadratic term on a rotating lid. Only entering roots are contacts.
  first(
    room: ShotgunRoom,
    at: THREE.Vector3Like,
    dir: THREE.Vector3Like,
    from: number,
    to: number,
    gravity = 9,
    candidates?: Support[],
  ) {
    this.support = undefined;
    this.time = to;
    if (!room.props) return;
    origin.copy(at);
    origin.y -= room.floor ?? 0;
    const dx = dir.x * (to - from),
      dz = dir.z * (to - from);
    const x = at.x + dir.x * from + dx * 0.5,
      z = at.z + dir.z * from + dz * 0.5;
    const span = Math.sqrt(dx * dx + dz * dz) * 0.5;
    for (const box of candidates ?? nearby(room.props, x, z, span)) {
      const center = box.center;
      if (
        (center.x - x) ** 2 + (center.z - z) ** 2 >
        (span + box.radius + (box.hinge ? 2 : 0)) ** 2
      )
        continue;
      box.sync();
      const e = box.inverse.elements;
      p.copy(origin).applyMatrix4(box.inverse);
      // Transform velocity without copying the pose or normalizing its speed.
      v.set(
        e[0] * dir.x + e[4] * dir.y + e[8] * dir.z,
        e[1] * dir.x + e[5] * dir.y + e[9] * dir.z,
        e[2] * dir.x + e[6] * dir.y + e[10] * dir.z,
      );
      g.set(e[4], e[5], e[6]).multiplyScalar(-gravity);
      // Straight fragment sweeps and most droplet axes are linear. Reject a
      // parallel miss once and only visit the incoming face on linear axes.
      if (g.y === 0 && v.y === 0 && Math.abs(p.y) > box.half.y + 0.0001) continue;
      for (const axis of axes) {
        const speed = v[axis],
          a = g[axis],
          half = box.half[axis];
        const linear = Math.abs(a) < 1e-8;
        if (linear && speed === 0) continue;
        const side = speed > 0 ? -1 : 1;
        for (let sign = linear ? side : -1; sign <= (linear ? side : 1); sign += 2) {
          const c = p[axis] - half * sign;
          let t: number;
          if (linear) {
            t = -c / speed;
          } else {
            const disc = speed * speed - 4 * a * c;
            if (disc < 0) continue;
            t = (-speed - sign * Math.sqrt(disc)) / (2 * a);
          }
          if (t < from - 1e-6 || t > this.time) continue;
          test
            .copy(p)
            .addScaledVector(v, t)
            .addScaledVector(g, t * t);
          if (
            Math.abs(test.x) > box.half.x + 0.0001 ||
            Math.abs(test.y) > box.half.y + 0.0001 ||
            Math.abs(test.z) > box.half.z + 0.0001
          )
            continue;
          this.support = box;
          this.time = t;
          this.localNormal.setScalar(0)[axis] = sign;
          this.normal.copy(this.localNormal).transformDirection(box.pose);
        }
      }
    }
  }
}
