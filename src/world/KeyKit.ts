import { loadModel } from "./LoadModel";
import { softenCloseLight } from "./CloseLight";
import { keyBurst } from "./KeyBurst";
import { ancientPalette } from "../systems/AncientPalette";
import { lightRoomProp, type BiomeDecorMaterial } from "./BiomeDecorMaterial";
import {
  adaptKeyMaterial,
  adaptPlinthMaterial,
  keyBiomePointLightIntensity,
  keyBiomeSocketGlowOpacity,
  type KeyBiomeRoomContext,
} from "./KeyBiomeFinish";
import * as THREE from "three";

import type { KeyId } from "../ui/copy";
import type { DungeonMaterials } from "./MaterialLibrary";
import type { BiomeId } from "../systems/BiomeIdentity";

export const inlay: Record<BiomeId, number> = {
  ancient: ancientPalette.gold,
  molten: 0xff6c2d,
  frost: 0xadeaff,
  grim: 0xc9a2e4,
  verdant: 0xb3d154,
  ash: 0xff9264,
  iron: 0xfac382,
  obsidian: 0xd38fff,
  sunken: 0x72dbd1,
  fungal: 0xd0dd5c,
  inferno: 0xffab71,
  backrooms: 0xffed81,
};

// The eight meshes share one baked atlas. Only the key finish follows
// the moving light and charge. The stone stays on the room's light grid.
const { scene } = await loadModel("/assets/models/key-reliquaries.glb");

function sourceMesh(name: string): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const source = scene.getObjectByName(name);
  if (!(source instanceof THREE.Mesh) || !(source.material instanceof THREE.MeshStandardMaterial)) {
    throw new Error("Missing reliquary " + name);
  }
  return source;
}

export function lockKey(id: KeyId) {
  return sourceMesh("lock-" + id);
}

function part(name: string) {
  const source = sourceMesh(name);
  const mesh = new THREE.Mesh(source.geometry.clone(), source.material.clone());
  mesh.name = name;
  mesh.material.emissiveMap = mesh.material.map;
  return mesh;
}

// The iris is part of the sculpt. Move only the inner vertices on both
// faces, holding the eyelids and the gold rim fixed at the UV seams.
function gaze(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position");
  const iris: { i: number; x: number; weight: number }[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const r = Math.hypot((x - 0.008) / 0.087, (p.getY(i) - 0.239) / 0.066);
    if (r < 1) iris.push({ i, x, weight: 0.018 * (1 - THREE.MathUtils.smoothstep(r, 0.28, 1)) });
  }
  return (turn: number) => {
    for (const { i, x, weight } of iris) p.setX(i, x + weight * turn);
    p.needsUpdate = true;
  };
}

export function createKey(
  id: KeyId,
  _materials: DungeonMaterials,
  biome: BiomeId = "ancient",
  room?: KeyBiomeRoomContext,
) {
  const effectColor = inlay[biome],
    root = new THREE.Group(),
    keyAssembly = new THREE.Group();
  root.name = id + " key";
  const body = part("key-" + id);
  const finish = adaptKeyMaterial(body.material, id, biome, room);
  body.material = finish;
  keyAssembly.add(body);
  keyAssembly.position.y = 1.39;
  const plinth = part("plinth-" + id);
  plinth.castShadow = plinth.receiveShadow = true;
  let plinthMaterial: BiomeDecorMaterial = plinth.material;
  if (room?.lightGrid) {
    plinthMaterial = lightRoomProp(plinthMaterial, room.lightGrid, true);
    softenCloseLight(plinthMaterial);
    plinthMaterial.fog = true;
  }
  plinth.material = adaptPlinthMaterial(plinthMaterial, id, biome, room);
  const glow = socketLight(effectColor, keyBiomeSocketGlowOpacity(biome));
  const light = new THREE.PointLight(effectColor, keyBiomePointLightIntensity(biome), 4.6, 1.25);
  light.position.set(-0.24, 1.64, 0.55);
  const burst = keyBurst(biome, glow.material);
  root.add(plinth, glow, keyAssembly, light, burst.root);
  return {
    root,
    plinth,
    keyAssembly,
    restYaw: 0,
    light,
    glow,
    burst,
    finish,
    biome,
    gaze: id === "eye" ? gaze(body.geometry) : undefined,
    effectColor,
    baseLightIntensity: light.intensity,
    baseGlowOpacity: glow.material.opacity,
  };
}

function socketLight(color: number, opacity: number) {
  const vents = new THREE.LatheGeometry(
    [
      new THREE.Vector2(15, 0),
      new THREE.Vector2(6, 0.55),
      new THREE.Vector2(3.3, 1.4),
      new THREE.Vector2(1.4, 21),
    ],
    12,
  );
  const glass = vents.getAttribute("position");
  const colors = new Float32Array(glass.count * 4);
  for (let i = 0; i < glass.count; i++) {
    const energy = glass.getY(i) > 0 && glass.getY(i) < 2 ? 1.4 : 0;
    colors.set([energy, energy, energy, energy * 0.65], 4 * i);
  }
  vents.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const glow = new THREE.Mesh(
    vents,
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  glow.material.forceSinglePass = true;
  glow.position.y = 0.975;
  glow.scale.setScalar(0.01);
  return glow;
}
