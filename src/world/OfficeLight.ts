import * as THREE from "three";
import type { Floor } from "./FloorScenes";
import type { HallBay } from "./HallBay";
import { SceneGeometry } from "./SceneGeometry";

// Bake the penumbra into the same spatial batches as the glass. Each band
// ends at the first wall, including when the hall bends back on itself.
export class BlindLight extends SceneGeometry {
  project(bay: HallBay, floor: Floor) {
    const { dungeon, tile } = floor;
    const c = Math.cos(bay.yaw),
      s = Math.sin(bay.yaw);
    const towardEntry =
      (dungeon.spawn.x - dungeon.exit.x) * c - (dungeon.spawn.y - dungeon.exit.y) * s;
    const rake = Math.abs(towardEntry) < 0.5 ? 0.23 : 0.94 * Math.sign(towardEntry);
    const frame = new THREE.Matrix4().makeRotationY(bay.yaw).setPosition(bay.x, 0, bay.z);
    const bands = new THREE.PlaneGeometry(1, 1, 10, 48);
    const p = bands.getAttribute("position"),
      uv = bands.getAttribute("uv");
    for (let i = 0; i < 4; i++) {
      const offset = (i - 1.5) * 0.48;
      for (let j = 0; j < p.count; j++) {
        const u = uv.getX(j),
          v = 1 - uv.getY(j);
        const depth = 0.42 + 5.58 * v;
        const x = (offset + (u - 0.5) * 0.4) * (1 + v * 0.16) + depth * rake;
        const gx = Math.floor((bay.x + x * c + depth * s) / tile + dungeon.width / 2);
        const gy = Math.floor((bay.z - x * s + depth * c) / tile + dungeon.height / 2);
        if (!dungeon.grid[gy]?.[gx] || (j >= 11 && p.getY(j - 11) < 0)) p.setXYZ(j, x, -1, depth);
        else p.setXYZ(j, x, 0.005, depth);
      }
      bands.computeBoundingBox();
      this.append(bands, frame, 0xffb439);
    }
    bands.dispose();
    this.endCell(bay.x, bay.z);
  }

  override build(material: THREE.Material, name: string) {
    const batch = super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry;
    const uv = g.getAttribute("uv"),
      color = g.getAttribute("color");
    const { smoothstep } = THREE.MathUtils;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i);
      const edge = smoothstep(Math.min(u, 1 - u), 0, 0.15 + v * 0.34);
      const slat = 0.75 + 0.25 * Math.cos(v * 70);
      const grit = 0.85 + 0.15 * Math.sin(41.57 * i);
      const gain = edge * slat * grit * smoothstep(v, 0, 0.15) * (1 - smoothstep(v, 0.42, 1));
      color.setXYZ(i, gain, gain * 0.45, gain * 0.068);
    }
    return batch;
  }
}
