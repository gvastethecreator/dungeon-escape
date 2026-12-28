import { ancientPlinth } from "./AncientScenery";
import { Forge, forgeMaterial } from "./KeyForge";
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
  const body = relic(id, finish, biome);
  keyAssembly.add(body);
  keyAssembly.position.y = 1.39;
  const plinth = ancientPlinth();
  const { crown, glow } = socket(finish, effectColor);
  const light = new THREE.PointLight(effectColor, 0.91, 4.6, 1.25);
  light.position.set(-0.24, 1.64, 0.55);
  const burst = keyBurst(biome, glow.material);
  root.add(plinth, crown, glow, keyAssembly, light, burst.root);
  return {
    root,
    plinth,
    keyAssembly,
    restYaw: 0,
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

// A cage of fluted bronze around a light well. The teeth sit between the
// raised talons, with the shaft resting in a split collar at the mouth.
function socket(m: THREE.MeshStandardMaterial, color: number) {
  const f = new Forge();
  f.band("black", -23, 29, 5, 30, 8);
  f.band("gold", -20, 30, 2, 29, 8);
  f.band("bronze", -16, 28, 6, 18, 8);
  f.band("leaf", -12, 19, 3, 16, 8);
  f.band("gold", -10, 17, 1.4, 16, 8);
  f.band("black", 6, 9, 31, 10, 8);
  f.band("bronze", 16, 13, 6, 19, 8);
  f.band("gold", 19, 20, 1.6, 20, 8);
  f.band("leaf", 22, 20, 4, 15, 8);
  f.band("bronze", 24, 15, 2, 12, 8);
  f.band("leaf", 25.5, 12, 1.5, 9, 12);
  f.band("black", 26, 8, 1, 7, 12);
  const vents = new THREE.LatheGeometry(
    [
      new THREE.Vector2(9, -12),
      new THREE.Vector2(14, 0),
      new THREE.Vector2(10, 14),
      new THREE.Vector2(0, 14),
    ],
    8,
  );
  const glass = vents.getAttribute("position");
  const colors = new Float32Array(glass.count * 4);
  for (let i = 0; i < glass.count; i++) {
    const energy = glass.getY(i) === 0 ? 1.55 : 0.12;
    colors.set([energy, energy, energy, 0.9], 4 * i);
  }
  vents.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const glow = new THREE.Mesh(
    vents,
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  glow.material.forceSinglePass = true;
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4,
      x = Math.sin(a),
      z = Math.cos(a);
    const nx = Math.sin(a + Math.PI / 4),
      nz = Math.cos(a + Math.PI / 4);
    // Pierced lancets, with a riveted strap over the foot of each rib.
    f.rod("gold", [x * 27, -19, z * 27], [x * 17, -11, z * 17], 1.25, 1, 5);
    f.rod("wire", [x * 22, -17, z * 22], [x * 26, -14, z * 26], 2.4, 1.55, 5);
    f.rod("leaf", [x * 18, 4, z * 18], [(x + nx) * 8.7, 13, (z + nz) * 8.7], 1.4, 1, 5);
    f.rod("leaf", [nx * 18, 4, nz * 18], [(x + nx) * 8.7, 13, (z + nz) * 8.7], 1.4, 1, 5);
    f.rod("gold", [x * 15, 19, z * 15], [x * 21, 19, z * 21], 2.1, 1.25, 5);
    f.rod("bronze", [x * 17, -12, z * 17], [x * 19, 1, z * 19], 3.4, 2.3, 5);
    f.rod("bronze", [x * 19, 1, z * 19], [x * 15, 18, z * 15], 2.3, 3, 5);
    f.rod("gold", [x * 19, -11, z * 19], [x * 21, 0, z * 21], 1.1, 0.6, 4);
    f.add(new THREE.OctahedronGeometry(1).scale(3.6, 6, 3.6).translate(x * 19, 1, z * 19), "gold");
    if (i % 2) {
      f.rod("bronze", [x * 16, 21, z * 16], [x * 23, 29, z * 23], 4, 2.6, 5);
      f.rod("gold", [x * 23, 29, z * 23], [x * 20, 37, z * 20], 2.8, 0, 5);
    }
  }
  const crown = f.mesh(m);
  for (const mesh of [crown, glow]) {
    mesh.position.y = 0.76;
    mesh.scale.setScalar(0.01);
  }
  return { crown, glow };
}
