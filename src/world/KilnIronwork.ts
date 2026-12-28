import { BoxGeometry, CylinderGeometry, Matrix4, Quaternion, TorusGeometry, Vector3 } from "three";
import type { FireJoinery } from "./FireJoinery";
import { SceneGeometry } from "./SceneGeometry";

// All ironwork is local to the masonry arch. Side hangers are carried by
// the two ceiling crossbeams, so no post needs to sit in the travel lane.
export function kilnIronwork(iron: FireJoinery, frame: Matrix4, half: number, ceiling: number) {
  const pose = new Matrix4();
  const plate = new BoxGeometry().translate(0, 0.5, 0);
  const stud = new CylinderGeometry(0.041, 0.055, 0.05, 7).translate(0, 0.025, 0);
  plate.computeBoundingBox();
  stud.computeBoundingBox();
  const line = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    group: SceneGeometry = iron,
  ) => {
    pose
      .makeScale(w, h, d)
      .setPosition(x, y - h / 2, z)
      .premultiply(frame);
    group.append(plate, pose, tint);
  };
  const bolt = (x: number, y: number, z: number) => {
    pose
      .makeRotationX(Math.PI / 2)
      .setPosition(x, y, z)
      .premultiply(frame);
    iron.append(stud, pose, 0xffcf95);
  };
  const reach = Math.min(half * 0.77, 2.56);
  const high = ceiling - 0.54;
  for (const z of [0.75, 2.32, 3.95]) {
    line(0, high, z, 2 * half, 0.22, 0.21, 0xb2937e);
    line(0, high - 0.1, z, 2 * half, 0.045, 0.25, 0xe1ba92);
    for (let i = -Math.floor(half / 0.49); i <= Math.floor(half / 0.49); i++)
      bolt(i * 0.49, high, z + 0.105);
    for (const sign of [-1, 1]) {
      line(sign * reach, ceiling - 0.39, z, 0.36, 0.78, 0.31, 0x8b776d);
      bolt(sign * reach, high, z + 0.155);
    }
  }

  // Space the links along the arc, alternating their planes through 90 degrees.
  const radius = 0.157;
  const link = new TorusGeometry(0.113, 0.039, 6, 12).scale(1, 1.46, 1).translate(0, radius, 0);
  link.computeBoundingBox();
  const axis = new Vector3(0, 1, 0),
    normal = new Quaternion(),
    twist = new Quaternion(),
    direction = new Vector3();
  const pivot = new Matrix4().makeTranslation(0, -radius, 0);
  for (const sign of [-1, 1]) {
    const drop = sign === 1 ? 1.48 : 1.32;
    const scale = 3.2 / (2 * Math.acosh(1 + drop / 1.2));
    const a = 1.6 / scale;
    const length = 2 * 1.2 * Math.sinh(a);
    const count = 17;
    for (let i = 0; i <= count; i++) {
      const t = Math.asinh(((i / count - 0.5) * length) / 1.2);
      const y = high - 0.2 - drop + 1.2 * (Math.cosh(t) - 1);
      direction.set(0, 1.2 * Math.sinh(t), scale).normalize();
      normal
        .setFromUnitVectors(axis, direction)
        .multiply(twist.setFromAxisAngle(axis, Math.PI * (0.1 + 0.5 * (i % 2))));
      pose
        .makeRotationFromQuaternion(normal)
        .setPosition(sign * reach, y, 2.35 + t * scale)
        .multiply(pivot)
        .premultiply(frame);
      iron.append(link, pose, i % 3 ? 0xc6a899 : 0xe7c8b6);
    }
  }
  // Flush iron grate over the channel. Keep the emissive bed between
  // individual bars so it stays legible from a shallow viewing angle.
  const hot = (iron.hot ??= new SceneGeometry());
  const width = Math.min(1.05, half * 0.68);
  line(0, 0.017, 0, 2 * width + 0.2, 0.03, 1.66, 0x513c36);
  for (const sign of [-1, 1]) {
    line(0, 0.042, sign * 0.79, 2 * width + 0.21, 0.06, 0.13, 0xd1a283);
    line(sign * (width + 0.05), 0.045, 0, 0.12, 0.075, 1.65, 0xb0927d);
  }
  for (let i = -8; i <= 8; i++) {
    const x = (i * width) / 8;
    line(x, 0.052, 0, width * 0.052, 0.06, 1.5, 0xd49766);
    if (i === 8) continue;
    const color = Math.abs(i + 0.5) < 4 ? 0xd63e08 : 0x7c1b03;
    line(x + width / 16, 0.035, 0, width * 0.075, 0.005, 1.41, color, hot);
    line(
      x + width / 16,
      0.04,
      0.18 * Math.cos(i * 4),
      width * 0.054,
      0.004,
      0.63 + Math.sin(i) * 0.45,
      Math.abs(i) < 4 ? 0xff9c23 : 0xd23405,
      hot,
    );
  }
  link.dispose();
  plate.dispose();
  stud.dispose();
}
