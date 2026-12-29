import { PickupMaterial, preserveItemExposure } from "./PickupMaterial";
import { lightForPickup } from "./PickupLight";
import { createFireShellModel } from "./Cartridge";
import * as THREE from "three";
import { RELICS, type Relic, type Supply } from "../game/ItemRules";
import { loadModel } from "./LoadModel";

export type AncientItem =
  | Exclude<Relic, "shotgun" | "luminous-ward">
  | Exclude<Supply, "fire-shell">;

export function isAncientItem(kind: string): kind is AncientItem {
  return (
    (kind !== "shotgun" && kind !== "luminous-ward" && Object.hasOwn(RELICS, kind)) ||
    kind === "shell" ||
    kind === "shell-box"
  );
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
  if (name === kind) {
    mesh.material = new PickupMaterial().copy(source.material);
    mesh.material.normalScale.multiplyScalar(1.35);
    preserveItemExposure(mesh.material);
    mesh.material.emissive.setHex(lightForPickup(kind)[0]).multiplyScalar(0.17);
  } else {
    mesh.material = source.material.clone();
    mesh.material.emissiveMap = mesh.material.map;
    mesh.material.emissive.setScalar(kind === "shell-box" ? 4.2 : 0.95);
  }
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

// Shared supply entry point for world pickups and HUD 3D rendering.
export function supplyModel(kind: Supply): THREE.Group {
  return kind === "fire-shell" ? createFireShellModel() : ancientItemModel(kind);
}

// One living heart per map. Reuse the prepared anatomy and its atlas.
export function abandonedHeartModel() {
  const root = ancientItemModel("resolve");
  const heart = root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  heart.material.color.setHex(0xff6456);
  heart.material.emissive.setHex(0xa91418);
  return root;
}

// Keep one real shard resident so WebGPU retains the pipeline between breaks.
export function ancientBreakSample() {
  const shard = instance("resolve", "resolve-piece-1");
  shard.castShadow = shard.visible = shard.frustumCulled = false;
  return shard;
}

// Local positions reassemble the intact mesh. Each origin is the center
// of its fragment. The atlas and fragment geometry stay shared.
export function ancientItemPieces(kind: AncientItem, material: THREE.MeshStandardMaterial) {
  return Array.from({ length: 6 }, (_, i) => {
    const piece = part(kind + "-piece-" + (i + 1)).clone();
    piece.material = material;
    return piece;
  });
}

// Non-Ancient powers keep their pulsing spill and reveal cues. These meshes
// are centred in metres, so their lights need no model-space scaling.
export function addRelicSignal(root: THREE.Group, kind: AncientItem) {
  const signal = {
    "time-freeze": ["Time freeze", 0x72e7ef, 4.4],
    "annihilation-pulse": ["Annihilation pulse", 0xff5d86, 7.2],
    "cull-brand": ["Cull brand", 0xff7a3a, 6.4],
    "phoenix-egg": ["Phoenix egg", 0xff9a3a, 6.8],
  } as const;
  if (
    kind !== "time-freeze" &&
    kind !== "annihilation-pulse" &&
    kind !== "cull-brand" &&
    kind !== "phoenix-egg"
  )
    return;
  const [label, color, range] = signal[kind];
  const light = new THREE.PointLight(color, 0, range, kind === "time-freeze" ? 2.1 : 2);
  light.name = label + " pickup light";
  light.position.y = 0.18;
  root.add(light);
  if (kind === "time-freeze") return;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.003, 5, 24),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.152;
  halo.name = label + (kind === "annihilation-pulse" ? " pickup halo" : " halo");
  halo.userData.vfxOnly = true;
  root.add(halo);
}
