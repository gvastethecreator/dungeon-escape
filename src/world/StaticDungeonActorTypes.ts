import type { Supply } from "../game/ItemRules";
import type { attachEye } from "./AncientScenery";
import * as THREE from "three";

import type { KeyId } from "../ui/copy";
import type {
  RuntimeChestInstanceHandle,
  RuntimeDoorFrameInstanceHandle,
} from "./RuntimeModelBatching";

export type ChestRewardKind =
  | "resolve"
  | "time-freeze"
  | "luminous-ward"
  | "annihilation-pulse"
  | "cull-brand"
  | "shotgun"
  | "phoenix-egg"
  | "map"
  | "mobility"
  | "clarity"
  | "swarm-curse"
  | "slow-curse"
  | "frenzy-curse"
  | "gloom-curse"
  | "mirror-curse"
  | "spin-curse";

export type StaticPickupKind = ChestRewardKind | "key" | Supply;

export interface StaticDoorActor {
  root: THREE.Group;
  left: THREE.Group;
  right: THREE.Group;
  openness: number;
  targetOpen: boolean;
  /** The immutable frame batches owned by this actor's resident floor. */
  runtimeBatch: RuntimeDoorFrameInstanceHandle | null;
}

export interface StaticPickupActor {
  abandonedHeart?: boolean;
  /** Resident floor that owns this pickup; never infer it from world Y. */
  floorIndex: number;
  /** Stable plan/catalog identity. Present for all runtime-generated pickups. */
  id?: string;
  kind: StaticPickupKind;
  keyId?: KeyId;
  object: THREE.Object3D;
  collected: boolean;
  reserved?: boolean;
  pose?: number;
  body?: THREE.Object3D;
  collectTime: number;
  /** Parent-local origin captured when the collect flourish starts. */
  collectOriginX: number;
  collectOriginY: number;
  collectOriginZ: number;
  available: boolean;
  revealTime: number;
  baseY: number;
  baseScale: THREE.Vector3;
  autoCollect?: boolean;
  keySignal?: ReturnType<typeof import("./KeyKit").createKey> & { beam?: THREE.Mesh };
  timeFreezeSignal?: {
    light: THREE.PointLight;
    baseIntensity: number;
  };
  luminousWardSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
  annihilationPulseSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
  cullBrandSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
  shotgunSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
  phoenixEggSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
  fireShellSignal?: {
    light: THREE.PointLight;
    glow: THREE.Mesh;
    baseIntensity: number;
    baseGlowOpacity: number;
  };
}

export interface StaticChestActor {
  ammunition?: StaticPickupActor;
  eye?: ReturnType<typeof attachEye>;
  id: string;
  root: THREE.Group;
  lid: THREE.Group;
  reward: StaticPickupActor;
  opened: boolean;
  openness: number;
  runtimeBatch: RuntimeChestInstanceHandle | null;
}
