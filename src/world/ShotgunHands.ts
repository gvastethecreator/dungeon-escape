import { PickupMaterial, preserveItemExposure } from "./PickupMaterial";
import * as THREE from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import glove from "./gauntlet.json";

// Meshy 7.5 and Tripo H3.5 meshes reduced in Blender. The packed buffers keep the synchronous
// pickup and viewmodel factories on the same asset, including during warmup.
function bytes(encoded: string) {
  const raw = atob(encoded);
  const view = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return view;
}

// A grazing reflection on the held steel only, independent of room exposure.
export const STEEL_RIM = [0.055, 0.087, 0.14] as const;

function heldGunMaterial(params: THREE.MeshStandardMaterialParameters) {
  if (getShaderProgramModeRegistry().mode === "tsl") {
    return requireTslBuilder<typeof import("./ShotgunHands.tsl").heldGunMaterialTsl>(
      "shotgun-steel",
    )(params);
  }
  const material = new THREE.MeshStandardMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       float grazing = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
       totalEmissiveRadiance += vec3(${STEEL_RIM.join(",")}) * metalnessFactor * grazing * grazing * grazing;`,
    );
  };
  return material;
}

// The gun and glove use immutable sheets. Reuse only the decoded bytes,
// so each material still owns its GPU textures for the life of its scene.
const decodedSheets = new WeakMap<{ texture: string }, Uint8Array>();

export function forgedMaterial(asset: { texture: string }, role: "hands" | "held" | "pickup") {
  // Three RGBA sheets sharing UVs. The third packs occlusion, roughness and metalness.
  let pixels = decodedSheets.get(asset);
  if (!pixels) {
    pixels = unzlibSync(bytes(asset.texture));
    decodedSheets.set(asset, pixels);
  }
  const length = pixels.length / 3;
  const side = Math.sqrt(length / 4);
  const sheet = (offset: number) => {
    const map = new THREE.DataTexture(pixels.subarray(offset, offset + length), side, side);
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  };
  const map = sheet(0);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = sheet(length);
  const surface = sheet(2 * length);
  const params = {
    map,
    normalMap,
    normalScale: role === "pickup" ? new THREE.Vector2(1, 1) : new THREE.Vector2(0.64, 0.64),
    roughnessMap: surface,
    metalnessMap: surface,
    aoMap: surface,
    metalness: 0.82,
    roughness: 1.2,
  };
  const material =
    role === "pickup"
      ? new PickupMaterial({ ...params, emissive: 0x607585 })
      : role === "held"
        ? heldGunMaterial(params)
        : new THREE.MeshStandardMaterial(params);
  tagOwnedMaterialTextures(material, [map, normalMap, surface]);
  return material;
}

export function forgedPiece(
  name: string,
  part: typeof glove.hand,
  material: THREE.MeshStandardMaterial,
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
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  return mesh;
}

export function gauntlet(name: string, sleeveLength = 0.17) {
  const material = forgedMaterial(glove, "hands");
  preserveItemExposure(material);
  const hand = forgedPiece(name, glove.hand, material);
  // Continue only the hidden sleeve past the lower frustum, including when
  // the pump comes back. The fingers, wrist and armour keep their sockets.
  const points = hand.geometry.getAttribute("position");
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i);
    const tail = THREE.MathUtils.smoothstep(x - y, 0.5, 0.61);
    points.setXY(i, x + tail * 0.115, y - tail * sleeveLength);
  }
  hand.geometry.computeVertexNormals();
  return hand;
}
