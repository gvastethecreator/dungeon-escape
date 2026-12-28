import { HangingMotion } from "./HangingMotion";
import type { FloorScenes } from "./FloorScenes";
import type { AncientProps } from "./AncientProps";
import { flameStrength, tubeStrength } from "../systems/LivingLight";
import * as THREE from "three";

import type { DungeonData } from "../dungeon/types";
import { clampBiomeSpriteYaw } from "./BiomeSpriteDecorKit";
import { FireLosScheduler } from "./FireLosScheduler";
import { hasGridLineOfSight } from "./LightOcclusion";
import { tickLiquidSections, type LiquidSurface } from "./LiquidSectionKit";
import { setNoiseFlameLean, tickNoiseFlame } from "./ProceduralFlameVfx";
import type { StaticCeilingBiomeSprite, StaticFireEffect } from "./StaticDungeonScene";
import { computeTorchLod } from "./TorchLod";
import type { UncannyWallRuntime } from "./UncannyWallRuntime";
import {
  getVolumetricBeamStrength,
  setVolumetricBeamStrength,
  tickVolumetricBeamTime,
} from "./VolumetricBeam";

export interface FixedSceneEffectsFrame {
  reducedMotion?: boolean;
  airborne?: boolean;
  floorY?: number;
  hand?: THREE.Vector3Like;
  yaw?: number;
  actors?: readonly import("./ResidentEnemyRuntime").ResidentEnemyActor[];
  pickups?: readonly import("./StaticDungeonActorTypes").StaticPickupActor[];
  vortex?: number;
  gateDraft?: number;
  shot?: number;
  phoenixAge?: number;
  moodId?: string;
  delta: number;
  elapsed: number;
  viewerPosition?: THREE.Vector3Like;
  dungeon: DungeonData | null;
  tileSize: number;
  ceilingSprites: readonly StaticCeilingBiomeSprite[];
  uncannyWallRuntime: UncannyWallRuntime | null;
  fires: readonly StaticFireEffect[];
  gateBeam: THREE.Mesh | null;
  keyBeams: readonly THREE.Mesh[];
  ambientBeams: readonly THREE.Object3D[];
  liquidSurfaces: readonly LiquidSurface[] | null;
}

/** Per-runtime work counters; useful for proving that active updates do not scan a stack. */
export interface FixedSceneEffectsDiagnostics {
  updateCalls: number;
  lastCeilingSpriteIterations: number;
  lastUncannyWallInstances: number;
  lastFireLosIterations: number;
  lastFireUpdates: number;
  lastKeyBeamUpdates: number;
  lastAmbientBeamUpdates: number;
  lastLiquidSurfaceUpdates: number;
  gateBeamUpdates: number;
}

/** Advances decorative world actors that do not own gameplay state. */
/** Beyond this range, billboard yaw updates run on a staggered cadence. */
const BIOME_SPRITE_FULL_UPDATE_DISTANCE = 14;
const BIOME_SPRITE_STAGGER = 3;

export class FixedSceneEffects {
  ancient?: AncientProps;
  floorScenes?: FloorScenes;
  readonly hangings = new HangingMotion();
  eyePositions?: THREE.Vector3[];
  private readonly previousViewer = new THREE.Vector3();
  private readonly airflow = new THREE.Vector3();
  private readonly draft = new THREE.Vector3();
  private readonly lampPosition = new THREE.Vector3();
  private readonly reflectedKey = new THREE.Vector3();
  private readonly flamePosition = new THREE.Vector3();
  private readonly flameTarget = new THREE.Vector3();
  private readonly fireLosScheduler = new FireLosScheduler();
  private fireDistances = new Float32Array(0);
  private ceilingSpritePhase = 0;
  private disposed = false;
  readonly diagnostics: FixedSceneEffectsDiagnostics = {
    updateCalls: 0,
    lastCeilingSpriteIterations: 0,
    lastUncannyWallInstances: 0,
    lastFireLosIterations: 0,
    lastFireUpdates: 0,
    lastKeyBeamUpdates: 0,
    lastAmbientBeamUpdates: 0,
    lastLiquidSurfaceUpdates: 0,
    gateBeamUpdates: 0,
  };

  update(frame: FixedSceneEffectsFrame): void {
    if (this.disposed) return;
    if (frame.viewerPosition) {
      const viewer = frame.viewerPosition;
      if (this.diagnostics.updateCalls && !frame.reducedMotion && frame.delta > 0) {
        this.airflow
          .subVectors(this.previousViewer, viewer)
          .divideScalar(frame.delta)
          .clampLength(0, 12);
        this.draft.lerp(this.airflow, 1 - Math.exp(-9 * frame.delta));
      } else {
        this.draft.setScalar(0);
        this.airflow.setScalar(0);
      }
      this.previousViewer.copy(viewer);
    }
    this.diagnostics.updateCalls += 1;
    this.diagnostics.lastCeilingSpriteIterations = 0;
    this.diagnostics.lastUncannyWallInstances = 0;
    this.diagnostics.lastFireLosIterations = 0;
    this.diagnostics.lastFireUpdates = 0;
    this.diagnostics.lastKeyBeamUpdates = 0;
    this.diagnostics.lastAmbientBeamUpdates = 0;
    this.diagnostics.lastLiquidSurfaceUpdates = 0;
    if (frame.uncannyWallRuntime) {
      frame.uncannyWallRuntime.update(frame.delta, frame.viewerPosition);
      this.diagnostics.lastUncannyWallInstances = frame.uncannyWallRuntime.mesh.count;
    }
    if (frame.viewerPosition) {
      this.floorScenes?.update(frame);
      this.ancient?.update(
        frame.viewerPosition,
        frame.delta,
        frame.elapsed,
        frame.shot ?? 0,
        !!frame.reducedMotion,
      );
      this.ceilingSpritePhase = (this.ceilingSpritePhase + 1) % BIOME_SPRITE_STAGGER;
      this.hangings.update(frame, this.draft);
      this.updateCeilingSprites(frame.ceilingSprites, frame.viewerPosition, frame.elapsed, frame);
    }
    this.updateFireLineOfSight(frame);
    for (let index = 0; index < frame.fires.length; index += 1) {
      const effect = frame.fires[index];
      if (!effect) continue;
      this.diagnostics.lastFireUpdates += 1;
      this.updateFire(effect, frame, this.fireDistances[index] ?? 0);
      if (
        frame.moodId === "backrooms" &&
        effect.flame.material instanceof THREE.MeshStandardMaterial
      ) {
        effect.flame.material.emissiveIntensity =
          1.1 * tubeStrength(frame.elapsed, index, !!frame.reducedMotion);
        effect.flame.scale.y = effect.baseFlameScaleY;
        effect.flame.position.y = effect.baseY;
      }
    }

    if (frame.gateBeam) {
      tickVolumetricBeamTime(frame.gateBeam, frame.elapsed);
      this.diagnostics.gateBeamUpdates += 1;
    }
    for (const beam of frame.keyBeams) {
      tickVolumetricBeamTime(beam, frame.elapsed);
      this.diagnostics.lastKeyBeamUpdates += 1;
    }
    for (const beam of frame.ambientBeams) {
      const hook = beam.getObjectByName("Swinging hook");
      if (hook)
        hook.rotation.z = frame.reducedMotion
          ? 0
          : Math.sin(frame.elapsed * 1.38 + beam.position.x) * 0.038;
      this.diagnostics.lastAmbientBeamUpdates += 1;
    }
    if (frame.liquidSurfaces) {
      let eye: THREE.Vector3 | undefined;
      const viewer = frame.viewerPosition;
      if (viewer && frame.dungeon && this.eyePositions) {
        let best = 64;
        for (const point of this.eyePositions) {
          const d = (point.x - viewer.x) ** 2 + (point.z - viewer.z) ** 2;
          if (d < best && hasGridLineOfSight(frame.dungeon, viewer, point, frame.tileSize)) {
            best = d;
            eye = point;
          }
        }
      }
      let lamp: THREE.Vector3 | undefined,
        key: THREE.Vector3 | undefined,
        walker: THREE.Vector3 | undefined;
      let keyTint: number | undefined;
      if (viewer && frame.liquidSurfaces.some((surface) => !surface.cooling)) {
        const distance = (p: THREE.Vector3) => (p.x - viewer.x) ** 2 + (p.z - viewer.z) ** 2;
        const closer = (p: THREE.Vector3, last?: THREE.Vector3) =>
          distance(p) < (last ? distance(last) : 144);
        for (const fire of frame.fires)
          if (!fire.taken && fire.losOpen && fire.root.visible && closer(fire.root.position, lamp))
            lamp = fire.flame.getWorldPosition(this.lampPosition);
        for (const pickup of frame.pickups ?? []) {
          if (
            pickup.keySignal &&
            pickup.available &&
            !pickup.collected &&
            closer(pickup.object.position, key) &&
            frame.dungeon &&
            hasGridLineOfSight(frame.dungeon, viewer, pickup.object.position, frame.tileSize)
          ) {
            key = pickup.keySignal.keyAssembly.getWorldPosition(this.reflectedKey);
            keyTint = pickup.keySignal.effectColor;
          }
        }
        for (const actor of frame.actors ?? []) {
          if (
            actor.defeated ||
            actor.phaseVisibility <= 0 ||
            (!closer(actor.position, eye) && !closer(actor.position, walker))
          )
            continue;
          if (
            !frame.dungeon ||
            !hasGridLineOfSight(frame.dungeon, viewer, actor.position, frame.tileSize)
          )
            continue;
          if (closer(actor.position, eye)) eye = actor.position;
          if (
            actor.moving &&
            actor.kind !== "ghost" &&
            closer(actor.position, walker) &&
            frame.liquidSurfaces.some((s) => s.containsStep?.(actor.position))
          )
            walker = actor.position;
        }
      }
      tickLiquidSections(
        frame.liquidSurfaces,
        frame.reducedMotion ? 0 : frame.elapsed,
        viewer,
        eye,
        !frame.airborne &&
          this.airflow.x ** 2 + this.airflow.z ** 2 > 0.18 &&
          !frame.reducedMotion &&
          frame.delta > 0,
        {
          floorY: frame.floorY,
          hand: frame.hand,
          yaw: frame.yaw,
          lamp,
          key,
          keyTint,
          walker: frame.reducedMotion ? undefined : walker,
        },
      );
      this.diagnostics.lastLiquidSurfaceUpdates = frame.liquidSurfaces.length;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ancient = undefined;
    this.floorScenes = undefined;
    this.eyePositions = undefined;
    this.fireDistances = new Float32Array(0);
    this.ceilingSpritePhase = 0;
  }

  private updateFireLineOfSight(frame: FixedSceneEffectsFrame): void {
    const viewer = frame.viewerPosition;
    if (this.fireDistances.length < frame.fires.length) {
      this.fireDistances = new Float32Array(frame.fires.length);
    }
    for (let index = 0; index < frame.fires.length; index += 1) {
      this.diagnostics.lastFireLosIterations += 1;
      const effect = frame.fires[index];
      if (!effect) continue;
      const distance = viewer
        ? Math.hypot(effect.root.position.x - viewer.x, effect.root.position.z - viewer.z)
        : 0;
      this.fireDistances[index] = distance;
      if (!viewer || !frame.dungeon) effect.losOpen = true;
      else if (distance > effect.cutoffDistance + 7) effect.losOpen = false;
    }
    if (!viewer || !frame.dungeon) return;
    const selected = this.fireLosScheduler.select(frame.fires, this.fireDistances, frame.delta);
    for (const index of selected) {
      const effect = frame.fires[index];
      if (!effect) continue;
      effect.losOpen = hasGridLineOfSight(
        frame.dungeon,
        viewer,
        effect.root.position,
        frame.tileSize,
      );
    }
  }

  private updateCeilingSprites(
    ceilingSprites: readonly StaticCeilingBiomeSprite[],
    player: THREE.Vector3Like,
    elapsed: number,
    frame: FixedSceneEffectsFrame,
  ): void {
    for (let index = 0; index < ceilingSprites.length; index += 1) {
      this.diagnostics.lastCeilingSpriteIterations += 1;
      const prop = ceilingSprites[index];
      if (!prop) continue;
      const deltaX = player.x - prop.x;
      const deltaZ = player.z - prop.z;
      const distance = Math.hypot(deltaX, deltaZ);
      const hysteresis = Math.max(0, prop.hysteresis);
      const fadeStable = distance >= prop.maxDistance + hysteresis;
      const needsFullUpdate =
        distance <= BIOME_SPRITE_FULL_UPDATE_DISTANCE ||
        index % BIOME_SPRITE_STAGGER === this.ceilingSpritePhase;
      if (!needsFullUpdate && fadeStable && prop.mesh.userData.distanceFade === 0) continue;
      const fade =
        distance <= prop.maxDistance
          ? 1
          : 1 - Math.min(1, (distance - prop.maxDistance) / Math.max(0.001, hysteresis));
      if (!prop.sharedMaterial) prop.material.opacity = prop.baseOpacity * fade;
      prop.mesh.visible = fade > 0.001;
      prop.mesh.userData.distanceFade = fade;
      if (frame.reducedMotion) {
        prop.mesh.rotation.set(0, prop.baseYaw, 0, "YXZ");
        prop.swing = prop.speed = 0;
        continue;
      }
      const dt = Math.min(0.05, frame.delta);
      const phase = elapsed * prop.animationSpeed + prop.animationPhase;
      const impulse = this.hangings.kick * Math.max(0, 1 - distance / 8);
      const draft =
        (this.draft.x * Math.cos(prop.baseYaw) - this.draft.z * Math.sin(prop.baseYaw)) *
        Math.max(0, 1 - distance / 3);
      const angle = prop.swing ?? 0;
      const speed = (prop.speed ?? 0) + impulse * (0.54 + 0.19 * Math.cos(prop.animationPhase));
      prop.speed =
        speed + dt * (draft * 0.69 - angle * (18 + prop.animationSpeed * 6) - speed * 2.3);
      prop.swing = THREE.MathUtils.clamp(angle + dt * prop.speed, -0.145, 0.145);
      prop.mesh.rotation.z =
        prop.swing + (Math.sin(phase) * 2.5 + Math.sin(phase * 2.39) * 0.85) * prop.swayAmplitude;
      if (Math.abs(deltaX) + Math.abs(deltaZ) >= 0.0001) {
        const targetYaw = Math.atan2(deltaX, deltaZ);
        // Let the draught twist a hanging fitting a few degrees on its
        // chain. Walking behind it should reveal its back.
        const turn =
          prop.maxWallTurn !== undefined
            ? clampBiomeSpriteYaw(prop.baseYaw, targetYaw, prop.maxWallTurn) - prop.baseYaw
            : Math.sin(targetYaw - prop.baseYaw);
        prop.mesh.rotation.y = prop.baseYaw + turn * prop.swayAmplitude;
      }
    }
  }

  private updateFire(
    effect: StaticFireEffect,
    frame: FixedSceneEffectsFrame,
    distance: number,
  ): void {
    const viewer = frame.viewerPosition;
    const lod = computeTorchLod(distance, effect.cutoffDistance);
    effect.root.visible = lod.rootVisible;
    effect.runtimeFixture?.setVisible(lod.rootVisible, effect.taken);
    if (effect.taken) {
      effect.flame.visible = false;
      for (const detail of effect.flameDetails) detail.visible = false;
      for (const halo of effect.halos) halo.visible = false;
      effect.currentLightFactor = 0;
      if (effect.light) {
        effect.light.intensity = 0;
      }
      return;
    }
    // A jamb can obscure the socket while leaving the flame in view.
    // Depth-test the fire itself. Scheduled sight rays only govern light.
    const fxFactor = lod.lightFactor * (1 - THREE.MathUtils.smoothstep(distance, 8.5, 13));
    const showFlame = fxFactor > 0;
    effect.flame.visible = showFlame;
    for (const detail of effect.flameDetails) detail.visible = showFlame;
    const fade = THREE.MathUtils.clamp(fxFactor, 0, 1);

    for (const halo of effect.halos) {
      halo.visible = showFlame;
      if (!(halo instanceof THREE.Mesh)) continue;
      const material = halo.material;
      const current = getVolumetricBeamStrength(halo);
      if (current !== null) {
        const baseStrength = (halo.userData.baseStrength as number | undefined) ?? current;
        if (halo.userData.baseStrength === undefined) halo.userData.baseStrength = baseStrength;
        setVolumetricBeamStrength(halo, baseStrength * fade);
        tickVolumetricBeamTime(halo, frame.reducedMotion ? 0 : frame.elapsed + effect.phase);
        continue;
      }
      if (material && !Array.isArray(material) && "opacity" in material) {
        const baseOpacity =
          (halo.userData.baseOpacity as number | undefined) ??
          (material as THREE.MeshBasicMaterial).opacity;
        if (halo.userData.baseOpacity === undefined) halo.userData.baseOpacity = baseOpacity;
        (material as THREE.MeshBasicMaterial).opacity = baseOpacity * fade;
      }
    }

    const pulse = flameStrength(frame.elapsed, effect.phase, !!frame.reducedMotion);
    const flameMaterials = Array.isArray(effect.flame.material)
      ? effect.flame.material
      : [effect.flame.material];
    const procedural = flameMaterials.some((material) =>
      tickNoiseFlame(material, frame.reducedMotion ? frame.elapsed * 0.35 : frame.elapsed, fade),
    );
    if (procedural) {
      if (viewer) {
        effect.flame.getWorldPosition(this.flamePosition);
        this.flameTarget.set(viewer.x, this.flamePosition.y, viewer.z);
        effect.flame.lookAt(this.flameTarget);
        if (effect.flame.userData.torch) {
          const dx = viewer.x - this.flamePosition.x;
          const dz = viewer.z - this.flamePosition.z;
          const wake = (this.draft.x * dz - this.draft.z * dx) / (1 + dx * dx + dz * dz);
          setNoiseFlameLean(flameMaterials[0]!, 0.08 + 0.16 * wake);
        }
        const age = frame.phoenixAge;
        if (age !== undefined && age < 1.55) {
          const travel = this.flamePosition.distanceTo(this.flameTarget) / 11.5;
          const push =
            age < 0 ? -(age + 1) * 0.65 : 1.3 * Math.max(0, 1 - Math.abs(age - travel - 0.12) * 4);
          effect.flame.rotateX(push);
        }
        if (frame.gateDraft && frame.gateBeam) {
          const gate = frame.gateBeam.position;
          const dx = this.flamePosition.x - gate.x,
            dz = this.flamePosition.z - gate.z;
          const weight = frame.gateDraft * Math.max(0, 1 - Math.hypot(dx, dz) / 8);
          effect.flame.rotateZ(
            -weight * 0.85 * Math.sign(dx * (viewer.z - gate.z) - dz * (viewer.x - gate.x)),
          );
        }
        if (frame.vortex) effect.flame.rotateZ(0.41 * Math.sin(frame.vortex * 4.7));
      }
      effect.flame.scale.y = effect.baseFlameScaleY;
      effect.flame.position.y = effect.baseY;
    } else {
      effect.flame.scale.y = effect.baseFlameScaleY * (0.92 + pulse * 0.08);
      effect.flame.position.y = effect.baseY + Math.sin(frame.elapsed * 7 + effect.phase) * 0.018;
    }

    if (!effect.light) return;
    const targetFactor = effect.losOpen ? lod.lightFactor : 0;
    const lambda = targetFactor > effect.currentLightFactor ? 3.6 : 10;
    effect.currentLightFactor = THREE.MathUtils.damp(
      effect.currentLightFactor,
      targetFactor,
      lambda,
      frame.delta,
    );
    effect.light.intensity = effect.baseIntensity * pulse * effect.currentLightFactor;
  }
}
