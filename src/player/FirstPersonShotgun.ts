import * as THREE from "three";
import { createReload } from "./ShotgunReload";
import { softenCloseLight } from "../world/CloseLight";
import { createMuzzlePlume, plumeMap } from "../world/ShotgunPlume";
import type { ViewmodelMotion } from "./FirstPersonMotion";
import type { DungeonMaterials } from "../world/MaterialLibrary";
import { createPumpShotgun, batchPumpShotgunForRuntime } from "../world/ShotgunFactory";
import { tagOwnedMaterialTextures, ThreeResourceDisposer } from "../world/ThreeResourceDisposer";
import { shotgunRackPose, SHOTGUN_ZERO_DISTANCE } from "../game/Shotgun";

const ease = THREE.MathUtils.smoothstep;
export function createFirstPersonShotgun(materials?: DungeonMaterials) {
  const gun = createPumpShotgun(materials, true);
  const reload = createReload(gun);
  const torchSoftness = new THREE.Uniform(0);
  softenCloseLight(gun.material, torchSoftness);
  softenCloseLight(gun.support!.material, torchSoftness);
  batchPumpShotgunForRuntime(gun);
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
  const lowerFlash = flash.clone();
  lowerFlash.name = "Lower muzzle flash";
  gun.lowerMuzzle.add(lowerFlash);
  // Visibly identify a chambered incendiary round flush inside the breech port
  // and as a heated ember collar on the barrel crown.
  const chamberGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0xff8c28,
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
  });
  const chamberedFire = new THREE.Mesh(
    new THREE.BoxGeometry(0.005, 0.014, 0.064),
    chamberGlowMaterial,
  );
  chamberedFire.name = "Chambered fire shell cue";
  chamberedFire.position.set(-0.031, 0.005, -0.055);
  chamberedFire.visible = false;
  const emberBandMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7b22,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const emberBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.0042, 6, 16),
    emberBandMaterial,
  );
  emberBand.name = "Fire shell muzzle ember ring";
  emberBand.position.set(0, 0, 0.042);
  emberBand.visible = false;
  gun.root.add(chamberedFire);
  gun.muzzle.add(emberBand);
  const muzzleOffset = new THREE.Vector3();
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
    brace = 0,
    slide = 0,
    fired = false,
    firedFireShell = false;
  const pose = new THREE.Euler(0, 0, 0, "YXZ"),
    offset = new THREE.Quaternion();
  const resources = new ThreeResourceDisposer();
  function poseGun(x: number, y: number, z: number, pitch: number, yaw: number, roll = 0) {
    // Zero the upper bore at 4.5 m, even when the viewmodel compresses near stone.
    const range = SHOTGUN_ZERO_DISTANCE / root.scale.x + z;
    const horizontal = Math.hypot(x, range);
    const elevation =
      Math.atan2(-y, horizontal) - Math.asin(gun.muzzle.position.y / Math.hypot(horizontal, y));
    root.position.set(x, y, z).multiplyScalar(root.scale.x);
    root.quaternion.setFromEuler(pose.set(elevation + pitch, Math.atan2(x, range) + yaw, roll));
    muzzleOffset
      .copy(gun.muzzle.position)
      .applyQuaternion(root.quaternion)
      .multiplyScalar(root.scale.x)
      .add(root.position);
    if (camera) {
      root.position.applyQuaternion(camera.quaternion).add(camera.position);
      root.quaternion.premultiply(camera.quaternion);
    }
  }
  function ignite(on: boolean) {
    lowerFlash.visible = flash.visible = on;
    thread.visible = on;
  }
  return {
    root,
    shellPort: gun.shellPort,
    muzzleOffset,
    attach(view: THREE.Camera, scene: THREE.Object3D) {
      camera = view;
      scene.add(root);
    },
    setVisible(show: boolean) {
      root.visible = show;
    },
    setWarmupVisible(show: boolean) {
      root.visible = show;
      reload.glove.visible =
        reload.round.visible =
        reload.fireRound.visible =
        reload.gate.visible =
          show;
      chamberedFire.visible = emberBand.visible = show;
      ignite(show);
      if (show) poseGun(0.176, -0.227, -0.591, 0, 0);
    },
    reset() {
      reload.reset();
      age = 2;
      frames = 3;
      raise = 1;
      dry = 1;
      slide = brace = tuck = drop = 0;
      fired = false;
      firedFireShell = false;
      chamberedFire.visible = emberBand.visible = false;
      ignite(false);
    },
    draw() {
      raise = 0;
    },
    kick(fireShell = false) {
      frames = 0;
      shot++;
      side = Math.sin(shot * 2.38);
      age = 0;
      raise = 1;
      fired = true;
      firedFireShell = fireShell;
    },
    click() {
      dry = 0;
    },
    update(
      dt: number,
      seconds: number,
      m: ViewmodelMotion,
      pumpSeconds: number,
      load = 0,
      wall = 0,
      reduced = false,
      warmth = 0,
      exposure = 1,
      torchBurn = 0,
      fireLoaded = 0,
      loadingFire = false,
    ) {
      const motion = reduced ? 0 : m.motionScale;
      const hasFire = fireLoaded > 0;
      chamberedFire.visible = hasFire;
      emberBand.visible = hasFire;
      if (hasFire) {
        const pulse = reduced ? 0.72 : 0.64 + 0.28 * Math.sin(seconds * 7.4);
        emberBandMaterial.opacity = pulse;
        chamberGlowMaterial.opacity = reduced ? 0.85 : 0.76 + 0.24 * Math.sin(seconds * 7.4);
      }
      // End the whole return with the rack, including a restored or cancelled pump.
      const t = pumpSeconds > 0 || fired ? age : 2;
      const heat = fired || (++frames < 2 && t < 0.041);
      ignite(heat);
      thread.visible = t > 0.09 && t < 0.74;
      if (thread.visible) {
        threadMaterial.color.setHex(firedFireShell ? 0xffae66 : 0xd7c4ab);
        threadMaterial.opacity =
          (reduced ? 0.09 : firedFireShell ? 0.31 : 0.215) * (1 - ease(t, 0.17, 0.74));
        for (let i = 0; i < thread.count; i++) {
          const h = (i + 0.4) / thread.count;
          puff.position.set(
            Math.sin(h * 9 - 9 * t + shot * 3) * 0.039 * h - 0.012 * h,
            h * Math.min(0.32, t * 0.6),
            -0.018 - h * 0.16,
          );
          const curl = 0.5 + 0.5 * Math.cos(shot + t * 12 - h * 15);
          puff.scale.set((0.023 + 0.062 * h) * curl, 0.035 + 0.083 * h * curl, 1);
          puff.rotation.z = 0.25 * Math.sin(t * 7 + h * 8);
          puff.updateMatrix();
          thread.setMatrixAt(i, puff.matrix);
        }
        thread.instanceMatrix.needsUpdate = true;
      }
      const power = heat ? (reduced ? 0.25 : 1) * (frames === 0 ? 1 : 0.57) : 0;
      const fireBoost = firedFireShell ? 1.38 : 1;
      flash.material.map!.offset.x = ((shot + frames) % 4) * 0.25;
      flash.rotation.z = shot * 2.4 + 0.12 * frames;
      flash.scale.setScalar((reduced ? 0.48 : 1) * fireBoost * (frames === 0 ? 0.64 : 0.38));
      lowerFlash.rotation.z = flash.rotation.z + 1.91;
      lowerFlash.scale.copy(flash.scale);
      flash.material.opacity = power;
      // Tucking against a wall turns the gun away from the fire. Leave room
      // for that grazing light and for the brief pulse of the muzzle flash.
      const peak = 11 + 5 * wall + 48 * power;
      torchSoftness.value = torchBurn / peak;
      // The muzzle light is very close to the camera. Limit its peak without tinting the albedo.
      const gain = 1.12 / (1 + 0.58 * warmth + 0.35 * exposure + power * 3.5);
      gun.material.color.setScalar(gain);
      gun.support!.material.color.setScalar(gain);
      // Strike on the firing frame, then settle the shoulder before the muzzle.
      const impact = ease(t, 0, 0.035);
      const kick =
        impact * (1 - ease(t, 0.075, 0.39)) - 0.106 * Math.sin(Math.PI * ease(t, 0.334, 0.5));
      const shoulder = impact * (1 - ease(t, 0.053, 0.535));
      if (camera && shoulder !== 0 && motion > 0 && !m.bodycam) {
        offset.setFromEuler(
          pose.set(
            0.159 * shoulder * motion,
            0.013 * side * shoulder * motion,
            (0.048 * side - 0.015) * shoulder * motion,
          ),
        );
        camera.quaternion.multiply(offset);
      }
      // Cock the action once on the way up. A real shot interrupts this pose immediately.
      const firstRack = raise < 1 && pumpSeconds === 0 ? 0.78 - Math.max(0, raise - 0.17) : 0;
      shotgunRackPose(firstRack > 0 ? firstRack : pumpSeconds, rack);
      gun.pump.position.z = 0.103 * rack.pumpSlide;
      gun.trigger.position.z = 0.006 * (1 - ease(t, 0.07, 0.19));
      // Keep the elbow below the sight line as the wrist follows the slide.
      const down = m.lookDown ?? 0;
      const bend = rack.pumpSlide * (reduced ? 0 : 1);
      gun.support!.rotation.set(
        -1.07 + 0.11 * bend,
        -0.16 - 0.05 * bend,
        0.095 + 0.08 * bend,
        "YXZ",
      );
      gun.bolt.position.z = 0.073 * rack.pumpSlide;
      const step = m.stridePhase;
      const pace =
        m.moving && m.grounded && !m.sliding && !m.dashing
          ? (m.sprinting ? 1.24 : 1) * (1 - (m.slideDepth ?? 0) * 0.48) * motion
          : 0;
      const smooth = 1 - Math.exp(-dt * 15);
      tuck += (Math.max(wall, m.sprinting ? 1 : 0) - tuck) * smooth;
      drop += ((m.grounded ? 0 : 1) - drop) * smooth;
      slide += (pace - slide) * smooth;
      // Draw the stock into the shoulder as the feet go forward. The elbow
      // catches up after the initial dip and trails the rise out of the slide.
      brace += ((m.sliding ? 1 : 0) - brace) * (1 - Math.exp(-dt * 9));
      const fold = brace * motion;
      const draw = 1 - ease(raise, 0, 0.46);
      const inspect = Math.sin(Math.PI * ease(raise, 0, 0.78));
      gun.support!.position.set(0, 0, 0);
      const cant = reload.pose(dt, load, reduced, fired, loadingFire);
      const reach = reduced ? 0 : draw;
      const lower = reduced ? 0 : 1 - ease(raise, 0.086, 0.241);
      const bob =
        0.007 * Math.sin(seconds * 1.65) * motion -
        (0.021 * Math.cos(step * 2 - 1.03) - 0.009 * Math.cos(step)) * slide;
      const recoil = kick * (reduced ? 0.13 : 1),
        rackWeight = reduced ? 0 : 1;
      const dip = (drop * 0.051 + tuck * 0.046) * motion + m.landingDip * 0.24;
      const tap = Math.sin(Math.PI * ease(dry, 0, 0.115));
      const lean = motion * tuck * (1 - 0.63 * (m.slideDepth ?? 0));
      const bodycam = !!m.bodycam;
      // Attenuate chest-view framing and independent arm inertia near stone and while loading shells.
      const wallClear = 1 - Math.min(1, wall) * 0.85;
      const reloadClear = 1 - Math.min(1, cant) * 0.65;
      const inertiaScale = bodycam ? wallClear * reloadClear : 0;
      const bcBaseX = bodycam ? -0.014 * wallClear : 0;
      const bcBaseY = bodycam ? 0.022 * wallClear : 0;
      const bcBaseZ = bodycam ? 0.024 * wallClear : 0;
      const bcPitch = bodycam ? (m.weaponPitch ?? 0) * inertiaScale : 0;
      const bcYaw = bodycam ? (m.weaponYaw ?? 0) * inertiaScale : 0;
      const bcRoll = bodycam ? (m.weaponRoll ?? 0) * inertiaScale : 0;
      // Shoulder-stock recoil pivot: muzzle climbs cleanly while stock drives straight into the shoulder.
      const stockClimb = bodycam ? 0.022 * recoil : 0;
      const stockKickZ = bodycam ? 0.018 * recoil : 0;
      const stockPitch = bodycam ? 0.032 * recoil : 0;
      // Compress about the eye as stone approaches. This preserves the screen
      // pose and keeps the slide and its hand on the same side of the wall.
      root.scale.setScalar(THREE.MathUtils.lerp(viewScale, 0.215, ease(wall, 0.4, 0.95)));
      poseGun(
        0.176 +
          bcBaseX +
          (m.weaponX ?? 0) * inertiaScale -
          0.104 * down +
          0.039 * Math.sin(step - 0.49) * slide +
          m.swayYaw * 0.38 * motion -
          0.054 * fold -
          0.025 * inspect * rackWeight +
          0.038 * cant,
        -0.227 +
          bcBaseY +
          (m.weaponY ?? 0) * inertiaScale -
          0.042 * down +
          bob -
          0.38 * lower -
          dip +
          0.026 * fold +
          (0.018 * recoil + stockClimb) -
          0.022 * rack.dip * rackWeight +
          0.006 * inspect * rackWeight +
          m.swayPitch * 0.4 * motion +
          0.063 * cant,
        -0.591 +
          bcBaseZ +
          (m.weaponZ ?? 0) * inertiaScale -
          0.065 * reach +
          (0.153 * recoil + stockKickZ) +
          0.046 * fold +
          0.063 * lean -
          0.018 * inspect * rackWeight +
          0.006 * tap -
          0.047 * cant,
        0.204 * recoil +
          stockPitch +
          bcPitch +
          0.105 * cant -
          0.31 * lower -
          0.018 * tap +
          rack.pitch * rackWeight,
        0.09 * reach + bcYaw + 0.021 * inspect * rackWeight + 0.023 * side * recoil + 0.63 * cant,
        -0.67 * cant - 0.063 * recoil * motion + bcRoll,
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
