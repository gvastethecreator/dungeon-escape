import * as THREE from "three";
import { tintAuthoredLightVfxColor } from "./AuthoredLightVfxTint";
import {
  isNoiseFlameMaterial,
  preserveFlameCoverage,
  setNoiseFlameMoodPalette,
} from "./ProceduralFlameVfx";
import { createTorchMaterial, shadeTorch } from "./TorchModel";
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
  const signalName = /(flame|glow|halo|beam|gate|crystal|light pool)/i;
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
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh && object.material.userData?.detachableTorch) {
      // One atlas and one shaded template per floor, shared by all the mounts.
      shadeTorch(object.geometry, lantern);
      object.material = createTorchMaterial();
      return;
    }
    if (!signalName.test(object.name)) return;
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
          // Either flame can be hidden at spawn. WebGPU needs both world
          // shaders even though they share embers. The hand skips depth testing.
          object.userData.warmupVariant = object.userData.torch
            ? "wall-torch-flame"
            : "world-flame";
          preserveFlameCoverage(material);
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
export function createStaticContactShadowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  // weatherContact paints thousands of single pixels once. Keep this tiny
  // mask in system memory until Three uploads the finished texture.
  const context = canvas.getContext("2d", { willReadFrequently: true });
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

/** Blend an authored practical light into the active biome without flattening its source identity. */
export function biomeTintedLightColor(base: number, mood: DungeonMood, strength = 0.62): number {
  return new THREE.Color(base)
    .lerp(new THREE.Color(mood.lanternColor), THREE.MathUtils.clamp(strength, 0, 1))
    .getHex();
}
