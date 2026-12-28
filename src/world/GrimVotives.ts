import * as THREE from "three";
import type { HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";
import { SceneGeometry } from "./SceneGeometry";

const brass = 0xd48544;

// Bake the immediate light on the small fittings. The larger pool and
// moving tips still come from the floor's ordinary RoomLife emitters.
export class Candlelight extends SceneGeometry {
  private vertices = 0;
  private readonly fixtures: { end: number; tips: THREE.Vector3[] }[] = [];

  override append(g: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number) {
    super.append(g, matrix, color);
    this.vertices += g.getAttribute("position").count;
  }
  fixture(x: number, z: number, tips: THREE.Vector3[]) {
    this.fixtures.push({ end: this.vertices, tips });
    this.endCell(x, z);
  }

  override *build(material: THREE.Material, name: string) {
    const batch = yield* super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry;
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      c = g.getAttribute("color");
    const v = new THREE.Vector3();
    let i = 0;
    for (const { end, tips } of this.fixtures)
      for (; i < end; i++) {
        if (i % 8192 === 0) yield;
        v.fromBufferAttribute(p, i);
        let d = 0.81;
        for (const tip of tips) d = Math.min(d, v.distanceToSquared(tip));
        const grain = Math.sin(v.x * 147 + v.z * 89 + v.y * 53);
        const facet = Math.max(0.12, 0.71 + 0.55 * n.getY(i) + 0.31 * n.getX(i) + 0.23 * grain);
        const light = d < 0.002 ? 2.2 : facet * (0.067 + 0.022 / (0.016 + d));
        c.setXYZ(i, c.getX(i) * light, c.getY(i) * light, c.getZ(i) * light);
      }
    return batch;
  }
}

// The four lobes are cut from the same profile on the crown and the wall.
export function quatrefoil(bay: HallBay, hot: Candlelight, x: number, y: number, z: number) {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    const r = 0.084 + 0.027 * Math.cos(a * 4);
    points.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0));
  }
  bay.geometry(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 32, 0.016, 4, true),
    brass,
    x,
    y,
    z,
    0,
    0,
    0,
    hot,
  );
}

export function wax(
  bay: HallBay,
  hot: Candlelight,
  x: number,
  y: number,
  z: number,
  h: number,
  r: number,
) {
  bay.geometry(
    new THREE.CylinderGeometry(r, r * 1.13, h, 10, 4),
    0xc7752b,
    x,
    y + h / 2,
    z,
    0,
    0,
    0,
    hot,
  );
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + x * 6;
    const run = h * (0.3 + 0.21 * Math.cos(i * 4 + x * 15));
    bay.geometry(
      new THREE.CylinderGeometry(0.014, 0.006, run, 5),
      0xf9993b,
      x + r * Math.cos(a),
      y + h - run / 2,
      z + r * Math.sin(a),
      0,
      0,
      0,
      hot,
    );
  }
  bay.geometry(
    new THREE.CylinderGeometry(r * 0.95, r * 1.05, 0.017, 8),
    0xffac3e,
    x,
    y + h - 0.007,
    z,
    0,
    0,
    0,
    hot,
  );
  bay.geometry(
    new THREE.ConeGeometry(0.022, 0.089, 6),
    0xffefad,
    x,
    y + h + 0.038,
    z,
    0.09,
    0,
    0,
    hot,
  );
  return new THREE.Vector3(x, y + h, z);
}

export function runs(bay: HallBay, hot: Candlelight, x: number, y: number, z: number) {
  bay.geometry(
    new THREE.CylinderGeometry(0.175, 0.19, 0.031, 9).scale(1, 1, 0.62),
    0xef8c37,
    x,
    y,
    z - 0.086,
    0,
    0,
    0,
    hot,
  );
  for (let j = -3; j <= 3; j++) {
    const h = 0.071 + 0.28 * (0.5 + 0.5 * Math.cos(j * 2.34 + x * 9)) * (1 - Math.abs(j) * 0.21);
    bay.geometry(
      new THREE.CylinderGeometry(0.028, 0.009, h, 5),
      j % 2 ? 0xf99343 : 0xd87632,
      x + j * 0.042,
      y - h * 0.5,
      z,
      0,
      0,
      0,
      hot,
    );
  }
}

export function kindle(
  bay: HallBay,
  floor: Floor,
  hot: Candlelight,
  wicks: THREE.Vector3[],
  crown = false,
) {
  const { x, z, yaw } = bay;
  // RoomLife samples two moving wicks per trio. All tips light the wax.
  const anchor = new THREE.Object3D();
  anchor.position.set(x, 0, z);
  anchor.rotation.y = yaw;
  anchor.userData.wicks = wicks;
  anchor.updateMatrix();
  hot.fixture(
    x,
    z,
    wicks.map((tip) => tip.clone().applyMatrix4(anchor.matrix)),
  );
  floor.site({ kind: crown ? "vigil" : "cell", x, z, yaw }, anchor);

  bay.finish(floor.site);
}

// A shallow blind arch. Local Z starts at the face of the actual wall.
export function niche(
  bay: HallBay,
  floor: Floor,
  hot: Candlelight,
  y: number,
  mount: "wall" | "high" | "gate" = "wall",
) {
  const high = mount === "high";
  const depth = mount === "gate" ? 0.23 : 0.06;
  const d = high ? 0.64 : 0.225;
  const w = high ? 1.16 : 0.78;
  const arch = new THREE.Shape();
  arch.moveTo(-0.32, 0);
  arch.lineTo(-0.32, 0.72);
  arch.quadraticCurveTo(-0.32, 1.02, 0, 1.27);
  arch.quadraticCurveTo(0.32, 1.02, 0.32, 0.72);
  arch.lineTo(0.32, 0);
  arch.closePath();
  bay.geometry(
    new THREE.ExtrudeGeometry(arch, { depth, bevelEnabled: false, curveSegments: 5 }),
    0x783716,
    0,
    y,
    0.028 - depth,
    0,
    0,
    0,
    hot,
  );
  bay.geometry(
    new THREE.BoxGeometry(0.56, 0.72, 0.02, 6, 8),
    0x9e4f1f,
    0,
    y + 0.36,
    0.022,
    0,
    0,
    0,
    hot,
  );
  for (const side of [-1, 1]) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0.32 * side, 0.72, 0),
      new THREE.Vector3(0.32 * side, 1.02, 0),
      new THREE.Vector3(0, 1.27, 0),
    );
    bay.geometry(new THREE.TubeGeometry(curve, 7, 0.061, 6), 0xd3ac80, 0, y, 0.046);
    bay.geometry(new THREE.TubeGeometry(curve, 7, 0.021, 4), 0xffab5e, 0, y, 0.108, 0, 0, 0, hot);
    bay.geometry(
      new THREE.CylinderGeometry(0.021, 0.021, 0.72, 6, 6),
      0xffab5e,
      0.32 * side,
      y + 0.36,
      0.12,
      0,
      0,
      0,
      hot,
    );
    bay.rail(0xb18b6d, 0.32 * side, y + 0.36, 0.045, 0.106, 0.73, 0.135);
    bay.rail(brass, 0.32 * side, y + 0.73, 0.079, 0.136, 0.049, 0.138);
    bay.rail(0x785640, side * 0.26, y - 0.186, 0.048, 0.11, 0.19, d * 0.8, 0, -0.48);
  }
  quatrefoil(bay, hot, 0, y + 0.953, 0.052);
  bay.rail(0xb18d6e, 0, y - 0.073, d * 0.5 - 0.024, w, 0.145, d + 0.048);
  bay.geometry(
    new THREE.BoxGeometry(w + 0.025, 0.032, 0.052, 6),
    brass,
    0,
    y - 0.016,
    d - 0.015,
    0,
    0,
    0,
    hot,
  );
  const tips = [
    wax(bay, hot, -0.079, y, d * 0.57, high ? 0.39 : 0.26, 0.064),
    wax(bay, hot, 0.078, y, d * 0.6, high ? 0.24 : 0.17, 0.049),
  ];
  if (high)
    tips.push(
      wax(bay, hot, 0.214, y, d * 0.68, 0.32, 0.061),
      wax(bay, hot, -0.2, y, d * 0.73, 0.19, 0.049),
    );
  runs(bay, hot, 0.032, y, d + 0.012);
  kindle(bay, floor, hot, tips);
}
