import { Mesh } from "three";
import { loadModel } from "./LoadModel";

// Fast and Faster's Meshy sculpts, in metres. The UVs use the vault ice
// and the weathered stone atlas respectively. Both join existing room batches.
const { scene } = await loadModel("/assets/models/fallen-king-and-ice.glb");

function sculpture(name: string) {
  const part = scene.getObjectByName(name);
  if (!(part instanceof Mesh)) throw new Error("Missing sculpture " + name);
  return part.geometry;
}

export const iceCrown = sculpture("agujas");
export const fallenKing = sculpture("cabeza");
