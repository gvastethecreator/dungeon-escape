import { oakGrain } from "./OakFurniture";
import { forgedPlate } from "./LivingEye";
import { carvedOak } from "./AncientScenery";
import * as THREE from "three";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import type { DungeonMood } from "../systems/DungeonMood";
import type { DungeonMaterials } from "./MaterialLibrary";
import type { ChestKit } from "./RoomPropFactory";
import {
  bevelBoxGeometry,
  mergePlaced,
  objectMaterialVariant,
  studGeometry,
  type PlacedGeometry,
} from "./ObjectGeometryKit";

/** Preserve the grime in the grain under a bright torch. Dust collects in the pitted metal. */
export function weatherChest(
  finish: BiomeDecorMaterial,
  source: THREE.MeshStandardMaterial,
  materials: DungeonMaterials,
  mood: DungeonMood,
) {
  if (source === materials.wood || (mood.id === "ancient" && source === materials.iron)) {
    finish.map = finish.emissiveMap = carvedOak.map;
    finish.normalMap = carvedOak.normalMap;
    finish.metalnessMap = carvedOak.metalnessMap;
    finish.roughnessMap = carvedOak.roughnessMap;
    finish.color.setRGB(0.39, 0.51, 0.65);
    finish.normalScale.setScalar(0.83);
  }
  if (source === materials.iron) {
    if (mood.id !== "ancient") {
      finish.map = finish.emissiveMap = forgedPlate.map;
      finish.normalMap = forgedPlate.normalMap;
      finish.metalnessMap = forgedPlate.metalnessMap;
      finish.roughnessMap = forgedPlate.roughnessMap;
      finish.bumpMap = null;
    }
    const dust = new THREE.Color(mood.dustColor);
    finish.color.setRGB(0.58, 0.63, 0.74).lerp(dust, 0.16);
    finish.normalScale.setScalar(0.71);
    finish.emissive.copy(dust).multiplyScalar(0.11);
    finish.roughness = mood.id === "sunken" || mood.id === "fungal" ? 0.54 : 0.86;
  }
}

// The Ancient lid is timber all the way to the lock. The forged one has a projecting collar.
function pinZ(kit: ChestKit) {
  return kit.root.userData.ancientChest ? 0.86 : 0.91;
}

const pinY = 0.087;

export function addChestHardware(kit: ChestKit, materials: DungeonMaterials) {
  const oak = kit.root.userData.ancientChest;
  if (oak) {
    // The original imported lid has a single dark return face. Seat
    // inset panels just below it, in the existing oak batch.
    for (const [parent, y, center] of [
      [kit.lid, -0.009, 0.408],
      [kit.root, 0.278, 0],
    ] as const) {
      const lining: PlacedGeometry[] = [];
      for (let j = 0; j < 5; j++)
        lining.push({
          geometry: oakGrain(bevelBoxGeometry([0.94, 0.032, 0.119], 0.006), false, j),
          position: [0, y, center + (j - 2) * 0.12],
        });
      for (const side of [-1, 1])
        lining.push({
          geometry: oakGrain(bevelBoxGeometry([0.052, 0.021, 0.62], 0.004), true),
          position: [side * 0.399, y + (parent === kit.lid ? -0.021 : 0.021), center],
        });
      const panel = new THREE.Mesh(mergePlaced(lining), carvedOak);
      panel.receiveShadow = panel.castShadow = true;
      parent.add(panel);
    }
  }
  const z = pinZ(kit);
  const straps: PlacedGeometry[] = [];
  const hinge: PlacedGeometry[] = [];
  const clasp: PlacedGeometry[] = [
    {
      geometry: new THREE.CylinderGeometry(0.034, 0.034, 0.19, 8),
      position: [0, pinY, z],
      rotation: [0, 0, Math.PI / 2],
    },
    { geometry: new THREE.TorusGeometry(0.103, 0.024, 5, 8), position: [0, -0.044, z + 0.007] },
    { geometry: bevelBoxGeometry([0.076, 0.098, 0.034], 0.012), position: [0, -0.175, z] },
    { geometry: studGeometry(0.04), position: [0, -0.186, z + 0.022] },
  ];
  for (const sign of [-1, 1]) {
    const x = sign * (oak ? 0.34 : 0.3);
    // Anchor each rear hinge with a long strap and two visible peened heads.
    straps.push({
      geometry: bevelBoxGeometry([0.106, 0.36, 0.074], 0.014),
      position: [x, 0.407, kit.lid.position.z + 0.019],
    });
    for (const y of [0.291, 0.49])
      straps.push({ geometry: studGeometry(0.029), position: [x, y, kit.lid.position.z - 0.021] });
    hinge.push(
      {
        geometry: new THREE.CylinderGeometry(0.051, 0.051, 0.19, 8),
        position: [x, 0, -0.027],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: bevelBoxGeometry([0.061, 0.071, 0.143], 0.012),
        position: [0.112 * sign, pinY, z - 0.048],
      },
    );
    // Drop rings at both carrying ends and a raised, riveted escutcheon.
    for (const y of [0.22, 0.495]) {
      const front = oak ? 0.412 : 0.331 + (y - 0.22) * 0.11;
      straps.push(
        {
          geometry: bevelBoxGeometry([0.14, 0.14, 0.048], 0.018),
          position: [sign * 0.475, y, front],
          rotation: [0, 0, Math.PI / 4],
        },
        { geometry: studGeometry(0.032), position: [sign * 0.475, y, front + 0.024] },
      );
    }
    if (!oak) {
      // Steel ribs under the arch bind the lining. The ends land on
      // ledges inside the rim, leaving the hoard and hinge clear.
      straps.push({
        geometry: bevelBoxGeometry([0.039, 0.032, 0.565], 0.006),
        position: [sign * 0.515, 0.443, 0],
      });
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * (i + 0.5)) / 6;
        hinge.push({
          geometry: bevelBoxGeometry([0.057, 0.023, 0.172], 0.005),
          position: [sign * 0.397, 0.01 + 0.312 * Math.sin(a), 0.37 - 0.312 * Math.cos(a)],
          rotation: [a - Math.PI / 2, 0, 0],
        });
      }
    }
    if (oak) {
      straps.push(
        {
          geometry: new THREE.TorusGeometry(0.102, 0.019, 5, 10),
          position: [sign * 0.591, 0.314, 0],
          rotation: [0, Math.PI / 2, 0],
        },
        {
          geometry: bevelBoxGeometry([0.084, 0.118, 0.13], 0.018),
          position: [sign * 0.575, 0.433, 0],
        },
      );
    } else {
      straps.push(
        {
          geometry: new THREE.TorusGeometry(0.109, 0.018, 6, 14),
          position: [sign * 0.604, 0.318, 0],
          rotation: [0, Math.PI / 2, 0],
        },
        {
          geometry: bevelBoxGeometry([0.097, 0.093, 0.152], 0.017),
          position: [sign * 0.582, 0.429, 0],
        },
      );
      straps.push({
        geometry: bevelBoxGeometry([0.084, 0.393, 0.047], 0.012),
        position: [x, 0.34, 0.338],
        rotation: [0.093, 0, 0],
      });
      for (const y of [0.21, 0.343, 0.47])
        straps.push({ geometry: studGeometry(0.026), position: [x, y, 0.364 + (y - 0.34) * 0.09] });
    }
    clasp.push({ geometry: studGeometry(0.025), position: [0.1 * sign, -0.044, z + 0.028] });
  }
  const brass = objectMaterialVariant(materials.brass, "chest-hasp", (m) => {
    m.name = "Worn chest hasp";
    m.userData.chestHasp = true;
    m.emissive.setHex(0xe5ac63);
    m.emissiveMap = m.map;
    m.emissiveIntensity = 0.32;
  });
  for (const [parent, parts, material] of [
    [kit.root, straps, materials.iron],
    [kit.lid, hinge, materials.iron],
    [kit.lid, clasp, brass],
  ] as const) {
    if (material === materials.iron)
      for (const part of parts) oakGrain(part.geometry, oak ? true : "band");
    const mesh = new THREE.Mesh(mergePlaced(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

// The hasp is baked in lid space. Pivot it around its own pin before applying the lid matrix.
export function swingHasp(target: THREE.Matrix4, kit: ChestKit, release: number) {
  const z = pinZ(kit);
  const angle = -1.24 * release;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return target.makeRotationX(angle).setPosition(0, pinY * (1 - c) + s * z, z * (1 - c) - s * pinY);
}
