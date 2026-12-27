import * as THREE from "three";

// Keep head pieces instanced. Conjugate the turn by the original skull pivot
// so the cabinet, chain or bones sharing its material stay perfectly still.
interface Turn {
  batch: THREE.InstancedMesh;
  index: number;
  pivot: THREE.Matrix4;
  scale?: THREE.Matrix4;
  bone?: { mesh: THREE.Mesh; offset: number };
  yaw: number;
  pitch: number;
  travel: number;
}
const turns = new WeakMap<THREE.Object3D, Turn[]>();
const aim = new THREE.Vector3(),
  pose = new THREE.Matrix4();
function register(
  root: THREE.Object3D,
  batch: THREE.InstancedMesh,
  index: number,
  pivot: THREE.Matrix4,
  travel: number,
  scale?: THREE.Matrix4,
  bone?: Turn["bone"],
) {
  let list = turns.get(root);
  if (!list) turns.set(root, (list = []));
  list.push({ batch, index, pivot, scale, bone, yaw: 0, pitch: 0, travel });
  if (!bone) batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
}

// Four relative targets per pivot. Sine and cosine weights preserve a rigid
// turn about each axis, including the socket geometry in another material.
export function bakeSkullTurns(
  geometry: THREE.BufferGeometry,
  meshes: THREE.Mesh[],
  parts: THREE.BufferGeometry[],
) {
  if (!meshes.some((m) => m.parent?.name.endsWith("skull pivot"))) return;
  const pivots: THREE.Object3D[] = [];
  const point = new THREE.Vector3();
  const rotated = new THREE.Vector3();
  const targets: THREE.BufferAttribute[] = [];
  const positions = geometry.getAttribute("position");
  let first = 0;
  for (const [i, mesh] of meshes.entries()) {
    const end = first + parts[i]!.getAttribute("position").count;
    const parent = mesh.parent;
    if (parent?.name.endsWith("skull pivot")) {
      if (!pivots.includes(parent)) {
        pivots.push(parent);
        for (let j = 0; j < 4; j++)
          targets.push(new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3));
      }
      const offset = pivots.indexOf(parent) * 4;
      const inverse = parent.matrixWorld.clone().invert();
      for (const [j, rotation] of [
        new THREE.Matrix4().makeRotationY(Math.PI / 2),
        new THREE.Matrix4().makeRotationY(-Math.PI / 2),
        new THREE.Matrix4().makeRotationX(Math.PI / 2),
        new THREE.Matrix4().makeRotationX(-Math.PI / 2),
      ].entries()) {
        rotation.premultiply(parent.matrixWorld).multiply(inverse);
        for (let v = first; v < end; v++) {
          point.fromBufferAttribute(positions, v);
          rotated.copy(point).applyMatrix4(rotation).sub(point);
          targets[offset + j]!.setXYZ(v, rotated.x, rotated.y, rotated.z);
        }
      }
    }
    first = end;
  }
  geometry.userData.skullPivots = pivots.map((p) => p.matrixWorld.toArray());
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = targets;
}

export function registerSkulls(root: THREE.Object3D, batch: THREE.InstancedMesh) {
  const pivots: number[][] | undefined = batch.geometry.userData.skullPivots;
  if (!pivots) return;
  const mesh = new THREE.Mesh(batch.geometry, batch.material);
  // WebGPU reads uniforms instead of the instance texture for a single skull.
  // Share the weights updated by updatePropGaze, including during warmup.
  if (batch.count === 1) batch.morphTargetInfluences = mesh.morphTargetInfluences;
  const m = new THREE.Matrix4();
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, m);
    batch.setMorphAt(i, mesh);
    for (const [j, values] of pivots.entries()) {
      const pivot = new THREE.Matrix4().fromArray(values).premultiply(m);
      register(root, batch, i, pivot, 0, undefined, { mesh, offset: j * 4 });
    }
  }
  batch.morphTexture!.needsUpdate = true;
}

function setAngle(weights: number[], index: number, angle: number) {
  const s = Math.sin(angle),
    c = 1 - Math.cos(angle);
  weights[index] = (c + s) * 0.5;
  weights[index + 1] = (c - s) * 0.5;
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
      register(root, pupils, slot++, pivot, radius * 1.1, scale);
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
    if (turn.bone) {
      const { mesh, offset } = turn.bone;
      batch.getMorphAt(index, mesh);
      const weights = mesh.morphTargetInfluences!;
      setAngle(weights, offset, turn.yaw);
      setAngle(weights, offset + 2, -turn.pitch);
      batch.setMorphAt(index, mesh);
      batch.morphTexture!.needsUpdate = true;
    } else {
      pose.makeTranslation(turn.yaw, turn.pitch, 0);
      batch.setMatrixAt(index, pose.premultiply(pivot).multiply(turn.scale!));
      batch.instanceMatrix.needsUpdate = true;
    }
  }
}
const aimAxis = new THREE.Vector3();
