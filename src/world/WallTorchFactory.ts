import { objectMaterialVariant } from "./ObjectGeometryKit";
import * as THREE from "three";

import { FIRE_LIGHT_TUNING } from "../systems/LightTuning";
import { createLightingPropBase } from "./LightingPropFactory";
import { createDungeonMaterials, type DungeonMaterials } from "./MaterialLibrary";
import { createNoiseFlame } from "./ProceduralFlameVfx";

import { WALL_TORCH_MESH_SCALE } from "./TorchModel";

export { WALL_TORCH_MESH_SCALE };
export const WALL_LANTERN_MESH_SCALE = 0.76;
export const WALL_LANTERN_LIGHT_INTENSITY = 25.2;

export interface WallTorchAssembly {
  root: THREE.Group;
  flame: THREE.Mesh;
  flameDetails: THREE.Object3D[];
  halos: THREE.Mesh[];
  light: THREE.PointLight | null;
  baseIntensity: number;
  baseY: number;
}

/** Soft pool of fire light on the wall. It fades to nothing, so no disc edge shows up close. */
function createWallGlow(name: string, radius: number, color: number, opacity: number): THREE.Mesh {
  const geometry = new THREE.RingGeometry(0, radius, 16, 4);
  const position = geometry.getAttribute("position");
  const fade = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const distance = Math.hypot(position.getX(index), position.getY(index)) / radius;
    fade.fill(Math.max(0, 1 - distance) ** 2, index * 3, index * 3 + 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(fade, 3));
  const glow = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  glow.name = name;
  glow.renderOrder = 1;
  markVfx(glow);
  return glow;
}

function markVfx(object: THREE.Object3D): void {
  object.userData.vfxOnly = true;
}

function flameSocketPosition(
  root: THREE.Object3D,
  socketName: string,
  fallback: readonly [number, number, number],
): THREE.Vector3 {
  const socket = root.getObjectByName(socketName);
  if (socket?.userData.socket?.type !== "flame") return new THREE.Vector3(...fallback);
  return socket.position.clone();
}

export function createWallLantern(
  position: THREE.Vector3,
  facing: THREE.Vector3,
  lit: boolean,
  materials: DungeonMaterials,
): WallTorchAssembly {
  const root = createLightingPropBase("wall-lantern", materials);
  root.name = "Image-sculpted wall lantern sconce";
  root.position.copy(position);
  root.rotation.y = Math.atan2(facing.x, facing.z);

  const socketPosition = flameSocketPosition(root, "Lantern flame socket", [0, 0.03, 0.42]);
  // The oil lamp stays visible through the bars even when the flame
  // particles fade. Batch its mantle with the detachable cage, keeping
  // the same two materials and the same removal path when taken.
  if (lit) {
    const bowl = root.getObjectByName("Lantern brass oil reservoir") as THREE.Mesh;
    const cage = root.getObjectByName("Lantern square iron cage") as THREE.Mesh;
    bowl.material = cage.material;
    const mantle = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, -0.116),
        new THREE.Vector2(0.052, -0.11),
        new THREE.Vector2(0.082, -0.058),
        new THREE.Vector2(0.067, 0.012),
        new THREE.Vector2(0.029, 0.065),
        new THREE.Vector2(0, 0.129),
      ],
      9,
    );
    const wick = new THREE.Mesh(
      mantle,
      objectMaterialVariant(materials.brass, "lantern-wick", (m) => {
        m.color.setHex(0xffbf53);
        m.emissiveMap = null;
        m.emissive.setRGB(2.4, 0.79, 0.12);
        m.emissiveIntensity = 1;
      }),
    );
    wick.name = "Lantern incandescent wick";
    wick.position.z = socketPosition.z;
    bowl.parent!.add(wick);
  }
  const baseY = socketPosition.y;
  const flameVfx = createNoiseFlame({
    name: "Lantern procedural noise flame",
    width: 0.21,
    height: 0.38,
    phase: position.x * 0.37 + position.z * 0.19,
    opacity: 0.95,
    turbulence: 0.92,
    lean: 0.035,
    emberCount: 5,
  });
  const flame = flameVfx.flame;
  flame.visible = lit;
  flame.position.copy(socketPosition);

  const vfx = new THREE.Group();
  vfx.name = "Wall lantern VFX";
  markVfx(vfx);
  vfx.add(flame);
  root.add(vfx);

  const baseIntensity = WALL_LANTERN_LIGHT_INTENSITY;
  const light = lit
    ? new THREE.PointLight(0xc9864d, baseIntensity, FIRE_LIGHT_TUNING.wallRange, 1.94)
    : null;
  const halos: THREE.Mesh[] = [];
  if (light) {
    light.name = "Wall lantern radial point light";
    light.position.set(0, baseY + 0.04, 0.6);
    markVfx(light);
    root.add(light);
    const glow = createWallGlow("Lantern wall glow card", 1.1, 0xb97844, 0.16);
    glow.position.set(0, baseY, 0.03);
    halos.push(glow);
    root.add(glow);
  }
  root.scale.setScalar(WALL_LANTERN_MESH_SCALE);
  root.userData.sculptRuntime.vfx = {
    baseGeometryHasVfx: false,
    socket: "Lantern flame socket",
    runtimeRoot: vfx.name,
    runtimeOnly: true,
  };
  return { root, flame, flameDetails: flameVfx.details, halos, light, baseIntensity, baseY };
}

export function createWallTorch(
  position: THREE.Vector3,
  facing: THREE.Vector3,
  lit: boolean,
  materials?: DungeonMaterials,
): WallTorchAssembly {
  const resolvedMaterials = materials ?? createDungeonMaterials({ compact: true });
  const root = createLightingPropBase("wall-torch", resolvedMaterials);
  root.name = "Wall torch sconce";
  root.position.copy(position);
  root.rotation.y = Math.atan2(facing.x, facing.z);

  const socketPosition = flameSocketPosition(root, "Torch flame socket", [0, 0.86, 0.61]);
  const baseY = socketPosition.y;
  const flameVfx = createNoiseFlame({
    name: "Torch procedural noise flame",
    torch: true,
    width: 0.71,
    height: 0.77,
    phase: position.x * 0.31 + position.z * 0.23,
    opacity: 0.98,
    turbulence: 1.15,
    lean: 0.08,
    emberCount: 7,
  });
  const flame = flameVfx.flame;
  flame.visible = lit;
  flame.position.copy(socketPosition);

  flame.userData.torch = true;
  const glow = createWallGlow("Torch wall glow card", 1.45, 0xb87943, 0.2);
  glow.visible = lit;
  glow.position.set(0, baseY - 0.1, 0.03);

  const vfx = new THREE.Group();
  vfx.name = "Wall torch VFX";
  markVfx(vfx);
  vfx.add(glow, flame);
  root.add(vfx);

  const baseIntensity = 44;
  const light = lit
    ? new THREE.PointLight(0xd18b4c, baseIntensity, FIRE_LIGHT_TUNING.wallRange, 1.92)
    : null;
  const halos: THREE.Mesh[] = [];
  if (light) {
    halos.push(glow);
    light.name = "Wall torch radial point light";
    light.position.copy(socketPosition);
    light.position.y += 0.19;
    markVfx(light);
    root.add(light);
  }

  root.scale.setScalar(WALL_TORCH_MESH_SCALE);
  root.userData.sculptRuntime.vfx = {
    baseGeometryHasVfx: false,
    socket: "Torch flame socket",
    runtimeRoot: vfx.name,
    runtimeOnly: true,
  };
  return {
    root,
    flame,
    flameDetails: flameVfx.details,
    halos,
    light,
    baseIntensity,
    baseY,
  };
}
