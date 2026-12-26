import * as THREE from "three";
import type { PointsNodeMaterial } from "three/webgpu";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

export type AnnihilationBurstMaterial =
  | "blood"
  | "slag"
  | "ice"
  | "sap"
  | "water"
  | "spore"
  | "obsidian"
  | "dust";

export type AnnihilationBurstShape =
  | "splatter"
  | "ember"
  | "crystal"
  | "droplet"
  | "bubble"
  | "spore"
  | "shard"
  | "crumb";

export interface AnnihilationBurstProfile {
  material: AnnihilationBurstMaterial;
  primary: number;
  secondary: number;
  gravity: number;
  speed: number;
  shape: AnnihilationBurstShape;
  lifeMin: number;
  lifeMax: number;
  sizeMin: number;
  sizeMax: number;
}

const BURST_PROFILES: Readonly<Record<AnnihilationBurstMaterial, AnnihilationBurstProfile>> = {
  blood: {
    material: "blood",
    primary: 0xa4162b,
    secondary: 0xf06b4e,
    gravity: 3.4,
    speed: 2.8,
    shape: "splatter",
    lifeMin: 0.42,
    lifeMax: 0.78,
    sizeMin: 0.045,
    sizeMax: 0.08,
  },
  slag: {
    material: "slag",
    primary: 0xf04b16,
    secondary: 0xffc05b,
    gravity: 1.8,
    speed: 2.6,
    shape: "ember",
    lifeMin: 0.48,
    lifeMax: 0.82,
    sizeMin: 0.04,
    sizeMax: 0.075,
  },
  ice: {
    material: "ice",
    primary: 0x86ecff,
    secondary: 0xe2ffff,
    gravity: 1.4,
    speed: 2.4,
    shape: "crystal",
    lifeMin: 0.58,
    lifeMax: 0.96,
    sizeMin: 0.05,
    sizeMax: 0.085,
  },
  sap: {
    material: "sap",
    primary: 0x4cae58,
    secondary: 0xc8e36b,
    gravity: 2.5,
    speed: 2.35,
    shape: "droplet",
    lifeMin: 0.52,
    lifeMax: 0.88,
    sizeMin: 0.045,
    sizeMax: 0.08,
  },
  water: {
    material: "water",
    primary: 0x39bac2,
    secondary: 0xb6fff0,
    gravity: 2.1,
    speed: 2.25,
    shape: "bubble",
    lifeMin: 0.62,
    lifeMax: 1,
    sizeMin: 0.05,
    sizeMax: 0.09,
  },
  spore: {
    material: "spore",
    primary: 0xa05bd0,
    secondary: 0x68e2bc,
    gravity: 0.9,
    speed: 1.9,
    shape: "spore",
    lifeMin: 0.82,
    lifeMax: 1.28,
    sizeMin: 0.05,
    sizeMax: 0.09,
  },
  obsidian: {
    material: "obsidian",
    primary: 0x6f3d93,
    secondary: 0xd28bd7,
    gravity: 2.2,
    speed: 2.7,
    shape: "shard",
    lifeMin: 0.5,
    lifeMax: 0.86,
    sizeMin: 0.05,
    sizeMax: 0.085,
  },
  dust: {
    material: "dust",
    primary: 0xbba56a,
    secondary: 0xf2dd9a,
    gravity: 2.9,
    speed: 2.1,
    shape: "crumb",
    lifeMin: 0.56,
    lifeMax: 0.96,
    sizeMin: 0.045,
    sizeMax: 0.08,
  },
};

const BURST_SHAPE_ID: Readonly<Record<AnnihilationBurstShape, number>> = {
  splatter: 0,
  ember: 1,
  crystal: 2,
  droplet: 3,
  bubble: 4,
  spore: 5,
  shard: 6,
  crumb: 7,
};

const BLOOD_BIOMES = new Set(["ancient", "grim", "ash", "iron"]);

export function getAnnihilationBurstProfile(
  moodId: string | null | undefined,
): AnnihilationBurstProfile {
  const id = (moodId ?? "ash").trim().toLowerCase();
  if (BLOOD_BIOMES.has(id)) return BURST_PROFILES.blood;
  if (id === "molten") return BURST_PROFILES.slag;
  if (id === "frost") return BURST_PROFILES.ice;
  if (id === "verdant") return BURST_PROFILES.sap;
  if (id === "sunken") return BURST_PROFILES.water;
  if (id === "fungal") return BURST_PROFILES.spore;
  if (id === "obsidian") return BURST_PROFILES.obsidian;
  return BURST_PROFILES.dust;
}

const MAX_BURST_PARTICLES = 288;

/** ShaderProgramMode factory id for annihilation enemy burst particles. */
export const ANNIHILATION_BURST_SHADER_FACTORY_ID = "annihilation-burst-particles";

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerAnnihilationBurstShaderFactory(
  registry = getShaderProgramModeRegistry(),
): void {
  registry.register({
    id: ANNIHILATION_BURST_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerAnnihilationBurstShaderFactory();
onShaderProgramModeRegistryChange(registerAnnihilationBurstShaderFactory);

function hash(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function colorChannels(hex: number): [number, number, number] {
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}

type AnnihilationBurstParticleMaterial = THREE.ShaderMaterial | PointsNodeMaterial;

function createBurstMaterialGlsl(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `
      attribute float aAlpha;
      attribute float aSize;
      attribute float aShape;
      attribute float aSpin;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vShape;
      varying float vSpin;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        vShape = aShape;
        vSpin = aSpin;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        // Cap screen size so near-camera bursts stay soft motes, not clipped quads.
        gl_PointSize = clamp(aSize * (180.0 / max(1.0, -mvPosition.z)), 1.0, 12.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vShape;
      varying float vSpin;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float cs = cos(vSpin);
        float sn = sin(vSpin);
        uv = mat2(cs, -sn, sn, cs) * uv;
        float d = length(uv);
        float mask = 0.0;

        if (vShape < 0.5) {
          float angle = atan(uv.y, uv.x);
          float edge = 0.3 + sin(angle * 5.0 + vSpin) * 0.08;
          float body = smoothstep(edge + 0.08, edge - 0.09, d);
          float tail = smoothstep(0.18, 0.02, length(vec2(uv.x * 2.5, uv.y + 0.28)));
          mask = max(body, tail);
        } else if (vShape < 1.5) {
          float diamond = abs(uv.x) * 1.1 + abs(uv.y) * 1.45;
          float ember = 1.0 - smoothstep(0.25, 0.48, diamond);
          float hot = smoothstep(0.2, 0.03, d);
          mask = max(ember, hot);
        } else if (vShape < 2.5) {
          float crystal = abs(uv.x) * 2.7 + abs(uv.y) * 0.7;
          float body = 1.0 - smoothstep(0.28, 0.48, crystal);
          float glint = 1.0 - smoothstep(0.02, 0.06, min(abs(uv.x), abs(uv.y)));
          mask = max(body, glint * smoothstep(0.45, 0.12, d));
        } else if (vShape < 3.5) {
          vec2 drop = vec2(uv.x * 1.7, uv.y * 0.8 + 0.09);
          float body = smoothstep(0.43, 0.08, length(drop));
          float tip = smoothstep(0.2, 0.02, length(vec2(uv.x * 2.6, uv.y + 0.3)));
          mask = max(body, tip) * smoothstep(0.5, 0.13, abs(uv.x));
        } else if (vShape < 4.5) {
          float ring = 1.0 - smoothstep(0.025, 0.075, abs(d - 0.31));
          float glint = smoothstep(0.11, 0.015, length(uv - vec2(-0.13, 0.13)));
          mask = max(ring * 0.9, glint);
        } else if (vShape < 5.5) {
          float core = smoothstep(0.34, 0.08, d);
          float dotA = smoothstep(0.09, 0.02, length(uv - vec2(0.2, 0.08)));
          float dotB = smoothstep(0.075, 0.02, length(uv - vec2(-0.17, -0.14)));
          mask = max(core * 0.72, max(dotA, dotB));
        } else if (vShape < 6.5) {
          float shard = length(vec2(uv.x * 3.6, uv.y * 0.74));
          float fracture = 1.0 - smoothstep(0.02, 0.06, abs(uv.x + uv.y * 0.28));
          mask = max(smoothstep(0.48, 0.08, shard), fracture * smoothstep(0.36, 0.08, d));
        } else {
          float angle = atan(uv.y, uv.x);
          float rough = 0.29 + sin(angle * 4.0 + vSpin * 1.7) * 0.085;
          mask = smoothstep(rough + 0.08, rough - 0.1, d);
        }

        float alpha = mask * vAlpha;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
    fog: false,
  });
  material.userData.shaderProgramMode = "glsl";
  material.userData.annihilationBurstParticles = true;
  material.userData.particlePrimitive = "points";
  return material;
}

function createBurstParticles(
  geometry: THREE.BufferGeometry,
  material: AnnihilationBurstParticleMaterial,
  mode: ShaderProgramMode,
): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | THREE.Sprite {
  if (mode === "tsl") {
    const sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
    sprite.count = MAX_BURST_PARTICLES;
    sprite.userData.particlePrimitive = "sprite";
    return sprite;
  }
  return new THREE.Points(geometry, material as THREE.ShaderMaterial);
}

/** The depth pass lights the floor. This pool handles enemy debris only. */
export class AnnihilationPulseVfx {
  readonly root = new THREE.Group();
  private readonly positions = new Float32Array(MAX_BURST_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_BURST_PARTICLES * 3);
  private readonly alphas = new Float32Array(MAX_BURST_PARTICLES);
  private readonly sizes = new Float32Array(MAX_BURST_PARTICLES);
  private readonly shapes = new Float32Array(MAX_BURST_PARTICLES);
  private readonly spins = new Float32Array(MAX_BURST_PARTICLES);
  private readonly ages = new Float32Array(MAX_BURST_PARTICLES);
  private readonly lives = new Float32Array(MAX_BURST_PARTICLES);
  private readonly velocityX = new Float32Array(MAX_BURST_PARTICLES);
  private readonly velocityY = new Float32Array(MAX_BURST_PARTICLES);
  private readonly velocityZ = new Float32Array(MAX_BURST_PARTICLES);
  private readonly particleActive = new Uint8Array(MAX_BURST_PARTICLES);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly particles:
    | THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
    | THREE.Sprite;
  private particleCursor = 0;
  private activeBurstCountValue = 0;

  constructor(mode?: ShaderProgramMode) {
    registerAnnihilationBurstShaderFactory();
    const registry = getShaderProgramModeRegistry();
    const resolved = mode ?? registry.mode;
    registry.require(ANNIHILATION_BURST_SHADER_FACTORY_ID, resolved);
    this.root.name = "Annihilation death particles";
    this.root.userData.shaderProgramMode = resolved;
    this.root.userData.annihilationBurstFactoryId = ANNIHILATION_BURST_SHADER_FACTORY_ID;

    const positionAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.positions, 3)
        : new THREE.BufferAttribute(this.positions, 3);
    const colorAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.colors, 3)
        : new THREE.BufferAttribute(this.colors, 3);
    const alphaAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.alphas, 1)
        : new THREE.BufferAttribute(this.alphas, 1);
    const sizeAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.sizes, 1)
        : new THREE.BufferAttribute(this.sizes, 1);
    const shapeAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.shapes, 1)
        : new THREE.BufferAttribute(this.shapes, 1);
    const spinAttribute =
      resolved === "tsl"
        ? new THREE.InstancedBufferAttribute(this.spins, 1)
        : new THREE.BufferAttribute(this.spins, 1);
    this.geometry.setAttribute("position", positionAttribute);
    this.geometry.setAttribute("color", colorAttribute);
    this.geometry.setAttribute("aAlpha", alphaAttribute);
    this.geometry.setAttribute("aSize", sizeAttribute);
    this.geometry.setAttribute("aShape", shapeAttribute);
    this.geometry.setAttribute("aSpin", spinAttribute);
    const material =
      resolved === "tsl"
        ? requireTslBuilder<typeof import("./AnnihilationPulseVfx.tsl").createBurstMaterialTsl>(
            ANNIHILATION_BURST_SHADER_FACTORY_ID,
          )({
            position: positionAttribute as THREE.InstancedBufferAttribute,
            color: colorAttribute as THREE.InstancedBufferAttribute,
            alpha: alphaAttribute as THREE.InstancedBufferAttribute,
            size: sizeAttribute as THREE.InstancedBufferAttribute,
            shape: shapeAttribute as THREE.InstancedBufferAttribute,
            spin: spinAttribute as THREE.InstancedBufferAttribute,
          })
        : createBurstMaterialGlsl();
    this.particles = createBurstParticles(this.geometry, material, resolved);
    this.particles.name = "Biome annihilation enemy particles";
    // Burst particles spawn at camera-visible kill events.
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    this.root.add(this.particles);
    this.clearParticleBuffers();
  }

  get activeBurstCount(): number {
    return this.activeBurstCountValue;
  }

  triggerEnemyBurst(
    position: THREE.Vector3Like,
    moodId: string | null | undefined,
    seed = 0,
  ): void {
    const profile = getAnnihilationBurstProfile(moodId);
    const primary = colorChannels(profile.primary);
    const secondary = colorChannels(profile.secondary);
    for (let particle = 0; particle < 18; particle += 1) {
      const index = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_BURST_PARTICLES;
      const random = hash(seed * 17.13 + particle * 2.71 + index * 0.031);
      const randomTwo = hash(seed * 9.41 + particle * 4.19 + index * 0.071);
      const angle = random * Math.PI * 2;
      const lift = 0.25 + randomTwo * 0.9;
      const speed = profile.speed * (0.64 + random * 0.62);
      const offset = index * 3;
      this.positions[offset] = position.x + Math.cos(angle) * random * 0.1;
      this.positions[offset + 1] = position.y + 0.1 + randomTwo * 0.35;
      this.positions[offset + 2] = position.z + Math.sin(angle) * random * 0.1;
      this.velocityX[index] = Math.cos(angle) * speed;
      this.velocityY[index] = speed * (0.34 + lift * 0.48);
      this.velocityZ[index] = Math.sin(angle) * speed;
      this.ages[index] = 0;
      this.lives[index] = profile.lifeMin + randomTwo * (profile.lifeMax - profile.lifeMin);
      this.sizes[index] = profile.sizeMin + random * (profile.sizeMax - profile.sizeMin);
      this.shapes[index] = BURST_SHAPE_ID[profile.shape];
      this.spins[index] = angle + randomTwo * Math.PI;
      this.alphas[index] = 0.96;
      const color = particle % 3 === 0 ? secondary : primary;
      this.colors[offset] = color[0];
      this.colors[offset + 1] = color[1];
      this.colors[offset + 2] = color[2];
      this.particleActive[index] = 1;
    }
    this.activeBurstCountValue += 1;
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
    this.geometry.getAttribute("aAlpha").needsUpdate = true;
    this.geometry.getAttribute("aSize").needsUpdate = true;
    this.geometry.getAttribute("aShape").needsUpdate = true;
    this.geometry.getAttribute("aSpin").needsUpdate = true;
  }

  update(delta: number, moodId: string | null | undefined): void {
    if (!this.activeBurstCountValue) return;
    const safeDelta = Math.max(0, Number.isFinite(delta) ? delta : 0);
    const profile = getAnnihilationBurstProfile(moodId);
    let activeParticles = 0;
    for (let index = 0; index < MAX_BURST_PARTICLES; index += 1) {
      if (this.particleActive[index] === 0) {
        this.alphas[index] = 0;
        continue;
      }
      this.ages[index] += safeDelta;
      const life = this.lives[index]!;
      if (this.ages[index] >= life) {
        this.particleActive[index] = 0;
        this.alphas[index] = 0;
        continue;
      }
      activeParticles += 1;
      const offset = index * 3;
      this.velocityY[index] -= profile.gravity * safeDelta;
      const drag = Math.max(0, 1 - safeDelta * 0.85);
      this.velocityX[index] *= drag;
      this.velocityY[index] *= drag;
      this.velocityZ[index] *= drag;
      this.positions[offset] += this.velocityX[index] * safeDelta;
      this.positions[offset + 1] += this.velocityY[index] * safeDelta;
      this.positions[offset + 2] += this.velocityZ[index] * safeDelta;
      const lifeProgress = this.ages[index] / life;
      this.alphas[index] = Math.pow(1 - lifeProgress, 1.35);
    }
    this.activeBurstCountValue = activeParticles > 0 ? Math.ceil(activeParticles / 18) : 0;
    this.geometry.getAttribute("position").needsUpdate = activeParticles > 0;
    this.geometry.getAttribute("aAlpha").needsUpdate = true;

    this.particles.visible = activeParticles > 0;
  }

  setWarmupVisible(visible: boolean): void {
    this.particles.visible = visible || this.activeBurstCountValue > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.particles.material.dispose();
    this.root.clear();
  }

  private clearParticleBuffers(): void {
    this.positions.fill(0);
    this.colors.fill(0);
    this.alphas.fill(0);
    this.sizes.fill(0.065);
    this.shapes.fill(BURST_SHAPE_ID.crumb);
    this.spins.fill(0);
    this.geometry.getAttribute("position").needsUpdate = true;
    this.geometry.getAttribute("color").needsUpdate = true;
    this.geometry.getAttribute("aAlpha").needsUpdate = true;
    this.geometry.getAttribute("aSize").needsUpdate = true;
    this.geometry.getAttribute("aShape").needsUpdate = true;
    this.geometry.getAttribute("aSpin").needsUpdate = true;
  }
}
