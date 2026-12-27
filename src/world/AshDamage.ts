import { Color, Object3D, type InstancedMesh } from "three";

// Reuse the chipped contact mask. Successive stains spread and curl up the wall.
export function smokeStain(
  marks: InstancedMesh,
  x: number,
  y: number,
  z: number,
  yaw: number,
  size: number,
) {
  const pose = new Object3D(),
    color = new Color(0x0c0908);
  const drift = Math.sin(x * 13 + z * 5);
  for (let i = 0; i < 5; i++) {
    const t = i / 4,
      side = (t * t * drift * 0.41 + Math.sin(i * 4) * 0.084) * size;
    pose.position.set(x + side * Math.cos(yaw), y + t * 1.37 * size, z - side * Math.sin(yaw));
    pose.rotation.set(0, yaw, -drift * t * 0.36, "YXZ");
    pose.scale.set((0.69 + t * 0.86) * size, (1.55 - 0.61 * t) * size, 1);
    pose.updateMatrix();
    marks.setMatrixAt(marks.count, pose.matrix);
    marks.setColorAt(marks.count++, color);
  }
}
