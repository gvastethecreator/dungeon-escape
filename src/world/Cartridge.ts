import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { softenCloseLight } from "./CloseLight";
import { preserveItemExposure } from "./PickupMaterial";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";

export function cartridge(spent: boolean) {
  const random = createSeededRandom("spent-shell");
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let x = 0; x < 64; x++) {
    const fibre = random.next() * 0.24;
    for (let y = 0; y < 64; y++) {
      const wear = random.next();
      const rubbed = wear > 0.95 || x === 0;
      // The open end is blackened by the discharge.
      const shade =
        (0.68 + fibre + wear * 0.25) *
        (spent ? 1 - 0.78 * THREE.MathUtils.smoothstep(y, 52, 63) : 1.16);
      const i = (y * 64 + x) * 4;
      pixels[i] = (rubbed ? 186 : 143) * shade;
      pixels[i + 1] = (rubbed ? 91 : 39) * shade;
      pixels[i + 2] = (rubbed ? 53 : 27) * shade;
      pixels[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const hull = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.067, 10, 1, spent),
    new THREE.MeshStandardMaterial({ map, roughness: 0.91, side: THREE.DoubleSide }),
  );
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.018, 10),
    new THREE.MeshStandardMaterial({ color: 0xc18d45, metalness: 0.55, roughness: 0.61 }),
  );
  cap.position.y = -0.034;
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 10), cap.material);
  lip.position.y = -0.043;
  const primer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.003, 8),
    new THREE.MeshStandardMaterial({ color: 0x534535, metalness: 0.55, roughness: 0.63 }),
  );
  primer.position.y = -0.045;
  hull.scale.setScalar(0.78);
  hull.add(body, cap, lip, primer);
  hull.visible = false;
  hull.name = spent ? "Spent shell" : "Loading shell";
  tagOwnedMaterialTextures(body.material, [map]);
  // The ejection arc passes right through the lantern. Keep the paper
  // and brass below clipping even at the closest part of that arc.
  const softness = new THREE.Uniform(1 / 3);
  for (const material of [body.material, cap.material, primer.material]) {
    softenCloseLight(material, softness);
    preserveItemExposure(material);
  }
  for (const mesh of [body, cap, lip, primer]) mesh.receiveShadow = true;
  return hull;
}
