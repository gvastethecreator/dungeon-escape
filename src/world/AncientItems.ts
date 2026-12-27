import * as THREE from "three";
import { RELICS, isSupply, type Relic, type Supply } from "../game/ItemRules";
import { loadModel } from "./LoadModel";

export type AncientItem = Exclude<Relic, "shotgun"> | Supply;

export function isAncientItem(kind: string): kind is AncientItem {
  return (kind !== "shotgun" && Object.hasOwn(RELICS, kind)) || isSupply(kind);
}

const { scene } = await loadModel("/assets/models/ancient-items.glb");

function part(name: string) {
  const mesh = scene.getObjectByName(name);
  if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial))
    throw new Error("Missing Ancient item part " + name);
  return mesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
}

// Every instance borrows the atlas. The pickup owner can change opacity
// without changing another item's material.
function instance(kind: AncientItem, name: string) {
  const source = part(name);
  const mesh = source.clone();
  mesh.material = source.material.clone();
  mesh.material.emissiveMap = mesh.material.map;
  // Keep the painted hues visible in unlit halls without adding scene lights.
  mesh.material.emissive.setScalar(kind === "oil" || kind === "shell-box" ? 4.2 : 0.95);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Centered, Y up. The longest dimension is 0.32 m at unit scale.
export function ancientItemModel(kind: AncientItem) {
  const root = new THREE.Group();
  const item = instance(kind, kind);
  item.geometry = item.geometry.clone();
  root.userData.pickupKind = kind;
  root.userData.flatPickup = false;
  root.add(item);
  return root;
}

// Local positions reassemble the intact mesh. Each origin is the center
// of its fragment. The atlas and fragment geometry stay shared.
export function ancientItemPieces(kind: AncientItem) {
  return Array.from({ length: 6 }, (_, i) => instance(kind, `${kind}-piece-${i + 1}`));
}
