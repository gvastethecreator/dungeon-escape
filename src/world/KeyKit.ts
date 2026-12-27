import { ancientPlinth } from "./AncientScenery";
import { Forge, forgeMaterial, type Point } from "./KeyForge";
import { relic } from "./KeyRelics";
import { keyBurst } from "./KeyBurst";
import { ancientPalette } from "../systems/AncientPalette";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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

export function createKey(id: KeyId, materials: DungeonMaterials, biome: BiomeId = "ancient") {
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
  const plinth = biome === "ancient" ? ancientPlinth() : traditionalPlinth(materials);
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
  if (biome === "ancient") {
    crown.scale.multiplyScalar(0.38);
    crown.position.y = 0.32;
    glow.scale.set(0.645, 1, 0.645);
    glow.position.y = 0.514;
  } else
    for (const part of [plinth, crown, glow]) {
      part.scale.x *= 0.82;
      part.scale.z *= 0.82;
    }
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

function traditionalPlinth(materials: DungeonMaterials) {
  const stone = materials.darkStone.clone();
  stone.userData.sharedDungeonMaterial = false;
  stone.vertexColors = true;
  // One uninterrupted UV strip around the octagon. Darken the undercuts,
  // pick out the worn arrises and leave dust on the upward ledges.
  const profile = [
    [0.76, 0, 0.19],
    [0.76, 0.08, 0.24],
    [0.74, 0.11, 0.52],
    [0.66, 0.12, 0.38],
    [0.62, 0.15, 0.15],
    [0.57, 0.18, 0.12],
    [0.55, 0.21, 0.31],
    [0.55, 0.35, 0.24],
    [0.56, 0.365, 0.14],
    [0.6, 0.38, 0.12],
    [0.65, 0.42, 0.28],
    [0.67, 0.46, 0.53],
    [0.67, 0.49, 0.31],
    [0.64, 0.51, 0.55],
    [0.26, 0.515, 0.36],
    [0.232, 0.486, 0.1],
    [0, 0.487, 0.32],
  ];
  const tiers = profile.slice(1).map(([r, y, light], i) => {
    const [start, bottom, dark] = profile[i];
    const g = new THREE.CylinderGeometry(r, start, Math.abs(y - bottom), 8, 1, true);

    if (y < bottom) {
      g.scale(1, -1, 1);
      const normal = g.attributes.normal;
      for (let j = 0; j < normal.count; j++)
        normal.setXYZ(j, -normal.getX(j), -normal.getY(j), -normal.getZ(j));
    }
    g.translate(0, (y + bottom) / 2, 0);
    const color = [],
      uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      const top = uv.getY(j) > 0;
      const value = (top ? light : dark) * 1.7;
      color.push(value, value * 0.9, value * 0.8);
      uv.setXY(j, uv.getX(j) * 2, (top ? y : bottom) + 0.64 - (top ? r : start));
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
    return g;
  });
  const plinth = new THREE.Mesh(mergeGeometries(tiers), stone);
  for (const g of tiers) g.dispose();
  return plinth;
}
