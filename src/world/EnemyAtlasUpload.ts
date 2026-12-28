import * as THREE from "three";
import type { ResidentEnemyRuntime } from "./ResidentEnemyRuntime";

// Every batch shares this pair. Finish copying before queuing shader compilation
// so a renderer flush in the middle of the transfer cannot wait for the link.
export async function uploadEnemyAtlas(
  renderer: THREE.WebGLRenderer,
  runtime: ResidentEnemyRuntime | null,
  current: () => boolean,
  yieldFrame: () => Promise<void>,
): Promise<void> {
  const material = runtime?.animationBatches.values().next().value?.material;
  if (!material) return;
  for (const map of [material.map, material.normalMap]) {
    if (map instanceof THREE.DataTexture && map.userData.pendingEnemyUpload) {
      await uploadEnemyMap(renderer, map, current, yieldFrame);
      if (!current()) return;
    }
  }
}

// The source is already decoded and bottom-up. Allocate the destination once,
// then give Three a view of the next rows without creating a second GPU copy.
async function uploadEnemyMap(
  renderer: THREE.WebGLRenderer,
  map: THREE.DataTexture,
  current: () => boolean,
  yieldFrame: () => Promise<void>,
): Promise<void> {
  const { data, width, height } = map.image;
  if (!data) throw new Error("Enemy atlas has no decoded pixels");
  const strip = new THREE.DataTexture();
  const offset = new THREE.Vector2();
  const rows = Math.floor((4 * 1024 * 1024) / (width * 4));
  map.source.dataReady = false;
  try {
    renderer.initTexture(map);
  } finally {
    map.source.dataReady = true;
  }
  let start = performance.now();
  for (let y = 0; y < height; y += rows) {
    const end = Math.min(height, y + rows);
    strip.image = { data: data.subarray(y * width * 4, end * width * 4), width, height: end - y };
    renderer.copyTextureToTexture(strip, map, null, offset.set(0, y));
    if (end < height && (end % (rows * 2) === 0 || performance.now() - start >= 6)) {
      await yieldFrame();
      if (!current()) return;
      start = performance.now();
    }
  }
  map.userData.pendingEnemyUpload = false;
}
