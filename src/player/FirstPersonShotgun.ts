import * as THREE from "three";
import type { ViewmodelMotion } from "./FirstPersonMotion";
import type { DungeonMaterials } from "../world/MaterialLibrary";
import { createPumpShotgun, batchPumpShotgunForRuntime } from "../world/ShotgunFactory";
import { ThreeResourceDisposer } from "../world/ThreeResourceDisposer";
import { shotgunRackPose } from "../game/Shotgun";

const ease = THREE.MathUtils.smoothstep;
export function createFirstPersonShotgun(materials?: DungeonMaterials) {
  const gun = createPumpShotgun(materials, true);
  batchPumpShotgunForRuntime(gun);
  const root = new THREE.Group();
  root.name = "First-person shotgun";
  root.add(gun.root);
  // The near layer is compressed about the eye. Preserve perspective and depth testing.
  root.scale.setScalar(0.46);
  const burst = new THREE.Shape();
  for (let i = 0; i <= 24; i++) {
    const a = (i * Math.PI) / 12,
      r = i % 2 ? 0.056 : 0.125 + 0.058 * Math.sin(i * 7);
    if (i === 0) burst.moveTo(r, 0);
    else burst.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const flash = new THREE.Mesh(
    new THREE.ShapeGeometry(burst),
    new THREE.MeshBasicMaterial({
      color: 0xffaa39,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  flash.name = "Shotgun muzzle flash";
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.087),
    new THREE.MeshBasicMaterial({ color: 0xfff7c5, toneMapped: false }),
  );
  core.scale.z = 2;
  core.position.z = -0.09;
  gun.muzzle.add(flash, core);
  const rack = shotgunRackPose(0);
  let camera: THREE.Camera | undefined;
  let frames = 3,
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
    flash.visible = core.visible = on;
    gun.material.color.setRGB(on ? 2.4 : 1, on ? 1.67 : 1, on ? 1.2 : 1);
  }
  return {
    root,
    attach(view: THREE.Camera, scene: THREE.Object3D) {
      camera = view;
      scene.add(root);
    },
    setVisible(show: boolean) {
      root.visible = show;
    },
    setWarmupVisible(show: boolean) {
      root.visible = show;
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
    ) {
      const motion = reduced ? 0 : m.motionScale;
      const t = age;
      const heat = fired || ++frames < 2;
      ignite(heat);
      flash.rotation.z = seconds * 17;
      flash.scale.setScalar(reduced ? 0.36 : 1);
      const kick =
        (1 - ease(t, 0.046, 0.243)) * ease(t, 0, 0.046) -
        0.07 * Math.sin(Math.PI * ease(t, 0.19, 0.32));
      if (camera && !reduced && kick !== 0) {
        offset.setFromEuler(pose.set(0.066 * kick, -0.008 * kick, -0.014 * kick));
        camera.quaternion.multiply(offset);
      }
      shotgunRackPose(pumpSeconds, rack);
      gun.pump.position.z = 0.117 * rack.pumpSlide;
      gun.bolt.position.z = 0.096 * rack.pumpSlide;
      const step = m.stridePhase;
      const pace = (m.moving ? 1 : 0) * motion;
      const smooth = 1 - Math.exp(-dt * 15);
      tuck += (Math.max(wall, m.sprinting ? 1 : 0) - tuck) * smooth;
      drop += ((m.grounded ? 0 : 1) - drop) * smooth;
      slide += (pace - slide) * smooth;
      const draw = 1 - ease(raise, 0, 0.46);
      const inspect = Math.sin(Math.PI * ease(raise, 0, 0.78));
      const spent = last && pumpSeconds > 0 ? 1 - ease(pumpSeconds, 0, 0.205) : 0;
      const lower = reduced ? 0 : draw + spent;
      const bob = 0.006 * Math.sin(seconds * 2.5) * motion + 0.013 * Math.cos(step * 2) * slide;
      const recoil = kick * (reduced ? 0.13 : 1),
        rackWeight = reduced ? 0 : 1;
      const dip = (drop * 0.051 + tuck * 0.046) * motion + m.landingDip * 0.24;
      const tap = Math.sin(Math.PI * ease(dry, 0, 0.115));
      const lean = motion * tuck;
      poseGun(
        0.181 + 0.022 * Math.sin(step) * slide + m.swayYaw * 0.3 - 0.04 * inspect * rackWeight,
        -0.151 +
          bob -
          0.38 * lower -
          dip +
          0.018 * recoil -
          0.022 * rack.dip * rackWeight +
          0.014 * inspect * rackWeight,
        -0.515 + 0.065 * recoil + 0.063 * lean - 0.041 * inspect * rackWeight + 0.006 * tap,
        0.045 +
          0.235 * recoil -
          0.31 * lower -
          0.22 * lean +
          m.swayPitch -
          0.018 * tap +
          rack.pitch * rackWeight,
        0.123 + 0.23 * lean + m.swayYaw + 0.23 * inspect * rackWeight + 0.036 * recoil,
        -0.052 +
          2 * m.swayYaw -
          0.41 * lean +
          0.05 * Math.sin(step) * slide +
          (0.42 * inspect + rack.roll - 0.085 * recoil) * rackWeight,
      );
      age += dt;
      dry += dt;
      raise += dt;
      fired = false;
    },
    dispose() {
      root.removeFromParent();
      resources.dispose(root);
    },
  };
}
