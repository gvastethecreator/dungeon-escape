import * as THREE from "three";
import type { Node, PointsNodeMaterial } from "three/webgpu";
import { gauntlet } from "../world/ShotgunHands";
import type { ViewmodelMotion } from "./FirstPersonMotion";

import type { DungeonMood } from "../systems/DungeonMood";
import {
  createDungeonMaterials,
  disposeDungeonMaterials,
  type DungeonMaterials,
} from "../world/MaterialLibrary";
import {
  isNoiseFlameMaterial,
  noiseFlameHandles,
  preserveFlameCoverage,
  setNoiseFlameLean,
  setNoiseFlameMoodPalette,
  setNoiseFlameWind,
  tickNoiseFlame,
} from "../world/ProceduralFlameVfx";
import { flameStrength, torchTint } from "../systems/LivingLight";
import { createTorchMaterial, shadeTorch } from "../world/TorchModel";
import { createWallTorch, type WallTorchAssembly } from "../world/WallTorchFactory";

// The hand light sits inside the basket. Bake its short-range response onto
// the existing facets instead of letting a point light saturate the mesh.
function shadeHeldTorch(grip: THREE.Group, flame: THREE.Material) {
  const body = grip.getObjectByName("Torch body") as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
  >;
  const material = createTorchMaterial();
  material.fog = false;
  material.name = "Held torch firelight";
  const palette = noiseFlameHandles(flame)!;
  body.material = material;
  const shade = (light: THREE.Color) => shadeTorch(body.geometry, light);
  shade(palette.uOuterColor.value);
  return { material, shade };
}

/** Wall-torch mesh scale is authored for sconces; FP holds a tighter grip. */
export const FIRST_PERSON_TORCH_SCALE = 0.35;

/** Camera-local rest pose: right hand, tip angled into the view cone. */
export const FIRST_PERSON_TORCH_POSE = Object.freeze({
  position: Object.freeze({ x: 0.353, y: -0.323, z: -0.685 }),
  rotation: Object.freeze({ x: -0.16, y: -0.38, z: 0.14 }),
});

/** Max tip tilt from walk inertia (radians). */
export const FIRST_PERSON_FLAME_LEAN_MAX = 0.42;
/** How quickly the flame catches up to walk inertia. */
export const FIRST_PERSON_FLAME_LEAN_RESPONSE = 9;

/** Parts that only make sense on masonry — strip for the handheld grip. */
const WALL_ONLY_PART_NAMES = Object.freeze([
  "Torch wall plate",
  "Torch scroll bracket",
  "Wall contact socket",
  "Torch wall glow card",
]);

export interface FirstPersonTorchHandle {
  readonly root: THREE.Group;
  readonly flame: THREE.Mesh;
  readonly lightOffset: THREE.Vector3;
  /**
   * Parent the viewmodel under `scene` (not the camera). The play camera is not
   * in the scene graph, so camera children never render.
   */
  attach(camera: THREE.Camera, scene: THREE.Object3D): void;
  setVisible(visible: boolean): void;
  /** Force the viewmodel into the first warmup draw so grab does not compile shaders. */
  setWarmupVisible(visible: boolean): void;
  setMood(mood: DungeonMood): void;
  update(
    delta: number,
    elapsed: number,
    motion: ViewmodelMotion,
    flameVisibility?: number,
    flameScale?: number,
    gust?: number,
    wall?: number,
    secondsLeft?: number,
    releaseAge?: number,
  ): void;
  dispose(): void;
}

function limitLean(value: number) {
  return THREE.MathUtils.clamp(value, -FIRST_PERSON_FLAME_LEAN_MAX, FIRST_PERSON_FLAME_LEAN_MAX);
}

// Wrap the fire field around the wick. Below the iron tips the bed stays
// inside the basket. Only the outward faces render, and the
// opaque prongs occlude the near side through the normal depth test.
function shapeHeldFire(flame: THREE.Mesh) {
  const shell = new THREE.CylinderGeometry(1, 1, 1, 16, 14, true);
  const position = shell.getAttribute("position") as THREE.BufferAttribute;
  const uv = shell.getAttribute("uv");
  const ease = THREE.MathUtils.smoothstep;
  for (let i = 0; i < position.count; i++) {
    const y = uv.getY(i);
    const x = position.getX(i);
    const z = position.getZ(i);
    const spread = ease(y, 0.16, 0.5);
    // Sink the skirt into the coals, leaving a broad hot foot at the socket.
    const radius =
      (0.14 + 0.068 * ease(y, 0, 0.08) + 0.26 * spread) * (1 - 0.63 * ease(y, 0.55, 1));
    position.setXYZ(i, x * radius, y * 1.06 - 0.06, z * radius * 0.64);
    uv.setX(i, 0.5 + x * (0.24 + 0.26 * spread));
  }
  flame.geometry.dispose();
  flame.geometry = shell;
  const rest = position.array.slice();
  position.setUsage(THREE.DynamicDrawUsage);
  // Bend the upper rings only. The socket and the bed never slide on the rim.
  return (side: number, back: number) => {
    for (let i = 0; i < position.count; i++) {
      const h = Math.max(0, position.getY(i) - 0.14);
      position.setX(i, rest[i * 3]! + side * h * h);
      position.setZ(i, rest[i * 3 + 2]! + back * h * h);
    }
    position.needsUpdate = true;
  };
}

/**
 * First-person grip of the authored wall-torch sculpt: same handle, basket, and
 * procedural flame, without the wall plate / bracket / scene PointLight (the
 * LightingRig lantern + forward beam own illumination).
 */
export function createFirstPersonTorch(materials?: DungeonMaterials): FirstPersonTorchHandle {
  const resolved = materials ?? createDungeonMaterials({ compact: true });
  const assembly = createWallTorch(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), true, resolved);
  stripWallMount(assembly);
  // Rig owns player lighting — keep the mesh warm, drop the sconce PointLight budget.
  assembly.light?.removeFromParent();
  for (const halo of assembly.halos) {
    halo.removeFromParent();
    disposeObject(halo);
  }
  assembly.halos.length = 0;

  const grip = new THREE.Group();
  grip.name = "First-person hand torch";
  grip.frustumCulled = false;
  assembly.root.frustumCulled = false;
  assembly.flame.frustumCulled = false;
  const bend = shapeHeldFire(assembly.flame);
  const flameMaterial = assembly.flame.material;
  for (const layer of Array.isArray(flameMaterial) ? flameMaterial : [flameMaterial]) {
    layer.side = THREE.FrontSide;
    preserveFlameCoverage(layer);
    // Match the 150 px GLSL point scale even when tucked close to the eye.
    const embers = layer.userData.emberMaterial as PointsNodeMaterial;
    if (embers.userData.emberPrimitive === "sprite") {
      embers.sizeAttenuation = false;
      embers.sizeNode = (embers.sizeNode as Node<"float">).mul(150);
    }
  }
  // The viewmodel origin is the palm centre on the bound shaft, +Y toward the fire.
  assembly.root.position.set(0, -0.22, -0.61).multiply(assembly.root.scale);
  assembly.root.name = "First-person torch sculpt";
  grip.add(assembly.root);
  const hand = gauntlet("Torch hand");
  hand.scale.set(1.67, 1.67, 1.12);
  hand.rotation.set(-0.84, -0.83, 0, "YXZ");
  hand.position.y = 0.126;
  // The palm sits directly under the point light inside the basket.
  // Attenuate both diffuse and specular light without recoloring the steel.
  hand.material.blendSrc = THREE.ConstantColorFactor;
  grip.add(hand);
  grip.scale.setScalar(FIRST_PERSON_TORCH_SCALE);
  const flameSize = assembly.flame.scale.clone();
  const firelight = shadeHeldTorch(
    grip,
    Array.isArray(flameMaterial) ? flameMaterial[0]! : flameMaterial,
  );
  for (const detail of assembly.flameDetails) detail.frustumCulled = false;

  const restPosition = new THREE.Vector3(
    FIRST_PERSON_TORCH_POSE.position.x,
    FIRST_PERSON_TORCH_POSE.position.y,
    FIRST_PERSON_TORCH_POSE.position.z,
  );
  const restEuler = new THREE.Euler(
    FIRST_PERSON_TORCH_POSE.rotation.x,
    FIRST_PERSON_TORCH_POSE.rotation.y,
    FIRST_PERSON_TORCH_POSE.rotation.z,
    "YXZ",
  );
  grip.position.copy(restPosition);
  grip.rotation.copy(restEuler);
  const bob = { x: 0, y: 0, z: 0, roll: 0 };
  const inertia = { yaw: 0, pitch: 0, landing: 0 };
  const bodycam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  let motionScale = 1;
  const lean = { pitch: 0, roll: 0, tipPitch: 0, tipRoll: 0, lift: 0 };
  const worldVelocity = new THREE.Vector3();
  const localVelocity = new THREE.Vector3();
  const cameraPos = new THREE.Vector3();
  const cameraQuat = new THREE.Quaternion();
  const inverseCameraQuat = new THREE.Quaternion();
  const localPos = new THREE.Vector3();
  const lightOffset = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localEuler = new THREE.Euler(0, 0, 0, "YXZ");
  let attachedCamera: THREE.Camera | null = null;
  let disposed = false;
  const outer = new THREE.Color();
  const core = new THREE.Color();

  const applyFlameMaterials = (fn: (material: THREE.Material) => void): void => {
    const flameMaterials = Array.isArray(assembly.flame.material)
      ? assembly.flame.material
      : [assembly.flame.material];
    for (const material of flameMaterials) {
      if (material) fn(material);
    }
    for (const detail of assembly.flameDetails) {
      detail.traverse((object) => {
        if (
          !(object instanceof THREE.Points) &&
          !(object instanceof THREE.Mesh) &&
          !(object instanceof THREE.Sprite)
        ) {
          return;
        }
        const detailMaterial = object.material;
        const list = Array.isArray(detailMaterial) ? detailMaterial : [detailMaterial];
        for (const material of list) {
          if (material) fn(material);
        }
      });
    }
  };

  // An underdamped return keeps both position and velocity when a slide
  // turns into a jump or a dash is stopped by a wall.
  let swing = 0;
  let speed = 0;
  let tuck = 0;
  let crouch = 0;
  let lowered = false;
  let lowering = 0;
  let equipped = false;
  // Keep the approved light anchor independent of the visible arm's new angle.
  const lightPose = new THREE.Quaternion();
  const lowLight = new THREE.Vector3(0.42, -0.24, -0.54);
  const syncWorldPose = (): void => {
    // Tuck about the eye, preserving the grip and the arm's exit through the bottom.
    const compression = grip.scale.x / FIRST_PERSON_TORCH_SCALE;
    localPos
      .set(
        restPosition.x + bob.x * motionScale + bodycam.x,
        restPosition.y + bob.y * motionScale - inertia.landing - crouch + bodycam.y,
        restPosition.z + bob.z * motionScale + bodycam.z,
      )
      .multiplyScalar(compression);
    localEuler.set(
      restEuler.x + inertia.pitch + bodycam.pitch,
      restEuler.y + inertia.yaw + bodycam.yaw,
      restEuler.z + bob.roll * motionScale + bodycam.roll,
      "YXZ",
    );
    localQuat.setFromEuler(localEuler);
    if (!attachedCamera) {
      grip.position.copy(localPos);
      grip.quaternion.copy(localQuat);
      return;
    }
    attachedCamera.updateMatrixWorld();
    attachedCamera.getWorldPosition(cameraPos);
    attachedCamera.getWorldQuaternion(cameraQuat);
    grip.position.copy(localPos).applyQuaternion(cameraQuat).add(cameraPos);
    grip.quaternion.copy(cameraQuat).multiply(localQuat);
  };

  return {
    root: grip,
    lightOffset,
    flame: assembly.flame,
    attach(camera: THREE.Camera, scene: THREE.Object3D): void {
      if (attachedCamera === camera && grip.parent === scene) return;
      grip.removeFromParent();
      scene.add(grip);
      attachedCamera = camera;
      syncWorldPose();
    },
    setVisible(visible: boolean): void {
      if (!visible) equipped = false;
      grip.visible = visible;
      assembly.flame.visible = visible;
      for (const detail of assembly.flameDetails) detail.visible = visible;
    },
    setWarmupVisible(visible: boolean): void {
      this.setVisible(visible);
      if (!visible) return;
      syncWorldPose();
      applyFlameMaterials((material) => {
        tickNoiseFlame(material, 0.5, 1);
        if (isNoiseFlameMaterial(material)) {
          setNoiseFlameLean(material, 0.2);
          setNoiseFlameWind(material, 0.05, -0.04);
        }
      });
    },
    setMood(mood: DungeonMood): void {
      outer.setHex(torchTint(mood.id, 0xff8424));
      core.copy(outer).lerp(new THREE.Color(0xfff0d0), 0.42);
      applyFlameMaterials((material) => {
        if (isNoiseFlameMaterial(material)) setNoiseFlameMoodPalette(material, outer, core);
      });
      firelight.shade(outer);
    },
    update(
      delta: number,
      elapsed: number,
      motion: ViewmodelMotion,
      flameVisibility = 1,
      flameScale = 1,
      gust = 0,
      wall = 0,
      secondsLeft = 5,
      releaseAge = -1,
    ): void {
      if (!grip.visible) return;
      // At a wall the eye can be just 0.32 m from the surface. Keep the
      // whole basket inside that radius, even while tipping the dead wick.
      if (releaseAge < 0) tuck = Math.max(wall, tuck * Math.exp(-delta * 13));
      const compression = 1 - 0.71 * tuck;
      grip.scale.setScalar(FIRST_PERSON_TORCH_SCALE * compression);
      // Near a wall the light pulls back to the viewer, away from the palm.
      // Ease off the attenuation there and as the last coal goes dark.
      const fill = 1 - THREE.MathUtils.smoothstep(flameVisibility, 0, 0.44);
      const lit = 0.012 + 0.24 * fill * fill + 0.16 * tuck * tuck;
      const unlit = 1 - THREE.MathUtils.smoothstep(secondsLeft, 0, 0.68);
      hand.material.blendColor.setScalar(THREE.MathUtils.lerp(lit, 0.88, unlit));
      motionScale = motion.motionScale;
      // Different thresholds keep small pitch changes from reversing the gesture.
      const down = motion.lookDown ?? 0;
      if (down > 0.24) lowered = true;
      else if (down < 0.12) lowered = false;
      const dt = THREE.MathUtils.clamp(delta, 0, 0.05);
      const target = lowered ? 1 : 0;
      const step = equipped ? dt * 4.8 : 1;
      lowering += THREE.MathUtils.clamp(target - lowering, -step, step);
      const resetFire = !equipped || motionScale === 0;
      equipped = true;
      hand.visible = assembly.root.visible = lowering < 1;
      const rush = motion.dashing || motion.sliding;
      const goal = rush ? 1 : motion.grounded ? 0 : 0.38;
      const rate = rush ? 36 : 19;
      const damping = rush ? 0.9 : 0.7;
      // Exact damped oscillator step, including at low frame rates.
      const decay = rate * damping;
      const omega = rate * Math.sqrt(1 - damping * damping);
      const envelope = Math.exp(-decay * dt);
      const cosine = Math.cos(omega * dt);
      const sine = Math.sin(omega * dt) / omega;
      const offset = swing - goal;
      swing = goal + envelope * (offset * cosine + (speed + decay * offset) * sine);
      speed = envelope * (speed * cosine - (decay * speed + rate * rate * offset) * sine);
      crouch = (motion.slideDepth ?? 0) * 0.031 * motionScale;
      inertia.yaw = motion.swayYaw * motionScale;
      inertia.pitch = motion.swayPitch * motionScale;
      inertia.landing = motion.landingDip * motionScale;
      if (motion.bodycam) {
        const wallClear = 1 - Math.min(1, tuck) * 0.85;
        bodycam.x = (-0.018 + (motion.weaponX ?? 0)) * wallClear;
        bodycam.y = (0.024 + (motion.weaponY ?? 0)) * wallClear;
        bodycam.z = (0.02 + (motion.weaponZ ?? 0)) * wallClear;
        bodycam.yaw = (motion.weaponYaw ?? 0) * wallClear;
        bodycam.pitch = (motion.weaponPitch ?? 0) * wallClear;
        bodycam.roll = (motion.weaponRoll ?? 0) * wallClear;
      } else {
        bodycam.x = bodycam.y = bodycam.z = bodycam.yaw = bodycam.pitch = bodycam.roll = 0;
      }
      const stepping = motion.grounded && motion.moving && !rush;
      const pace = stepping
        ? (motion.sprinting ? 1.42 : 1) * (1 - (motion.slideDepth ?? 0) * 0.52)
        : 0;
      const stride = motion.stridePhase;
      const arm = Math.cos(stride) * pace;
      const shoulder = Math.sin(stride) * pace;
      const targetBobX = -shoulder * 0.047 + arm * 0.014 + motion.swayYaw * 0.48;
      const targetBobY =
        -Math.cos(stride * 2 - 0.18) * 0.035 * pace +
        arm * 0.019 +
        Math.sin(elapsed * 1.65 - 0.4) * 0.007 +
        motion.swayPitch * 0.49;
      const targetRoll = 0.088 * shoulder - arm * 0.042;
      const follow = 1 - Math.exp(-(stepping ? 18 : 10) * dt);
      bob.z += (arm * 0.041 - bob.z) * follow;
      bob.x += (targetBobX - bob.x) * follow;
      bob.y += (targetBobY - bob.y) * follow;
      bob.roll += (targetRoll - bob.roll) * follow;
      // Bring the sputtering wick closer for a look, then tip it away.
      const ease = THREE.MathUtils.smoothstep;
      const dying = (1 - ease(secondsLeft, 2.8, 5)) * motionScale;
      const check = dying * ease(secondsLeft, 0, 1.3);
      const shake = check * Math.sin(12 * secondsLeft) * (1 - ease(secondsLeft, 1.1, 2.3));
      const tip = dying * (1 - ease(secondsLeft, 0, 0.92));
      const fall = Math.max(0, releaseAge) / 0.36;
      const lift = 0.13 * check + shake * 0.024 + tip * 0.049;
      const across = -0.17 * check - tip * 0.03;
      inertia.yaw -= 0.23 * check;
      inertia.pitch += 0.21 * check - 0.33 * tip;
      syncWorldPose();
      // The shaft slips through the grip before the wrist follows it down.
      hand.position.y = 0.126 + 0.39 * fall;
      if (releaseAge >= 0) {
        assembly.flame.visible = false;
        for (const detail of assembly.flameDetails) detail.visible = false;
      }

      const velocityX = Number.isFinite(motion.velocityX) ? motion.velocityX : 0;
      const velocityZ = Number.isFinite(motion.velocityZ) ? motion.velocityZ : 0;
      worldVelocity.set(velocityX * motionScale, 0, velocityZ * motionScale);
      if (attachedCamera) {
        inverseCameraQuat.copy(cameraQuat).invert();
        localVelocity.copy(worldVelocity).applyQuaternion(inverseCameraQuat);
      } else {
        localVelocity.copy(worldVelocity);
      }
      // The hand sways with acceleration and camera turns. Airborne lift
      // and the arm's vertical speed compress or stretch the rising column.
      const pitch = limitLean(
        -localVelocity.z * (motion.sprinting ? 0.072 : 0.05) -
          (inertia.pitch + bodycam.pitch * 0.65) * 2.4 +
          gust * motionScale * 0.2,
      );
      const roll = limitLean(
        localVelocity.x * 0.059 +
          (inertia.yaw + bodycam.yaw * 0.55) * 4.6 -
          bob.roll * motionScale -
          bodycam.roll * 0.5 +
          gust * motionScale * 0.4,
      );
      const liftForce = THREE.MathUtils.clamp(
        (speed * 0.018 - swing * 0.26) * motionScale + inertia.landing * 3,
        -0.27,
        0.28,
      );
      const followBody = 1 - Math.exp(-18 * dt);
      const followTip = 1 - Math.exp(-FIRST_PERSON_FLAME_LEAN_RESPONSE * dt);
      if (resetFire) {
        lean.pitch = lean.roll = lean.tipPitch = lean.tipRoll = lean.lift = 0;
      }
      lean.pitch += (pitch - lean.pitch) * followBody;
      lean.roll += (roll - lean.roll) * followBody;
      lean.lift += (liftForce - lean.lift) * followBody;
      lean.tipPitch += (lean.pitch - lean.tipPitch) * followTip;
      lean.tipRoll += (lean.roll - lean.tipRoll) * followTip;

      const pulse = flameStrength(elapsed, 0, motionScale === 0) - 1;
      const curl = motionScale * (0.085 * Math.sin(6.3 * elapsed) + 0.49 * pulse);
      assembly.flame.rotation.set(lean.pitch * 0.58, 0, lean.roll * 0.48);
      const side = -lean.tipRoll - curl;
      bend(side, lean.tipPitch * 0.75);

      const visibility = THREE.MathUtils.clamp(flameVisibility, 0, 1);
      firelight.material.color.setScalar(
        0.28 + visibility * (0.72 + motionScale * 0.055 * Math.sin(elapsed * 9)),
      );
      applyFlameMaterials((material) => {
        tickNoiseFlame(material, motionScale === 0 ? elapsed * 0.35 : elapsed, visibility);
        if (isNoiseFlameMaterial(material)) {
          setNoiseFlameLean(material, side * 0.94);
          setNoiseFlameWind(material, side * 0.38, lean.tipPitch * 0.27);
        }
      });
      assembly.flame.scale.set(
        flameSize.x * (0.84 + 0.16 * flameScale),
        flameSize.y *
          (1.22 + pulse * 1.52 + lean.lift - 0.55 * Math.abs(lean.pitch)) *
          flameScale *
          (0.45 + visibility * 0.55),
        flameSize.z,
      );
      // The lighting pass precedes the hands. Cache only the camera-local
      // offset so a fast turn or a dash never leaves the light behind.
      const drop = THREE.MathUtils.lerp(swing * motionScale, 1, lowering);
      lightPose.setFromEuler(
        localEuler.set(
          -0.11 + inertia.pitch + bodycam.pitch,
          -0.4 + inertia.yaw + bodycam.yaw,
          0.21 + bob.roll * motionScale + bodycam.roll,
          "YXZ",
        ),
      );
      lightOffset
        .set(0, 0.29, 0)
        .multiply(assembly.flame.scale)
        .applyQuaternion(assembly.flame.quaternion)
        .add(assembly.flame.position)
        .multiply(assembly.root.scale)
        .add(assembly.root.position)
        .multiply(grip.scale)
        .applyQuaternion(lightPose);
      lightOffset.x += 0.39 + bob.x * motionScale + bodycam.x * compression - 0.2 * tuck;
      lightOffset.y +=
        -0.302 +
        bob.y * motionScale +
        bodycam.y * compression -
        inertia.landing +
        0.125 * tuck -
        crouch;
      lightOffset.z += -0.62 + 0.31 * tuck + bob.z * motionScale + bodycam.z * compression;
      lightOffset.x += across;
      lightOffset.y += lift;
      lightOffset.lerp(lowLight, drop);
      // Lower vertically in view space. Dash, jump and looking down share one stroke.
      if (drop !== 0 || dying || fall) {
        localPos.x += (across + 0.14 * fall) * compression;
        localPos.y += (lift - 0.76 * drop - 0.86 * fall * fall) * compression;
        grip.rotateZ(0.24 * check - 0.19 * tip - 0.86 * fall);
        grip.position.copy(localPos).applyQuaternion(cameraQuat).add(cameraPos);
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      grip.removeFromParent();
      attachedCamera = null;
      hand.material.map?.dispose();
      hand.material.normalMap?.dispose();
      hand.material.aoMap?.dispose();
      disposeObject(grip);
      if (!materials) disposeDungeonMaterials(resolved);
    },
  };
}

function stripWallMount(assembly: WallTorchAssembly): void {
  for (const name of WALL_ONLY_PART_NAMES) {
    const part = assembly.root.getObjectByName(name);
    if (!part) continue;
    part.removeFromParent();
    disposeObject(part);
  }
}

function disposeObject(object: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  object.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Points ||
      child instanceof THREE.Sprite
    ) {
      if (child.geometry) geometries.add(child.geometry);
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (!material || material.userData?.sharedDungeonMaterial) continue;
        ownedMaterials.add(material);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of ownedMaterials) material.dispose();
}
