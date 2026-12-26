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
  // The socket backlights the iron. Preserve a little diffuse bounce from
  // the lit wall in the deep shadow on the front of the crown.
  material.emissiveMap = material.map;
  material.emissive.setScalar(0.095);
  material.color.setScalar(0.78);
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
