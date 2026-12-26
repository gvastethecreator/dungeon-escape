import { response } from "./PowerReactions";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import * as THREE from "three";
import type { MeshBasicNodeMaterial, PointsNodeMaterial } from "three/webgpu";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";

import { LUMINOUS_WARD_DURATION_SECONDS, LUMINOUS_WARD_REPEL_RADIUS } from "../game/LuminousWard";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

export interface LuminousWardViewer {
  x: number;
  y: number;
  z: number;
}

/** Orbiting light motes around the player field. */
export const WARD_PARTICLE_COUNT = 16;
/** History samples per mote used for the motion trail. */
export const WARD_TRAIL_SAMPLES = 4;
/** Soft green core of the ward field. */
export const WARD_COLOR = 0xf5b55e;
export const WARD_COLOR_OUTER = 0xe09338;
export const WARD_COLOR_CORE = 0xffe4a2;

/** ShaderProgramMode factory id for the luminous ward shield shell. */
export const LUMINOUS_WARD_SHIELD_SHADER_FACTORY_ID = "luminous-ward-shield";
/** ShaderProgramMode factory id for luminous ward mote/trail particles. */
export const LUMINOUS_WARD_TRAILS_SHADER_FACTORY_ID = "luminous-ward-trails";
/** TSL builder slot for the floating mote sprites (shares the trails factory). */
export const LUMINOUS_WARD_MOTES_TSL_BUILDER_ID = "luminous-ward-motes";

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerLuminousWardShaderFactories(
  registry = getShaderProgramModeRegistry(),
): void {
  registry.register({
    id: LUMINOUS_WARD_SHIELD_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
  registry.register({
    id: LUMINOUS_WARD_TRAILS_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerLuminousWardShaderFactories();
onShaderProgramModeRegistryChange(registerLuminousWardShaderFactories);

interface WardMote {
  /** Base orbit angle offset (radians). */
  phase: number;
  /** Orbit radius in meters. */
  radius: number;
  /** Mean height above the ground field. */
  height: number;
  /** Angular speed (rad/s). */
  spin: number;
  /** Vertical bob speed. */
  bob: number;
  /** Vertical bob amplitude. */
  bobAmp: number;
  /** Size multiplier for the live particle. */
  size: number;
  /** Accumulated travel used to space trail samples. */
  distanceSinceSample: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  hasLast: boolean;
  /** Ring buffer of world-relative trail positions. */
  trail: Array<{ x: number; y: number; z: number; strength: number }>;
  trailWrite: number;
  trailFilled: number;
}

export type WardShieldUniforms = {
  uColor: { value: THREE.Color };
  uRimColor: { value: THREE.Color };
  uOpacity: { value: number };
  uPulse: { value: number };
  uTime: { value: number };
};

export type WardShieldMaterial = (THREE.ShaderMaterial | MeshBasicNodeMaterial) & {
  uniforms: WardShieldUniforms;
};

export type WardTrailUniforms = {
  map: { value: THREE.Texture };
  uColor: { value: THREE.Color };
  uOpacity: { value: number };
  uPixelRatio: { value: number };
  uBaseSize: { value: number };
};

export type WardTrailMaterial = (THREE.ShaderMaterial | PointsNodeMaterial) & {
  uniforms: WardTrailUniforms;
};

/**
 * Soft circular disc texture for Points (radial alpha falloff).
 * Works in browser (Canvas) and headless tests (DataTexture).
 */
export function createWardParticleTexture(size = 48): THREE.Texture {
  const resolution = Math.max(8, Math.trunc(size));
  if (typeof document === "undefined") {
    const data = new Uint8Array(resolution * resolution * 4);
    const half = (resolution - 1) * 0.5;
    for (let y = 0; y < resolution; y += 1) {
      for (let x = 0; x < resolution; x += 1) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const core = Math.max(0, 1 - dist);
        // Hot core + soft rim so Points read as circles, not squares.
        const alpha = dist >= 1 ? 0 : Math.pow(core, 1.35);
        const i = (y * resolution + x) * 4;
        const glow = 0.72 + core * 0.28;
        data[i] = Math.round(255 * glow);
        data[i + 1] = Math.round(252 * glow);
        data[i + 2] = Math.round(230 * glow);
        data[i + 3] = Math.round(alpha * 255);
      }
    }
    const texture = new THREE.DataTexture(data, resolution, resolution);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create ward particle texture.");
  const mid = resolution * 0.5;
  const gradient = context.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.98);
  gradient.addColorStop(0, "rgba(255, 255, 240, 1)");
  gradient.addColorStop(0.18, "rgba(232, 255, 200, 0.95)");
  gradient.addColorStop(0.48, "rgba(180, 230, 120, 0.55)");
  gradient.addColorStop(0.78, "rgba(120, 170, 70, 0.18)");
  gradient.addColorStop(1, "rgba(80, 120, 40, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, resolution, resolution);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/**
 * Radial soft fill for the ground aura disc (opaque centre, soft edge).
 */
export function createWardAuraDiscTexture(size = 128): THREE.Texture {
  const resolution = Math.max(16, Math.trunc(size));
  if (typeof document === "undefined") {
    const data = new Uint8Array(resolution * resolution * 4);
    const half = (resolution - 1) * 0.5;
    for (let y = 0; y < resolution; y += 1) {
      for (let x = 0; x < resolution; x += 1) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const edge = Math.max(0, 1 - dist);
        // Soft fill with a thin brighter rim near the outer edge.
        const fill = Math.pow(edge, 1.1) * 0.55;
        const rim = Math.exp(-Math.pow((dist - 0.86) / 0.1, 2)) * 0.85;
        const alpha = Math.min(1, fill + rim) * (dist >= 1 ? 0 : 1);
        const i = (y * resolution + x) * 4;
        data[i] = 190;
        data[i + 1] = 240;
        data[i + 2] = 140;
        data[i + 3] = Math.round(alpha * 255);
      }
    }
    const texture = new THREE.DataTexture(data, resolution, resolution);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create ward aura disc texture.");
  const mid = resolution * 0.5;
  const fill = context.createRadialGradient(mid, mid, mid * 0.05, mid, mid, mid * 0.98);
  fill.addColorStop(0, "rgba(210, 255, 160, 0.42)");
  fill.addColorStop(0.45, "rgba(150, 210, 90, 0.22)");
  fill.addColorStop(0.78, "rgba(110, 170, 60, 0.12)");
  fill.addColorStop(0.9, "rgba(180, 240, 120, 0.55)");
  fill.addColorStop(1, "rgba(90, 140, 50, 0)");
  context.fillStyle = fill;
  context.fillRect(0, 0, resolution, resolution);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function createShieldMaterialGlsl(): WardShieldMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(WARD_COLOR) },
      uRimColor: { value: new THREE.Color(WARD_COLOR_CORE) },
      uOpacity: { value: 0 },
      uPulse: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      uniform float uPulse;
      uniform float uTime;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
        float fresnel = pow(1.0 - ndotv, 2.35);
        float bands = 0.55 + 0.45 * sin(vWorldPosition.y * 7.5 + uTime * 1.8);
        float hex = 0.72 + 0.28 * sin((vWorldPosition.x + vWorldPosition.z) * 4.2 - uTime * 1.1);
        float shell = fresnel * bands * hex * uPulse;
        vec3 color = mix(uColor, uRimColor, clamp(fresnel * 1.15, 0.0, 1.0));
        float alpha = shell * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  material.userData.luminousWardShield = true;
  material.userData.shaderProgramMode = "glsl";
  return material as WardShieldMaterial;
}

function createShieldMaterial(mode: ShaderProgramMode): WardShieldMaterial {
  if (mode !== "tsl") return createShieldMaterialGlsl();
  const build = requireTslBuilder<typeof import("./LuminousWardVfx.tsl").createShieldMaterialTsl>(
    LUMINOUS_WARD_SHIELD_SHADER_FACTORY_ID,
  );
  return build();
}

function createWardTrailMaterialGlsl(particleTexture: THREE.Texture): WardTrailMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: particleTexture },
      uColor: { value: new THREE.Color(WARD_COLOR) },
      uOpacity: { value: 0 },
      uPixelRatio: {
        value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio, 2) : 1,
      },
      uBaseSize: { value: 110 },
    },
    vertexShader: /* glsl */ `
      attribute float aTrailSize;
      attribute float aTrailAlpha;
      uniform float uPixelRatio;
      uniform float uBaseSize;
      varying float vTrailAlpha;
      void main() {
        vTrailAlpha = aTrailAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float size = max(aTrailSize, 0.001) * uBaseSize * uPixelRatio;
        gl_PointSize = size / max(0.12, -mvPosition.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vTrailAlpha;
      void main() {
        vec4 texel = texture2D(map, gl_PointCoord);
        float alpha = texel.a * vTrailAlpha * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor * texel.rgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  material.userData.luminousWardTrails = true;
  material.userData.shaderProgramMode = "glsl";
  material.userData.particlePrimitive = "points";
  return material as WardTrailMaterial;
}

// Chipped grain at about one texel per two centimetres. The cell edges
// are dark fractures, with a lighter ridge on one side of a pit.
function basaltTexture() {
  const size = 96;
  const data = new Uint8Array(size * size * 4);
  const random = (x: number, y: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const grain = random(x, y);
      const u = (x + grain * 1.34) / 8,
        v = (y + random(y, x) * 1.34) / 8;
      let first = 4,
        second = 4,
        plane = 0;
      for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
        for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
          const a = (i + 12) % 12,
            b = (j + 12) % 12;
          const dx = i + random(a, b) - u,
            dz = j + random(b + 17, a) - v;
          const dist = dx * dx + dz * dz;
          if (dist < first) {
            second = first;
            first = dist;
            plane = random(a + 37, b);
          } else second = Math.min(dist, second);
        }
      }
      const pit = grain < 0.14 ? 0.19 : random(x, y - 1) < 0.14 ? 1.48 : 1;
      const shade = (68 + 102 * plane + grain * 39) * pit * (second - first < 0.04 ? 0.39 : 1);
      data.set(
        [Math.min(255, shade), Math.min(255, shade), Math.min(255, shade * 1.03), 255],
        (y * size + x) * 4,
      );
    }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Split basalt with amber in the fault. The two halves share a jagged lip. */
const slabs = 17;
function amberRampart(rubble: boolean) {
  const xyz: number[] = [],
    colors: number[] = [],
    uv: number[] = [];
  const point = (v: THREE.Vector3, color: number, energy: number) => {
    xyz.push(v.x, v.y, v.z);

    const c = new THREE.Color(color).multiplyScalar(energy);
    colors.push(c.r, c.g, c.b);
  };
  const count = rubble ? 49 : slabs;
  for (let i = 0; i < count; i++) {
    const phase = i * 7.714;
    const angle = (2 * Math.PI * i) / count + 0.038 * Math.sin(phase);
    const width = (rubble ? 0.17 : 0.37) * (1 + 0.23 * Math.sin(phase * 2.3));
    const r = (rubble ? 2.52 : 2.96) + Math.cos(phase * 3.1) * (rubble ? 0.41 : 0.13);
    const height = (rubble ? 0.26 : 0.87) * (1 + 0.34 * Math.sin(phase));
    const ring = (level: number, j: number) => {
      const a = (Math.PI * 2 * j) / 7 + phase;
      const w = width * (0.88 + 0.14 * Math.sin(3 * a + phase)) * (level === 4 ? 0.66 : 1);
      const across = w * Math.cos(a) + level * 0.022 * Math.sin(phase);
      const radial = r + w * 0.84 * Math.sin(a) + level * 0.044;
      const fault = 0.45 + 0.18 * Math.sin(phase + 2 * a) + 0.101 * Math.cos(a + phase * 2);
      const y = [
        -0.11,
        fault,
        fault + 0.014 + 0.062 * Math.pow(Math.cos(phase + a), 4),
        0.84 + 0.13 * Math.cos(a + phase),
        0.98 + 0.14 * Math.cos(a + phase),
      ][level]!;
      return new THREE.Vector3(
        radial * Math.sin(angle) + across * Math.cos(angle),
        height * y,
        radial * Math.cos(angle) - across * Math.sin(angle),
      );
    };
    for (let j = 0; j < 7; j++) {
      for (let level = 0; level < 4; level++) {
        const p = ring(level, j),
          q = ring(level, j + 1),
          u = ring(level + 1, j),
          v = ring(level + 1, j + 1);
        const heat = 0.57 + 0.4 * Math.sin(phase + j * 2.67);
        const base = level === 1 ? 0xffc865 : level === 3 ? 0x535459 : 0x39373e;
        const tint = level === 1 ? (rubble ? 0.33 : 1.92 + 0.61 * Math.sin(phase + j)) : heat;
        point(p, level === 2 ? 0x644333 : base, tint * 0.65);
        point(u, base, tint);
        point(q, level === 2 ? 0x644333 : base, tint * 0.8);
        point(q, level === 2 ? 0x644333 : base, tint * 0.81);
        point(u, base, tint);
        point(v, base, tint * 1.32);
      }
      const top = ring(4, j),
        edge = ring(4, j + 1);
      point(top, 0x53535b, 0.83);
      point(edge, 0x53535b, 0.65);
      point(
        new THREE.Vector3(
          (r + 0.18) * Math.sin(angle),
          height * 0.98,
          (r + 0.18) * Math.cos(angle),
        ),
        0x35363e,
        1,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // Project each flat facet along its dominant normal to avoid streaking
  // on side faces nearly parallel to the texture projection.
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < xyz.length; i += 3) {
    const nx = Math.abs(normals.getX(i / 3)),
      ny = Math.abs(normals.getY(i / 3)),
      nz = Math.abs(normals.getZ(i / 3));
    const x = xyz[i]!,
      y = xyz[i + 1]!,
      z = xyz[i + 2]!;
    if (ny >= Math.max(nx, nz)) uv.push(x * 0.65, z * 0.65);
    else uv.push((nx > nz ? z : x) * 0.65, y * 0.65);
  }
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

/**
 * Player-centred field for the luminous ward. The light remains in the scene
 * at all times; intensity and material opacity fade to zero after expiry.
 * This avoids a renderer light-list rebuild when the item is picked up.
 */
export class LuminousWardVfx {
  readonly root = new THREE.Group();
  readonly light: THREE.PointLight;
  private readonly groundDisc: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly innerRing: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly outerRing: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly shield: THREE.Mesh<THREE.SphereGeometry, WardShieldMaterial>;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | THREE.Sprite;
  private readonly trails: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | THREE.Sprite;
  private readonly particleTexture: THREE.Texture;
  private readonly slabBase: Float32Array;
  private readonly slabTint: Float32Array;
  private readonly riseBySlab = new Float32Array(slabs);
  private readonly fireBySlab = new Float32Array(slabs);
  private readonly lifting = new Float32Array(slabs);
  private readonly basalt = basaltTexture();
  private readonly auraTexture: THREE.Texture;
  private readonly moteData: WardMote[];
  private readonly motePositions: Float32Array;
  private readonly moteSizes: Float32Array;
  private readonly trailPositions: Float32Array;
  private readonly trailSizes: Float32Array;
  private readonly trailAlphas: Float32Array;
  private readonly motePositionAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute;
  private readonly trailPositionAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute;
  private readonly trailSizeAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute;
  private readonly trailAlphaAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute;
  private readonly baseLightIntensity = 2.8;
  private readonly baseLightRange = 10;
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private lastElapsed = 0;
  private hasElapsed = false;
  private particlesActive = false;
  /** True when inactive fields already sit at zero cost (no uniform churn). */
  private idleClean = false;
  private disposed = false;

  constructor(
    private readonly textureSink?: SceneTextureSink,
    mode?: ShaderProgramMode,
  ) {
    registerLuminousWardShaderFactories();
    const registry = getShaderProgramModeRegistry();
    const resolved = mode ?? registry.mode;
    registry.require(LUMINOUS_WARD_SHIELD_SHADER_FACTORY_ID, resolved);
    registry.require(LUMINOUS_WARD_TRAILS_SHADER_FACTORY_ID, resolved);
    this.root.name = "Luminous ward player field";
    this.root.userData.shaderProgramMode = resolved;
    this.root.userData.luminousWardFactories = [
      LUMINOUS_WARD_SHIELD_SHADER_FACTORY_ID,
      LUMINOUS_WARD_TRAILS_SHADER_FACTORY_ID,
    ];

    this.particleTexture = createWardParticleTexture();
    this.auraTexture = createWardAuraDiscTexture();
    this.textureSink?.register(this.particleTexture);
    this.textureSink?.register(this.auraTexture);

    this.light = new THREE.PointLight(0xb9e879, 0, this.baseLightRange, 2);
    this.light.name = "Luminous ward area light";
    this.light.position.y = 1.22;

    this.textureSink?.register(this.basalt);
    const ringMaterial = new THREE.MeshBasicMaterial({
      map: this.basalt,
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const outerMaterial = ringMaterial.clone();

    this.groundDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(7.4, 7.4),
      new THREE.MeshBasicMaterial({
        map: this.auraTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.groundDisc.name = "Luminous ward ground aura";
    this.groundDisc.rotation.x = -Math.PI / 2;
    this.groundDisc.position.y = 0.018;
    this.groundDisc.renderOrder = 2;

    this.innerRing = new THREE.Mesh(amberRampart(true), ringMaterial);
    this.innerRing.name = "Luminous ward ground radius";
    this.innerRing.position.y = -0.02;
    this.innerRing.renderOrder = 3;

    this.outerRing = new THREE.Mesh(amberRampart(false), outerMaterial);
    this.slabBase = new Float32Array(this.outerRing.geometry.getAttribute("position").array);
    this.slabTint = new Float32Array(this.outerRing.geometry.getAttribute("color").array);
    this.outerRing.name = "Luminous ward outer facets";
    this.outerRing.position.y = -0.02;
    this.outerRing.renderOrder = 3;

    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(3.15, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
      createShieldMaterial(resolved),
    );
    this.shield.name = "Luminous ward protective shell";
    this.shield.position.y = 0.08;
    this.shield.renderOrder = 2;
    // Shield tracks the player; cull would hide an on-screen ward.
    this.shield.frustumCulled = false;

    this.moteData = Array.from({ length: WARD_PARTICLE_COUNT }, (_, index) => {
      const t = index / WARD_PARTICLE_COUNT;
      return {
        phase: t * Math.PI * 2 + (index % 3) * 0.37,
        radius: 1.55 + (index % 7) * 0.28 + (index % 2) * 0.12,
        height: 0.42 + (index % 5) * 0.28 + (index % 3) * 0.08,
        spin: 0.4 + (index % 5) * 0.12 + (index % 2 === 0 ? 0.08 : -0.05),
        bob: 1.1 + (index % 4) * 0.35,
        bobAmp: 0.07 + (index % 3) * 0.03,
        size: 0.072 + (index % 4) * 0.014,
        distanceSinceSample: 0,
        lastX: 0,
        lastY: 0,
        lastZ: 0,
        hasLast: false,
        trail: Array.from({ length: WARD_TRAIL_SAMPLES }, () => ({
          x: 0,
          y: 0,
          z: 0,
          strength: 0,
        })),
        trailWrite: 0,
        trailFilled: 0,
      } satisfies WardMote;
    });

    this.motePositions = new Float32Array(WARD_PARTICLE_COUNT * 3);
    this.moteSizes = new Float32Array(WARD_PARTICLE_COUNT);
    for (let index = 0; index < WARD_PARTICLE_COUNT; index += 1) {
      this.moteSizes[index] = this.moteData[index]!.size;
    }
    this.trailPositions = new Float32Array(WARD_PARTICLE_COUNT * WARD_TRAIL_SAMPLES * 3);
    this.trailSizes = new Float32Array(WARD_PARTICLE_COUNT * WARD_TRAIL_SAMPLES);
    this.trailAlphas = new Float32Array(WARD_PARTICLE_COUNT * WARD_TRAIL_SAMPLES);

    const moteGeometry = new THREE.BufferGeometry();
    this.motePositionAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.motePositions, 3)
        : new THREE.BufferAttribute(this.motePositions, 3);
    moteGeometry.setAttribute("position", this.motePositionAttribute);
    if (resolved === "tsl") {
      const moteSizeAttribute = new THREE.InstancedBufferAttribute(this.moteSizes, 1);
      moteGeometry.setAttribute("aMoteSize", moteSizeAttribute);
      const buildMotes = requireTslBuilder<
        typeof import("./LuminousWardVfx.tsl").createWardMoteSpriteMaterial
      >(LUMINOUS_WARD_MOTES_TSL_BUILDER_ID);
      const moteMaterial = buildMotes(
        this.particleTexture,
        this.motePositionAttribute as THREE.InstancedBufferAttribute,
        moteSizeAttribute,
      );
      this.motes = new THREE.Sprite(moteMaterial as unknown as THREE.SpriteMaterial);
      this.motes.count = WARD_PARTICLE_COUNT;
      this.motes.userData.particlePrimitive = "sprite";
    } else {
      this.motes = new THREE.Points(
        moteGeometry,
        new THREE.PointsMaterial({
          map: this.particleTexture,
          color: WARD_COLOR_CORE,
          size: 0.14,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
          toneMapped: false,
          alphaTest: 0.02,
        }),
      );
    }
    this.motes.name = "Luminous ward floating motes";
    this.motes.renderOrder = 4;
    // Motes orbit the player; keep drawable regardless of world bounds.
    this.motes.frustumCulled = false;

    const trailGeometry = new THREE.BufferGeometry();
    this.trailPositionAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.trailPositions, 3)
        : new THREE.BufferAttribute(this.trailPositions, 3);
    this.trailSizeAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.trailSizes, 1)
        : new THREE.BufferAttribute(this.trailSizes, 1);
    this.trailAlphaAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.trailAlphas, 1)
        : new THREE.BufferAttribute(this.trailAlphas, 1);
    trailGeometry.setAttribute("position", this.trailPositionAttribute);
    trailGeometry.setAttribute("aTrailSize", this.trailSizeAttribute);
    trailGeometry.setAttribute("aTrailAlpha", this.trailAlphaAttribute);
    const trailMaterial =
      resolved === "tsl"
        ? requireTslBuilder<typeof import("./LuminousWardVfx.tsl").createWardTrailMaterialTsl>(
            LUMINOUS_WARD_TRAILS_SHADER_FACTORY_ID,
          )(
            this.particleTexture,
            this.trailPositionAttribute as THREE.InstancedBufferAttribute,
            this.trailSizeAttribute as THREE.InstancedBufferAttribute,
            this.trailAlphaAttribute as THREE.InstancedBufferAttribute,
          )
        : createWardTrailMaterialGlsl(this.particleTexture);
    if (resolved === "tsl") {
      this.trails = new THREE.Sprite(trailMaterial as unknown as THREE.SpriteMaterial);
      this.trails.count = WARD_PARTICLE_COUNT * WARD_TRAIL_SAMPLES;
      this.trails.userData.particlePrimitive = "sprite";
    } else {
      this.trails = new THREE.Points(trailGeometry, trailMaterial as THREE.ShaderMaterial);
    }
    this.trails.name = "Luminous ward motion trails";
    this.trails.renderOrder = 3;
    // Motion trails follow the ward root on the player.
    this.trails.frustumCulled = false;

    this.root.add(
      this.light,
      this.groundDisc,
      this.innerRing,
      this.outerRing,
      this.shield,
      this.trails,
      this.motes,
    );
    this.update(0, 0, { x: 0, y: 0, z: 0 }, 0);
  }

  update(
    remaining: number,
    elapsed: number,
    viewer: LuminousWardViewer,
    delta = 0,
    actors: readonly Actor[] = [],
    reduced = false,
  ): void {
    const active = remaining > 0.0001;
    // Keep the ward graph compiled for warmup, but skip uniform churn while idle.
    if (!active && this.idleClean && !this.particlesActive) return;
    this.setFieldVisible(active);

    const life = THREE.MathUtils.clamp(remaining / LUMINOUS_WARD_DURATION_SECONDS, 0, 1);
    const pulse = 0.96 + Math.sin(elapsed * 3.4) * 0.04;
    const breath = 0.98 + Math.sin(elapsed * 1.35) * 0.02;
    const fade = active ? 0.76 + life * 0.24 : 0;
    const urgency = life < 0.16 ? 1 + (0.16 - life) * 0.8 : 1;

    let step = delta;
    if (!Number.isFinite(step) || step <= 0) {
      step = this.hasElapsed ? Math.max(0, elapsed - this.lastElapsed) : 0;
    }
    // Cap one-frame catch-up so trails do not explode after a hitch.
    step = Math.min(0.05, Math.max(0, step));
    this.lastElapsed = elapsed;
    this.hasElapsed = true;

    this.position.set(viewer.x, 0.015, viewer.z);
    this.root.position.copy(this.position);

    this.light.intensity = this.baseLightIntensity * fade * pulse * urgency;
    this.light.distance = this.baseLightRange;
    this.light.color.setHex(life < 0.18 ? 0xd4ff8a : 0xb9e879);

    // First-person priority: anchor the protected radius on the floor and let
    // the Fresnel shell carry height without drawing rings across enemy silhouettes.
    this.groundDisc.material.opacity = 0.045 * fade * breath;
    this.innerRing.material.opacity = active ? 1 : 0;
    this.outerRing.material.color.setScalar(0.8 + 0.35 * urgency * pulse);

    const shieldMat = this.shield.material;
    shieldMat.uniforms.uOpacity.value = 0.055 * fade;
    shieldMat.uniforms.uPulse.value = pulse * breath * urgency;
    shieldMat.uniforms.uTime.value = elapsed;
    // Slight warm shift as the ward runs out.
    (shieldMat.uniforms.uColor.value as THREE.Color).setHex(life < 0.18 ? 0xffaf43 : WARD_COLOR);

    this.motes.material.opacity = 0.24 * fade;
    (this.trails.material as WardTrailMaterial).uniforms.uOpacity.value = 0.2 * fade;

    this.shield.rotation.y = elapsed * 0.11;

    this.scale.setScalar(0.96 + pulse * 0.06);
    this.groundDisc.scale.setScalar(0.98 + breath * 0.04);
    const rise = THREE.MathUtils.smoothstep(LUMINOUS_WARD_DURATION_SECONDS - remaining, 0, 0.48);
    this.innerRing.scale.set(1, Math.sqrt(rise) * breath * Math.min(1, remaining * 0.5), 1);
    const age = LUMINOUS_WARD_DURATION_SECONDS - remaining;
    const settle = reduced ? 1 : THREE.MathUtils.smoothstep(age, 0.32, 0.86);
    const warning = Math.exp(-Math.abs(remaining - 1.8) * 5);
    const expand = 1 + settle * ((LUMINOUS_WARD_REPEL_RADIUS - 0.57) / 2.96 - 1);
    this.outerRing.scale.set(
      expand,
      rise * (1 - 0.8 * settle + 0.09 * warning) * Math.min(1, remaining * 1.6),
      expand,
    );
    this.innerRing.scale.y *= 1 - 0.42 * settle;
    this.shield.visible = active && age < 0.66 && !reduced;
    // The same facets that burst out of the ground travel to the repel
    // boundary. Only a contacted facet moves again.
    this.riseBySlab.fill(0);
    this.fireBySlab.fill(0);
    for (const actor of actors) {
      const fx = response(actor),
        t = fx.age;
      if (!active || fx.event !== "ward" || t < 0 || t > 0.73 || age < 0.68) continue;
      const i = (Math.round((Math.atan2(fx.dx, fx.dz) * slabs) / (2 * Math.PI)) + slabs) % slabs;
      const bounce =
        THREE.MathUtils.smoothstep(t, 0, 0.11) * (1 - THREE.MathUtils.smoothstep(t, 0.23, 0.73));
      this.riseBySlab[i] = Math.max(
        this.riseBySlab[i]!,
        bounce * (reduced ? 0.57 : actor.pursuer ? 3.15 : 2.13),
      );
      this.fireBySlab[i] = Math.max(
        this.fireBySlab[i]!,
        bounce * (1.2 + 4 * Math.exp(-Math.abs(t - 0.12) * 16)),
      );
    }
    const pos = this.outerRing.geometry.getAttribute("position"),
      rgb = this.outerRing.geometry.getAttribute("color");
    const stride = this.slabBase.length / slabs;
    let changed = false;
    for (let i = 0; i < slabs; i++) {
      const lift = this.riseBySlab[i]!;
      if (!lift && !this.lifting[i]) continue;
      this.lifting[i] = lift;
      for (let j = stride * i; j < stride * (i + 1); j += 3) {
        pos.setY(j / 3, this.slabBase[j + 1]! * (1 + lift));
        const tint = 1 + this.fireBySlab[i]!;
        rgb.setXYZ(
          j / 3,
          this.slabTint[j]! * tint,
          this.slabTint[j + 1]! * (0.52 + 0.48 * tint),
          this.slabTint[j + 2]!,
        );
      }
      changed = true;
    }
    if (changed) pos.needsUpdate = rgb.needsUpdate = true;
    this.shield.scale.setScalar((0.98 + breath * 0.05) * (0.96 + life * 0.05));

    const nextParticlesActive = active && fade > 0.001;
    if (nextParticlesActive || this.particlesActive) {
      this.updateParticles(elapsed, step, nextParticlesActive);
    }
    this.particlesActive = nextParticlesActive;
    this.idleClean = !active && !nextParticlesActive;
  }

  /** Keep the light registered even while the field is transparent. */
  setFieldVisible(visible: boolean): void {
    this.groundDisc.visible = this.innerRing.visible = this.outerRing.visible = visible;
    this.shield.visible = this.motes.visible = this.trails.visible = visible;
  }

  private updateParticles(elapsed: number, delta: number, active: boolean): void {
    const trailCount = WARD_PARTICLE_COUNT * WARD_TRAIL_SAMPLES;
    if (!active) {
      for (let i = 0; i < WARD_PARTICLE_COUNT; i += 1) {
        this.motePositions[i * 3] = 0;
        this.motePositions[i * 3 + 1] = -20;
        this.motePositions[i * 3 + 2] = 0;
        const mote = this.moteData[i]!;
        mote.hasLast = false;
        mote.distanceSinceSample = 0;
        mote.trailFilled = 0;
      }
      for (let i = 0; i < trailCount; i += 1) {
        this.trailPositions[i * 3] = 0;
        this.trailPositions[i * 3 + 1] = -20;
        this.trailPositions[i * 3 + 2] = 0;
        this.trailSizes[i] = 0;
        this.trailAlphas[i] = 0;
      }
      this.markParticleBuffersDirty();
      return;
    }

    // Minimum travel (m) before writing a new trail sample.
    const sampleSpacing = 0.05;
    const fadePerSecond = 2.8;

    for (let index = 0; index < WARD_PARTICLE_COUNT; index += 1) {
      const mote = this.moteData[index]!;
      const angle =
        (Math.round((mote.phase * 7) / Math.PI) * Math.PI) / 7 +
        0.07 * Math.sin(elapsed * mote.spin);
      // Mild radius pulse so paths do not look perfectly circular.
      const radius = mote.radius * (0.94 + 0.06 * Math.sin(elapsed * 1.3 + mote.phase * 2.1));
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = mote.height + Math.sin(elapsed * mote.bob + mote.phase) * mote.bobAmp;

      this.motePositions[index * 3] = x;
      this.motePositions[index * 3 + 1] = y;
      this.motePositions[index * 3 + 2] = z;

      if (mote.hasLast && delta > 0) {
        const dx = x - mote.lastX;
        const dy = y - mote.lastY;
        const dz = z - mote.lastZ;
        const moved = Math.hypot(dx, dy, dz);
        mote.distanceSinceSample += moved;

        // Continuous trail fade while the mote travels.
        for (let s = 0; s < mote.trailFilled; s += 1) {
          const sample = mote.trail[s]!;
          sample.strength = Math.max(0, sample.strength - fadePerSecond * delta);
        }

        while (mote.distanceSinceSample >= sampleSpacing) {
          mote.distanceSinceSample -= sampleSpacing;
          const slot = mote.trail[mote.trailWrite]!;
          slot.x = x;
          slot.y = y;
          slot.z = z;
          slot.strength = 1;
          mote.trailWrite = (mote.trailWrite + 1) % WARD_TRAIL_SAMPLES;
          mote.trailFilled = Math.min(WARD_TRAIL_SAMPLES, mote.trailFilled + 1);
        }
      }

      mote.lastX = x;
      mote.lastY = y;
      mote.lastZ = z;
      mote.hasLast = true;

      // Write trail samples into the shared buffer (oldest → newest).
      for (let sampleIndex = 0; sampleIndex < WARD_TRAIL_SAMPLES; sampleIndex += 1) {
        const bufferIndex = index * WARD_TRAIL_SAMPLES + sampleIndex;
        if (sampleIndex >= mote.trailFilled) {
          this.trailPositions[bufferIndex * 3] = x;
          this.trailPositions[bufferIndex * 3 + 1] = -20;
          this.trailPositions[bufferIndex * 3 + 2] = z;
          this.trailSizes[bufferIndex] = 0;
          this.trailAlphas[bufferIndex] = 0;
          continue;
        }
        // Read chronological order: oldest first.
        const read =
          (mote.trailWrite - mote.trailFilled + sampleIndex + WARD_TRAIL_SAMPLES * 4) %
          WARD_TRAIL_SAMPLES;
        const sample = mote.trail[read]!;
        const ageT = (sampleIndex + 1) / (mote.trailFilled + 1);
        const strength = sample.strength * ageT;
        this.trailPositions[bufferIndex * 3] = sample.x;
        this.trailPositions[bufferIndex * 3 + 1] = sample.y;
        this.trailPositions[bufferIndex * 3 + 2] = sample.z;
        // Older samples shrink; newer ones stay close to the mote size.
        this.trailSizes[bufferIndex] = (0.35 + ageT * 0.75) * (mote.size / 0.12);
        this.trailAlphas[bufferIndex] = strength * (0.2 + ageT * 0.75);
      }
    }

    this.markParticleBuffersDirty();
  }

  private markParticleBuffersDirty(): void {
    this.motePositionAttribute.needsUpdate = true;
    this.trailPositionAttribute.needsUpdate = true;
    this.trailSizeAttribute.needsUpdate = true;
    this.trailAlphaAttribute.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.textureSink?.unregister(this.particleTexture);
    this.textureSink?.unregister(this.auraTexture);
    this.textureSink?.unregister(this.basalt);
    this.basalt.dispose();
    this.groundDisc.geometry.dispose();
    this.groundDisc.material.dispose();
    this.innerRing.geometry.dispose();
    this.innerRing.material.dispose();
    this.outerRing.geometry.dispose();
    this.outerRing.material.dispose();
    this.shield.geometry.dispose();
    this.shield.material.dispose();
    if (this.motes instanceof THREE.Points) this.motes.geometry.dispose();
    this.motes.material.dispose();
    if (this.trails instanceof THREE.Points) this.trails.geometry.dispose();
    this.trails.material.dispose();
    this.particleTexture.dispose();
    this.auraTexture.dispose();
    this.root.clear();
  }
}
