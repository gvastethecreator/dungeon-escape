import type * as THREE from "three";
import type { PointsNodeMaterial } from "three/webgpu";

import type { BiomeParticleLayerProfile } from "./BiomeParticleProfile";

/** Uniform handles shared by GLSL ShaderMaterial uniforms and TSL UniformNode values. */
export interface BiomeParticleUniformHandles {
  map: { value: THREE.Texture };
  uColor: { value: THREE.Color };
  uColorAlt: { value: THREE.Color };
  uOpacity: { value: number };
  uTime: { value: number };
  uPixelRatio: { value: number };
  uAtten: { value: number };
  uMotion: { value: number };
  uShape: { value: number };
  uFlow: { value: THREE.Vector3 };
  uTravel: { value: number };
  uSpeed: { value: number };
  uTurbulence: { value: number };
  uWallHeight: { value: number };
  uViewer: { value: THREE.Vector3 };
  uWake: { value: number };
  uDraft: { value: number };
  uSpill: { value: THREE.Texture };
  uGrid: { value: THREE.Vector3 };
}

export type BiomeParticleMaterial = THREE.ShaderMaterial | PointsNodeMaterial;

export interface BiomeParticleMaterialInput {
  readonly map: THREE.Texture;
  readonly layer: BiomeParticleLayerProfile;
  readonly spill: THREE.Texture;
  readonly grid: THREE.Vector3;
  readonly wallHeight: number;
}

export interface BiomeParticleGeometryData {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly phases: Float32Array;
  readonly tints: Float32Array;
  readonly count: number;
}

export interface BiomeParticleAssembly {
  readonly object: THREE.Points | THREE.Sprite;
  readonly material: BiomeParticleMaterial;
  readonly primitive: "points" | "sprite";
  readonly count: number;
}
