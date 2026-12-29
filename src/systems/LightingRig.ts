import { flameStrength, torchTint } from "./LivingLight";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import type { DungeonRenderer } from "./DungeonRenderer";
import { createPmremAdapter } from "./EnvironmentBind";

import {
  INTERIOR_LIGHT_TUNING,
  MATERIAL_FILL_TUNING,
  PLAYER_LANTERN_TUNING,
  resolveInteriorRimColor,
  resolvePlayerLanternColor,
} from "./LightTuning";
import type { DungeonMood } from "./DungeonMood";
import { getDungeonMood } from "./DungeonMood";

const DEFAULT_MOOD = getDungeonMood("ash");

/**
 * Interior light stack: cool bounce (hemi + soft key/rim), warm player
 * lantern as exploration key, FogExp2 for depth. No dynamic shadows —
 * mid-GPU stutter with many torch PointLights.
 *
 * Mood response scales (bounce/key/rim/fog/ibl) come from DungeonMood so
 * bright-albedo biomes (frost) can stay cold without studio wash.
 */
export class LightingRig {
  readonly fog = new THREE.FogExp2(
    DEFAULT_MOOD.fog,
    DEFAULT_MOOD.fogDensity * DEFAULT_MOOD.fogMul * INTERIOR_LIGHT_TUNING.fogScale,
  );
  private readonly hemisphere = new THREE.HemisphereLight(
    DEFAULT_MOOD.hemiSky,
    DEFAULT_MOOD.hemiGround,
    DEFAULT_MOOD.hemiIntensity * DEFAULT_MOOD.bounceScale * INTERIOR_LIGHT_TUNING.bounceScale,
  );
  private readonly key = new THREE.DirectionalLight(
    DEFAULT_MOOD.keyColor,
    DEFAULT_MOOD.keyIntensity * DEFAULT_MOOD.keyScale * INTERIOR_LIGHT_TUNING.keyScale,
  );
  private readonly rim = new THREE.DirectionalLight(
    resolveInteriorRimColor(DEFAULT_MOOD.rimColor),
    DEFAULT_MOOD.rimIntensity * DEFAULT_MOOD.rimScale * INTERIOR_LIGHT_TUNING.rimScale,
  );
  private readonly materialFill = new THREE.AmbientLight(
    MATERIAL_FILL_TUNING.color,
    MATERIAL_FILL_TUNING.intensity * DEFAULT_MOOD.bounceScale * INTERIOR_LIGHT_TUNING.bounceScale,
  );
  private readonly playerFill = new THREE.PointLight(
    PLAYER_LANTERN_TUNING.color,
    PLAYER_LANTERN_TUNING.intensity,
    PLAYER_LANTERN_TUNING.range,
    PLAYER_LANTERN_TUNING.decay,
  );
  private readonly playerBeam = new THREE.SpotLight(
    PLAYER_LANTERN_TUNING.color,
    PLAYER_LANTERN_TUNING.forwardIntensity,
    PLAYER_LANTERN_TUNING.forwardRange,
    PLAYER_LANTERN_TUNING.forwardAngle,
    PLAYER_LANTERN_TUNING.forwardPenumbra,
    PLAYER_LANTERN_TUNING.decay,
  );
  private readonly playerBeamTarget = new THREE.Object3D();
  private readonly target = new THREE.Vector3();
  private readonly beamOrigin = new THREE.Vector3();
  private readonly beamAim = new THREE.Vector3();
  private readonly forwardScratch = new THREE.Vector3(0, 0, -1);
  private mood = DEFAULT_MOOD;
  private baseFogDensity =
    DEFAULT_MOOD.fogDensity * DEFAULT_MOOD.fogMul * INTERIOR_LIGHT_TUNING.fogScale;
  private basePlayerLightIntensity =
    PLAYER_LANTERN_TUNING.intensity * DEFAULT_MOOD.playerLightScale;
  private basePlayerBeamIntensity =
    PLAYER_LANTERN_TUNING.forwardIntensity * DEFAULT_MOOD.playerLightScale;
  private readonly flame = new THREE.Color(0xff882e);
  private readonly cool = new THREE.Color(0xb4cdf0);
  private elapsed = 0;
  private envBound = false;

  private readonly maxDepth: number;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera?: THREE.PerspectiveCamera,
  ) {
    this.maxDepth = camera?.far ?? 0;
    scene.background = new THREE.Color(DEFAULT_MOOD.background);
    scene.fog = this.fog;
    // Cool high bounce + warm-ish ground so stone reads without a sun disk.
    this.key.position.set(-6, 10, 4);
    this.rim.position.set(8, 5, -9);
    this.playerFill.name = "Player radial exploration lantern";
    this.playerBeam.name = "Player forward exploration beam";
    this.playerBeamTarget.name = "Player forward exploration beam target";
    // Dynamic shadow maps on the player light cause interaction stutter.
    this.playerFill.castShadow = false;
    this.playerBeam.castShadow = false;
    this.playerBeam.target = this.playerBeamTarget;
    scene.add(
      this.hemisphere,
      this.key,
      this.rim,
      this.materialFill,
      this.playerFill,
      this.playerBeam,
      this.playerBeamTarget,
    );
  }

  /**
   * One-shot PMREM from a neutral RoomEnvironment so MeshStandard metals
   * leave flat gray. Safe to call once after the play renderer exists.
   * WebGPU uses the node PMREM adapter; WebGL uses THREE.PMREMGenerator.
   * Failures are reported and ignored so boot can continue without IBL.
   */
  async bindEnvironment(renderer: DungeonRenderer): Promise<void> {
    if (this.envBound) return;
    try {
      const pmrem = await createPmremAdapter(renderer);
      if (!pmrem) return;
      // fromScene renders six faces directly, without a panorama conversion.
      const envScene = new RoomEnvironment();
      // Blur keeps reflections soft (interior grit, not chrome studio).
      // Keep sigma below the PMREM 20-sample ceiling; larger blur logs on every reload.
      const envMap = pmrem.fromScene(envScene, 0.035).texture;
      this.scene.environment = envMap;
      this.scene.environmentIntensity =
        this.mood.environmentIntensity * this.mood.iblScale * INTERIOR_LIGHT_TUNING.iblScale;
      pmrem.dispose();
      this.envBound = true;
    } catch (error) {
      console.warn("Environment bind failed; continuing without IBL", error);
    }
  }

  /**
   * Apply dungeon-wide palette + response scales when a layout is activated.
   * Only local lights and illuminated air carry the biome tint.
   */
  applyMood(mood: DungeonMood): void {
    this.mood = mood;
    this.baseFogDensity = mood.fogDensity * mood.fogMul * INTERIOR_LIGHT_TUNING.fogScale;

    this.fog.color.setHex(0);
    this.fog.density = this.baseFogDensity;
    // Match the far plane to fully obscured surfaces at the end of long halls.
    this.scene.background = this.fog.color;
    this.hemisphere.color.setHex(mood.hemiSky);
    this.hemisphere.groundColor.setHex(mood.hemiGround);
    this.hemisphere.intensity =
      mood.hemiIntensity * mood.bounceScale * INTERIOR_LIGHT_TUNING.bounceScale;
    this.key.color.setHex(mood.keyColor);
    this.key.intensity = mood.keyIntensity * mood.keyScale * INTERIOR_LIGHT_TUNING.keyScale;
    this.rim.color.setHex(resolveInteriorRimColor(mood.rimColor));
    this.rim.intensity = mood.rimIntensity * mood.rimScale * INTERIOR_LIGHT_TUNING.rimScale;
    this.materialFill.intensity =
      MATERIAL_FILL_TUNING.intensity * mood.bounceScale * INTERIOR_LIGHT_TUNING.bounceScale;
    this.flame.setHex(torchTint(mood.id, 0xffc684));
    this.cool
      .setHex(0xadc0da)
      .lerp(new THREE.Color(resolvePlayerLanternColor(mood.lanternColor)), 0.16);
    this.playerFill.color.copy(this.cool);
    this.playerBeam.color.copy(this.cool);
    this.basePlayerLightIntensity = PLAYER_LANTERN_TUNING.intensity * mood.playerLightScale;
    this.basePlayerBeamIntensity = PLAYER_LANTERN_TUNING.forwardIntensity * mood.playerLightScale;
    this.playerFill.intensity = this.basePlayerLightIntensity;
    this.playerBeam.intensity = this.basePlayerBeamIntensity;
    if (this.scene.environment) {
      this.scene.environmentIntensity =
        mood.environmentIntensity * mood.iblScale * INTERIOR_LIGHT_TUNING.iblScale;
    }
  }

  getMood(): DungeonMood {
    return this.mood;
  }

  getLanternColorHex(): number {
    return this.playerFill.color.getHex();
  }

  getLanternIntensity(): number {
    return this.playerFill.intensity;
  }

  getLanternBaseIntensity(): number {
    return this.basePlayerLightIntensity;
  }

  getLanternBeamIntensity(): number {
    return this.playerBeam.intensity;
  }

  getLanternBeamBaseIntensity(): number {
    return this.basePlayerBeamIntensity;
  }

  /** Effective hemisphere intensity after mood bounce scale (tests / diagnostics). */
  getBounceIntensity(): number {
    return this.hemisphere.intensity;
  }

  /** Effective directional key intensity after mood key scale. */
  getKeyIntensity(): number {
    return this.key.intensity;
  }

  /** Effective biome-colored side light used to keep profile silhouettes legible. */
  getRimIntensity(): number {
    return this.rim.intensity;
  }

  getRimColorHex(): number {
    return this.rim.color.getHex();
  }

  getMaterialFillIntensity(): number {
    return this.materialFill.intensity;
  }

  getLanternPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.playerFill.position);
  }

  private readonly lanternRest = {
    fill: new THREE.Vector3(),
    beam: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    fillTint: new THREE.Color(),
    beamTint: new THREE.Color(),
    radial: 0,
    spot: 0,
    range: 0,
    reach: 0,
    angle: 0,
    active: false,
  };
  private readonly ember = new THREE.Color(0xff6514);
  burningBody(power: number, eye: THREE.Vector3) {
    const fill = this.playerFill;
    fill.color.lerp(this.ember, power * 0.91);
    fill.position.lerp(eye, power);
    fill.position.y -= 0.35 * power;
    fill.intensity = Math.max(fill.intensity, 12 * power);
  }
  // Reuse the two real receiving lights. Keep the normal damped pose independent
  // so the flash never trails behind a moving player or changes light counts.
  private saveLantern() {
    const rest = this.lanternRest,
      fill = this.playerFill,
      beam = this.playerBeam;
    rest.active = true;
    rest.fill.copy(fill.position);
    rest.beam.copy(beam.position);
    rest.aim.copy(this.playerBeamTarget.position);
    rest.fillTint.copy(fill.color);
    rest.beamTint.copy(beam.color);
    rest.radial = fill.intensity;
    rest.spot = beam.intensity;
    rest.range = fill.distance;
    rest.reach = beam.distance;
    rest.angle = beam.angle;
  }

  rewardLight(power: number, heal: boolean) {
    this.saveLantern();
    const fill = this.playerFill;
    fill.intensity += power * 13;
    fill.color.lerp(heal ? this.healTint : this.rewardTint, power * 0.85);
    fill.position.y -= power * 0.36;
  }
  private readonly rewardTint = new THREE.Color(0xffc161);
  private readonly healTint = new THREE.Color(0xff6954);

  flashShotgun(
    power: number,
    eye: THREE.Vector3,
    direction: THREE.Vector3,
    bounce?: { point: THREE.Vector3; gain: number },
  ) {
    this.saveLantern();
    const fill = this.playerFill,
      beam = this.playerBeam;
    // As the pulse fades, carry the existing fill up the corridor.
    const travel = 1 - THREE.MathUtils.smoothstep(power, 0.12, 0.98);
    // Start off-axis so the barrel catches the flash without putting the light inside the hands.
    fill.position.copy(eye).addScaledVector(direction, 0.39 + travel * 2.28);
    fill.position.x += direction.z * 0.61;
    fill.position.z -= direction.x * 0.61;
    fill.position.y += 0.35 + travel * 0.13;
    beam.position.copy(eye).addScaledVector(direction, 0.69);
    this.playerBeamTarget.position.copy(eye).addScaledVector(direction, 6);
    this.playerBeamTarget.position.y -= 0.85;
    this.playerBeamTarget.updateMatrixWorld();
    fill.color.lerp(this.shotTint, Math.min(1, power * 3));
    beam.color.copy(fill.color);
    fill.distance = 7.2;
    beam.distance = 12;
    beam.angle = 1.06;
    fill.intensity += 56 * power;
    // Hand the existing fill to the struck body as the muzzle falls away.
    // It never follows the camera around a corner or adds a second pulse.
    if (bounce) {
      const carry = 1 - THREE.MathUtils.smoothstep(power, 0.17, 0.93);
      fill.position.lerp(bounce.point, carry);
      fill.distance = THREE.MathUtils.lerp(fill.distance, 3.55, carry);
      fill.color.lerp(this.reboundTint, carry);
      fill.intensity = Math.max(fill.intensity, 14.5 * bounce.gain);
    }
    beam.intensity += 210 * power;
  }
  private readonly reboundTint = new THREE.Color(0xffddb7);
  private readonly shotTint = new THREE.Color(0xffa34e);

  update(
    delta: number,
    player: THREE.Vector3,
    nearestThreat: number | null,
    viewForward?: THREE.Vector3,
    explorationFogMultiplier = 1,
    lanternIntensityMultiplier = 1,
    burn = 0,
    reducedMotion = false,
    clarity = false,
    curseFog = 1,
    handLight?: THREE.Vector3,
  ): void {
    const rest = this.lanternRest;
    if (rest.active) {
      this.playerFill.position.copy(rest.fill);
      this.playerBeam.position.copy(rest.beam);
      this.playerBeamTarget.position.copy(rest.aim);
      this.playerFill.color.copy(rest.fillTint);
      this.playerBeam.color.copy(rest.beamTint);
      this.playerFill.intensity = rest.radial;
      this.playerBeam.intensity = rest.spot;
      this.playerFill.distance = rest.range;
      this.playerBeam.distance = rest.reach;
      this.playerBeam.angle = rest.angle;
      rest.active = false;
    }
    // Keep both sources behind nearby surfaces, even during a slide or sudden turn.
    this.elapsed += delta;
    const flutter = (flameStrength(this.elapsed, 0, reducedMotion) - 1) * burn;
    this.playerFill.color.copy(this.cool).lerp(this.flame, burn);
    this.playerBeam.color.copy(this.playerFill.color);
    // Inferno has long unlit approaches. Carry the cool reflection across the
    // lane, keeping the sides darker and handing both lights back to the torch.
    const unlit = this.mood.id === "inferno" ? 1 - burn : 0;
    this.playerFill.distance = 4.4 + 7.6 * burn + 5.6 * unlit + (clarity ? 3 : 0);
    this.playerBeam.distance = 4.7 + 8.3 * burn + 8 * unlit + (clarity ? 7 : 0);
    this.target.copy(player);
    this.forwardScratch.set(0, 0, -1);
    if (viewForward) {
      this.forwardScratch.copy(viewForward);
      this.forwardScratch.y = 0;
      if (this.forwardScratch.lengthSq() > 1e-6) this.forwardScratch.normalize();
      else this.forwardScratch.set(0, 0, -1);
      this.target.addScaledVector(this.forwardScratch, -PLAYER_LANTERN_TUNING.backwardOffset);
    }
    // At arm's length a low attacker must still catch the cool fill.
    // Keep the beam, fog and the distant silhouette unchanged.
    this.target.y += THREE.MathUtils.lerp(0.08, 0.82, burn);
    if (handLight) {
      this.target.lerp(handLight, burn);
      this.target.y += flutter * 0.5;
    }
    this.playerFill.position.copy(this.target);

    this.beamOrigin.copy(player);
    this.beamOrigin.y += 0.72;
    if (viewForward) {
      this.beamOrigin.addScaledVector(this.forwardScratch, -1.15);
    }
    if (handLight) this.beamOrigin.lerp(handLight, burn * 0.74);
    this.beamAim
      .copy(viewForward ?? this.forwardScratch)
      .normalize()
      .multiplyScalar(8);
    this.beamAim.add(this.beamOrigin);
    this.beamAim.y -= 0.35;
    this.playerBeam.position.copy(this.beamOrigin);
    this.playerBeamTarget.position.copy(this.beamAim);
    this.playerBeamTarget.updateMatrixWorld();

    const threat = nearestThreat !== null && nearestThreat < 6 ? 1 - nearestThreat / 6 : 0;
    // Keep a few tiles of sight in unexplored rooms. Soften the densest fog
    // without changing the escape phase or the underlying exploration curve.
    // In the darker rooms, compress exploration first so unexplored cells
    // cannot absorb the curse into the normal fog ceiling.
    const fog = THREE.MathUtils.clamp(explorationFogMultiplier, 0.08, 9.5);
    const depth = fog <= 2.2 ? fog : 2.2 + (fog - 2.2) * 0.14;
    this.fog.density = THREE.MathUtils.damp(
      this.fog.density,
      this.baseFogDensity * depth * curseFog * (1 - threat * 0.14),
      1.7,
      delta,
    );
    // FogExp2 leaves exp(-9) of the surface at this depth. Quantize outwards
    // so small fog changes don't rebuild the projection on every frame.
    if (this.camera) {
      const far = Math.min(this.maxDepth, Math.max(24, Math.ceil(3 / this.fog.density / 4) * 4));
      if (this.camera.far !== far) {
        this.camera.far = far;
        this.camera.updateProjectionMatrix();
      }
    }
    // Fade the extra return early in the wick curve so it doesn't stack with fire.
    const returnGain = clarity ? 1 : 1 + 1.7 * unlit ** 3;
    const lanternMul = THREE.MathUtils.clamp(lanternIntensityMultiplier * returnGain, 0.05, 1.75);
    const boost = (clarity ? 4.6 : 1) * (1 + flutter);
    // The short, cool fill recedes as the hand flame takes over.
    this.playerFill.intensity = THREE.MathUtils.damp(
      this.playerFill.intensity,
      this.basePlayerLightIntensity * THREE.MathUtils.lerp(0.48, 0.245, burn) * lanternMul * boost,
      3.2,
      delta,
    );
    this.playerBeam.intensity = THREE.MathUtils.damp(
      this.playerBeam.intensity,
      this.basePlayerBeamIntensity * (0.32 + burn * 0.046) * lanternMul * boost,
      3.2,
      delta,
    );
  }

  dispose(): void {
    this.scene.remove(
      this.hemisphere,
      this.key,
      this.rim,
      this.materialFill,
      this.playerFill,
      this.playerBeam,
      this.playerBeamTarget,
    );
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
  }
}
