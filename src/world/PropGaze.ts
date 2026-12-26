import * as THREE from "three";

// Keep head pieces instanced. Conjugate the turn by the original skull pivot
// so the cabinet, chain or bones sharing its material stay perfectly still.
interface Turn {
  batch: THREE.InstancedMesh;
  index: number;
  pivot: THREE.Matrix4;
  inverse: THREE.Matrix4;
  yaw: number;
  pitch: number;
  travel: number;
}
const turns = new WeakMap<THREE.Object3D, Turn[]>();
const aim = new THREE.Vector3(),
  pose = new THREE.Matrix4(),
  angles = new THREE.Euler(0, 0, 0, "YXZ");
function register(
  root: THREE.Object3D,
  batch: THREE.InstancedMesh,
  index: number,
  pivot: THREE.Matrix4,
  inverse: THREE.Matrix4,
  travel: number,
) {
  let list = turns.get(root);
  if (!list) turns.set(root, (list = []));
  list.push({ batch, index, pivot, inverse, yaw: 0, pitch: 0, travel });
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
}

export function registerSkulls(root: THREE.Object3D, batch: THREE.InstancedMesh) {
  const values = batch.geometry.userData.skullPivot;
  if (!values) return;
  const pivot = new THREE.Matrix4().fromArray(values);
  const inverse = pivot.clone().invert();
  for (let i = 0; i < batch.count; i++) {
    const m = new THREE.Matrix4();
    batch.getMatrixAt(i, m);
    register(root, batch, i, m.multiply(pivot), inverse, 0);
  }
}

// Anchors relative to the entire card, including the transparent margin.
const paintings: Record<string, readonly [number, number, number][]> = {
  elder: [
    [0.511, 0.38, 0.006],
    [0.544, 0.38, 0.006],
  ],
  doctor: [[0.444, 0.45, 0.011]],
  "cracked-wax-death-masks": [
    [0.45, 0.324, 0.017],
    [0.55, 0.324, 0.017],
    [0.235, 0.644, 0.017],
    [0.33, 0.644, 0.017],
    [0.67, 0.644, 0.017],
    [0.765, 0.644, 0.017],
  ],
  "eroded-tomb-effigy-face": [
    [0.43, 0.399, 0.026],
    [0.57, 0.399, 0.026],
  ],
};
export function registerPainting(
  root: THREE.Object3D,
  batch: THREE.InstancedMesh,
  id: string,
  width: number,
  height: number,
) {
  const marks = paintings[id];
  if (!marks) return;
  // A dark rim and a pinprick of reflected light, even up close.
  const iris = new THREE.CircleGeometry(1, 10);
  const colours = new THREE.BufferAttribute(
    new Float32Array(iris.attributes.position!.count * 3),
    3,
  );
  colours.setXYZ(0, 1, 0.72, 0.36);
  for (let i = 1; i < colours.count; i++) colours.setXYZ(i, 0.045, 0.018, 0.009);
  iris.setAttribute("color", colours);
  const pupils = new THREE.InstancedMesh(
    iris,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
    batch.count * marks.length,
  );
  pupils.name = "Painted irises";
  pupils.renderOrder = 6;
  const matrix = new THREE.Matrix4();
  let slot = 0;
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, matrix);
    for (const [x, y, size] of marks) {
      const radius = size * width;
      const pivot = matrix
        .clone()
        .multiply(
          new THREE.Matrix4().makeTranslation((x - 0.5) * width, (0.5 - y) * height, 0.005),
        );
      const scale = new THREE.Matrix4().makeScale(radius * 0.86, radius * 0.72, 1);
      pupils.setMatrixAt(slot, pose.multiplyMatrices(pivot, scale));
      register(root, pupils, slot++, pivot, scale, radius * 1.1);
    }
  }
  batch.add(pupils);
}
export function updatePropGaze(root: THREE.Object3D, viewer: THREE.Vector3Like, delta: number) {
  const list = turns.get(root);
  if (!list) return;
  const ease = 1 - Math.exp(-delta * 5);
  for (const turn of list) {
    const { batch, pivot, index, travel } = turn;
    const e = pivot.elements;
    aim.set(viewer.x - e[12], viewer.y - root.position.y - e[13], viewer.z - e[14]);
    if (aim.lengthSq() > 26 * 26) continue;
    aim.normalize();
    const x = aim.dot(aimAxis.setFromMatrixColumn(pivot, 0).normalize());
    const y = aim.dot(aimAxis.setFromMatrixColumn(pivot, 1).normalize());
    turn.yaw += ((travel ? travel : 0.51) * x - turn.yaw) * ease;
    turn.pitch += ((travel ? travel * 0.66 : 0.26) * y - turn.pitch) * ease;
    if (travel) pose.makeTranslation(turn.yaw, turn.pitch, 0);
    else pose.makeRotationFromEuler(angles.set(-turn.pitch, turn.yaw, 0));
    batch.setMatrixAt(index, pose.premultiply(pivot).multiply(turn.inverse));
    batch.instanceMatrix.needsUpdate = true;
  }
}
const aimAxis = new THREE.Vector3();
