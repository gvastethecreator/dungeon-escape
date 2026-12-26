import * as THREE from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import glove from "./gauntlet.json";

// Meshy 7.5 and Tripo H3.5 meshes reduced in Blender. The packed buffers keep the synchronous
// pickup and viewmodel factories on the same asset, including during warmup.
function bytes(encoded: string) {
  const raw = atob(encoded);
  const view = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return view;
}

export function forgedMaterial(texture: string) {
  // 256 RGB swatches followed by a square sheet of palette indices.
  const data = bytes(texture);
  // Grade the bright studio swatches once before expanding the map.
  for (let i = 0; i < 768; i++) data[i] = 255 * (data[i] / 255) ** 1.56;
  const side = Math.sqrt(data.length - 768);
  const pixels = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const k = data[768 + i] * 3;
    pixels[i * 4] = data[k];
    pixels[i * 4 + 1] = data[k + 1];
    pixels[i * 4 + 2] = data[k + 2];
    pixels[i * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(pixels, side, side);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, vertexColors: true });
  tagOwnedMaterialTextures(material, [map]);
  return material;
}

export function forgedPiece(
  name: string,
  part: typeof glove.hand,
  material: THREE.MeshBasicMaterial,
) {
  const geo = new THREE.BufferGeometry();
  const points = new Int16Array(bytes(part.vertices).buffer);
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(
      Float32Array.from(points, (v) => v / 32767),
      3,
    ),
  );
  geo.setAttribute(
    "uv",
    new THREE.BufferAttribute(new Uint16Array(bytes(part.uv).buffer), 2, true),
  );
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(part.index).buffer), 1));
  geo.computeVertexNormals();
  // Preserve the relief of the bands under the very low dungeon exposure.
  const normal = geo.getAttribute("normal");
  const tones = new THREE.BufferAttribute(new Float32Array(normal.count * 3), 3);
  for (let i = 0; i < normal.count; i++) {
    const key = Math.max(0, 0.82 * normal.getY(i) - 0.47 * normal.getX(i) + 0.31 * normal.getZ(i));
    const glint = 0.76 * key ** 10;
    const diffuse = 0.43 + 0.68 * key;
    tones.setXYZ(i, diffuse + glint, diffuse + glint, diffuse + glint * 1.13);
  }
  geo.setAttribute("color", tones);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  return mesh;
}

// The close-wall correction compensates for inverse-square lights. Like the
// torch grip, these camera-local surfaces already carry their own shading.
export function shadeHeldMetal(material: THREE.MeshBasicMaterial) {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.ZeroFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.ZeroFactor;
}

export function gauntlet(name: string) {
  const material = forgedMaterial(glove.texture);
  shadeHeldMetal(material);
  return forgedPiece(name, glove.hand, material);
}
