import * as THREE from "three";

// WebGPU caches object-specific bindings separately for each render depth.
// A top-level compile cannot prime these instanced shaders inside the nested
// post pass. Submit each once under the load cover, keeping the real lights.
export async function warmInstancePass(
  scene: THREE.Scene,
  camera: THREE.Camera,
  draw: () => void,
  current: () => boolean,
  nextFrame: () => Promise<void>,
) {
  const batches: THREE.InstancedMesh[] = [];
  const visible: THREE.Object3D[] = [];
  scene.traverseVisible((object) => {
    if (!object.layers.test(camera.layers)) return;
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Sprite ||
      object instanceof THREE.Points ||
      object instanceof THREE.Line
    ) {
      visible.push(object);
      if (
        object instanceof THREE.InstancedMesh &&
        (object.morphTexture ||
          (!Array.isArray(object.material) && object.material.userData.enemyBillboardShaderMode))
      )
        batches.push(object);
    }
  });
  const masks = new Int32Array(visible.length);
  for (const batch of batches) {
    await nextFrame();
    if (!current()) return;
    const culled = batch.frustumCulled;
    try {
      for (let i = 0; i < visible.length; i++) {
        const object = visible[i]!;
        masks[i] = object.layers.mask;
        if (object !== batch) object.layers.disableAll();
      }
      batch.frustumCulled = false;
      draw();
    } finally {
      batch.frustumCulled = culled;
      for (let i = 0; i < visible.length; i++) visible[i]!.layers.mask = masks[i]!;
    }
  }
}
