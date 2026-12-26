import { response } from "./PowerReactions";
import * as THREE from "three";
import { eyeLayout, frenzyEyes } from "./EnemyEyes";
import { PURSUER_PRESENTATION, type PursuerState } from "./Pursuer";

import {
  ENEMY_ARCHETYPES,
  getEnemyVisualBodySize,
  getEnemySpriteRenderMetrics,
  isLowProfileEnemy,
  type EnemyKind,
} from "./EnemyArchetypes";
import {
  enemyOpaqueFeetY,
  resolveEnemyContactShadowLayout,
  setEnemyBillboardFrame,
  setEnemyBillboardInstanceFrame,
  setEnemyFreezeAmount,
  type EnemyBillboardMaterial,
} from "./EnemyBillboardMaterial";
import type { EnemyMotionTrailTarget } from "./EnemyMotionTrailVfx";
import {
  animationFrameIndex,
  enemyAttackFrameIndex,
  type EnemyAnimationDefinition,
} from "./EnemySpriteAtlas";

export interface EnemyPresentationActor {
  pursuer?: PursuerState;
  kind: EnemyKind;
  position: THREE.Vector3;
  baseScale: THREE.Vector2;
  batch: THREE.InstancedMesh;
  shadowBatch: THREE.InstancedMesh;
  instanceIndex: number;
  shadowInstanceIndex: number;
  yaw: number;
  roll: number;
  scaleX: number;
  scaleY: number;
  spawnReveal: number;
  startsActive: boolean;
  visibilityAttribute: THREE.InstancedBufferAttribute;
  tier: number;
  defeated: boolean;
  phaseVisibility: number;
  moving: boolean;
  phase: number;
  /** Windup, strike and recovery progress through the attack atlas. */
  attackPulse: number;
}

export interface EnemyAnimationBatch {
  kind: EnemyKind;
  material: EnemyBillboardMaterial;
  animation: EnemyAnimationDefinition;
  attackAnimation?: EnemyAnimationDefinition;
  atlasFrameAttribute: THREE.InstancedBufferAttribute;
  eyeAttribute: THREE.InstancedBufferAttribute;
  frame: number;
  phaseOffset: number;
}

export interface EnemyPresentationTrail {
  syncAnimationFrame(kind: EnemyKind, frame: number): void;
  update(
    targets: readonly EnemyMotionTrailTarget[],
    delta: number,
    frozen: boolean,
    viewerPosition: THREE.Vector3Like,
  ): void;
}

export interface EnemyPresentationFrame {
  actors: readonly EnemyPresentationActor[];
  billboardBatches: ReadonlySet<THREE.InstancedMesh>;
  shadowBatches: ReadonlySet<THREE.InstancedMesh>;
  visibilityAttributes: ReadonlySet<THREE.InstancedBufferAttribute>;
  animationBatches: ReadonlyMap<EnemyKind, EnemyAnimationBatch>;
  animationElapsed: number;
  revealSeconds: number;
  frozen: boolean;
  player: THREE.Vector3Like;
  delta: number;
  moodId: string;
  trail: EnemyPresentationTrail | null;
}

interface EnemyPresentationActorState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  scaleX: number;
  scaleY: number;
  visibility: number;
  reacting: boolean;
}

/** Applies the complete render projection for enemy actors after simulation. */
export class EnemyPresentation {
  private readonly movingKinds = new Set<EnemyKind>();
  private readonly dirtyBillboardBatches = new Set<THREE.InstancedMesh>();
  private readonly dirtyShadowBatches = new Set<THREE.InstancedMesh>();
  private readonly dirtyVisibilityAttributes = new Set<THREE.InstancedBufferAttribute>();
  private readonly actorState = new WeakMap<EnemyPresentationActor, EnemyPresentationActorState>();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly matrix = new THREE.Matrix4();
  private readonly axisX = new THREE.Vector3(1, 0, 0);
  private frame = 0;

  update(frame: EnemyPresentationFrame): void {
    this.frame += 1;
    this.dirtyBillboardBatches.clear();
    this.dirtyShadowBatches.clear();
    this.dirtyVisibilityAttributes.clear();
    this.updateAnimationFrames(frame);

    for (const actor of frame.actors) {
      if (!frame.frozen) {
        actor.spawnReveal = Math.min(
          1,
          actor.spawnReveal + frame.delta / Math.max(0.1, frame.revealSeconds),
        );
      }

      actor.yaw = Math.atan2(frame.player.x - actor.position.x, frame.player.z - actor.position.z);
      const fx = response(actor);
      this.euler.set(0, actor.yaw + fx.yaw, actor.roll + fx.roll);
      this.quaternion.setFromEuler(this.euler);
      this.scale.set(actor.scaleX, actor.scaleY, 1);
      let visibility = actor.phaseVisibility * actor.spawnReveal;
      this.position.copy(actor.position).add(fx.offset);
      if (fx.event === "blast") {
        this.scale.set(actor.baseScale.x, actor.baseScale.y, 1);
        visibility = 1 - THREE.MathUtils.smoothstep(fx.age, 0.64, 0.89);
      }
      this.position.y -= this.scale.y * 0.42 * fx.squat;
      this.scale.y *= 1 - fx.squat;
      const coat = actor.batch.geometry.getAttribute("aCoat");
      if (
        coat &&
        (fx.coat.lengthSq() ||
          coat.getX(actor.instanceIndex) ||
          coat.getY(actor.instanceIndex) ||
          coat.getZ(actor.instanceIndex) ||
          coat.getW(actor.instanceIndex))
      ) {
        coat.setXYZW(actor.instanceIndex, fx.coat.x, fx.coat.y, fx.coat.z, fx.coat.w);
        coat.needsUpdate = true;
      }
      const previous = this.actorState.get(actor);
      const reacting = !!fx.event || fx.squat > 0 || !!fx.offset.y || !!fx.roll;
      const poseChanged =
        reacting ||
        previous?.reacting ||
        !previous ||
        previous.x !== actor.position.x ||
        previous.y !== actor.position.y ||
        previous.z !== actor.position.z ||
        previous.yaw !== actor.yaw ||
        previous.roll !== actor.roll ||
        previous.scaleX !== actor.scaleX ||
        previous.scaleY !== actor.scaleY ||
        previous.visibility !== visibility;
      if (poseChanged) {
        actor.visibilityAttribute.setX(actor.instanceIndex, visibility);
        actor.batch.setMatrixAt(
          actor.instanceIndex,
          this.matrix.compose(this.position, this.quaternion, this.scale),
        );
        this.dirtyVisibilityAttributes.add(actor.visibilityAttribute);
        this.dirtyBillboardBatches.add(actor.batch);
      }
      // Contact shadows are purely decorative; amortize stable actors while
      // immediately updating a changed pose so combat feedback remains exact.
      if (poseChanged || (this.frame + actor.instanceIndex) % 3 === 0) {
        this.writeContactShadow(actor, visibility, frame.moodId);
        this.dirtyShadowBatches.add(actor.shadowBatch);
      }
      if (previous) {
        previous.x = actor.position.x;
        previous.y = actor.position.y;
        previous.z = actor.position.z;
        previous.yaw = actor.yaw;
        previous.roll = actor.roll;
        previous.scaleX = actor.scaleX;
        previous.scaleY = actor.scaleY;
        previous.visibility = visibility;
        previous.reacting = reacting;
      } else {
        this.actorState.set(actor, {
          x: actor.position.x,
          y: actor.position.y,
          z: actor.position.z,
          yaw: actor.yaw,
          roll: actor.roll,
          scaleX: actor.scaleX,
          scaleY: actor.scaleY,
          visibility,
          reacting,
        });
      }
    }

    for (const batch of this.dirtyBillboardBatches) batch.instanceMatrix.needsUpdate = true;
    for (const batch of this.dirtyShadowBatches) batch.instanceMatrix.needsUpdate = true;
    for (const attribute of this.dirtyVisibilityAttributes) attribute.needsUpdate = true;
    for (const batch of frame.animationBatches.values()) {
      setEnemyFreezeAmount(batch.material, frame.frozen ? 1 : 0);
    }
    frame.trail?.update(frame.actors, frame.delta, frame.frozen, frame.player);
  }

  writeContactShadow(actor: EnemyPresentationActor, visibility: number, moodId: string): void {
    const archetype = ENEMY_ARCHETYPES[actor.kind];
    const body = getEnemyVisualBodySize(actor.kind, moodId);
    const sprite = getEnemySpriteRenderMetrics(actor.kind, moodId);
    const feetY = enemyOpaqueFeetY(actor.position.y, actor.baseScale.y, sprite.bottomPaddingRatio);
    const layout = resolveEnemyContactShadowLayout({
      bodyWidth: body.width * (actor.pursuer ? PURSUER_PRESENTATION.scale : 1),
      lowProfile: isLowProfileEnemy(actor.kind),
      feetY,
      visibility,
      spectral: archetype.silhouette === "spectral",
    });
    const { offset } = response(actor);
    this.position.set(actor.position.x + offset.x, layout.y, actor.position.z + offset.z);
    this.quaternion.setFromAxisAngle(this.axisX, -Math.PI / 2);
    this.scale.set(layout.width, layout.depth, 1);
    actor.shadowBatch.setMatrixAt(
      actor.shadowInstanceIndex,
      this.matrix.compose(this.position, this.quaternion, this.scale),
    );
  }

  private updateAnimationFrames(frame: EnemyPresentationFrame): void {
    this.movingKinds.clear();
    for (const actor of frame.actors) if (actor.moving) this.movingKinds.add(actor.kind);
    for (const batch of frame.animationBatches.values()) {
      const nextFrame = this.movingKinds.has(batch.kind)
        ? animationFrameIndex(batch.animation, frame.animationElapsed, batch.phaseOffset)
        : 0;
      if (nextFrame !== batch.frame) {
        setEnemyBillboardFrame(batch.material, batch.animation, nextFrame);
        batch.frame = nextFrame;
      }
      frame.trail?.syncAnimationFrame(batch.kind, batch.frame);
    }
    for (const actor of frame.actors) {
      const batch = frame.animationBatches.get(actor.kind);
      if (!batch) continue;
      const fx = response(actor);
      if (
        (frame.frozen && this.actorState.has(actor)) ||
        fx.event === "blast" ||
        fx.event === "brand"
      )
        continue;
      const attack = Math.max(fx.bite, actor.attackPulse);
      const attacking = attack > 0 && batch.attackAnimation;
      const animation = attacking ? batch.attackAnimation! : batch.animation;
      const frameIndex = attacking
        ? enemyAttackFrameIndex(attack, animation.frames.length)
        : actor.moving
          ? animationFrameIndex(
              batch.animation,
              frame.animationElapsed + fx.gait,
              batch.phaseOffset + actor.phase,
            )
          : 0;
      const layout =
        eyeLayout(frame.moodId, actor.kind) ??
        (fx.coat.w > 0 ? frenzyEyes(frame.moodId, actor.kind) : undefined);
      if (actor.pursuer?.active || layout || fx.furious) {
        fx.furious = fx.coat.w > 0;
        const eyes = layout?.[frameIndex + (attacking ? 4 : 0)];
        // Negative first Y encodes ordinary eyes. Unmarked pursuers retain the -1 sentinel.
        if (eyes)
          batch.eyeAttribute.setXYZW(
            actor.instanceIndex,
            eyes[0],
            actor.pursuer?.active ? eyes[1] : -eyes[1],
            eyes[2],
            eyes[3],
          );
        else
          batch.eyeAttribute.setXYZW(actor.instanceIndex, actor.pursuer?.active ? -1 : 0, 0, 0, 0);
        batch.eyeAttribute.needsUpdate = true;
      }
      setEnemyBillboardInstanceFrame(
        batch.atlasFrameAttribute,
        actor.instanceIndex,
        animation,
        frameIndex,
      );
    }
    for (const batch of frame.animationBatches.values()) {
      batch.atlasFrameAttribute.needsUpdate = true;
    }
  }
}
