import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { softenCloseLight } from "./CloseLight";
import { preserveItemExposure } from "./PickupMaterial";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";

export type ShellKind = "standard" | "fire";

export const FIRE_SHELL_PICKUP_LIGHT_INTENSITY = 0.96;
export const FIRE_SHELL_PICKUP_GLOW_OPACITY = 0.22;

function createFireShellTextures(spent: boolean) {
  const random = createSeededRandom(spent ? "spent-fire-shell" : "live-fire-shell");
  const albedo = new Uint8Array(64 * 64 * 4);
  const emissive = new Uint8Array(64 * 64 * 4);
  for (let x = 0; x < 64; x++) {
    const slotPhase = (x % 16) / 16;
    const inSlot = slotPhase >= 0.32 && slotPhase <= 0.68;
    const slotCenter = 1 - Math.abs(slotPhase - 0.5) / 0.18;
    const grain = random.next() * 0.18;
    for (let y = 0; y < 64; y++) {
      const wear = random.next();
      const v = y / 63;
      const inWindow = inSlot && v >= 0.16 && v <= 0.84;
      const scorched = spent ? 1 - 0.82 * THREE.MathUtils.smoothstep(y, 46, 63) : 1;
      const chevron = v >= 0.72 && v <= 0.82;
      const i = (y * 64 + x) * 4;
      if (inWindow) {
        const heat = THREE.MathUtils.clamp(slotCenter * (0.65 + 0.35 * v), 0, 1);
        const emberScale = spent ? 0.32 * scorched : 0.85 + 0.35 * heat;
        albedo[i] = Math.min(255, Math.round((235 + 20 * heat) * emberScale));
        albedo[i + 1] = Math.min(255, Math.round((95 + 115 * heat) * emberScale));
        albedo[i + 2] = Math.min(255, Math.round((16 + 44 * heat) * emberScale));
        albedo[i + 3] = 255;

        const glow = (spent ? 0.24 * scorched : 0.78 + 0.22 * heat) * (0.85 + 0.15 * wear);
        emissive[i] = Math.min(255, Math.round(255 * glow));
        emissive[i + 1] = Math.min(255, Math.round((112 + 102 * heat) * glow));
        emissive[i + 2] = Math.min(255, Math.round((18 + 38 * heat) * glow));
        emissive[i + 3] = 255;
      } else {
        const shade = (0.74 + grain + wear * 0.2) * (spent ? 0.55 + 0.45 * scorched : 1.05);
        const rimHighlight = chevron && !spent;
        albedo[i] = Math.min(255, Math.round((rimHighlight ? 176 : 62) * shade));
        albedo[i + 1] = Math.min(255, Math.round((rimHighlight ? 84 : 26) * shade));
        albedo[i + 2] = Math.min(255, Math.round((rimHighlight ? 28 : 22) * shade));
        albedo[i + 3] = 255;

        const bandGlow = rimHighlight ? 0.38 : 0.04;
        emissive[i] = Math.round(210 * bandGlow);
        emissive[i + 1] = Math.round(68 * bandGlow);
        emissive[i + 2] = Math.round(12 * bandGlow);
        emissive[i + 3] = 255;
      }
    }
  }
  const map = new THREE.DataTexture(albedo, 64, 64);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const glowMap = new THREE.DataTexture(emissive, 64, 64);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  glowMap.magFilter = THREE.LinearFilter;
  glowMap.minFilter = THREE.LinearMipmapLinearFilter;
  glowMap.generateMipmaps = true;
  glowMap.needsUpdate = true;
  return { map, glowMap };
}

function buildFireShellAssembly(spent: boolean, closeLight: boolean): THREE.Group {
  const { map, glowMap } = createFireShellTextures(spent);
  const hull = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    map,
    emissive: spent ? 0x9c3208 : 0xff6e18,
    emissiveMap: glowMap,
    emissiveIntensity: spent ? 0.65 : 1.38,
    metalness: 0.42,
    roughness: 0.64,
    side: THREE.DoubleSide,
  });
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.017, 0.068, 12, 1, spent),
    bodyMaterial,
  );
  body.name = "Fire shell casing";

  const brassMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8933c,
    emissive: 0x3a1404,
    emissiveIntensity: 0.25,
    metalness: 0.72,
    roughness: 0.42,
  });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0195, 0.02, 12), brassMaterial);
  cap.position.y = -0.034;
  cap.name = "Fire shell brass head";
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.005, 12), brassMaterial);
  lip.position.y = -0.045;
  lip.name = "Fire shell rim";

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0026, 6, 14), brassMaterial);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.024;
  collar.name = "Fire shell crown band";

  const primerMaterial = new THREE.MeshStandardMaterial({
    color: spent ? 0x3b2820 : 0xff9d38,
    emissive: spent ? 0x1a0803 : 0xff5a0d,
    emissiveIntensity: spent ? 0.2 : 0.9,
    metalness: 0.45,
    roughness: 0.48,
  });
  const primer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.007, 0.0035, 8),
    primerMaterial,
  );
  primer.position.y = -0.0475;
  primer.name = "Fire shell primer";

  const materialsToTrack: THREE.MeshStandardMaterial[] = [
    bodyMaterial,
    brassMaterial,
    primerMaterial,
  ];
  const meshes: THREE.Mesh[] = [body, cap, lip, collar, primer];

  // Four raised iron-brass ribs give the incendiary shell an unmistakable silhouette.
  for (let idx = 0; idx < 4; idx += 1) {
    const angle = (idx * Math.PI) / 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.056, 0.0042), brassMaterial);
    rib.position.set(Math.sin(angle) * 0.0175, 0.002, Math.cos(angle) * 0.0175);
    rib.rotation.y = angle;
    rib.name = `Fire shell rib ${idx + 1}`;
    meshes.push(rib);
    hull.add(rib);
  }

  if (!spent) {
    const tipMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd066,
      emissive: 0xff6b14,
      emissiveIntensity: 1.55,
      metalness: 0.18,
      roughness: 0.34,
    });
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0165, 0.014, 10), tipMaterial);
    nose.position.y = 0.041;
    nose.name = "Fire shell incendiary tip";
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0145, 0.018, 0.007, 8, 1, true),
      brassMaterial,
    );
    crown.position.y = 0.036;
    crown.name = "Fire shell notched crown";
    materialsToTrack.push(tipMaterial);
    meshes.push(nose, crown);
    hull.add(nose, crown);
  }

  hull.add(body, cap, lip, collar, primer);
  tagOwnedMaterialTextures(bodyMaterial, [map, glowMap]);
  const softness = closeLight ? new THREE.Uniform(1 / 3) : null;
  for (const material of materialsToTrack) {
    if (softness) softenCloseLight(material, softness);
    preserveItemExposure(material);
  }
  for (const mesh of meshes) {
    mesh.receiveShadow = true;
    mesh.castShadow = !closeLight;
  }
  return hull;
}

export function cartridge(spent: boolean, kind: ShellKind = "standard") {
  if (kind === "fire") {
    const hull = buildFireShellAssembly(spent, true);
    hull.scale.setScalar(0.78);
    hull.visible = false;
    hull.name = spent ? "Spent fire shell" : "Loading fire shell";
    return hull;
  }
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

/**
 * Pure 3D Fire Shell model for world pickups and HUD 3D slots.
 * Centered, Y-up, longest dimension 0.32 m at unit scale (matches ancientItemModel).
 */
export function createFireShellModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = "Fire shell";
  root.userData.pickupKind = "fire-shell";
  root.userData.flatPickup = false;
  const shell = buildFireShellAssembly(false, false);
  shell.name = "Fire shell body";
  // Raw height spans y = -0.04925 to +0.048 (~0.09725 m); scale to 0.32 m centered.
  const scale = 0.32 / 0.09725;
  shell.scale.setScalar(scale);
  shell.position.y = 0.0006 * scale;
  root.add(shell);
  return root;
}

/** World-pickup point light and ground ember ring, kept separate from pure HUD mesh. */
export function addFireShellSignal(root: THREE.Object3D): void {
  const light = new THREE.PointLight(0xff6a1a, FIRE_SHELL_PICKUP_LIGHT_INTENSITY, 5.2, 2);
  light.name = "Fire shell pickup light";
  light.position.y = 0.14;
  light.userData.vfxOnly = true;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.0045, 5, 24),
    new THREE.MeshBasicMaterial({
      color: 0xff7b22,
      transparent: true,
      opacity: FIRE_SHELL_PICKUP_GLOW_OPACITY,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.152;
  halo.name = "Fire shell halo";
  halo.userData.vfxOnly = true;
  root.add(light, halo);
}
