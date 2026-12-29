import * as THREE from "three";
import { CloseLightMaterial } from "./CloseLight";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export async function loadModel(asset: string) {
  const loader = new GLTFLoader();
  if (asset.endsWith("-items.glb")) {
    loader.register(() => ({
      name: "pickup-lighting",
      getMaterialType: () => CloseLightMaterial,
    }));
  }
  const headless = typeof Bun !== "undefined";
  if (headless) {
    // Bun builds the same meshes for geometry checks without a browser image decoder.
    loader.register(() => ({
      // Override the built-in WebP handler, which runs before generic texture plugins.
      name: "EXT_texture_webp",
      loadTexture: async () => new THREE.Texture(),
    }));
  }
  return headless
    ? loader.parseAsync(await Bun.file(import.meta.dir + "/../../public" + asset).arrayBuffer(), "")
    : loader.loadAsync(asset);
}
