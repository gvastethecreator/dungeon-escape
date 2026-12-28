import { CylinderGeometry, Matrix4 } from "three";
import { SceneGeometry } from "./SceneGeometry";
import type { FireJoinery } from "./FireJoinery";

// Split the outer grain into tapering strips. The iron strap and bolts on
// the underlying timber stay proud of the char on both sides of the span.
const fibre = new CylinderGeometry(0.04, 0.5, 1, 4).rotateZ(-Math.PI / 2).translate(0, 0.5, 0);
fibre.computeBoundingBox();

export function charredBeam(
  oak: FireJoinery,
  frame: Matrix4,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  z: number,
  thickness: number,
  snapped = false,
  exposedEdges = false,
) {
  oak.beam(frame, ax, ay, bx, by, z, thickness, 0x987263, snapped);
  const length = Math.hypot(bx - ax, by - ay);
  const base = new Matrix4()
    .makeRotationZ(Math.atan2(by - ay, bx - ax))
    .setPosition(ax, ay, z)
    .premultiply(frame);
  const pose = new Matrix4(),
    scale = new Matrix4();
  // A fallen brace is seen end-on and from above. Carry the split grain
  // around the two narrow faces, stopping short of the broken end.
  if (exposedEdges) {
    const edge = base.clone().multiply(new Matrix4().makeRotationX(Math.PI / 2));
    for (const face of [-1, 1])
      for (let i = 0; i < 12; i++) {
        const grain = Math.sin(i * 11.7 + face + ay);
        const width = thickness * (0.092 + 0.021 * grain);
        const run = length * (0.76 + 0.14 * grain);
        pose
          .makeRotationZ(0.008 * grain)
          .setPosition(
            run / 2 + (length - run) * (0.42 + 0.39 * Math.cos(i * 5 + face)),
            (i - 5.5) * thickness * 0.065 - width / 2,
            face * thickness * 0.5,
          )
          .multiply(scale.makeScale(run, width, thickness * 0.064))
          .premultiply(edge);
        oak.append(fibre, pose, i % 4 === 1 ? 0x281a16 : grain > 0 ? 0xeab883 : 0x735344);
      }
  }
  for (const face of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const grain = Math.sin(i * 17 + ax + face);
      const lift = (i - 5) * thickness * 0.078;
      const run = length * (0.72 + 0.21 * grain);
      const reach = (length - run) * (0.5 + 0.49 * Math.cos(i * 7 + face));
      const width = thickness * (0.12 + grain * 0.04);
      pose
        .makeRotationZ(0.024 * grain)
        .setPosition(reach + run / 2, lift - width / 2, face * thickness * 0.429)
        .multiply(scale.makeScale(run, width, thickness * 0.087))
        .premultiply(base);
      oak.append(fibre, pose, i % 3 === 0 ? 0x2a1c19 : grain > 0 ? 0xd7af8c : 0x9e7963);
      if (!snapped) continue;
      const splinter = thickness * (1.37 + 0.53 * grain);
      pose
        .makeRotationZ(0.13 * grain)
        .setPosition(
          length - thickness * 0.8 + splinter / 2,
          lift - width / 2,
          face * thickness * 0.39,
        )
        .multiply(scale.makeScale(splinter, width * 1.24, thickness * 0.115))
        .premultiply(base);
      oak.append(fibre, pose, i % 3 ? 0xffad72 : 0x5c3825);
      if (i % 3 !== 1 || thickness < 0.3) continue;
      oak.hot ??= new SceneGeometry();
      pose
        .multiply(new Matrix4().makeTranslation(0.08, 0.28, face * 0.26))
        .multiply(scale.makeScale(0.64, 0.38, 0.28));
      oak.hot.append(fibre, pose, i === 4 ? 0xff6818 : 0xba350e);
    }
  }
}
