import * as THREE from "three";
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
  setNoiseFlameLean,
  setNoiseFlameMoodPalette,
  setNoiseFlameWind,
  tickNoiseFlame,
} from "../world/ProceduralFlameVfx";
import { createWallTorch, type WallTorchAssembly } from "../world/WallTorchFactory";

// The hand light sits inside the basket. Bake its short-range response onto
// the existing facets instead of letting a point light saturate the mesh.
function shadeHeldTorch(grip: THREE.Group, flame: THREE.Material) {
  const body = grip.getObjectByName("Torch body") as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
  >;
  const material = new THREE.MeshBasicMaterial({
    map: body.material.map,
    vertexColors: true,
    fog: false,
    // Mark the solid grip in the same exposure mask as the flame. Keep depth
    // writes so the basket still occludes the coals and the base of the flame.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.ZeroFactor,
  });
  material.name = "Held torch firelight";
  const palette = noiseFlameHandles(flame)!;
  const position = body.geometry.getAttribute("position");
  const normal = body.geometry.getAttribute("normal");
  const tones = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  body.geometry.setAttribute("color", tones);
  body.material = material;
  // Keep the atlas visible. The lip faces the flame, the grip only sees bounced light.
  const shade = () => {
    const light = palette.uOuterColor.value.clone().lerp(palette.uCoreColor.value, 0.42);
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const x = -position.getX(i),
        y = 0.96 - position.getY(i),
        z = 0.61 - position.getZ(i);
      const distance = Math.hypot(x, y, z);
      const direct = Math.max(
        0,
        (normal.getX(i) * x + normal.getY(i) * y + normal.getZ(i) * z) / Math.max(0.01, distance),
      );
      const heat = (0.72 + 3.25 * direct) / (1 + 18 * distance * distance);
      color.copy(light).multiplyScalar(heat).addScalar(0.14);
      tones.setXYZ(i, color.r, color.g, color.b);
    }
    tones.needsUpdate = true;
  };
  shade();
  return { material, shade };
}

/** Wall-torch mesh scale is authored for sconces; FP holds a tighter grip. */
export const FIRST_PERSON_TORCH_SCALE = 0.48;

/** Camera-local rest pose: right hand, tip angled into the view cone. */
export const FIRST_PERSON_TORCH_POSE = Object.freeze({
  position: Object.freeze({ x: 0.48, y: -0.4, z: -0.5 }),
  rotation: Object.freeze({ x: 0.4, y: -0.62, z: 0.14 }),
});

/** Max tip tilt from walk inertia (radians). */
export const FIRST_PERSON_FLAME_LEAN_MAX = 0.42;
/** How quickly the flame catches up to walk inertia. */
export const FIRST_PERSON_FLAME_LEAN_RESPONSE = 9;
/** Shader curl lean scale from camera-local lateral speed. */
export const FIRST_PERSON_FLAME_SHADER_LEAN = 0.085;
/** Ember wind scale from camera-local velocity (m/s → local offset). */
export const FIRST_PERSON_FLAME_WIND_SCALE = 0.028;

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
  ): void;
  dispose(): void;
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
  // Keep the normal RGB blend. The scene target's alpha records how much
  // opaque scenery remains behind the transparent flame for the exposure pass.
  const flameMaterial = assembly.flame.material;
  for (const layer of Array.isArray(flameMaterial) ? flameMaterial : [flameMaterial]) {
    layer.blending = THREE.CustomBlending;
    layer.blendSrc = THREE.SrcAlphaFactor;
    layer.blendDst = THREE.OneMinusSrcAlphaFactor;
    layer.blendSrcAlpha = THREE.ZeroFactor;
    layer.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }
  // Wall torch grip sits near (0, ~0, 0.61); pull that point to local origin.
  assembly.root.position.set(0, -0.08, -0.61);
  assembly.root.name = "First-person torch sculpt";
  grip.add(assembly.root);
  grip.scale.setScalar(FIRST_PERSON_TORCH_SCALE);
  // Sink the base into the coals so the flame stays attached during a stride.
  assembly.flame.position.y -= 0.04;
  assembly.flame.scale.x = 0.38;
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
  const flameRestPosition = assembly.flame.position.clone();
  const bob = { x: 0, y: 0, roll: 0 };
  const inertia = { yaw: 0, pitch: 0, landing: 0 };
  let motionScale = 1;
  const lean = { pitch: 0, roll: 0, shader: 0, windX: 0, windZ: 0 };
  const worldVelocity = new THREE.Vector3();
  const localVelocity = new THREE.Vector3();
  const cameraPos = new THREE.Vector3();
  const cameraQuat = new THREE.Quaternion();
  const inverseCameraQuat = new THREE.Quaternion();
  const localPos = new THREE.Vector3();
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

  let tuck = 0;
  const syncWorldPose = (): void => {
    if (!attachedCamera) {
      grip.position.set(
        restPosition.x + bob.x * motionScale - 0.312 * tuck,
        restPosition.y + bob.y * motionScale - inertia.landing + 0.186 * tuck,
        restPosition.z + 0.235 * tuck,
      );
      grip.rotation.set(
        restEuler.x + inertia.pitch,
        restEuler.y + inertia.yaw,
        restEuler.z + bob.roll * motionScale,
      );
      return;
    }
    attachedCamera.updateMatrixWorld();
    attachedCamera.getWorldPosition(cameraPos);
    attachedCamera.getWorldQuaternion(cameraQuat);
    localPos.set(
      restPosition.x + bob.x * motionScale - 0.312 * tuck,
      restPosition.y + bob.y * motionScale - inertia.landing + 0.186 * tuck,
      restPosition.z + 0.235 * tuck,
    );
    localPos.applyQuaternion(cameraQuat);
    grip.position.copy(cameraPos).add(localPos);
    localEuler.set(
      restEuler.x + inertia.pitch,
      restEuler.y + inertia.yaw,
      restEuler.z + bob.roll * motionScale,
      "YXZ",
    );
    localQuat.setFromEuler(localEuler);
    grip.quaternion.copy(cameraQuat).multiply(localQuat);
  };

  return {
    root: grip,
    flame: assembly.flame,
    attach(camera: THREE.Camera, scene: THREE.Object3D): void {
      if (attachedCamera === camera && grip.parent === scene) return;
      grip.removeFromParent();
      scene.add(grip);
      attachedCamera = camera;
      syncWorldPose();
    },
    setVisible(visible: boolean): void {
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
      outer.setHex(mood.lanternColor);
      core.setHex(mood.lanternColor).lerp(new THREE.Color(0xfff0d0), 0.42);
      applyFlameMaterials((material) => {
        if (isNoiseFlameMaterial(material)) setNoiseFlameMoodPalette(material, outer, core);
      });
      firelight.shade();
    },
    update(
      delta: number,
      elapsed: number,
      motion: ViewmodelMotion,
      flameVisibility = 1,
      flameScale = 1,
      gust = 0,
      wall = 0,
    ): void {
      if (!grip.visible) return;
      tuck = Math.max(wall, tuck * Math.exp(-delta * 13));
      grip.scale.setScalar(FIRST_PERSON_TORCH_SCALE * (1 - 0.49 * tuck));
      motionScale = motion.motionScale;
      inertia.yaw = motion.swayYaw * motionScale;
      inertia.pitch = motion.swayPitch * motionScale;
      inertia.landing = motion.landingDip * motionScale;
      const pace = motion.sprinting ? 2.3 : motion.moving ? 1 : 0.35;
      const stride = motion.grounded ? motion.stridePhase : elapsed * 2.4;
      const targetBobX = Math.sin(stride) * (motion.moving ? 0.014 : 0.004) * pace;
      const targetBobY = Math.cos(stride * 2) * (motion.moving ? 0.01 : 0.003) * pace;
      const targetRoll = Math.sin(stride) * (motion.moving ? 0.03 : 0.008) * pace;
      const follow = 1 - Math.exp(-(motion.moving ? 10 : 6) * Math.max(0, delta));
      bob.x += (targetBobX - bob.x) * follow;
      bob.y += (targetBobY - bob.y) * follow;
      bob.roll += (targetRoll - bob.roll) * follow;
      syncWorldPose();

      const velocityX = Number.isFinite(motion.velocityX) ? motion.velocityX : 0;
      const velocityZ = Number.isFinite(motion.velocityZ) ? motion.velocityZ : 0;
      worldVelocity.set(velocityX * motionScale, 0, velocityZ * motionScale);
      if (attachedCamera) {
        inverseCameraQuat.copy(cameraQuat).invert();
        localVelocity.copy(worldVelocity).applyQuaternion(inverseCameraQuat);
      } else {
        localVelocity.copy(worldVelocity);
      }
      const targetPitch = THREE.MathUtils.clamp(
        -localVelocity.z * (motion.sprinting ? 0.087 : 0.055),
        -FIRST_PERSON_FLAME_LEAN_MAX,
        FIRST_PERSON_FLAME_LEAN_MAX,
      );
      const targetLeanRoll = THREE.MathUtils.clamp(
        localVelocity.x * 0.055,
        -FIRST_PERSON_FLAME_LEAN_MAX,
        FIRST_PERSON_FLAME_LEAN_MAX,
      );
      const targetShaderLean = THREE.MathUtils.clamp(
        -localVelocity.x * FIRST_PERSON_FLAME_SHADER_LEAN,
        -1.2,
        1.2,
      );
      const targetWindX = THREE.MathUtils.clamp(
        -localVelocity.x * FIRST_PERSON_FLAME_WIND_SCALE,
        -0.35,
        0.35,
      );
      const targetWindZ = THREE.MathUtils.clamp(
        -localVelocity.z * FIRST_PERSON_FLAME_WIND_SCALE,
        -0.35,
        0.35,
      );
      const leanFollow = 1 - Math.exp(-FIRST_PERSON_FLAME_LEAN_RESPONSE * Math.max(0, delta));
      lean.pitch += (targetPitch - lean.pitch) * leanFollow;
      lean.roll += (targetLeanRoll - lean.roll) * leanFollow;
      lean.shader += (targetShaderLean - lean.shader) * leanFollow;
      lean.windX += (targetWindX - lean.windX) * leanFollow;
      lean.windZ += (targetWindZ - lean.windZ) * leanFollow;

      if (motionScale === 0)
        Object.assign(lean, { pitch: 0, roll: 0, shader: 0, windX: 0, windZ: 0 });
      assembly.flame.rotation.set(lean.pitch + gust * 0.23, 0, lean.roll + gust * 0.46);
      assembly.flame.position.set(
        flameRestPosition.x - lean.roll * 0.04,
        flameRestPosition.y,
        flameRestPosition.z + lean.pitch * 0.05,
      );

      const visibility = THREE.MathUtils.clamp(flameVisibility, 0, 1);
      firelight.material.color.setScalar(
        0.28 + visibility * (0.72 + motionScale * 0.055 * Math.sin(elapsed * 9)),
      );
      applyFlameMaterials((material) => {
        tickNoiseFlame(material, motionScale === 0 ? elapsed * 0.35 : elapsed, visibility);
        if (isNoiseFlameMaterial(material)) {
          setNoiseFlameLean(material, lean.shader);
          setNoiseFlameWind(material, lean.windX, lean.windZ);
        }
      });
      assembly.flame.scale.set(
        flameScale,
        flameScale * 0.62 * (0.45 + visibility * 0.55),
        flameScale,
      );
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      grip.removeFromParent();
      attachedCamera = null;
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
