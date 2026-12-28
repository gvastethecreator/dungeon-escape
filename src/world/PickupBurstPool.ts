import * as THREE from "three";
import type { PointsNodeMaterial } from "three/webgpu";
import {
  getShaderProgramModeRegistry,
  onShaderProgramModeRegistryChange,
  type ShaderProgramMode,
} from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

export type PickupBurstKind =
  | "key"
  | "hand-torch"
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

type PickupBurstMotion =
  | "wings"
  | "brand"
  | "buckshot"
  | "helix"
  | "mirror"
  | "vortex"
  | "iris"
  | "bind"
  | "restore"
  | "freeze"
  | "shield"
  | "shockwave"
  | "reveal"
  | "fountain"
  | "swarm"
  | "drag"
  | "eruption"
  | "collapse";

type PickupSparkShape =
  | "diamond"
  | "droplet"
  | "crystal"
  | "orb"
  | "splinter"
  | "compass"
  | "rune"
  | "thorn"
  | "clock"
  | "flame"
  | "void";

interface PickupBurstProfile {
  motion: PickupBurstMotion;
  shape: PickupSparkShape;
  duration: number;
  ringStart: number;
  ringEnd: number;
  ringPeakOpacity: number;
  echoPeakOpacity: number;
  sparkPeakOpacity: number;
  pointSize: number;
  rootLift: number;
  ringTilt: number;
  echoTilt: number;
  ringSpin: number;
  echoDelay: number;
}

interface PickupBurstSlot {
  root: THREE.Group;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  echo: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  sparks: THREE.Points | THREE.Sprite;
  sparkPositionAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute;
  active: boolean;
  age: number;
  originY: number;
  profile: PickupBurstProfile;
  inward?: boolean;
}

export const BURST_COLORS: Readonly<Record<PickupBurstKind, number>> = {
  key: 0xc9b97b,
  "hand-torch": 0xffb558,
  resolve: 0xed4562,
  "time-freeze": 0x72e7ef,
  "luminous-ward": 0xffc656,
  "annihilation-pulse": 0xff5d86,
  "cull-brand": 0xff7a3a,
  shotgun: 0x8aa0b4,
  "phoenix-egg": 0xff9a3a,
  map: 0xd5bd7a,
  mobility: 0x72d45f,
  clarity: 0xa8d8ef,
  "swarm-curse": 0xdb344e,
  "slow-curse": 0x9694cf,
  "frenzy-curse": 0xc45a1a,
  "gloom-curse": 0x8967ca,
  "mirror-curse": 0x7ec8e8,
  "spin-curse": 0xc07ae0,
};

// The silhouettes and timing are authored in pairs. Ring radii stay below
// one metre even at the end of the burst, inside normal pickup reach.
function burst(
  motion: PickupBurstMotion,
  shape: PickupSparkShape,
  duration: number,
  radius: number,
  lift: number,
  tilt: number,
  spin: number,
  pointSize: number,
): PickupBurstProfile {
  return {
    motion,
    shape,
    duration,
    ringStart: 0.48,
    ringEnd: radius / 0.34,
    ringPeakOpacity: 0.54,
    echoPeakOpacity: 0.32,
    sparkPeakOpacity: 0.9,
    pointSize,
    rootLift: lift,
    ringTilt: tilt,
    echoTilt: -tilt,
    ringSpin: spin,
    echoDelay: 0.16,
  };
}

export const BURST_PROFILES: Readonly<Record<PickupBurstKind, PickupBurstProfile>> = {
  key: {
    ...burst("bind", "diamond", 0.48, 0.765, 0.26, 0, 0.72, 0.055),
    ringPeakOpacity: 0.44,
    echoPeakOpacity: 0.16,
    sparkPeakOpacity: 0.76,
    echoDelay: 0.14,
  },
  resolve: burst("restore", "droplet", 0.63, 0.58, 0.32, 0.19, 1.4, 0.106),
  "time-freeze": burst("freeze", "crystal", 0.72, 0.88, 0.14, 0.07, -1.3, 0.126),
  "luminous-ward": burst("shield", "diamond", 0.74, 0.74, 0.24, 0.89, 2.7, 0.101),
  "annihilation-pulse": burst("shockwave", "splinter", 0.49, 0.99, 0.08, 0, 2.8, 0.125),
  "cull-brand": burst("brand", "thorn", 0.58, 0.67, 0.23, 0.47, -3.6, 0.134),
  shotgun: burst("buckshot", "splinter", 0.42, 0.72, 0.09, 0.18, 0.45, 0.09),
  "phoenix-egg": burst("wings", "flame", 0.79, 0.79, 0.26, 0.35, 2.3, 0.145),
  "hand-torch": burst("fountain", "flame", 0.47, 0.46, 0.14, 0.14, 1.9, 0.091),
  map: burst("reveal", "compass", 0.68, 0.94, 0.19, 0.04, 0.5, 0.136),
  mobility: burst("helix", "orb", 0.5, 0.71, 0.28, 0.56, 4.3, 0.088),
  clarity: burst("iris", "rune", 0.73, 0.82, 0.21, 0.82, -1.6, 0.128),
  "swarm-curse": burst("swarm", "thorn", 0.7, 0.7, 0.22, 0.42, -3.8, 0.11),
  "slow-curse": burst("drag", "clock", 0.84, 0.84, 0.08, 0.07, -0.65, 0.139),
  "frenzy-curse": burst("eruption", "flame", 0.53, 0.78, 0.24, 0.31, 4.5, 0.133),
  "gloom-curse": burst("collapse", "void", 0.71, 0.78, 0.14, 0.48, -3.7, 0.125),
  "mirror-curse": burst("mirror", "crystal", 0.7, 0.85, 0.22, 0.63, -2.1, 0.12),
  "spin-curse": burst("vortex", "orb", 0.71, 0.81, 0.31, 0.72, 5.8, 0.103),
};

export const SPARK_SHAPE_ID: Readonly<Record<PickupSparkShape, number>> = {
  diamond: 0,
  droplet: 1,
  crystal: 2,
  orb: 3,
  splinter: 4,
  compass: 5,
  rune: 6,
  thorn: 7,
  clock: 8,
  flame: 9,
  void: 10,
};

// One small, linear alpha atlas per pool. GL points and GPU instanced sprites
// sample the same contours, including the dark centre of hollow symbols.
export const SPARK_SHAPES = Object.keys(SPARK_SHAPE_ID) as PickupSparkShape[];

// The shape masks are immutable. Only the texture handle belongs to a floor.
let sparkPixels: Uint8Array<ArrayBuffer> | undefined;
function paintSparkAtlas(size: number, width: number) {
  const data = new Uint8Array(width * size);
  const fade = (d: number, inner: number, outer: number) =>
    1 - THREE.MathUtils.smoothstep(d, inner, outer);
  for (const shape of SPARK_SHAPES) {
    const offset = size * SPARK_SHAPE_ID[shape];
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5) / size - 0.5,
          y = (j + 0.5) / size - 0.5;
        const a = Math.abs(x),
          b = Math.abs(y),
          d = Math.hypot(x, y);
        const ring = fade(Math.abs(d - 0.29), 0.018, 0.078);
        const cross = fade(Math.min(a, b), 0.012, 0.052);
        let mask: number;
        switch (shape) {
          case "diamond":
            mask = fade(d, 0, 0.5) ** 2;
            break;
          case "droplet":
            mask = fade(Math.hypot(x * (1.5 - y), y - 0.07), 0.1, 0.36);
            break;
          case "crystal":
            mask = Math.max(fade(a * 2 + b, 0.07, 0.45), cross * 0.73);
            break;
          case "orb":
            mask = Math.max(0.72 * ring, fade(d, 0.04, 0.24));
            break;
          case "splinter":
            mask = fade(Math.hypot(4 * x, y), 0.06, 0.47);
            break;
          case "compass":
            mask = Math.max(ring * 0.75, cross);
            break;
          case "rune":
            mask = Math.max(
              fade(Math.abs(a + b - 0.32), 0.02, 0.08),
              fade(Math.abs(x + 0.35 * y), 0.015, 0.06),
            );
            break;
          case "thorn":
            mask = Math.max(cross, fade(Math.abs(a - b), 0, 0.053) * 0.8);
            break;
          case "clock":
            mask = Math.max(
              ring,
              d < 0.29 && (y < 0 || x > 0) ? fade(Math.min(a, Math.abs(x - y)), 0.015, 0.055) : 0,
            );
            break;
          case "flame":
            mask = fade(
              Math.hypot((x + 0.054 * Math.sin(10 * y)) * (1.7 - y), y - 0.05),
              0.09,
              0.41,
            );
            break;
          case "void":
            mask = ring;
            break;
        }
        data[j * width + offset + i] = Math.round(255 * mask * fade(d, 0.33, 0.485));
      }
  }
  return data;
}

function createSparkAtlas(): THREE.DataTexture {
  const size = 48;
  const width = size * SPARK_SHAPES.length;
  sparkPixels ??= paintSparkAtlas(size, width);
  const atlas = new THREE.DataTexture(sparkPixels, width, size, THREE.RedFormat);
  atlas.magFilter = atlas.minFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}

const SPARK_COUNT = 36;
const MOTE_COUNT = 7;
const SPARK_CORE_LIGHT = new THREE.Color(0xffffff);

/** ShaderProgramMode factory id for pickup burst spark particles. */
export const PICKUP_BURST_SPARKS_SHADER_FACTORY_ID = "pickup-burst-sparks";

/** Register (or refresh) dual-mode support on the active shader program registry. */
export function registerPickupBurstSparksShaderFactory(
  registry = getShaderProgramModeRegistry(),
): void {
  registry.register({
    id: PICKUP_BURST_SPARKS_SHADER_FACTORY_ID,
    supports: ["glsl", "tsl"],
  });
}

registerPickupBurstSparksShaderFactory();
onShaderProgramModeRegistryChange(registerPickupBurstSparksShaderFactory);

export type PickupSparkUniforms = {
  uColor: { value: THREE.Color };
  uCoreColor: { value: THREE.Color };
  uOpacity: { value: number };
  uPointSize: { value: number };
  uShape: { value: number };
  uTime: { value: number };
  uIntensity: { value: number };
};

export type PickupSparkMaterial = (THREE.ShaderMaterial | PointsNodeMaterial) & {
  uniforms: PickupSparkUniforms;
};

function createSparkMaterialGlsl(atlas: THREE.DataTexture): PickupSparkMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: new THREE.Color(BURST_COLORS.key) },
        uCoreColor: { value: new THREE.Color(0xffffff) },
        uOpacity: { value: 0 },
        uPointSize: { value: BURST_PROFILES.key.pointSize },
        uShape: { value: SPARK_SHAPE_ID.diamond },
        uTime: { value: 0 },
        uIntensity: { value: 1.18 },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uPointSize;
      uniform float uHalfHeight;
      uniform float uTime;
      varying float vSeed;
      varying float vPulse;
      #include <fog_pars_vertex>

      void main() {
        vSeed = aSeed;
        float phase = aSeed * 6.2831853;
        vPulse = 0.84 + 0.16 * sin(uTime * (1.2 + aSeed * 0.8) + phase);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(
          uPointSize * (0.72 + aSeed * 0.34) * (uHalfHeight / max(0.55, -mvPosition.z)),
          2.0,
          42.0
        );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      uniform float uOpacity;
      uniform float uShape;
      uniform float uIntensity;
      varying float vSeed;
      varying float vPulse;
      #include <fog_pars_fragment>

      void main() {
        vec2 uv = gl_PointCoord;
        float d = length(uv - 0.5);
        float edge = texture2D(uAtlas, vec2((uShape + uv.x) / ${SPARK_SHAPES.length}.0, uv.y)).r;
        float core = 1.0 - smoothstep(0.02, 0.2, d);
        float halo = 1.0 - smoothstep(0.12, 0.5, d);
        vec3 sparkColor = mix(uColor, uCoreColor, core * 0.82);
        sparkColor += uCoreColor * halo * (0.08 + vPulse * 0.12);
        sparkColor *= uIntensity;
        float alpha = edge * uOpacity * (0.84 + vPulse * 0.16);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(sparkColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        #include <premultiplied_alpha_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
    fog: true,
  });
  // Match PointsNodeMaterial size attenuation at the active render resolution.
  const dimensions = new THREE.Vector2();
  const halfHeight = { value: 0 };
  material.uniforms.uHalfHeight = halfHeight;
  material.onBeforeRender = (renderer) => {
    halfHeight.value = renderer.getDrawingBufferSize(dimensions).y * 0.5;
  };
  material.uniforms.uAtlas = { value: atlas };
  material.userData.shaderProgramMode = "glsl";
  material.userData.pickupBurstSparks = true;
  material.userData.sparkPrimitive = "points";
  return material as PickupSparkMaterial;
}

function createSparkObject(
  atlas: THREE.DataTexture,
  positionAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute,
  seedAttribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute,
  mode: ShaderProgramMode,
): THREE.Points | THREE.Sprite {
  if (mode === "tsl") {
    const build = requireTslBuilder<typeof import("./PickupBurstPool.tsl").createSparkMaterialTsl>(
      PICKUP_BURST_SPARKS_SHADER_FACTORY_ID,
    );
    const material = build(
      atlas,
      positionAttribute as THREE.InstancedBufferAttribute,
      seedAttribute as THREE.InstancedBufferAttribute,
    );
    const sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
    sprite.name = "Pickup rising sparks";
    sprite.count = SPARK_COUNT;
    // Spark offsets only exist in the node graph, so the origin-quad bounds
    // would cull the burst as soon as the pickup nears the screen edge.
    sprite.frustumCulled = false;
    sprite.userData.sparkPrimitive = "sprite";
    return sprite;
  }

  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", positionAttribute);
  sparkGeometry.setAttribute("aSeed", seedAttribute);
  return new THREE.Points(sparkGeometry, createSparkMaterialGlsl(atlas));
}

// Reuse the buffer for an interrupted, revolving rim. The echo shares its geometry.
function etchRing(geometry: THREE.RingGeometry, profile: PickupBurstProfile): void {
  const vertices = geometry.getAttribute("position");
  const colors = geometry.getAttribute("color");
  const facets = [0, 3, 6, 8, 12, 4, 4, 5, 12, 7, 3][SPARK_SHAPE_ID[profile.shape]]!;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      y = vertices.getY(i);
    const radius = Math.hypot(x, y);
    const sweep = Math.cos(facets * Math.atan2(y, x));
    const weight = THREE.MathUtils.smoothstep(sweep, -0.84, -0.24);
    const line = 1 - THREE.MathUtils.smoothstep(Math.abs(radius - 0.28), 0, 0.047);
    const ticks = THREE.MathUtils.smoothstep(sweep, 0.72, 1);
    const alpha =
      facets === 0
        ? 1 - THREE.MathUtils.smoothstep(Math.abs(radius - 0.28), 0, 0.06)
        : weight * line * (0.66 + ticks * 0.34);
    colors.setXYZW(i, 1, 1, 1, alpha);
  }
  colors.needsUpdate = true;
}

function createSlot(
  index: number,
  mode: ShaderProgramMode,
  atlas: THREE.DataTexture,
): PickupBurstSlot {
  const root = new THREE.Group();
  root.name = `Pooled pickup burst ${index + 1}`;
  root.visible = false;

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: BURST_COLORS.key,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  // A transparent inner and outer rim works in both renderers without a texture.
  const ringGeometry = new THREE.RingGeometry(0.22, 0.34, 96, 6);
  const vertices = ringGeometry.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(vertices.count * 4), 4);
  ringGeometry.setAttribute("color", colors);
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.name = "Pickup expanding ring";
  // Pickup FX is spawned at the loot site near the camera.
  ring.frustumCulled = false;

  const echoMaterial = ringMaterial.clone();
  echoMaterial.opacity = 0;
  const echo = new THREE.Mesh(ringGeometry, echoMaterial);
  echo.name = "Pickup secondary echo ring";
  // Secondary echo shares the pickup burst origin.
  echo.frustumCulled = false;

  const positions = new Float32Array(SPARK_COUNT * 3);
  const seeds = new Float32Array(SPARK_COUNT);
  for (let particle = 0; particle < SPARK_COUNT; particle += 1) {
    seeds[particle] = (particle * 0.6180339887 + index * 0.137) % 1;
  }
  const positionAttribute =
    mode === "tsl"
      ? new THREE.InstancedBufferAttribute(positions, 3)
      : new THREE.BufferAttribute(positions, 3);
  const seedAttribute =
    mode === "tsl"
      ? new THREE.InstancedBufferAttribute(seeds, 1)
      : new THREE.BufferAttribute(seeds, 1);
  const sparks = createSparkObject(atlas, positionAttribute, seedAttribute, mode);
  sparks.name = "Pickup rising sparks";
  // Rising sparks are short-lived camera-near VFX.
  sparks.frustumCulled = false;
  sparks.renderOrder = 5;

  root.add(ring, echo, sparks);
  return {
    root,
    ring,
    echo,
    sparks,
    sparkPositionAttribute: positionAttribute,
    active: false,
    age: 0,
    originY: 0,
    profile: BURST_PROFILES.key,
  };
}

function writeSparkPositions(slot: PickupBurstSlot, progress: number): void {
  const attr = slot.sparkPositionAttribute;
  const motion = slot.profile.motion;
  for (let particle = 0; particle < attr.count; particle += 1) {
    const seed = (particle * 0.6180339887) % 1;
    const angle = (particle / attr.count) * Math.PI * 2 + seed * 0.72;
    const wave = Math.sin(progress * Math.PI);
    const wobble = Math.sin(progress * 8 + seed * Math.PI * 2);
    let x = 0;
    let y = 0.08;
    let z = 0;

    switch (motion) {
      case "brand": {
        const spoke = ((particle % 5) * Math.PI * 2) / 5 + progress * 1.35;
        const radius = 0.08 + (0.36 + seed * 0.47) * (1 - progress);
        x = Math.cos(spoke) * radius;
        z = Math.sin(spoke) * radius;
        y = 0.05 + wave * (0.16 + 0.45 * seed);
        break;
      }
      case "buckshot": {
        const radius = 0.05 + Math.sqrt(progress) * (0.42 + seed * 0.5);
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        y = 0.04 + wave * (0.24 + seed * 0.5) - 0.16 * progress;
        break;
      }
      case "wings":
      case "mirror": {
        const side = particle % 2 === 0 ? -1 : 1;
        const feather = Math.floor(particle / 2) / 18;
        const fire = motion === "wings";
        x = side * (0.11 + feather * 0.75) * (fire ? wave : 1 - progress);
        y = 0.06 + feather * (fire ? 0.7 : 0.54) + wave * (fire ? 0.47 : 0.19);
        z = Math.cos(feather * 8 + progress * 5) * (fire ? 0.19 : 0.42);
        break;
      }
      case "helix":
      case "vortex": {
        const lift = (particle % 12) / 12;
        const spiral = motion === "helix";
        const theta =
          lift * 4 + (Math.floor(particle / 12) * Math.PI * 2) / 3 + progress * (spiral ? 6 : -8);
        const radius = spiral ? 0.34 * wave + 0.08 : (0.23 + 0.66 * lift) * (1 - progress);
        x = Math.cos(theta) * radius;
        z = Math.sin(theta) * radius;
        y = 0.04 + lift * 0.56 + progress * 0.47;
        break;
      }
      case "iris": {
        const radius = 0.2 + wave * 0.57;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        y = 0.28 + wave * 0.2 + Math.sin(3 * angle + progress * 6) * 0.14;
        break;
      }
      case "bind": {
        const radius = 0.08 + progress * (0.44 + seed * 0.28);
        x = Math.cos(angle + progress * 0.55) * radius;
        z = Math.sin(angle + progress * 0.55) * radius;
        y = 0.04 + wave * (0.16 + seed * 0.28) + progress * 0.18;
        break;
      }
      case "restore": {
        const radius = 0.12 + wave * (0.28 + seed * 0.28);
        x = Math.cos(angle + progress * 1.4) * radius;
        z = Math.sin(angle + progress * 1.4) * radius;
        y = 0.08 + progress * (0.59 + seed * 0.48);
        break;
      }
      case "freeze": {
        const staggered = THREE.MathUtils.clamp(progress * 1.12 - seed * 0.1, 0, 1);
        const radius = 0.12 + staggered * (0.54 + seed * 0.35);
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        y = 0.85 - staggered * (0.72 + seed * 0.38) + wobble * 0.04;
        break;
      }
      case "shield": {
        const radius = 0.24 + progress * (0.43 + seed * 0.24);
        const orbit = angle + progress * (2.2 + seed * 1.4);
        x = Math.cos(orbit) * radius;
        z = Math.sin(orbit) * radius;
        y = 0.28 + progress * 0.78 + Math.sin(orbit * 2) * (0.12 + wave * 0.2);
        break;
      }
      case "shockwave": {
        const radius = 0.1 + progress * (0.88 + seed * 0.33);
        x = Math.cos(angle + seed * progress) * radius;
        z = Math.sin(angle + seed * progress) * radius;
        y = 0.12 + wave * (0.28 + seed * 0.32) - progress * 0.06;
        break;
      }
      case "reveal": {
        const arm = particle % 4;
        const direction = arm * (Math.PI / 2);
        const distance = 0.12 + progress * (0.64 + seed * 0.29);
        const lateral = Math.sin(seed * 17 + progress * 4) * 0.12 * wave;
        x = Math.cos(direction) * distance + Math.cos(direction + Math.PI / 2) * lateral;
        z = Math.sin(direction) * distance + Math.sin(direction + Math.PI / 2) * lateral;
        y = 0.12 + wave * 0.36 + (particle % 3) * 0.055;
        break;
      }
      case "fountain": {
        const radius = 0.08 + progress * (0.52 + seed * 0.48);
        x = Math.cos(angle + progress * 1.8) * radius;
        z = Math.sin(angle + progress * 1.8) * radius;
        y = 0.08 + wave * (0.54 + seed * 0.39) - progress * 0.12;
        break;
      }
      case "swarm": {
        const radius = 0.16 + progress * (0.43 + seed * 0.32);
        const orbit = angle + progress * (3.8 + seed * 3.2);
        x = Math.cos(orbit) * radius;
        z = Math.sin(orbit) * radius;
        y = 0.24 + wave * 0.52 + wobble * (0.14 + seed * 0.1);
        break;
      }
      case "drag": {
        const radius = 0.76 * (1 - progress) + 0.12 + seed * 0.2;
        x = Math.cos(angle - progress * 0.45) * radius;
        z = Math.sin(angle - progress * 0.45) * radius;
        y = 1.1 * (1 - progress) + progress * 0.35 - progress * (0.12 + seed * 0.16);
        break;
      }
      case "eruption": {
        const radius = 0.08 + progress * (0.42 + seed * 0.43);
        x = Math.cos(angle + wobble * 0.16) * radius;
        z = Math.sin(angle + wobble * 0.16) * radius;
        y = 0.08 + wave * (0.55 + seed * 0.55) + progress * 0.4;
        break;
      }
      case "collapse": {
        const radius = 0.94 * (1 - progress) + 0.05 + seed * 0.12;
        const orbit = angle - progress * (2.4 + seed * 1.6);
        x = Math.cos(orbit) * radius;
        z = Math.sin(orbit) * radius;
        y = 0.55 * (1 - progress) + wobble * 0.1 + progress * 0.2;
        break;
      }
    }

    attr.setXYZ(particle, x, y, z);
  }
  attr.needsUpdate = true;
}

export class PickupBurstPool {
  readonly root = new THREE.Group();
  private readonly atlas = createSparkAtlas();
  private readonly slots: PickupBurstSlot[];

  constructor(capacity = 4, mode?: ShaderProgramMode) {
    registerPickupBurstSparksShaderFactory();
    const registry = getShaderProgramModeRegistry();
    const resolved = mode ?? registry.mode;
    registry.require(PICKUP_BURST_SPARKS_SHADER_FACTORY_ID, resolved);
    this.root.name = "Pickup burst pool";
    this.root.userData.shaderProgramMode = resolved;
    this.root.userData.pickupBurstSparksFactoryId = PICKUP_BURST_SPARKS_SHADER_FACTORY_ID;
    this.slots = Array.from({ length: Math.max(1, capacity) }, (_, index) =>
      createSlot(index, resolved, this.atlas),
    );
    this.root.add(...this.slots.map((slot) => slot.root));
  }

  get activeCount(): number {
    return this.slots.filter((slot) => slot.active).length;
  }

  trigger(position: THREE.Vector3Like, kind: PickupBurstKind, colorOverride?: number): void {
    const slot = this.slots.find((candidate) => !candidate.active) ?? this.slots[0]!;
    const profile = BURST_PROFILES[kind];
    const color = colorOverride ?? BURST_COLORS[kind];
    slot.inward = false;
    slot.ring.visible = slot.echo.visible = true;
    if (slot.sparks instanceof THREE.Points) slot.sparks.geometry.setDrawRange(0, SPARK_COUNT);
    else slot.sparks.count = SPARK_COUNT;
    slot.active = true;
    slot.age = 0;
    slot.originY = position.y;
    slot.profile = profile;
    slot.root.visible = true;
    slot.root.position.copy(position);
    slot.root.rotation.set(0, position.x * 0.17 + position.z * 0.11, 0);
    etchRing(slot.ring.geometry, profile);
    slot.root.scale.setScalar(1);
    slot.root.userData.pickupBurstKind = kind;
    slot.root.userData.pickupBurstMotion = profile.motion;
    slot.root.userData.pickupSparkShape = profile.shape;

    slot.ring.material.color.setHex(color);
    slot.ring.material.opacity = profile.ringPeakOpacity;
    slot.ring.rotation.set(-Math.PI / 2 + profile.ringTilt, 0, 0);
    slot.ring.scale.setScalar(profile.ringStart);

    slot.echo.material.color.setHex(color).offsetHSL(0, -0.08, 0.14);
    slot.echo.material.opacity = 0;
    slot.echo.rotation.set(-Math.PI / 2 + profile.echoTilt, 0, Math.PI / 4);
    slot.echo.scale.setScalar(profile.ringStart * 0.72);

    const uniforms = (slot.sparks.material as PickupSparkMaterial).uniforms;
    uniforms.uColor.value.setHex(color);
    uniforms.uCoreColor.value.setHex(color).lerp(SPARK_CORE_LIGHT, 0.72);
    uniforms.uOpacity.value = profile.sparkPeakOpacity;
    uniforms.uPointSize.value = profile.pointSize;
    uniforms.uShape.value = SPARK_SHAPE_ID[profile.shape];
    uniforms.uTime.value = 0;
    uniforms.uIntensity.value = 1.18;
    writeSparkPositions(slot, 0);
  }

  // Reuse the prewarmed spark atlas and position buffer. Seven embers trail
  // the object down to the player, without a floor ring or a second emitter.
  attract(player: THREE.Vector3Like, aim: THREE.Vector3Like, tint: number) {
    const slot = this.slots.find((candidate) => !candidate.active) ?? this.slots[0]!;
    slot.active = slot.inward = slot.root.visible = true;
    slot.age = 0;
    slot.ring.visible = slot.echo.visible = false;
    slot.root.scale.setScalar(1);
    slot.root.position.copy(player);
    slot.root.rotation.set(
      Math.asin(THREE.MathUtils.clamp(aim.y, -1, 1)),
      Math.atan2(-aim.x, -aim.z),
      0,
      "YXZ",
    );
    if (slot.sparks instanceof THREE.Points) slot.sparks.geometry.setDrawRange(0, MOTE_COUNT);
    else slot.sparks.count = MOTE_COUNT;
    const uniforms = (slot.sparks.material as PickupSparkMaterial).uniforms;
    uniforms.uColor.value.setHex(tint);
    uniforms.uCoreColor.value.setHex(tint).lerp(SPARK_CORE_LIGHT, 0.22);
    uniforms.uShape.value = SPARK_SHAPE_ID.orb;
    uniforms.uIntensity.value = 1.34;
    uniforms.uPointSize.value = 0.012;
  }

  update(delta: number, viewer?: THREE.Vector3Like): void {
    const safeDelta = Math.max(0, Number.isFinite(delta) ? delta : 0);
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += safeDelta;
      if (slot.inward) {
        if (viewer) slot.root.position.copy(viewer);
        const u = (slot.sparks.material as PickupSparkMaterial).uniforms;
        const t = Math.min(1, slot.age / 0.32);
        u.uTime.value = slot.age;
        u.uOpacity.value = 0.8 * (1 - t * t);
        for (let i = 0; i < MOTE_COUNT; i++) {
          const a = i * 2.4;
          const s = THREE.MathUtils.smoothstep(t, i * 0.025, 0.78 + i * 0.036);
          const r = (1 - s) * (0.08 + i * 0.023);
          slot.sparkPositionAttribute.setXYZ(
            i,
            Math.cos(a) * r + 0.045,
            -0.19 + Math.sin(a) * r * 0.54 - 0.04 * s,
            -0.67 + 0.55 * s,
          );
        }
        slot.sparkPositionAttribute.needsUpdate = true;
        if (t === 1) slot.active = slot.root.visible = false;
        continue;
      }
      const profile = slot.profile;
      const progress = THREE.MathUtils.clamp(slot.age / profile.duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const ringScale = THREE.MathUtils.lerp(profile.ringStart, profile.ringEnd, eased);
      const echoProgress = THREE.MathUtils.clamp(
        (progress - profile.echoDelay) / Math.max(0.001, 1 - profile.echoDelay),
        0,
        1,
      );

      slot.root.position.y = slot.originY + profile.rootLift * eased;
      slot.ring.scale.setScalar(ringScale);
      slot.ring.rotation.z += safeDelta * profile.ringSpin;
      slot.ring.material.opacity = Math.pow(1 - progress, 1.15) * profile.ringPeakOpacity;

      slot.echo.scale.setScalar(
        THREE.MathUtils.lerp(profile.ringStart * 0.72, profile.ringEnd * 0.86, echoProgress),
      );
      slot.echo.rotation.z -= safeDelta * profile.ringSpin * 0.72;
      slot.echo.material.opacity =
        Math.sin(echoProgress * Math.PI) * profile.echoPeakOpacity * (1 - progress * 0.35);

      const uniforms = (slot.sparks.material as PickupSparkMaterial).uniforms;
      uniforms.uOpacity.value = Math.pow(1 - progress, 0.82) * profile.sparkPeakOpacity;
      uniforms.uPointSize.value = profile.pointSize * (1 - progress * 0.22);
      uniforms.uTime.value = slot.age;
      writeSparkPositions(slot, progress);

      if (progress < 1) continue;
      slot.active = false;
      slot.root.visible = false;
    }
  }

  setWarmupVisible(visible: boolean, position: THREE.Vector3Like): void {
    for (const slot of this.slots) {
      if (slot.active) continue;
      slot.root.position.copy(position);
      slot.root.scale.setScalar(0.001);
      slot.ring.material.opacity = 0;
      slot.echo.material.opacity = 0;
      (slot.sparks.material as PickupSparkMaterial).uniforms.uOpacity.value = 0;
      slot.root.visible = visible;
    }
  }

  dispose(): void {
    this.atlas.dispose();
    for (const slot of this.slots) {
      slot.ring.geometry.dispose();
      slot.ring.material.dispose();
      slot.echo.material.dispose();
      if (slot.sparks instanceof THREE.Points) slot.sparks.geometry.dispose();
      const sparkMaterial = slot.sparks.material;
      if (Array.isArray(sparkMaterial)) {
        for (const entry of sparkMaterial) entry.dispose();
      } else {
        sparkMaterial.dispose();
      }
    }
    this.root.clear();
  }
}
