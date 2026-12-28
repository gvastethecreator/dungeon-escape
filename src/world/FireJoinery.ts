import { Matrix4, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { SceneGeometry } from "./SceneGeometry";

// One culled batch of dressed oak in Ash, wrought iron in Molten.
export class FireJoinery extends SceneGeometry {
  beam(
    frame: Matrix4,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    z: number,
    thickness: number,
    tint: number,
    snapped = false,
  ) {
    const length = Math.hypot(bx - ax, by - ay);
    const g = new RoundedBoxGeometry(length, thickness, thickness * 0.86, 1, thickness * 0.105);
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        v = p.getZ(i);
      const grain = Math.sin(y * 51 + 3 * v) * Math.cos(29 * v + ax);
      const end = snapped && x > 0 ? thickness * (0.46 * grain + (y / thickness) * 0.33) : 0;
      p.setX(i, x + end);
      // Maintain the grain density across short braces and long rafters.
      if (Math.abs(g.getAttribute("normal").getX(i)) < 0.98)
        uv.setXY(i, (v + y) * 1.7, (x + end) * 0.62);
    }
    if (snapped) g.computeVertexNormals();
    const pose = new Matrix4().makeRotationZ(Math.atan2(by - ay, bx - ax));
    pose.setPosition((ax + bx) / 2, (ay + by) / 2, z);
    this.fit(frame, g, pose, tint);
  }

  private fit(frame: Matrix4, g: BufferGeometry, pose: Matrix4, tint: number) {
    g.computeBoundingBox();
    this.append(g, pose.premultiply(frame), tint);
    g.dispose();
  }
}
