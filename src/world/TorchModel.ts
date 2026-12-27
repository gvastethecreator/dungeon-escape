import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const asset = "/assets/models/torch.glb";
export const WALL_TORCH_MESH_SCALE = 0.78;

// One decode before any synchronous floor or viewmodel assembly. The template
// and its atlas live with the game. Each owner can dispose its own geometry.
async function loadTorch() {
  const loader = new GLTFLoader();
  const headless = typeof Bun !== "undefined";
  if (headless) {
    // Bun builds the same meshes for geometry checks without a browser image decoder.
    loader.register(() => ({
      name: "geometry-only",
      loadTexture: async () => new THREE.Texture(),
    }));
  }
  const model = headless
    ? await loader.parseAsync(
        await Bun.file(import.meta.dir + "/../../public" + asset).arrayBuffer(),
        "",
      )
    : await loader.loadAsync(asset);
  const mesh = model.scene.getObjectByName("torch");
  if (
    !(mesh instanceof THREE.Mesh) ||
    !(mesh.material instanceof THREE.MeshStandardMaterial) ||
    !mesh.material.map
  ) {
    throw new Error("Expected a textured torch in " + asset);
  }
  const material = mesh.material;
  material.userData.sharedDungeonMaterial = true;
  material.userData.detachableTorch = true;
  // Preserve the imported 91 cm length inside the scaled wall bracket.
  const geometry: THREE.BufferGeometry = mesh.geometry;
  const scale = 1 / WALL_TORCH_MESH_SCALE;
  geometry.scale(scale, scale, scale);
  geometry.translate(0, -0.2, 0.61);
  return { geometry, material };
}

export const torchModel = await loadTorch();

// Both mounts use the flame's exposure mask. The opaque body still writes
// depth to hide fire behind the iron, including during close inspection.
export function createTorchMaterial() {
  return new THREE.MeshBasicMaterial({
    map: torchModel.material.map,
    vertexColors: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.ZeroFactor,
    userData: { detachableTorch: true },
  });
}

// Bake the flame in bracket space, before the instance or hand transform.
// Upward and inward facets see the fire. The leather gets grazing light
// along its edges and progressively less bounce below the binding.
export function shadeTorch(geometry: THREE.BufferGeometry, lantern: THREE.Color) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const tones =
    geometry.getAttribute("color") ??
    new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  const tint = lantern.clone().lerp(new THREE.Color(0xfff0d0), 0.16);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i) - 0.61;
    const nx = normal.getX(i),
      ny = normal.getY(i),
      nz = normal.getZ(i);
    const h = 1.05 - y;
    const direct = Math.max(0, (ny * h - nx * x - nz * z) / Math.hypot(x, h, z));
    const edge = Math.abs(nx);
    const crown = THREE.MathUtils.smoothstep(y, 0.48, 0.82);
    const side = Math.max(0, 0.55 * nx + 0.45 * nz);
    const bounce = (0.64 + 0.92 * side + 2.65 * edge ** 4) / (1 + 1.6 * h * h);
    const incident = ((1.8 + 2.7 * crown) * direct) / (1 + 9 * h * h);
    color
      .copy(tint)
      .multiplyScalar(bounce + incident)
      .addScalar(0.19 + 0.17 * side);
    tones.setXYZ(i, color.r, color.g, color.b);
  }
  geometry.setAttribute("color", tones);
  tones.needsUpdate = true;
}
