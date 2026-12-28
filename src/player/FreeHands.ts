import * as THREE from "three";
import { softenCloseLight } from "../world/CloseLight";
import type { FirstPersonMotion } from "./FirstPersonMotion";
import type { PlayViewFrame } from "./PlayView";

const ease = THREE.MathUtils.smoothstep;

export class FreeHands {
  private readonly root = new THREE.Group();
  private readonly right: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly left: THREE.Mesh;
  private readonly forearm = new THREE.Vector3();
  private fov = 1;
  private pace = 0;
  private air = 0;
  private slide = 0;
  private side = -1;
  private age = 1;
  private breath = 0;

  constructor(
    scene: THREE.Object3D,
    glove: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
  ) {
    // Share the weapon's glove and sheets. The fists have their own exposure
    // because the muzzle light and the shotgun's recoil can outlive a switch.
    const material = glove.material.clone();
    softenCloseLight(material);
    material.emissiveMap = material.map;
    material.emissive.setHex(0xb89782);
    material.color.setScalar(0.41);
    material.emissiveIntensity = 0.12;
    this.right = new THREE.Mesh(glove.geometry, material);
    this.left = this.right.clone();
    this.root.name = "Free hands";
    this.root.add(this.left, this.right);
    this.root.visible = false;
    scene.add(this.root);
  }

  warm(camera: THREE.Camera, show: boolean) {
    this.root.visible = show;
    if (!show) return;
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.left.visible = this.right.visible = true;
    this.left.position.set(-0.24, -0.19, -0.52);
    this.right.position.set(0.24, -0.19, -0.52);
  }

  reset() {
    this.age = 1;
    this.side = -1;
    this.pace = this.air = this.slide = this.breath = 0;
    this.root.visible = false;
  }

  update(
    camera: THREE.PerspectiveCamera,
    frame: PlayViewFrame,
    m: FirstPersonMotion,
    occupied: boolean,
    release: number,
  ) {
    const visible = frame.handsActive && !frame.shotgunEquipped;
    this.root.visible = visible;
    if (!visible) {
      if (frame.shotgunEquipped) this.age = 1;
      return;
    }
    const dt = frame.delta;
    this.breath += dt;
    this.age += dt;
    if (frame.firePressed && this.age >= 0.32) {
      this.side = occupied ? -1 : -this.side;
      this.age = 0;
    }
    const stride = m.grounded && m.moving && !m.sliding && !m.dashing;
    const follow = 1 - Math.exp(-dt * 14);
    this.slide += ((m.sliding ? 1 : 0) - this.slide) * follow;
    this.right.material.emissiveIntensity = 0.12 + frame.torchBurn * 0.76;
    this.pace += ((stride ? (m.sprinting ? 1.48 : 0.85) : 0) - this.pace) * follow;
    this.air +=
      ((m.grounded ? 0 : THREE.MathUtils.clamp(-frame.player.verticalSpeed / 5, -1, 1)) -
        this.air) *
      follow;
    // Compress about the eye to keep the knuckles clear of nearby masonry.
    this.root.scale.setScalar(0.32);
    this.fov = Math.tan((camera.fov * Math.PI) / 360) / 0.7;
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.right.visible = !occupied || release < 1;
    this.pose(this.left, -1, frame, m, 0);
    if (this.right.visible) this.pose(this.right, 1, frame, m, release);
  }

  private pose(
    hand: THREE.Mesh,
    side: number,
    frame: PlayViewFrame,
    m: FirstPersonMotion,
    release: number,
  ) {
    const t = this.age;
    const striking = side === this.side;
    const draw = ease(t, 0, 0.058) - ease(t, 0.058, 0.134);
    const hit = ease(t, 0.048, 0.143) - ease(t, 0.171, 0.354);
    const recover = Math.sin(Math.PI * ease(t, 0.253, 0.47));
    const effort = frame.reducedMotion ? 0.2 : 1;
    const thrust = (striking ? hit - draw * 0.17 - recover * 0.07 : -hit * 0.15) * effort;
    const swing = Math.cos(m.stridePhase - 0.46) * this.pace * side;
    const lift = Math.sin(m.stridePhase - 0.46) * this.pace * side;
    const breath = Math.sin(this.breath * 1.69 + side * 0.35) + 0.24 * Math.sin(this.breath * 3.08);
    const motion = m.motionScale;
    const reach = frame.itemReach * (1 - hit) * motion;
    const tuck = m.slideDepth * motion;
    // One elbow braces against the slide while the other guards the chest.
    const brace = this.slide * motion * side;
    const rise =
      (0.034 * swing +
        0.019 * lift +
        0.009 * breath +
        this.air * 0.073 -
        m.landingDip * 1.32 +
        m.swayPitch * 0.56) *
      motion;
    const x =
      0.254 +
      0.014 * side -
      0.218 * thrust -
      motion * (0.044 * swing + 0.02 * lift) +
      0.047 * tuck +
      0.105 * brace -
      reach * 0.08;
    const y =
      -0.255 -
      0.012 * side +
      rise * (1 - hit) +
      thrust * 0.233 -
      0.078 * brace -
      0.048 * tuck +
      reach * 0.078 +
      frame.itemImpulse * 0.035 * motion;
    const z = -0.477 - thrust * 0.203 - swing * motion * 0.044 - reach * 0.087;
    hand.position.set(
      side * x + m.swayYaw * motion * 0.66,
      y * this.fov - frame.equipmentDrop * 0.46 - release * 0.3 - m.lookDown * 0.23,
      z,
    );
    hand.scale.set(side * 0.76, 0.76, 0.76);
    hand.rotation.set(
      -0.92 + thrust * 0.2 + 0.22 * tuck - 0.46 * brace + motion * 0.16 * lift,
      side * (-0.56 - 0.23 * thrust + 0.1 * motion * swing),
      side * (0.15 - 0.7 * thrust + motion * 0.12 * lift - 0.18 * tuck),
      "YXZ",
    );
    // Roll around the diagonal sleeve axis, mirrored with the glove.
    // The plates face outward in guard, then turn over the knuckles.
    this.forearm.set(0.65, -0.65 * side, -0.1 * side).normalize();
    hand.rotateOnAxis(this.forearm, 2.22 - 0.72 * thrust - 0.34 * brace);
  }
}
