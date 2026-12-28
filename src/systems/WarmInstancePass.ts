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

// WebGL links every material synchronously before compileAsync can yield.
// Visit the original renderables in small groups without reparenting them.
// The target scene supplies the lights, fog and environment exactly once.
export async function warmWebGlMaterials(
  scene: THREE.Scene,
  camera: THREE.Camera,
  compile: (objects: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene) => Promise<unknown>,
  load: { current(): boolean; nextFrame(): Promise<void> },
) {
  const objects: (THREE.Mesh | THREE.Sprite | THREE.Line | THREE.Points)[] = [];
  scene.traverse((item) => {
    if (
      item instanceof THREE.Mesh ||
      item instanceof THREE.Sprite ||
      item instanceof THREE.Line ||
      item instanceof THREE.Points
    )
      objects.push(item);
  });
  const group = new THREE.Group();
  let start = 0;
  let end = 0;
  group.traverse = (visit) => {
    for (let i = start; i < end; i++) visit(objects[i]!);
  };
  const materials = new Set<THREE.Material>();
  // compileAsync submits synchronously, then polls KHR_parallel_shader_compile.
  // Overlap a bounded number of polls without sending the whole room at once.
  const pending: Promise<unknown>[] = [];
  let failure: { error: unknown } | undefined;
  let slice = performance.now();
  while (end < objects.length && load.current() && !failure) {
    while (end < objects.length && materials.size < 8) {
      const { material } = objects[end++]!;
      if (Array.isArray(material)) for (const m of material) materials.add(m);
      else materials.add(material);
    }
    pending.push(
      compile(group, camera, scene).catch((error) => {
        failure ??= { error };
      }),
    );
    start = end;
    materials.clear();
    // Yield the CPU after a short submission, but keep linking the previous
    // batches while the next frame is drawn. Drain even if the load is cancelled.
    if (pending.length === 4) {
      await Promise.all(pending);
      pending.length = 0;
    }
    if (performance.now() - slice >= 5 && end < objects.length) {
      await load.nextFrame();
      slice = performance.now();
    }
  }
  await Promise.all(pending);
  if (failure) throw failure.error;
}
