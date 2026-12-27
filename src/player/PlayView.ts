import type { HurtState } from "../systems/HurtState";
/**
 * What the player feels through the eyes: the hands, the camera shake after a hit and the
 * lens of the screen. It writes the camera only after the controller has placed it.
 */
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import { createSlideBoots } from "./SlideBoots";
import * as THREE from "three";
import type { DungeonMood, DungeonMoodId } from "../systems/DungeonMood";
import { computeBiomeLensFeel } from "../systems/BiomeLensFeel";
import { computeHazardFeel, decayHazardHitBoost } from "../systems/HazardFeel";
import type { PovPostFx } from "../systems/PovPostFx";
import {
  computePovFeel,
  decayExhaustionTrauma,
  decayHitTrauma,
  PovFeelState,
  samplePovShake,
} from "../systems/povFeel";
import { FirstPersonMotion, type FirstPersonMotionInput } from "./FirstPersonMotion";
import { createFirstPersonShotgun } from "./FirstPersonShotgun";
import { createFirstPersonTorch } from "./FirstPersonTorch";

export interface PlayViewPorts {
  camera: THREE.PerspectiveCamera;
  scene: THREE.Object3D;
  /** Sprint speed in metres per second. */
  maxSpeed: number;
  povPost: Pick<PovPostFx, "setParams" | "setHazardFeel" | "setBiomeLensFeel" | "power">;
}

export interface PlayViewFrame {
  delta: number;
  seconds: number;
  /** The simulation runs: no pause, no menu. */
  active: boolean;
  /** `active`, and the run has not ended. */
  handsActive: boolean;
  reducedMotion: boolean;
  player: FirstPersonMotionInput & { readonly speed: number; readonly sliding?: boolean };
  justExhausted: boolean;
  threatDistance: number | null;
  itemReach: number;
  itemImpulse: number;
  torchFuel: number;
  torchWall?: number;
  /** Brightness of the lantern in this frame. */
  lantern: number;
  shotgunEquipped: boolean;
  shotgunShells: number;
  shotgunBreakAge: number;
  shotgunWarmth: number;
  shotgunWall: number;
  shotgunPumpRemaining: number;
  mobilityBoostRemaining: number;
  hazardKind: Parameters<typeof computeHazardFeel>[0];
  drop: number;
  torchLanding: THREE.Vector3;
  hurt: HurtState;
  redTint: number;
  moodId: DungeonMoodId | null;
}

function recoil(age: number) {
  return age >= 0 && age < 0.46 ? Math.sin(age * 6.83) * Math.exp(-age * 3.7) : 0;
}

export class PlayView {
  private flameTime = 0;
  private readonly boots = createSlideBoots();
  private readonly torch = createFirstPersonTorch();
  private readonly shotgun = createFirstPersonShotgun();
  private readonly motion = new FirstPersonMotion();
  private readonly feel = new PovFeelState();
  private readonly shakeEuler = new THREE.Euler(0, 0, 0, "YXZ");
  /** Brief boost for the hazard lens right after a surface damage tick (0..1). */
  private hazardHitBoost = 0;
  /** Residual camera trauma after a hit (0..1); keeps shaking for a few seconds. */
  private hitTrauma = 0;
  /** Residual camera wobble after sprint stamina empties (0..1). */
  private exhaustionTrauma = 0;

  constructor(private readonly ports: PlayViewPorts) {
    ports.scene.add(this.boots);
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

  get shellPort() {
    return this.shotgun.shellPort;
  }
  drawShotgun() {
    this.shotgun.draw();
  }
  dryShotgun() {
    this.shotgun.click();
  }
  kickShotgun(): void {
    this.shotgun.kick();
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
    this.boots.visible = visible;
    this.torch.setWarmupVisible(visible);
    this.shotgun.setWarmupVisible(visible);
  }

  reset(): void {
    this.hazardHitBoost = 0;
    this.hitTrauma = 0;
    this.exhaustionTrauma = 0;
    this.shotgun.reset();
    this.feel.reset();
  }

  update(frame: PlayViewFrame): void {
    const { active, delta } = frame;
    this.hazardHitBoost = active ? decayHazardHitBoost(this.hazardHitBoost, delta) : 0;
    this.hitTrauma = active ? decayHitTrauma(this.hitTrauma, delta) : 0;
    if (active && frame.justExhausted) this.exhaustionTrauma = 1;
    this.exhaustionTrauma = active ? decayExhaustionTrauma(this.exhaustionTrauma, delta) : 0;
    this.updateLens(frame);
    this.updateHands(frame);
  }

  private updateHands(frame: PlayViewFrame): void {
    const { delta, seconds, handsActive, torchFuel } = frame;
    this.motion.update(frame.player, delta, frame.reducedMotion, handsActive);
    const { x: ice, y: fire } = this.ports.povPost.power.clock;
    const freeze = ice >= 0 && ice < 10;
    if (!freeze) this.flameTime += delta;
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
    const key = power.impacts.elements;
    const arrival = key[1] === 0 ? 0.78 : key[1] === 1 ? 0.87 : 0.61;
    const dip =
      0.087 * recoil(key[3] - arrival) +
      weight +
      0.095 * catchImpact +
      0.12 * crossing +
      0.115 * recoil(fire - 1) +
      0.074 * (recoil(ice) + recoil(ice - 10));
    const landing = this.motion.landingDip;
    const yaw = this.motion.swayYaw;
    const kick = handsActive && !frame.reducedMotion ? frame.hurt.kick : 0;
    this.motion.swayYaw += frame.hurt.source.x * kick * 0.28;
    this.motion.landingDip += kick * 0.107;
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
    this.boots.visible = handsActive && !!frame.player.sliding && depth > 0.08;
    if (this.boots.visible) {
      const { camera } = this.ports;
      this.boots.material.color.setRGB(
        0.88 + frame.lantern * 0.6,
        0.86 + frame.lantern * 0.22,
        0.87,
      );
      this.boots.position
        .set(0, -0.014 - 0.17 * (1 - depth), 0.054 * (1 - depth))
        .applyQuaternion(camera.quaternion)
        .add(camera.position);
      this.boots.quaternion.copy(camera.quaternion);
      this.boots.rotateZ(-0.08 * depth * this.motion.motionScale);
    }
    const showTorch = handsActive && torchFuel > 0 && !frame.shotgunEquipped;
    this.torch.setVisible(showTorch);
    if (showTorch) {
      const fuelFade = Math.min(1, torchFuel / 1.2);
      this.torch.update(
        delta,
        this.flameTime,
        this.motion,
        frame.lantern * fuelFade * (1 - 0.43 * dim),
        freeze ? 0.47 : 1 + (jump >= 0 && !frame.reducedMotion ? 0.61 * recoil(jump) : 0),
        frame.reducedMotion ? 0 : pressure + gust + (spin >= 0 ? 0.72 * Math.sin(spin * 4.7) : 0),
        frame.torchWall,
      );
      if (frame.drop > 0) {
        this.torch.root.position.lerp(frame.torchLanding, frame.drop);
        this.torch.root.position.y -= frame.drop * 0.24;
        this.torch.root.rotateZ(-frame.drop * 2.4);
      }
    }

    const showShotgun = handsActive && frame.shotgunEquipped && frame.drop < 1;
    this.shotgun.setVisible(showShotgun);
    if (showShotgun) {
      this.shotgun.update(
        delta,
        seconds,
        this.motion,
        frame.shotgunPumpRemaining,
        frame.shotgunShells === 0,
        frame.shotgunWall,
        frame.reducedMotion,
        frame.shotgunWarmth,
        frame.lantern,
        frame.shotgunBreakAge,
        torchFuel,
      );
    }
    if (!frame.reducedMotion && (showTorch || showShotgun)) {
      const root = showTorch ? this.torch.root : this.shotgun.root;
      root.translateX(frame.itemReach * 0.125);
      root.translateY(-0.086 * frame.itemReach + 0.035 * frame.itemImpulse);
      root.rotateZ(-0.14 * frame.itemReach);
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
    const shock = povPost.power.impacts.elements[11]!;
    if (active && !reducedMotion && shock >= 0)
      camera.position.y += 0.113 * Math.sin(38 * shock) * Math.exp(-shock * 8);
    const opening = povPost.power.objects.elements[15]!;
    if (active && !reducedMotion && opening > 0) {
      camera.position.y -= 0.049 * recoil(opening - 0.13) + 0.032 * recoil(opening - 0.81);
    }
    if (!reducedMotion && feel.shake > 0.002) {
      const shake = samplePovShake(frame.seconds, feel.shake);
      camera.position.x += shake.x;
      camera.position.y += shake.y;
      this.shakeEuler.setFromQuaternion(camera.quaternion);
      this.shakeEuler.z += shake.roll;
      camera.quaternion.setFromEuler(this.shakeEuler);
    }
    const hurt = frame.hurt;
    povPost.power.hurt.update(hurt, active);
    if (active && !reducedMotion && hurt.visible) {
      const spike = hurt.contact === "spikes";
      const kick = hurt.kick * frame.player.cameraMotion;
      const side = spike ? 0 : hurt.source.x;
      camera.position.y += kick * (spike ? 0.119 : 0.029);
      camera.rotateY(side * 0.112 * kick);
      camera.rotateX((spike ? 0.089 : hurt.source.y * 0.073) * kick - hurt.tick * 0.018);
      camera.rotateZ(-side * 0.091 * kick + hurt.toxin * 0.009 * Math.sin(hurt.clock * 2.4));
    }
    povPost.setParams(
      feel.curvature,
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
