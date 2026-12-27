import { ancientPlinth } from "./AncientScenery";
import { Forge, forgeMaterial, type Point } from "./KeyForge";
import { relic } from "./KeyRelics";
import { keyBurst } from "./KeyBurst";
import { ancientPalette } from "../systems/AncientPalette";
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
  backrooms: 0xffed81,
};

export function createKey(id: KeyId, _materials: DungeonMaterials, biome: BiomeId = "ancient") {
  const effectColor = inlay[biome],
    root = new THREE.Group(),
    keyAssembly = new THREE.Group();
  root.name = id + " key";

  const finish = forgeMaterial(effectColor);
  const body = relic(id, finish);
  // Keep the authored proportions and collection transform independent.
  // A ceremonial key is about 62 cm long at full extension.
  body.scale.multiplyScalar(0.51);
  keyAssembly.add(body);
  keyAssembly.position.y = 1.39;
  const plinth = ancientPlinth();
  const crown = keySeal(id, finish);
  const glow = new THREE.Mesh(
    new THREE.RingGeometry(0.435, 0.452, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: effectColor,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  glow.position.y = 0.519;
  // Narrow the stand together with its inlay, keeping the altar height.
  crown.scale.multiplyScalar(0.38);
  crown.position.y = 0.32;
  glow.scale.set(0.645, 1, 0.645);
  glow.position.y = 0.514;
  const light = new THREE.PointLight(effectColor, 1.23, 4.6, 1.25);
  light.position.set(-0.24, 1.64, 0.55);
  const burst = keyBurst(id, finish);
  root.add(plinth, crown, glow, keyAssembly, light, burst.root);
  return {
    root,
    plinth,
    keyAssembly,
    light,
    glow,
    crown,
    burst,
    finish,
    lens: body.children[0],
    effectColor,
    baseLightIntensity: light.intensity,
    baseGlowOpacity: glow.material.opacity,
  };
}

function keySeal(id: KeyId, m: THREE.MeshStandardMaterial) {
  const f = new Forge();
  const trim = id === "iron" ? "iron" : "bronze";
  for (const [r, y] of [
    [35, 6.6],
    [31, 24.7],
    [25, 26],
    [13, 26],
  ]) {
    f.add(new THREE.TorusGeometry(r, 1, 5, 8).rotateX(-Math.PI / 2).translate(0, y, 0), trim);
  }
  for (let j = 0; j < 8; j++) {
    const x = Math.sin((j * Math.PI) / 4),
      z = Math.cos((j * Math.PI) / 4);
    f.rod("black", [x * 30, 7, z * 30], [x * 28, 20, z * 28], 2.6, 1.7, 5);
    f.rod(trim, [x * 32, 7, z * 32], [x * 29, 20, z * 29], 1.03, 0.71, 5);
    f.rod("gold", [x * 28, 25, z * 28], [x * 28, 28, z * 28], 2.1, 0, 4);
    f.rod(trim, [x * 13, 26, z * 13], [x * 22, 26, z * 22], 1, 0.3, 5);
    f.rod("fire", [x * 16, 26, z * 16], [x * 19, 26, z * 19], 0.78, 0.55, 4);
  }
  const mark = {
    bone: [
      [-5, 1],
      [-7, -3],
      [-4, -7],
      [4, -7],
      [7, -3],
      [5, 1],
      [3, 2],
      [3, 6],
      [-3, 6],
      [-3, 2],
      [-5, 1],
    ],
    iron: [
      [0, -8],
      [8, 0],
      [0, 8],
      [-8, 0],
      [0, -8],
    ],
    eye: [
      [-10, 0],
      [0, -5],
      [10, 0],
      [0, 5],
      [-10, 0],
    ],
    crown: [
      [-6, 5],
      [-8, -4],
      [-3, 0],
      [0, -7],
      [3, 0],
      [8, -4],
      [6, 5],
      [-6, 5],
    ],
  }[id];
  const path: Point[] = mark.map(([x, z]) => [x, 24.45, z]);
  for (let i = 1; i < path.length; i++) {
    f.rod("black", path[i - 1], path[i], 1.52, 1.52, 6);
    const [x, , z] = path[i - 1],
      [u, , v] = path[i];
    f.rod("fire", [x, 25.64, z], [u, 25.64, v], 0.68, 0.68, 5);
  }
  if (id === "bone") for (const x of [-2.6, 2.6]) f.rod("fire", [x, 24, -2], [x, 25.55, -2], 1.4);
  if (id === "eye") f.band("fire", 24.9, 2, 2);
  const mesh = f.mesh(m);
  mesh.scale.setScalar(0.02);
  return mesh;
}
