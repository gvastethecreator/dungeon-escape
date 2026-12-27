import * as THREE from "three";
import { createMuzzlePlume, plumeMap } from "../world/ShotgunPlume";
import type { ViewmodelMotion } from "./FirstPersonMotion";
import type { DungeonMaterials } from "../world/MaterialLibrary";
import { createPumpShotgun, batchPumpShotgunForRuntime } from "../world/ShotgunFactory";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "../world/ThreeResourceDisposer";
import { shotgunRackPose } from "../game/Shotgun";

const ease = THREE.MathUtils.smoothstep;
export function createFirstPersonShotgun(materials?: DungeonMaterials) {
  const gun = createPumpShotgun(materials, true);
  const detach = batchPumpShotgunForRuntime(gun)!;
  const root = new THREE.Group();
  root.name = "First-person shotgun";
  root.add(gun.root);
  // The near layer is compressed about the eye. Preserve perspective and depth testing.
  const viewScale = 0.46;
  root.scale.setScalar(viewScale);
  const flash = createMuzzlePlume();
  const smokeMap = plumeMap("smoke");
  const threadMaterial = new THREE.MeshBasicMaterial({
    map: smokeMap,
    transparent: true,
    depthWrite: false,
    color: 0xd7c4ab,
  });
  tagOwnedMaterialTextures(threadMaterial, [smokeMap]);
  const thread = new THREE.InstancedMesh(new THREE.PlaneGeometry(), threadMaterial, 14);
  thread.frustumCulled = false;
  const puff = new THREE.Object3D();
  gun.muzzle.add(flash, thread);
  const rack = shotgunRackPose(0);
  let camera: THREE.Camera | undefined;
  let shot = 0,
    side = 0,
    frames = 3,
    age = 2,
    raise = 1,
    dry = 1,
    tuck = 0,
    drop = 0,
    slide = 0,
    fired = false;
  const pose = new THREE.Euler(0, 0, 0, "YXZ"),
    offset = new THREE.Quaternion();
  const resources = new ThreeResourceDisposer();
  function poseGun(x: number, y: number, z: number, pitch: number, yaw: number, roll: number) {
    root.position.set(x, y, z).multiplyScalar(root.scale.x);
    root.quaternion.setFromEuler(pose.set(pitch, yaw, roll));
    if (camera) {
      root.position.applyQuaternion(camera.quaternion).add(camera.position);
      root.quaternion.premultiply(camera.quaternion);
    }
  }
  function ignite(on: boolean) {
    flash.visible = on;
    thread.visible = on;
  }
  return {
    root,
    shellPort: gun.shellPort,
    attach(view: THREE.Camera, scene: THREE.Object3D) {
      camera = view;
      scene.add(root);
    },
    setVisible(show: boolean) {
      root.visible = show;
    },
    setWarmupVisible(show: boolean) {
      root.visible = show;
      detach(show);
      ignite(show);
      if (show) poseGun(0.144, -0.142, -0.415, 0.048, 0.147, -0.1);
    },
    reset() {
      age = 2;
      frames = 3;
      raise = 1;
      dry = 1;
      slide = tuck = drop = 0;
      fired = false;
      ignite(false);
    },
    draw() {
      raise = 0;
    },
    kick() {
      frames = 0;
      shot++;
      side = Math.sin(shot * 2.38);
      age = 0;
      raise = 1;
      fired = true;
    },
    click() {
      dry = 0;
    },
    update(
      dt: number,
      seconds: number,
      m: ViewmodelMotion,
      pumpSeconds: number,
      last = false,
      wall = 0,
      reduced = false,
      warmth = 0,
      exposure = 1,
      breakAge = 0,
    ) {
      const motion = reduced ? 0 : m.motionScale;
      const t = age;
      const heat = fired || (++frames < 3 && t < 0.05);
      ignite(heat);
      thread.visible = t > 0.09 && t < 0.74;
      if (thread.visible) {
        threadMaterial.opacity = 0.105 * (1 - ease(t, 0.17, 0.74));
        for (let i = 0; i < thread.count; i++) {
          const h = (i + 0.4) / thread.count;
          puff.position.set(
            Math.sin(h * 9 - 9 * t + shot * 3) * 0.039 * h - 0.012 * h,
            h * Math.min(0.32, t * 0.6),
            -0.018 - h * 0.16,
          );
          const curl = 0.5 + 0.5 * Math.cos(shot + t * 12 - h * 15);
          puff.scale.set((0.014 + 0.042 * h) * curl, 0.023 + 0.064 * h * curl, 1);
          puff.rotation.z = 0.25 * Math.sin(t * 7 + h * 8);
          puff.updateMatrix();
          thread.setMatrixAt(i, puff.matrix);
        }
        thread.instanceMatrix.needsUpdate = true;
      }
      const power = heat
        ? (reduced ? 0.25 : 1) * (frames === 0 ? 1 : frames === 1 ? 0.74 : 0.32)
        : 0;
      flash.material.map!.offset.x = ((shot + frames) % 4) * 0.25;
      flash.rotation.z = shot * 2.4 + 0.12 * frames;
      flash.scale.setScalar((reduced ? 0.48 : 1) * (frames === 0 ? 0.86 : 1.11));
      flash.material.opacity = power;
      const ambient = THREE.MathUtils.clamp(exposure, 0.35, 1.22);
      gun.material.color.setRGB(
        0.61 * ambient + warmth * 0.92 + power * 2.6,
        0.66 * ambient + warmth * 0.37 + power * 1.12,
        0.73 * ambient + warmth * 0.075 + power * 0.24,
      );
      const kick =
        (1 - ease(t, 0.038, 0.291)) * ease(t, 0, 0.038) -
        0.101 * Math.sin(Math.PI * ease(t, 0.215, 0.39));
      if (camera && !reduced && kick !== 0) {
        offset.setFromEuler(
          pose.set(0.115 * kick, 0.012 * side * kick, (0.032 * side - 0.009) * kick),
        );
        camera.quaternion.multiply(offset);
      }
      // Cock the action once on the way up. A real shot interrupts this pose immediately.
      const firstRack = raise < 1 && pumpSeconds === 0 ? 0.78 - Math.max(0, raise - 0.17) : 0;
      shotgunRackPose(firstRack > 0 ? firstRack : pumpSeconds, rack);
      gun.pump.position.z = 0.117 * rack.pumpSlide;
      // Keep the elbow below the sight line as the wrist follows the slide.
      const bend = rack.pumpSlide * (reduced ? 0 : 1);
      gun.forearm!.rotation.set(0.77 + 0.21 * bend, -0.69 - 0.16 * bend, 0.17 - 0.23 * bend, "YXZ");
      gun.bolt.position.z = 0.096 * rack.pumpSlide;
      const step = m.stridePhase;
      const pace = (m.moving ? 1 : 0) * motion;
      const smooth = 1 - Math.exp(-dt * 15);
      tuck += (Math.max(wall, m.sprinting ? 1 : 0) - tuck) * smooth;
      drop += ((m.grounded ? 0 : 1) - drop) * smooth;
      slide += (pace - slide) * smooth;
      const draw = 1 - ease(raise, 0, 0.46);
      const inspect = Math.sin(Math.PI * ease(raise, 0, 0.78));
      // The breech catches before the keepers release. The gate fade is only 180 ms.
      const split = reduced ? 0 : ease(breakAge, 0.006, 0.069);
      const fall = reduced ? 0 : Math.pow(ease(breakAge, 0.104, 0.208), 2);
      detach(split > 0);
      if (split > 0) gun.material.color.multiplyScalar(1 + 3 * split * (1 - fall));
      gun.barrel!.position.set(-0.023 * split, 0.11 * split - 0.48 * fall, -0.068 * split);
      gun.barrel!.rotation.set(0.084 * split - 0.69 * fall, 0.31 * split, 0);
      gun.bands!.position.set(0.12 * split, 0.09 * split - 0.49 * fall, 0);
      gun.bands!.rotation.z = split * 1.74;
      gun.bolt.position.z += 0.042 * (split - fall);
      const spent = last || breakAge > 0 ? fall : 0;
      const reach = reduced ? 0 : draw;
      const lower = reduced ? 0 : 1 - ease(raise, 0.086, 0.241) + spent;
      const bob = 0.006 * Math.sin(seconds * 2.5) * motion + 0.013 * Math.cos(step * 2) * slide;
      const recoil = kick * (reduced ? 0.13 : 1),
        rackWeight = reduced ? 0 : 1;
      const dip = (drop * 0.051 + tuck * 0.046) * motion + m.landingDip * 0.24;
      const tap = Math.sin(Math.PI * ease(dry, 0, 0.115));
      const lean = motion * tuck * (1 - 0.63 * (m.slideDepth ?? 0));
      // Compress about the eye as stone approaches. This preserves the screen
      // pose and keeps the slide and its hand on the same side of the wall.
      root.scale.setScalar(THREE.MathUtils.lerp(viewScale, 0.215, ease(wall, 0.4, 0.95)));
      poseGun(
        0.287 + 0.022 * Math.sin(step) * slide + m.swayYaw * 0.3 - 0.04 * inspect * rackWeight,
        -0.222 +
          bob -
          0.38 * lower -
          dip +
          0.018 * recoil -
          0.022 * rack.dip * rackWeight +
          0.014 * inspect * rackWeight,
        -0.614 -
          0.18 * reach +
          0.108 * recoil +
          0.063 * lean -
          0.041 * inspect * rackWeight +
          0.006 * tap,
        0.004 +
          0.34 * recoil -
          0.31 * lower -
          0.22 * lean +
          m.swayPitch -
          0.018 * tap +
          rack.pitch * rackWeight,
        0.149 +
          0.53 * reach +
          0.23 * lean +
          m.swayYaw +
          0.1 * inspect * rackWeight +
          0.036 * recoil,
        -0.148 +
          2 * m.swayYaw -
          0.41 * lean -
          0.38 * (m.slideDepth ?? 0) * motion +
          0.05 * Math.sin(step) * slide +
          (0.18 * inspect + rack.roll - 0.085 * recoil) * rackWeight,
      );
      age += dt;
      dry += dt;
      raise += dt;
      fired = false;
    },
    dispose() {
      root.removeFromParent();
      thread.dispose();
      resources.dispose(root);
    },
  };
}
