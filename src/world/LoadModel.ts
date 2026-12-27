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
      name: "geometry-only",
      loadTexture: async () => new THREE.Texture(),
    }));
  }
  return headless
    ? loader.parseAsync(await Bun.file(import.meta.dir + "/../../public" + asset).arrayBuffer(), "")
    : loader.loadAsync(asset);
}
