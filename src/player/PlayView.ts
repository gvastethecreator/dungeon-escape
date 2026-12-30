import type { HurtState } from "../systems/HurtState";
/**
 * What the player feels through the eyes: the hands, the camera shake after a hit and the
 * lens of the screen. It writes the camera only after the controller has placed it.
 */
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import { Runner } from "./Runner";
import { ActionFeedback } from "./ActionFeedback";
import * as THREE from "three";
import type { DungeonMood, DungeonMoodId } from "../systems/DungeonMood";
import { computeBiomeLensFeel } from "../systems/BiomeLensFeel";
import { computeHazardFeel, decayHazardHitBoost } from "../systems/HazardFeel";
import type { PovPostFx } from "../systems/PovPostFx";
import { BODYCAM_LENS_DEFAULT, computeBodycamLens } from "../systems/BodycamOptics";
import type { BodycamCameraPose } from "./BodycamRig";
import {
  computePovFeel,
  decayExhaustionTrauma,
  decayHitTrauma,
  PovFeelState,
  samplePovShake,
} from "../systems/povFeel";
import { FirstPersonMotion, type FirstPersonMotionInput } from "./FirstPersonMotion";
import { createFirstPersonShotgun } from "./FirstPersonShotgun";
import { createFirstPersonTorch, FIRST_PERSON_TORCH_SCALE } from "./FirstPersonTorch";

export interface PlayViewPorts {
  camera: THREE.PerspectiveCamera;
  scene: THREE.Object3D;
  /** Sprint speed in metres per second. */
  maxSpeed: number;
  povPost: Pick<
    PovPostFx,
    "setParams" | "setHazardFeel" | "setBiomeLensFeel" | "setBodycamLens" | "power"
  >;
  onBodycamRecoil?: (side: number, reducedMotion: boolean) => void;
  onBodycamReload?: (reducedMotion: boolean) => void;
}

export interface PlayViewFrame {
  delta: number;
  seconds: number;
  /** The simulation runs: no pause, no menu. */
  active: boolean;
  /** First-person equipment is visible only under player control. */
  handsActive: boolean;
  reducedMotion: boolean;
  player: FirstPersonMotionInput & {
    readonly speed: number;
    readonly verticalSpeed: number;
    readonly sliding?: boolean;
  };
  justExhausted: boolean;
  threatDistance: number | null;
  itemReach: number;
  itemImpulse: number;
  torchBurn: number;
  torchSeconds: number;
  torchWall?: number;
  /** Brightness of the lantern in this frame. */
  lantern: number;
  shotgunEquipped: boolean;
  shotgunLoadRemaining: number;
  shotgunFireLoaded?: number;
  shotgunLoadingFire?: boolean;
  shotgunWarmth: number;
  shotgunWall: number;
  shotgunPumpRemaining: number;
  mobilityBoostRemaining: number;
  hazardKind: Parameters<typeof computeHazardFeel>[0];
  hurt: HurtState;
  redTint: number;
  moodId: DungeonMoodId | null;
  bodycam?: boolean;
  bodycamLens?: number;
  bodycamPose?: Readonly<BodycamCameraPose>;
}

function recoil(age: number) {
  return age >= 0 && age < 0.46 ? Math.sin(age * 6.83) * Math.exp(-age * 3.7) : 0;
}

export class PlayView {
  private flameTime = 0;
  readonly runner: Runner;
  readonly feedback = new ActionFeedback();
  private readonly torch = createFirstPersonTorch();
  private torchGrab = 1;
  private torchHeld = false;
  private releaseAge = 1;
  private readonly shotgun = createFirstPersonShotgun();
  private readonly motion = new FirstPersonMotion();
  private readonly feel = new PovFeelState();
  private readonly shakeEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly bodycamEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly bodycamQuat = new THREE.Quaternion();
  private bodycamShotIndex = 0;
  private prevShotgunLoad = 0;
  private lastReducedMotion = false;
  /** Brief boost for the hazard lens right after a surface damage tick (0..1). */
  private hazardHitBoost = 0;
  /** Residual camera trauma after a hit (0..1); keeps shaking for a few seconds. */
  shakeAmount = 1;
  private hitTrauma = 0;
  /** Residual camera wobble after sprint stamina empties (0..1). */
  private exhaustionTrauma = 0;

  constructor(private readonly ports: PlayViewPorts) {
    this.runner = new Runner(ports.scene, this.torch.root, this.shotgun.root);
    for (const hand of [this.torch, this.shotgun]) {
      hand.attach(ports.camera, ports.scene);
      hand.setVisible(false);
    }
  }

  shake(trauma: number): void {
    this.hitTrauma = Math.max(this.hitTrauma, trauma);
  }

  hazardHit(): void {
    this.hazardHitBoost = 1;
  }

  get muzzleOffset() {
    return this.shotgun.muzzleOffset;
  }
  get shellPort() {
    return this.shotgun.shellPort;
  }
  hideEquipment() {
    this.torch.setVisible(false);
    this.shotgun.setVisible(false);
  }

  takeTorch() {
    this.torchGrab = 0;
  }

  drawShotgun() {
    this.torchGrab = 1;
    this.shotgun.draw();
  }
  dryShotgun() {
    this.shotgun.click();
  }
  kickShotgun(fireShell = false): void {
    this.torchGrab = 1;
    this.shotgun.kick(fireShell);
    this.bodycamShotIndex += 1;
    this.ports.onBodycamRecoil?.(Math.sin(this.bodycamShotIndex * 2.38), this.lastReducedMotion);
  }

  placeTorchLight(target: THREE.Vector3): void {
    if (this.torch.root.visible) {
      target
        .copy(this.torch.lightOffset)
        .applyQuaternion(this.ports.camera.quaternion)
        .add(this.ports.camera.position);
    }
  }

  setMood(mood: DungeonMood): void {
    this.torch.setMood(mood);
  }

  setWarmupVisible(visible: boolean): void {
    this.runner.warm(visible);
    this.torch.setWarmupVisible(visible);
    this.shotgun.setWarmupVisible(visible);
  }

  reset(): void {
    this.hazardHitBoost = 0;
    this.hitTrauma = 0;
    this.exhaustionTrauma = 0;
    this.torchGrab = 1;
    this.shotgun.reset();
    this.runner.reset();
    this.hideEquipment();
    this.releaseAge = 1;
    this.torchHeld = false;
    this.prevShotgunLoad = 0;
    this.feedback.reset();
    this.feel.reset();
  }

  get handMotion() {
    return this.motion;
  }

  update(frame: PlayViewFrame): void {
    const { active, delta } = frame;
    this.lastReducedMotion = frame.reducedMotion;
    if (
      active &&
      frame.bodycam &&
      this.prevShotgunLoad > 0 &&
      (frame.shotgunLoadRemaining === 0 || frame.shotgunLoadRemaining > this.prevShotgunLoad + 0.05)
    ) {
      this.ports.onBodycamReload?.(frame.reducedMotion);
    }
    this.prevShotgunLoad = frame.shotgunLoadRemaining;
    this.hazardHitBoost = active ? decayHazardHitBoost(this.hazardHitBoost, delta) : 0;
    this.hitTrauma = active ? decayHitTrauma(this.hitTrauma, delta) : 0;
    if (active && frame.justExhausted) this.exhaustionTrauma = 1;
    this.exhaustionTrauma = active ? decayExhaustionTrauma(this.exhaustionTrauma, delta) : 0;
    this.updateLens(frame);
    this.updateHands(frame);
  }

  private updateHands(frame: PlayViewFrame): void {
    const { delta, seconds, handsActive, torchBurn } = frame;
    this.motion.update(frame.player, delta, frame.reducedMotion, handsActive, !!frame.bodycam);
    if (frame.bodycam && frame.itemReach > 0) {
      const reachScale = 1 - Math.min(1, frame.itemReach) * 0.65;
      this.motion.weaponX *= reachScale;
      this.motion.weaponY *= reachScale;
      this.motion.weaponZ *= reachScale;
      this.motion.weaponYaw *= reachScale;
      this.motion.weaponPitch *= reachScale;
      this.motion.weaponRoll *= reachScale;
    }
    const { x: ice, y: fire } = this.ports.povPost.power.clock;
    const freeze = ice >= 0 && ice < 10;
    this.flameTime += delta * (freeze ? 0.35 : 1);
    const { objects, omens } = this.ports.povPost.power;
    const collect = objects.elements[15]!;
    const weight = 0.064 * recoil(collect - 0.14) + 0.09 * recoil(collect - 0.84);
    const dim = THREE.MathUtils.smoothstep(omens.elements[3]!, 0, 0.64);
    const power = this.ports.povPost.power;
    const mirror = power.afflictions.elements[11]!;
    const catchImpact = recoil(power.blessings.elements[3]! - 0.12);
    const crossing = recoil(mirror - 0.23) + recoil(mirror - MIRROR_CURSE_DURATION_SECONDS);
    if (!frame.reducedMotion && handsActive)
      this.ports.camera.position.y -= 0.075 * catchImpact + 0.044 * crossing;
    const dip =
      weight +
      0.095 * catchImpact +
      0.12 * crossing +
      0.115 * recoil(fire - 1) +
      0.074 * (recoil(ice) + recoil(ice - 10));
    const landing = this.motion.landingDip;
    const yaw = this.motion.swayYaw;
    const kick = handsActive && !frame.reducedMotion ? frame.hurt.kick : 0;
    this.motion.swayYaw += frame.hurt.source.x * kick * 0.28;
    this.motion.landingDip += kick * 0.107 + this.feedback.dip * 0.115;
    this.motion.swayYaw += this.feedback.bank * 0.085;
    if (!frame.reducedMotion) this.motion.landingDip += dip;
    const spin = this.ports.povPost.power.afflictions.elements[15]!;
    const gust =
      frame.mobilityBoostRemaining > 0
        ? Math.min(1, this.ports.povPost.power.blessings.elements[13]! / 10)
        : 0;
    const pressure =
      fire < 0 ? 0 : fire < 1 ? -fire * 0.83 : 1.62 * Math.max(0, 1 - (fire - 1) * 2.2);
    const jump = omens.elements[15]!;
    const depth = frame.player.slideDepth ?? 0;
    this.motion.landingDip += depth * 0.047;
    // A brief handoff, never a weapon switch. Live shooting and reloading
    // always own the next frame even if the gesture has just started.
    if (
      !handsActive ||
      frame.reducedMotion ||
      frame.shotgunLoadRemaining ||
      frame.shotgunPumpRemaining
    )
      this.torchGrab = 1;
    const grab = this.torchGrab;
    if (grab < 1) this.torchGrab += delta / 0.62;
    const armed = frame.shotgunEquipped;
    const lit = torchBurn > 0;
    if (lit || armed || frame.reducedMotion) this.releaseAge = 1;
    else if (this.torchHeld) this.releaseAge = 0;
    else if (handsActive) this.releaseAge += delta;
    this.torchHeld = lit && !armed;
    const dropping = this.releaseAge < 0.36;
    // The body's right arm waits until the hand letting go of the torch has left.
    this.runner.carried = armed ? "shotgun" : lit || dropping ? "torch" : "empty";
    const showTorch = handsActive && (lit || dropping) && (!armed || (grab >= 0.16 && grab < 0.84));
    this.torch.setVisible(showTorch);
    if (showTorch) {
      this.torch.update(
        delta,
        this.flameTime,
        this.motion,
        frame.lantern * torchBurn * (1 - 0.43 * dim),
        (0.18 + 0.82 * torchBurn) *
          (freeze ? 0.47 : 1 + (jump >= 0 && !frame.reducedMotion ? 0.61 * recoil(jump) : 0)),
        frame.reducedMotion ? 0 : pressure + gust + (spin >= 0 ? 0.72 * Math.sin(spin * 4.7) : 0),
        frame.torchWall,
        frame.torchSeconds,
        dropping ? this.releaseAge : -1,
      );
    }

    const showShotgun = handsActive && armed && !showTorch;
    this.shotgun.setVisible(showShotgun);
    if (showShotgun) {
      this.shotgun.update(
        delta,
        seconds,
        this.motion,
        frame.shotgunPumpRemaining,
        frame.shotgunLoadRemaining,
        frame.shotgunWall,
        frame.reducedMotion,
        frame.shotgunWarmth,
        frame.lantern,
        torchBurn,
        frame.shotgunFireLoaded ?? 0,
        frame.shotgunLoadingFire ?? false,
      );
    }
    if (!frame.reducedMotion && (showTorch || showShotgun)) {
      const root = showTorch ? this.torch.root : this.shotgun.root;
      // Object3D translations ignore scale. Keep the pickup arc inside the
      // same compressed space as the grip when the player reaches a wall.
      const compression = showTorch ? root.scale.x / FIRST_PERSON_TORCH_SCALE : 1;
      if (grab < 1) {
        const ease = THREE.MathUtils.smoothstep;
        if (showTorch) {
          const lift = ease(grab, armed ? 0.16 : 0, 0.46);
          const release = armed ? ease(grab, 0.63, 0.84) : 0;
          const arc = lift * (1 - ease(grab, 0.47, armed ? 0.84 : 0.95));
          root.translateY((-0.81 * (1 - lift + release) + 0.06 * arc) * compression);
          root.translateX(-0.14 * arc * compression);
          root.rotateZ(0.18 * arc);
        } else root.translateY(-0.68 * (ease(grab, 0, 0.16) - ease(grab, 0.84, 1)));
      }
      if (showShotgun) root.translateX(frame.itemReach * 0.125);
      root.translateY((-0.086 * frame.itemReach + 0.035 * frame.itemImpulse) * compression);
    }
    this.motion.landingDip = landing;
    this.motion.swayYaw = yaw;
  }

  /** Close enemies shake a little; hits keep the lens unstable for a few seconds. */
  private updateLens(frame: PlayViewFrame): void {
    const { active, reducedMotion } = frame;
    const { camera, povPost, maxSpeed } = this.ports;
    const target = computePovFeel({
      sprinting: frame.player.sprinting && active,
      speedRatio: active ? THREE.MathUtils.clamp(frame.player.speed / maxSpeed, 0, 1) : 0,
      threatDistance: active ? frame.threatDistance : null,
      // A green fringe separates from the amber eyes against Molten's red stone.
      threatFringeScale: frame.moodId === "molten" ? 0.12 : 1,
      hitTrauma: active ? this.hitTrauma : 0,
      exhaustionTrauma: active ? this.exhaustionTrauma : 0,
      // Ease the tail out over the last ~1.5s instead of cutting the FX cold.
      mobilityBoost: active ? Math.min(1, frame.mobilityBoostRemaining / 1.5) : 0,
      reducedMotion,
    });
    const feel = this.feel.apply(target, frame.delta);
    const lens = computeBodycamLens(
      !!frame.bodycam,
      frame.bodycamLens ?? BODYCAM_LENS_DEFAULT,
      camera.fov,
      reducedMotion,
    );
    povPost.setBodycamLens(lens.panini, lens.barrel);
    if (active && frame.bodycam && !reducedMotion && frame.bodycamPose) {
      const { cosmeticPitch, cosmeticYaw } = frame.bodycamPose;
      if (Math.abs(cosmeticPitch) > 1e-6 || Math.abs(cosmeticYaw) > 1e-6) {
        this.bodycamEuler.set(cosmeticPitch, cosmeticYaw, 0, "YXZ");
        this.bodycamQuat.setFromEuler(this.bodycamEuler);
        camera.quaternion.multiply(this.bodycamQuat);
      }
    }
    if (active && !reducedMotion && this.feedback.dip) {
      camera.position.y -= this.feedback.dip * 0.091 * frame.player.cameraMotion;
      camera.rotateZ(this.feedback.bank * 0.046 * frame.player.cameraMotion);
    }
    const shock = povPost.power.impacts.elements[11]!;
    if (active && !reducedMotion && shock >= 0)
      camera.position.y += this.shakeAmount * 0.113 * Math.sin(38 * shock) * Math.exp(-shock * 8);
    const opening = povPost.power.objects.elements[15]!;
    if (active && !reducedMotion && opening > 0) {
      camera.position.y -=
        this.shakeAmount * (0.049 * recoil(opening - 0.13) + 0.032 * recoil(opening - 0.81));
    }
    if (!reducedMotion && feel.shake > 0.002) {
      const shake = samplePovShake(frame.seconds, feel.shake * this.shakeAmount);
      camera.position.x += shake.x;
      camera.position.y += shake.y;
      this.shakeEuler.setFromQuaternion(camera.quaternion);
      this.shakeEuler.z += shake.roll;
      camera.quaternion.setFromEuler(this.shakeEuler);
    }
    const hurt = frame.hurt;
    povPost.power.hurt.update(hurt, active, camera.aspect);
    if (active && !reducedMotion && hurt.visible) {
      const spike = hurt.contact === "spikes";
      const kick = hurt.kick * frame.player.cameraMotion * this.shakeAmount;
      const side = spike ? 0 : hurt.source.x;
      camera.position.y += kick * (spike ? 0.119 : 0.029);
      camera.rotateY(side * 0.087 * kick);
      camera.rotateX(
        (spike ? 0.089 : hurt.source.y * 0.073) * kick - hurt.tick * 0.018 * this.shakeAmount,
      );
      camera.rotateZ(
        -side * 0.065 * kick + hurt.toxin * 0.009 * this.shakeAmount * Math.sin(hurt.clock * 2.4),
      );
    }
    povPost.setParams(
      feel.curvature * lens.curvatureScale,
      povPost.power.clock.y >= 0
        ? 0
        : feel.chromatic * (frame.mobilityBoostRemaining > 0 ? 0.36 : 1),
      active ? frame.redTint : 0,
      // Reduced motion: drop animated grain entirely so frozen hash noise does
      // not sit as static dirt. Normal path stays a light living film grade.
      reducedMotion ? 0 : 0.0065,
      !reducedMotion,
    );
    const hazard = active
      ? computeHazardFeel(frame.hazardKind, this.hazardHitBoost, reducedMotion)
      : computeHazardFeel(null);
    povPost.setHazardFeel(hazard.heatwave, hazard.toxinGreen, hazard.iceBlue, hazard.spikeEdge);
    povPost.setBiomeLensFeel(computeBiomeLensFeel(frame.moodId, reducedMotion).waterWarp);
  }
}
