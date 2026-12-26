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
  const parts: THREE.BufferGeometry[] = [];
  function block(x: number, y: number, w: number, h: number, angle = 0) {
    parts.push(new THREE.BoxGeometry(w, h, 0.115).rotateZ(angle).translate(x, 1.38 + y, 0));
  }
  block(0, -0.28, 0.102, 0.73);
  block(0.09, -0.61, 0.27, 0.096);
  block(0.09, -0.44, 0.21, 0.082);
  if (id === "bone") {
    block(0, 0.19, 0.62, 0.12);
    for (const x of [-0.29, 0.29])
      for (const y of [0.12, 0.26])
        parts.push(new THREE.SphereGeometry(0.126, 8, 5).translate(x, 1.38 + y, 0));
  } else if (id === "crown") {
    block(0, 0.11, 0.58, 0.16);
    for (const x of [-0.26, 0, 0.26]) block(x, 0.28, 0.122, x === 0 ? 0.52 : 0.36, -x);
  } else {
    parts.push(
      new THREE.TorusGeometry(0.27, 0.07, 6, id === "iron" ? 4 : 16)
        .scale(id === "eye" ? 1.42 : 1, id === "eye" ? 0.68 : 1, 1)
        .translate(0, 1.63, 0),
    );
    if (id === "eye") parts.push(new THREE.SphereGeometry(0.127, 10, 7).translate(0, 1.63, 0));
  }
  const geometry = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  const metal = pickupFinish(
    id === "bone" ? materials.bone : id === "iron" ? materials.iron : materials.brass,
  );
  metal.color.setHex(id === "bone" ? 0xead4ab : id === "iron" ? 0xd1c3ae : 0xd39e62);
  metal.metalness = 0.36;
  metal.roughness = 0.51;
  metal.emissive.copy(metal.color);
  metal.emissiveMap = metal.map;
  metal.emissiveIntensity = id === "iron" ? 0.61 : 0.13;
  if (biome === "ancient") {
    // The warm inlay remains legible in shadow. Dull the broad faces where
    // the handheld point light grazes the key on approach.
    metal.color.multiplyScalar(0.39);
    metal.roughness = 0.78;
  }
  keyAssembly.add(new THREE.Mesh(geometry, metal));
  const collar = pickupFinish(materials.brass);
  for (const y of [1.29, 1.03]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.057, 8), collar);
    band.position.y = y;
    keyAssembly.add(band);
  }
  const enamel = pickupFinish(materials.ceramic);
  enamel.color.setHex(effectColor);
  enamel.emissive.copy(enamel.color);
  enamel.emissiveIntensity = 0.65;
  const gem = new THREE.Mesh(new THREE.SphereGeometry(id === "eye" ? 0.105 : 0.076, 10, 6), enamel);
  gem.position.set(
    0,
    id === "iron" ? 1.36 : id === "eye" ? 1.63 : 1.55,
    id === "eye" ? 0.084 : 0.062,
  );
  keyAssembly.add(gem);
  const plinth = new THREE.Group();
  const stone = pickupFinish(materials.darkStone);
  for (const [radius, y, h] of [
    [0.75, 0.07, 0.14],
    [0.56, 0.26, 0.24],
    [0.65, 0.42, 0.11],
  ] as const) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.04, radius, h, 8), stone);
    tier.position.y = y;
    plinth.add(tier);
  }
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.79, 0.047, 6, 8).rotateX(-Math.PI / 2),
    collar,
  );
  crown.position.y = 0.47;
  crown.scale.setScalar(0.694);
  const glow = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.745, 8).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: effectColor,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  glow.position.y = 0.024;
  const light = new THREE.PointLight(effectColor, 2.1, 4.6, 1.25);
  light.position.set(0, 1.9, 0.55);
  plinth.add(crown, glow);
  root.add(plinth, keyAssembly, light);
  return {
    root,
    keyAssembly,
    glow,
    crown,
    light,
    effectColor,
    baseLightIntensity: light.intensity,
    baseGlowOpacity: glow.material.opacity,
  };
}

// Collection fades must never change the opacity of the dungeon's shared masonry.
function pickupFinish(source: THREE.MeshStandardMaterial) {
  const material = source.clone();
  material.userData.sharedDungeonMaterial = false;
  return material;
}
