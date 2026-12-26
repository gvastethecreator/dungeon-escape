import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";

import { MOBILITY_BOOST_DURATION_SECONDS } from "../game/MobilityBoost";
import { addPointSpriteUv } from "./pointSpriteUv";

export interface MobilityBoostViewer {
  x: number;
  y: number;
  z: number;
}

/** Two low, broken plumes of sand along the direction of travel. */
export const MOBILITY_DUST_COUNT = 56;

const DUST_COLOR = 0xc49864;
const DUST_COLOR_HOT = 0xffdba3;

export function createMobilityDustTexture(size = 40): THREE.Texture {
  const resolution = Math.max(8, Math.trunc(size));

  const data = new Uint8Array(resolution * resolution * 4);
  const half = (resolution - 1) * 0.5;
  for (let y = 0; y < resolution; y += 1) {
    for (let x = 0; x < resolution; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const core = Math.max(0, 1 - dist);
      const alpha =
        dist >= 1
          ? 0
          : Math.pow(core, 1.25) *
            (0.61 +
              0.14 * Math.sin(11 * dx + 4 * dy + Math.sin(8 * dy) * 3) +
              0.23 * ((Math.sin(x * 45.31 + y * 17.37) * 741.59) % 1));
      const i = (y * resolution + x) * 4;
      const glow = 0.7 + core * 0.3;
      data[i] = Math.round(255 * glow);
      data[i + 1] = Math.round(255 * glow);
      data[i + 2] = Math.round(232 * glow);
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

interface DustSeed {
  phase: number;
  radius: number;
  height: number;
  fall: number;
  swirl: number;

  lateral: number;
}

export class MobilityBoostVfx {
  readonly root = new THREE.Group();
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly texture: THREE.Texture;
  private readonly positions: Float32Array;
  private readonly seeds: DustSeed[];
  private buffersActive = false;
  private wasActive = false;
  private activationAge = 0;
  private readonly hotColor = new THREE.Color(DUST_COLOR_HOT);
  private disposed = false;

  constructor(
    count = MOBILITY_DUST_COUNT,
    private readonly textureSink?: SceneTextureSink,
  ) {
    const particleCount = Math.max(16, Math.trunc(count));
    this.root.name = "Mobility boost draught field";
    this.texture = createMobilityDustTexture();
    this.textureSink?.register(this.texture);
    this.positions = new Float32Array(particleCount * 3);
    this.seeds = Array.from({ length: particleCount }, (_, index) => {
      const seed = (index * 0.6180339887) % 1;
      return {
        phase: seed * Math.PI * 2,
        radius: 0.28 + seed * 1.15,
        height: 0.35 + ((index * 0.37) % 1) * 1.85,
        fall: 0.55 + seed * 0.95,
        swirl: 0.35 + ((index * 0.19) % 1) * 1.1,

        lateral: 0.12 + seed * 0.28,
      };
    });

    for (let index = 0; index < particleCount; index += 1) {
      this.positions[index * 3] = 0;
      this.positions[index * 3 + 1] = -1000;
      this.positions[index * 3 + 2] = 0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    addPointSpriteUv(geometry);
    geometry.setDrawRange(0, particleCount);

    this.dust = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: this.texture,
        color: DUST_COLOR,
        size: 0.09,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    this.dust.name = "Mobility draught motes";
    // Player-relative dust; cull would drop the active draught cue.
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 4;
    this.root.add(this.dust);
    this.update(0, 0, { x: 0, y: 1.5, z: 0 }, 0);
  }

  update(
    remaining: number,
    elapsed: number,
    viewer: MobilityBoostViewer,
    delta: number,
    direction?: THREE.Vector2,
    speed = 0,
  ): void {
    const active = remaining > 0.0001;
    const safeDelta = Math.max(0, Number.isFinite(delta) ? delta : 0);
    if (active) {
      if (!this.wasActive) this.activationAge = 0;
      this.activationAge += safeDelta;
    } else {
      this.activationAge = 0;
    }
    this.wasActive = active;
    const life = THREE.MathUtils.clamp(remaining / MOBILITY_BOOST_DURATION_SECONDS, 0, 1);
    // The pickup now grows into the field instead of appearing at full density
    // on its first frame. The final second still settles before expiration.
    const enter = THREE.MathUtils.smoothstep(this.activationAge, 0, 0.48);
    const exit = THREE.MathUtils.smoothstep(life, 0, 0.12);
    const intensity = enter * exit;

    if (!active && !this.buffersActive) {
      this.dust.material.opacity = 0;
      this.dust.material.size = 0.02;
      this.dust.visible = true;
      return;
    }

    this.buffersActive = active || intensity > 0.001;
    const count = this.seeds.length;
    const dx = direction?.x ?? 0,
      dz = direction?.y ?? 1,
      wind = Math.min(1, speed / 9);
    const pulse = 0.94 + Math.sin(elapsed * 5.2) * 0.06;

    for (let index = 0; index < count; index += 1) {
      const seed = this.seeds[index]!;
      const cycle = 0.78 + seed.phase * 0.14;
      const local = (elapsed * seed.fall + seed.phase * 3.1) % cycle;
      const t = local / cycle;
      const i3 = index * 3;
      if (!active || intensity < 0.001) {
        this.positions[i3] = 0;
        this.positions[i3 + 1] = -1000;
        this.positions[i3 + 2] = 0;
        continue;
      }
      const side = index % 2 === 0 ? 1 : -1;
      const lift = Math.sin(Math.PI * t);
      const offset =
        side *
        (0.43 +
          seed.radius * 0.53 +
          t * seed.lateral +
          0.16 * Math.sin(seed.phase + elapsed * seed.swirl));
      const reach = 3.06 - 3.78 * t;
      this.positions[i3] = viewer.x + offset * dz + reach * dx;
      this.positions[i3 + 1] = viewer.y - 1.73 + lift * seed.height * (0.14 + 0.29 * wind);
      this.positions[i3 + 2] = viewer.z - offset * dx + reach * dz;
    }

    const positionAttr = this.dust.geometry.getAttribute("position");
    if (positionAttr) positionAttr.needsUpdate = true;

    this.dust.material.opacity = THREE.MathUtils.clamp(
      (0.169 + 0.16 * wind) * intensity * pulse,
      0,
      0.72,
    );
    this.dust.material.size = 0.19 + 0.59 * intensity * wind;
    this.dust.material.color.setHex(DUST_COLOR).lerp(this.hotColor, 0.28 * intensity);
    this.dust.visible = true;
  }

  setWarmupVisible(visible: boolean, position: MobilityBoostViewer = { x: 0, y: 1.5, z: 0 }): void {
    if (visible) {
      this.update(MOBILITY_BOOST_DURATION_SECONDS, 0.5, position, 0);
      this.dust.material.opacity = 0.001;
      this.dust.material.size = 0.02;
      return;
    }
    this.update(0, 0, position, 0);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.textureSink?.unregister(this.texture);
    this.dust.geometry.dispose();
    this.dust.material.dispose();
    this.texture.dispose();
    this.root.clear();
  }
}
