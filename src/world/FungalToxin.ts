import * as THREE from "three";
import { HAZARD_CONTACT_RADIUS } from "./HazardTraversal";

// Keep the buried edge, contact radius and animated atlas UVs. The plane
// rotates onto the floor after batching, so its local Z is elevation.
export function fungalToxin(tile: THREE.PlaneGeometry, material: THREE.MeshStandardMaterial) {
  const skin = tile.clone();
  const p = skin.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      r = Math.hypot(x, y);
    const ripple = Math.sin(18 * x + 7 * y) * Math.cos(13 * y - 6 * x);
    const lip = Math.exp(-(((r - HAZARD_CONTACT_RADIUS + 0.04 * ripple) / 0.088) ** 2));
    const swell = Math.max(0, ripple) ** 3;
    if (p.getZ(i) >= 0) p.setZ(i, 0.009 + 0.029 * lip + 0.044 * swell);
    const grain = 0.75 + 0.23 * ripple + 0.82 * lip + 1.24 * swell;
    colors.set([grain, grain, grain * 0.85], i * 3);
  }
  skin.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  skin.computeVertexNormals();
  material.vertexColors = true;
  material.roughness = 0.46;
  // The shared pulse dips to 0.055. Preserve the texture's green channel
  // in unlit corners without brightening the surrounding stone.
  material.emissive.setHex(0xb8e36a).multiplyScalar(40);
  return skin;
}
