import { Vector3, type Matrix4, type BufferGeometry } from "three";

// Quantise the actual underside once, at roughly one sample per texel of
// FloorWear on a large map. Adjacent samples join by max, never by addition.
export class GroundContact {
  private readonly points = new Map<number, { x: number; z: number }>();
  private readonly point = new Vector3();

  project(g: BufferGeometry, placement: Matrix4) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const { x, y, z } = this.point.fromBufferAttribute(p, i).applyMatrix4(placement);
      if (y > 0.22 || y < -0.18) continue;
      const key = Math.round(x * 6) * 65536 + Math.round(z * 6);
      if (!this.points.has(key)) this.points.set(key, { x, z });
    }
  }

  bake(stamp: (channel: number, x: number, z: number, w: number, h: number, fade: number) => void) {
    for (const { x, z } of this.points.values()) stamp(0, x, z, 0.11, 0.11, 0.29);
  }
}
