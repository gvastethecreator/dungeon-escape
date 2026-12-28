import * as THREE from "three";
import { SceneGeometry } from "./SceneGeometry";

type Knot = [number, number, number, number];

// A root follows a curve in the local frame. Keep the bark running along
// the grain and taper the ridges into the forks.
export class RootVault extends SceneGeometry {
  branch(frame: THREE.Matrix4, knots: Knot[]) {
    const curve = new THREE.CatmullRomCurve3(knots.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const steps = (knots.length - 1) * 4;
    const sides = 10;
    const repeats = curve.getLength() / 1.56;
    const tube = new THREE.TubeGeometry(curve, steps, 1, sides, false);
    const p = tube.attributes.position;
    const uv = tube.attributes.uv;
    const centre = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      curve.getPointAt(t, centre);
      const k = Math.min(knots.length - 2, Math.floor(i / 4));
      const size = THREE.MathUtils.lerp(knots[k]![3], knots[k + 1]![3], i / 4 - k);
      for (let j = 0; j <= sides; j++) {
        const index = i * (sides + 1) + j;
        const angle = (j * 2 * Math.PI) / sides;
        const r =
          size * (1 + 0.117 * Math.cos(angle * 4 + 5 * t) + 0.067 * Math.sin(angle * 2 - 8 * t));
        v.fromBufferAttribute(p, index).sub(centre).multiplyScalar(r).add(centre);
        p.setXYZ(index, v.x, v.y, v.z);
        uv.setXY(index, j / sides, t * repeats);
      }
    }
    tube.computeVertexNormals();
    tube.computeBoundingBox();
    this.append(tube, frame, 0xffffff);
    tube.dispose();
  }
}
