import * as THREE from "three";
import { HallBay } from "./HallBay";
import type { ScenePlace } from "./ScenePlaces";
import type { SceneGeometry } from "./SceneGeometry";

type Mark = (x: number, z: number, w: number, d: number, yaw: number, color: number) => void;

export function looseForms(
  batch: SceneGeometry,
  x: number,
  z: number,
  yaw: number,
  variant: number,
  kind: ScenePlace["kind"],
) {
  if (kind === "arrival" || kind === "cell" || kind === "vigil") {
    // One bundle still has the cardboard back. Keep the stacks beside
    // the drawers and behind the crossing, with a single page sliding out.
    const face = kind === "arrival" ? 1 : variant % 2 ? 1 : -1;
    for (let j = 0; j < 3; j++) {
      const side = face * (j === 0 ? 0.62 : 0.93);
      const depth = j === 0 ? -0.31 : j === 1 ? -0.65 : -0.11;
      const bay = new HallBay(
        batch,
        batch,
        x + side * Math.cos(yaw) + depth * Math.sin(yaw),
        z - side * Math.sin(yaw) + depth * Math.cos(yaw),
        yaw + [0.32, -0.41, 0.72][j]!,
      );
      const count = j === 0 ? 7 : j === 1 ? 4 : 0;
      for (let i = 0; i < count; i++) {
        const paper = new THREE.BoxGeometry(0.276, 0.013, 0.36);
        paper.rotateY(0.095 * Math.sin(i * 7.8 + variant));
        bay.geometry(
          paper,
          i % 3 ? 0xf6dc9b : 0xb58343,
          0.012 * Math.sin(i * 5),
          0.011 + i * 0.014,
          0.015 * Math.cos(i * 4),
        );
      }
      const h = count * 0.014 + (count ? 0.009 : 0.025);
      bay.rail(j === 0 ? 0xc49254 : 0xffe3ab, 0, h, 0, 0.283, 0.01, 0.364);
      for (let row = 0; row < 6 - j; row++)
        bay.geometry(
          new THREE.BoxGeometry(row === 5 ? 0.124 : 0.193, 0.002, row ? 0.008 : 0.025),
          0x764b24,
          0,
          h + 0.006,
          0.038 * row - 0.113,
        );
    }
    batch.endCell(x, z);
    return;
  }
  const page = new THREE.PlaneGeometry(0.23, 0.318, 4, 5).rotateX(-Math.PI / 2);
  const p = page.getAttribute("position");
  const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.014, z);
  for (let i = 0; i < 3 + (variant % 3); i++) {
    const a = variant * 4.1 + i * 2.19;
    for (let j = 0; j < p.count; j++) {
      const lift = Math.max(0, p.getX(j) * Math.sign(Math.sin(a)) + p.getZ(j) - 0.14);
      p.setY(j, lift * lift * 3 + 0.003 * (1 + Math.sin(42 * p.getZ(j) + a)));
    }
    page.computeVertexNormals();
    page.computeBoundingBox();
    const sheet = new THREE.Matrix4()
      .makeRotationY(a)
      .setPosition(0.68 * Math.sin(a), 0.001 * i, 0.93 + 0.44 * Math.cos(i * 2.45 + variant));
    batch.append(page, sheet.premultiply(frame), i % 3 === 1 ? 0xc8a574 : 0xfff4d8);
  }
  batch.endCell(x, z);
  page.dispose();
}

// Share the broken contact mask. One stain fits the remaining mark budget
// on a one-wall cell even with two scuffs and an overhead fixture.
export function dampSkirting(
  marks: THREE.InstancedMesh,
  p: { x: number; z: number },
  dx: number,
  dz: number,
  tile: number,
) {
  const spread = Math.sin(2.17 * p.x + 0.6 * p.z);
  if (spread < -0.25) return;
  const h = 0.78 + spread * 0.53;
  const inset = tile * 0.5 - 0.024;
  const matrix = new THREE.Matrix4()
    .makeRotationY(Math.atan2(-dx, -dz))
    .scale(new THREE.Vector3(1.74 - 0.46 * spread, h, 1))
    .setPosition(p.x + dx * inset + dz * 0.18, 0.34 * h, p.z + dz * inset - dx * 0.18);
  marks.setMatrixAt(marks.count, matrix);
  marks.setColorAt(marks.count++, new THREE.Color(0x342318));
}

// Worn paths drift towards corners. Leave gaps between successive marks
// and use the floor's broken contact edge to avoid a straight seam.
export function carpetWear(mark: Mark, p: { x: number; z: number }, dx: number, dz: number) {
  const wear = Math.sin(p.x * 1.75 + p.z * 3.62);
  const angle = Math.atan2(dx, dz);
  if (wear < -0.67) return;
  mark(
    p.x + 0.17 * dx,
    p.z + 0.17 * dz,
    2.58 + wear * 0.35,
    0.83 + 0.19 * wear,
    angle + wear * 0.19,
    0x664729,
  );
  mark(
    p.x + 0.48 * dx + 0.34 * dz,
    p.z + 0.48 * dz - 0.34 * dx,
    1.43,
    0.34,
    angle - 0.12,
    0x49321c,
  );
}
