import * as THREE from "three";
import { tintAuthoredLightVfxColor } from "./AuthoredLightVfxTint";
import { isNoiseFlameMaterial, setNoiseFlameMoodPalette } from "./ProceduralFlameVfx";
import type { DungeonMood } from "../systems/DungeonMood";
import type { StaticFireEffect } from "./StaticDungeonScene";

/** Tint all authored light emitters once at build time; this adds no frame work or lights. */
export function tintResidentLights(
  mood: DungeonMood,
  root: THREE.Object3D,
  fires: readonly StaticFireEffect[],
): void {
  const lantern = new THREE.Color(mood.lanternColor);
  const core = lantern.clone().lerp(new THREE.Color(mood.keyColor), 0.42);
  const signalName = /(flame|glow|halo|beam|portal|crystal|light pool)/i;
  const tintMaterial = (material: THREE.Material, color: THREE.Color, strength: number): void => {
    if (material instanceof THREE.ShaderMaterial) {
      tintAuthoredLightVfxColor(material, color, strength);
      return;
    }
    if (
      material instanceof THREE.MeshBasicMaterial ||
      material instanceof THREE.MeshLambertMaterial ||
      material instanceof THREE.MeshPhongMaterial ||
      material instanceof THREE.MeshStandardMaterial
    ) {
      material.color.lerp(color, strength);
      if ("emissive" in material && material.emissive instanceof THREE.Color) {
        material.emissive.lerp(color, strength * 0.75);
      }
    }
  };

  root.traverse((object) => {
    if (object instanceof THREE.PointLight) {
      object.color.setHex(biomeTintedLightColor(object.color.getHex(), mood));
    }
    if (!(object instanceof THREE.Mesh) || !signalName.test(object.name)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) tintMaterial(material, lantern, 0.48);
  });
  for (const effect of fires) {
    effect.light?.color.copy(lantern);
    const tintedFlameMaterials = new Set<THREE.Material>();
    const flameObjects: THREE.Object3D[] = [effect.flame, ...effect.flameDetails];
    for (const object of flameObjects) {
      if (!(object instanceof THREE.Mesh)) continue;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (tintedFlameMaterials.has(material)) continue;
        tintedFlameMaterials.add(material);
        if (isNoiseFlameMaterial(material)) {
          setNoiseFlameMoodPalette(material, lantern, core);
          continue;
        }
        const tintStrength =
          object === effect.flame ? 1 : object.userData.preserveWarmCore ? 0.12 : 0.86;
        tintMaterial(material, object === effect.flame ? lantern : core, tintStrength);
      }
    }
    for (const halo of effect.halos) {
      if (!(halo instanceof THREE.Mesh)) continue;
      const materials = Array.isArray(halo.material) ? halo.material : [halo.material];
      for (const material of materials) tintMaterial(material, lantern, 0.74);
    }
  }
}
/** Per-world radial pool texture for fake light pooling under wall fires. */
export function createTorchFloorPoolTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) {
    return new THREE.Texture();
  }
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 63);
  gradient.addColorStop(0, "rgba(255, 196, 128, 0.5)");
  gradient.addColorStop(0.42, "rgba(214, 148, 84, 0.22)");
  gradient.addColorStop(1, "rgba(120, 70, 34, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStaticContactShadowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) {
    return new THREE.Texture();
  }
  const gradient = context.createRadialGradient(48, 48, 4, 48, 48, 47);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.62)");
  gradient.addColorStop(0.54, "rgba(0, 0, 0, 0.28)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Cheap warm pool where torchlight lands on the floor — sells range without a real shadow pass. */
export function createTorchFloorPool(
  position: THREE.Vector3,
  facing: THREE.Vector3,
  texture: THREE.Texture,
): THREE.Mesh {
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 20),
    new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xd89a58,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  pool.name = "Torch floor light pool";
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(position.x + facing.x * 0.5, 0.028, position.z + facing.z * 0.5);
  pool.renderOrder = 2;
  pool.userData.baseOpacity = 0.45;
  return pool;
}
/** Blend an authored practical light into the active biome without flattening its source identity. */
export function biomeTintedLightColor(base: number, mood: DungeonMood, strength = 0.62): number {
  return new THREE.Color(base)
    .lerp(new THREE.Color(mood.lanternColor), THREE.MathUtils.clamp(strength, 0, 1))
    .getHex();
}
