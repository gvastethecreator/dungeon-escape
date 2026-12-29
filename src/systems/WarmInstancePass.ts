import * as THREE from "three";

// WebGL links every material synchronously before compileAsync can yield.
// Visit the original renderables in small groups without reparenting them.
// The target scene supplies the lights, fog and environment exactly once.
export async function warmWebGlMaterials(
  scene: THREE.Scene,
  camera: THREE.Camera,
  compile: (objects: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene) => Promise<unknown>,
  load: { current(): boolean; nextFrame(): Promise<void> },
  root: THREE.Object3D = scene,
) {
  const objects: (THREE.Mesh | THREE.Sprite | THREE.Line | THREE.Points)[] = [];
  const collect = (item: THREE.Object3D) => {
    if (
      item instanceof THREE.Mesh ||
      item instanceof THREE.Sprite ||
      item instanceof THREE.Line ||
      item instanceof THREE.Points
    )
      objects.push(item);
  };
  if (root === scene) scene.traverse(collect);
  else root.traverseVisible(collect);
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
    if (pending.length === 12) {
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

// compileAsync links programs but leaves vertex/index buffers and VAOs to
// the first draw. Submit slices of the actual scene to the play target.
// Keep every light in place and restore masks before yielding to a new load.
export async function warmGeometry(
  scene: THREE.Object3D,
  camera: THREE.Camera,
  draw: () => void,
  current: () => boolean,
  nextFrame: () => Promise<void>,
  nestedPass: boolean,
  maxObjects = 48,
) {
  const objects: THREE.Object3D[] = [];
  const ends: number[] = [];
  let count = 0;
  let vertices = 0;
  scene.traverseVisible((object) => {
    if (
      !(
        object instanceof THREE.Mesh ||
        object instanceof THREE.Line ||
        object instanceof THREE.Points ||
        object instanceof THREE.Sprite
      ) ||
      !object.layers.test(camera.layers)
    )
      return;
    // WebGPU creates object-specific bindings per render depth. Give
    // the nested pass a separate submission for each morph or enemy atlas.
    const separate =
      nestedPass &&
      object instanceof THREE.InstancedMesh &&
      (object.morphTexture ||
        (!Array.isArray(object.material) && object.material.userData.enemyBillboardShaderMode));
    if (separate && count) {
      ends.push(objects.length);
      count = vertices = 0;
    }
    objects.push(object);
    vertices += object.geometry.getAttribute("position")?.count ?? 0;
    if (++count >= maxObjects || vertices >= 65000 || separate) {
      ends.push(objects.length);
      count = vertices = 0;
    }
  });
  if (count) ends.push(objects.length);
  const masks = new Int32Array(objects.length);
  const culling = new Uint8Array(objects.length);
  let start = 0;
  let slice = -Infinity;
  let draws = 0;
  for (const end of ends) {
    // Two inexpensive WebGL draws may share a frame. Keep nested WebGPU
    // passes separate so their binding allocations never pile up.
    if (nestedPass || draws >= 2 || performance.now() - slice >= 4) {
      await nextFrame();
      slice = performance.now();
      draws = 0;
    }
    draws++;
    if (!current()) return;
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i]!;
      masks[i] = object.layers.mask;
      culling[i] = Number(object.frustumCulled);
      if (i < start || i >= end) object.layers.disableAll();
      else object.frustumCulled = false;
    }
    try {
      draw();
    } finally {
      for (let i = 0; i < objects.length; i++) {
        objects[i]!.layers.mask = masks[i]!;
        objects[i]!.frustumCulled = !!culling[i];
      }
    }
    start = end;
  }
}
