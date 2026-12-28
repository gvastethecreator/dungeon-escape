import * as THREE from "three";
import type { Floor } from "./FloorScenes";
import type { HallBay } from "./HallBay";
import { SceneGeometry } from "./SceneGeometry";

const { smoothstep } = THREE.MathUtils;

// Keep the spill on the surfaces. The UV channel carries the baked
// intensity until the complete batch has its final vertex buffer.
export class BlindLight extends SceneGeometry {
  readonly windows: { x: number; z: number }[] = [];

  wash(bay: HallBay, width: number, height: number, y: number, strength: number, ceiling = false) {
    const g = new THREE.PlaneGeometry(width, height, 10, 12);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      const d = Math.hypot(2 * uv.getX(i) - 1, 2 * uv.getY(i) - 1);
      uv.setX(i, strength * (1 - smoothstep(d, 0, 1)));
    }
    bay.geometry(g, 0xffffff, 0, y, ceiling ? 0 : 0.004, 0, ceiling ? Math.PI / 2 : 0, 0, this);
    this.endCell(bay.x, bay.z);
  }

  project(bay: HallBay, floor: Floor, corner: number) {
    const { dungeon, tile } = floor;
    this.windows.push({ x: bay.x, z: bay.z });
    this.wash(bay, tile, floor.height, floor.height * 0.54, 0.54);
    const c = Math.cos(bay.yaw),
      s = Math.sin(bay.yaw);
    const towardEntry =
      (dungeon.spawn.x - dungeon.exit.x) * c - (dungeon.spawn.y - dungeon.exit.y) * s;
    const rake = corner
      ? -0.47 * corner
      : Math.abs(towardEntry) < 0.5
        ? 0.24
        : 0.64 * Math.sign(towardEntry);
    const frame = new THREE.Matrix4().makeRotationY(bay.yaw).setPosition(bay.x, 0, bay.z);
    const across = 10,
      along = 48;
    const bands = new THREE.PlaneGeometry(1, 1, across, along);
    const p = bands.getAttribute("position"),
      uv = bands.getAttribute("uv");
    for (let i = 0; i < 4; i++) {
      const offset = (i - 1.5) * 0.48;
      for (let j = 0; j < p.count; j++) {
        const u = (j % (across + 1)) / across,
          v = Math.floor(j / (across + 1)) / along;
        const depth = 0.42 + 5.58 * v;
        const x = (offset + (u - 0.5) * 0.41) * (1 + v * 0.16) + depth * rake;
        const gx = Math.floor((bay.x + x * c + depth * s) / tile + dungeon.width / 2);
        const gy = Math.floor((bay.z - x * s + depth * c) / tile + dungeon.height / 2);
        // Stop each column at its first wall even when the corridor bends back.
        const blocked = !dungeon.grid[gy]?.[gx] || (j > across && uv.getY(j - across - 1) === 0);
        const edge = smoothstep(Math.min(u, 1 - u), 0, 0.15 + v * 0.36);
        const slat = 0.66 + 0.34 * Math.cos(v * 66);
        const grit = 0.84 + 0.16 * Math.sin(41.57 * j + i);
        const gain =
          edge *
          2.45 *
          slat *
          grit *
          (i % 2 ? 1 : 0.76) *
          smoothstep(v, 0, 0.15) *
          (1 - smoothstep(v, 0.57, 1));
        uv.setXY(j, blocked ? 0 : gain, blocked ? 0 : 1);
        p.setXYZ(j, x, 0.005, depth);
      }
      bands.computeBoundingBox();
      this.append(bands, frame, 0xffffff);
    }
    bands.dispose();
    this.endCell(bay.x, bay.z);
  }

  override *build(material: THREE.Material, name: string) {
    const batch = yield* super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry;
    const uv = g.getAttribute("uv"),
      color = g.getAttribute("color");
    for (let i = 0; i < uv.count; i++) {
      if (i % 8192 === 0) yield;
      const gain = uv.getX(i);
      color.setXYZ(i, gain, gain * 0.45, gain * 0.068);
    }
    return batch;
  }
}
