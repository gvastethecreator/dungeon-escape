import * as THREE from "three";
import type { ViewmodelMotion } from "./FirstPersonMotion";
import { STRIKES, type ActiveStrike, type ArsenalState, type WeaponId } from "../game/Arsenal";

/**
 * Sprite viewmodel for fists, kick and the chest weapons (Cozy Studio strips in
 * /assets/sprites/weapons). Frames come from the strip; the punch, lunge and
 * recoil motion on top is procedural so every strike reads at any frame rate.
 * The pump shotgun keeps its 3D viewmodel.
 */

type SpriteWeapon = Exclude<WeaponId, "fists" | "shotgun">;

interface StripLayout {
  readonly url: string;
  readonly frames: number;
  /** Plane center in screen-half units (-1 left, 1 right). */
  readonly x: number;
  /** Plane height as a fraction of the screen height. */
  readonly height: number;
  /** Frames shown while idle, alternating with the breath. */
  readonly idle: readonly number[];
  /** Frames from contact to rest, spread over the rest of the cooldown. */
  readonly follow: readonly number[];
  /** Frame held during the windup. */
  readonly windup: number;
}

const FRAME_ASPECT = 256 / 288;
const DEPTH = 0.3;

const STRIPS: Readonly<Record<SpriteWeapon, StripLayout>> = {
  cleaver: {
    url: "/assets/sprites/weapons/cleaver.webp",
    frames: 8,
    x: 0.5,
    height: 0.82,
    idle: [0, 1],
    windup: 2,
    follow: [3, 4, 5, 6, 7],
  },
  sword: {
    url: "/assets/sprites/weapons/sword.webp",
    frames: 8,
    x: 0.34,
    height: 0.95,
    idle: [0, 1],
    windup: 2,
    follow: [3, 4, 5, 6, 7],
  },
  mace: {
    url: "/assets/sprites/weapons/mace.webp",
    frames: 8,
    x: 0.42,
    height: 0.92,
    idle: [0, 1],
    windup: 2,
    follow: [3, 4, 5, 6, 7],
  },
  "hand-cannon": {
    url: "/assets/sprites/weapons/handcannon.webp",
    frames: 8,
    x: 0.36,
    height: 0.78,
    idle: [0, 7],
    windup: 0,
    follow: [1, 2, 3, 6, 7],
  },
  crossbow: {
    url: "/assets/sprites/weapons/crossbow.webp",
    frames: 8,
    x: 0,
    height: 0.86,
    idle: [0, 7],
    windup: 0,
    follow: [1, 2, 3, 4, 5, 6, 7],
  },
};

const KICK_STRIP: StripLayout = {
  url: "/assets/sprites/weapons/kick.webp",
  frames: 8,
  x: 0.08,
  height: 0.98,
  idle: [7],
  windup: 1,
  follow: [3, 4, 5, 6, 7],
};

const FIST_URLS = {
  left: "/assets/sprites/weapons/fist-left.webp",
  right: "/assets/sprites/weapons/fist-right.webp",
} as const;

export interface FirstPersonArsenalHandle {
  readonly root: THREE.Group;
  attach(camera: THREE.PerspectiveCamera, scene: THREE.Object3D): void;
  setVisible(visible: boolean): void;
  /** Strong punch/kick/impact jolt; `strength` 0..1. */
  impact(strength: number): void;
  update(
    delta: number,
    elapsed: number,
    motion: ViewmodelMotion,
    arsenal: Readonly<ArsenalState>,
    options: { leftHandBusy: boolean; showWeapon: boolean },
  ): void;
  dispose(): void;
}

interface SpriteLayer {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  texture: THREE.Texture;
  frames: number;
}

function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) * (1 - clamped);
}

/** Frame for a strike `age` given its windup and cooldown. */
export function strikeFrame(
  layout: StripLayout,
  active: ActiveStrike | null,
  elapsed: number,
): number {
  if (!active) return layout.idle[Math.floor(elapsed * 1.6) % layout.idle.length]!;
  const spec = STRIKES[active.strike];
  if (active.age < spec.windup) return layout.windup;
  const rest = Math.max(0.05, spec.cooldown - spec.windup);
  const progress = (active.age - spec.windup) / rest;
  const index = Math.min(layout.follow.length - 1, Math.floor(progress * layout.follow.length));
  return layout.follow[index]!;
}

export function createFirstPersonArsenal(): FirstPersonArsenalHandle {
  const root = new THREE.Group();
  root.name = "First-person arsenal";
  root.frustumCulled = false;
  const loader = new THREE.TextureLoader();
  const textures = new Map<string, THREE.Texture>();
  const geometry = new THREE.PlaneGeometry(1, 1);

  const loadTexture = (url: string): THREE.Texture => {
    const cached = textures.get(url);
    if (cached) return cached.clone();
    const texture = loader.load(url);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    textures.set(url, texture);
    return texture;
  };

  const createLayer = (name: string, url: string, frames: number): SpriteLayer => {
    const texture = loadTexture(url);
    texture.repeat.set(1 / frames, 1);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.04,
      depthTest: false,
      depthWrite: false,
      // Torchlit, not fullbright: the hands sit in the same dark as the room.
      color: new THREE.Color(0.86, 0.8, 0.74),
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1000;
    mesh.visible = false;
    root.add(mesh);
    return { mesh, texture, frames };
  };

  const fistLeft = createLayer("Viewmodel fist left", FIST_URLS.left, 3);
  const fistRight = createLayer("Viewmodel fist right", FIST_URLS.right, 3);
  const weaponLayers = new Map<SpriteWeapon, SpriteLayer>();
  for (const id of ["cleaver", "sword", "mace", "hand-cannon", "crossbow"] as const) {
    weaponLayers.set(id, createLayer(`Viewmodel ${id}`, STRIPS[id].url, STRIPS[id].frames));
  }
  const kickLayout = KICK_STRIP;
  const kickLayer = createLayer("Viewmodel kick", kickLayout.url, kickLayout.frames);

  let camera: THREE.PerspectiveCamera | null = null;
  const bob = { x: 0, y: 0 };
  let jolt = 0;
  let disposed = false;

  const setFrame = (layer: SpriteLayer, frame: number): void => {
    layer.texture.offset.x = frame / layer.frames;
  };

  /** Place a layer: `x` center in half-widths, `bottom` lift in screen heights. */
  const place = (
    layer: SpriteLayer,
    halfHeight: number,
    halfWidth: number,
    x: number,
    bottom: number,
    height: number,
    tilt = 0,
  ): void => {
    const h = height * halfHeight * 2;
    layer.mesh.scale.set(h * FRAME_ASPECT, h, 1);
    layer.mesh.position.set(x * halfWidth, -halfHeight + bottom * halfHeight * 2 + h / 2, -DEPTH);
    layer.mesh.rotation.set(0, 0, tilt);
    layer.mesh.visible = true;
  };

  return {
    root,
    attach(nextCamera, scene): void {
      camera = nextCamera;
      if (root.parent !== scene) {
        root.removeFromParent();
        scene.add(root);
      }
    },
    setVisible(visible): void {
      root.visible = visible;
    },
    impact(strength): void {
      jolt = Math.min(1, jolt + strength);
    },
    update(delta, elapsed, motion, arsenal, options): void {
      if (!root.visible || !camera) return;
      camera.updateMatrixWorld();
      camera.getWorldPosition(root.position);
      camera.getWorldQuaternion(root.quaternion);
      const halfHeight = DEPTH * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const halfWidth = halfHeight * camera.aspect;

      const scale = motion.motionScale;
      const pace = motion.sprinting ? 1.4 : motion.moving ? 1 : 0.3;
      const stride = motion.grounded ? motion.stridePhase : elapsed * 2.4;
      const follow = 1 - Math.exp(-(motion.moving ? 10 : 6) * Math.max(0, delta));
      bob.x += (Math.sin(stride) * 0.035 * pace - bob.x) * follow;
      bob.y += (Math.abs(Math.cos(stride)) * 0.03 * pace - bob.y) * follow;
      jolt *= Math.exp(-12 * Math.max(0, delta));
      const swayX = (bob.x - motion.swayYaw * 0.6) * scale;
      const swayY = (-bob.y + motion.swayPitch * 0.4 - motion.landingDip * 0.5) * scale;
      const shake = jolt * 0.025 * Math.sin(elapsed * 90);

      for (const layer of [fistLeft, fistRight, kickLayer, ...weaponLayers.values()]) {
        layer.mesh.visible = false;
      }

      if (options.showWeapon) {
        if (arsenal.current === "fists") {
          const swing = arsenal.swing;
          for (const [hand, layer] of [
            [0, fistLeft],
            [1, fistRight],
          ] as const) {
            if (hand === 0 && options.leftHandBusy) continue;
            const side = hand === 0 ? -1 : 1;
            // With the torch in the left hand, the right one throws every punch.
            const punching = swing && (options.leftHandBusy || swing.hand === hand) ? swing : null;
            // 0 guard, 1 full extension. Fast out, slower return.
            let reach = 0;
            if (punching) {
              const t = punching.age / STRIKES.fists.cooldown;
              reach = t < 0.3 ? easeOut(t / 0.3) : 1 - easeOut((t - 0.3) / 0.7);
            }
            const frame = reach > 0.72 ? 2 : reach > 0.18 ? 1 : 0;
            setFrame(layer, frame);
            // Frames are left/right-anchored in their cells, so the plane slides in
            // toward the center as the fist extends.
            place(
              layer,
              halfHeight,
              halfWidth,
              side * (0.62 - reach * 0.34) + swayX + shake,
              swayY - 0.03 + reach * 0.04 + (punching ? 0 : Math.sin(elapsed * 2.1 + hand) * 0.006),
              0.62 * (1 + reach * 0.08),
            );
          }
        } else if (arsenal.current !== "shotgun") {
          const id = arsenal.current as SpriteWeapon;
          const layout = STRIPS[id];
          const layer = weaponLayers.get(id)!;
          setFrame(layer, strikeFrame(layout, arsenal.swing, elapsed));
          const spec = STRIKES[id];
          const age = arsenal.swing?.age ?? 99;
          // Melee lunges in after contact; guns kick up and settle.
          const sinceContact = age - spec.windup;
          const lunge =
            sinceContact >= 0 && sinceContact < 0.18
              ? Math.sin((sinceContact / 0.18) * Math.PI)
              : 0;
          const lift = spec.ranged ? lunge * 0.06 : lunge * 0.03;
          const tilt = spec.ranged ? lunge * -0.08 : lunge * 0.05;
          const windupDrop = !spec.ranged && age < spec.windup ? 0.03 : 0;
          place(
            layer,
            halfHeight,
            halfWidth,
            layout.x + swayX + shake,
            swayY - 0.02 + lift - windupDrop,
            layout.height * (1 + lunge * 0.05),
            tilt,
          );
        }
      }

      // The strip ends on the boot toe; hide the leg once it has dropped away.
      if (arsenal.kick && arsenal.kick.age < STRIKES.kick.cooldown * 0.85) {
        setFrame(kickLayer, strikeFrame(kickLayout, arsenal.kick, elapsed));
        const t = arsenal.kick.age / STRIKES.kick.cooldown;
        place(
          kickLayer,
          halfHeight,
          halfWidth,
          kickLayout.x + swayX * 0.5,
          -0.02 - Math.max(0, t - 0.75) * 0.6,
          kickLayout.height,
        );
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      geometry.dispose();
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          (child.material as THREE.MeshBasicMaterial).map?.dispose();
          (child.material as THREE.Material).dispose();
        }
      });
      for (const texture of textures.values()) texture.dispose();
    },
  };
}
