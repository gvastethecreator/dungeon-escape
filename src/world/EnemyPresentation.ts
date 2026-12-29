import type { DungeonMoodId } from "../systems/DungeonMood";
import { ENEMY_VISUAL_METRICS, ENEMY_VISUAL_METRIC_FRAME_SIZE } from "./EnemyVisualSizes.generated";
import { viewHeight, viewWidth, viewFromBearing, type TurnFrame } from "./AncientTurns";
import { response } from "./PowerReactions";
import * as THREE from "three";
import { eyeLayout } from "./EnemyEyes";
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

type EnemyAttribute = THREE.InstancedBufferAttribute | THREE.InterleavedBufferAttribute;

export interface EnemyPresentationActor {
  pursuer?: PursuerState;
  hunt?: {
    gather: number;
    pounce?: number;
    notice?: number;
    routing?: boolean;
    locked?: boolean;
    visible?: boolean;
    memory?: number;
  };
  air?: number;
  airVelocity?: number;
  stagger?: number;
  spinRate?: number;
  pushSource?: "run" | "slide" | "dash" | "sandals";
  turnFrame?: TurnFrame;
  castStrip?: TurnFrame[];
  castPose?: number;
  castBearing?: number;
  castLightX?: number;
  castLightZ?: number;
  bearing?: number;
  targetBearing?: number;
  projectedWidth?: number;
  stepPhase?: number;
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
  topPaddingRatio?: number;
  bottomPaddingRatio?: number;
  frameLift?: number;
  spawnReveal: number;
  startsActive: boolean;
  visibilityAttribute: EnemyAttribute;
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
  atlasFrameAttribute: EnemyAttribute;
  eyeAttribute: EnemyAttribute;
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
  handTorchBurn?: number;
  actors: readonly EnemyPresentationActor[];
  billboardBatches: ReadonlySet<THREE.InstancedMesh>;
  shadowBatches: ReadonlySet<THREE.InstancedMesh>;
  visibilityAttributes: ReadonlySet<EnemyAttribute>;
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
  width: number;
}

/** Applies the complete render projection for enemy actors after simulation. */
export class EnemyPresentation {
  private readonly movingKinds = new Set<EnemyKind>();
  private readonly dirtyBillboardBatches = new Set<THREE.InstancedMesh>();
  private readonly dirtyShadowBatches = new Set<THREE.InstancedMesh>();
  private readonly dirtyVisibilityAttributes = new Set<EnemyAttribute>();
  private readonly actorState = new WeakMap<EnemyPresentationActor, EnemyPresentationActorState>();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly matrix = new THREE.Matrix4();
  private readonly shadowRotation = new THREE.Quaternion();
  private readonly shadowMetrics = new Map<
    EnemyKind,
    { mood: string; width: number; padding: number }
  >();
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

      const fx = response(actor);
      const motion = fx.motion;
      this.euler.set(
        fx.turn.pitch + motion.pitch,
        actor.yaw + fx.yaw,
        actor.roll + fx.roll + fx.turn.bank + motion.roll,
        "YXZ",
      );
      this.quaternion.setFromEuler(this.euler);
      const width = viewWidth(actor.turnFrame);
      const height = viewHeight(actor.turnFrame);
      this.scale.set(actor.scaleX * width, actor.scaleY * height, 1);
      const visibility = actor.phaseVisibility * actor.spawnReveal;
      this.position.copy(actor.position).add(fx.offset);
      this.position.y += (actor.frameLift ?? 0) * actor.scaleY;
      if (actor.turnFrame) {
        // Scale about the opaque contact row, including the current crop.
        const ankle =
          (0.5 - (actor.bottomPaddingRatio ?? 0) + (actor.frameLift ?? 0)) * actor.scaleY;
        this.position.x += motion.x;
        this.position.z += motion.z;
        const forward = ankle * motion.height * Math.sin(motion.pitch);
        this.position.x += forward * Math.sin(actor.yaw);
        this.position.z += forward * Math.cos(actor.yaw);
        this.position.y += motion.lift + ankle * (motion.height * Math.cos(motion.pitch) - 1);
        this.scale.x *= motion.width;
        this.scale.y *= motion.height;
      } else {
        this.position.y -= this.scale.y * 0.42 * fx.squat;
        this.scale.y *= 1 - fx.squat;
      }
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
      if (fx.eyePower) {
        const a = frame.animationBatches.get(actor.kind)!.eyeAttribute;
        const i = actor.instanceIndex;
        const y = 1 - (Math.abs(a.getY(i)) + Math.abs(a.getW(i))) / 320;
        const gust = Math.max(0, -fx.coat.y);
        const x =
          (a.getX(i) + a.getZ(i)) / 320 - gust * y * (0.053 + 0.017 * Math.sin(y * 51 + gust * 9));
        fx.eyeLight
          .set(x - 0.5, y - 0.5, 0)
          .multiply(this.scale)
          .applyQuaternion(this.quaternion)
          .add(this.position);
      }
      const billboardY = this.position.y;
      const billboardHeight = this.scale.y;
      const previous = this.actorState.get(actor);
      const reacting =
        !!motion.roll ||
        !!fx.turn.recover ||
        !!fx.event ||
        fx.squat > 0 ||
        !!fx.offset.y ||
        !!fx.roll ||
        !!fx.yaw;
      const poseChanged =
        reacting ||
        previous?.reacting ||
        !previous ||
        previous.width !== width ||
        previous.x !== actor.position.x ||
        previous.y !== billboardY ||
        previous.z !== actor.position.z ||
        previous.yaw !== actor.yaw ||
        previous.roll !== actor.roll ||
        previous.scaleX !== actor.scaleX ||
        previous.scaleY !== billboardHeight ||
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
        previous.width = width;
        previous.x = actor.position.x;
        previous.y = billboardY;
        previous.z = actor.position.z;
        previous.yaw = actor.yaw;
        previous.roll = actor.roll;
        previous.scaleX = actor.scaleX;
        previous.scaleY = billboardHeight;
        previous.visibility = visibility;
        previous.reacting = reacting;
      } else {
        this.actorState.set(actor, {
          width,
          x: actor.position.x,
          y: billboardY,
          z: actor.position.z,
          yaw: actor.yaw,
          roll: actor.roll,
          scaleX: actor.scaleX,
          scaleY: billboardHeight,
          visibility,
          reacting,
        });
      }
    }

    for (const batch of this.dirtyBillboardBatches) batch.instanceMatrix.needsUpdate = true;
    for (const batch of this.dirtyShadowBatches) batch.instanceMatrix.needsUpdate = true;
    for (const attribute of this.dirtyVisibilityAttributes) attribute.needsUpdate = true;
    // Recover the silhouette as the wick fades. Flatten the response at
    // both ends so the final ember and the first unlit frame agree.
    const bounce = 1 - 0.89 * THREE.MathUtils.smoothstep(frame.handTorchBurn ?? 0, 0, 1);
    const adapt = 1 - Math.exp(-frame.delta * 13);
    for (const batch of frame.animationBatches.values()) {
      const fill = batch.material.userData.enemyBounce;
      if (fill) fill.value += (bounce - fill.value) * adapt;
      setEnemyFreezeAmount(batch.material, frame.frozen ? 1 : 0);
    }
    frame.trail?.update(frame.actors, frame.delta, frame.frozen, frame.player);
  }

  writeContactShadow(actor: EnemyPresentationActor, visibility: number, moodId: string): void {
    const archetype = ENEMY_ARCHETYPES[actor.kind];
    let metrics = this.shadowMetrics.get(actor.kind);
    if (!metrics || metrics.mood !== moodId) {
      metrics = {
        mood: moodId,
        width: getEnemyVisualBodySize(actor.kind, moodId).width,
        padding: getEnemySpriteRenderMetrics(actor.kind, moodId).bottomPaddingRatio,
      };
      this.shadowMetrics.set(actor.kind, metrics);
    }
    const { offset, motion } = response(actor);
    const feetY = enemyOpaqueFeetY(
      actor.position.y + offset.y + motion.lift,
      actor.scaleY,
      metrics.padding,
    );
    const layout = resolveEnemyContactShadowLayout({
      bodyWidth: metrics.width * motion.width * (actor.pursuer ? PURSUER_PRESENTATION.scale : 1),
      lowProfile: isLowProfileEnemy(actor.kind),
      feetY,
      visibility,
      spectral: archetype.silhouette === "spectral",
    });
    this.position.set(
      actor.position.x + offset.x + motion.x,
      layout.y,
      actor.position.z + offset.z + motion.z,
    );
    this.shadowRotation.setFromEuler(this.euler.set(-Math.PI / 2, actor.yaw, 0, "YXZ"));
    this.scale.set(layout.width * 1.73, layout.depth * 1.05, 1);
    actor.shadowBatch.setMatrixAt(
      actor.shadowInstanceIndex,
      this.matrix.compose(this.position, this.shadowRotation, this.scale),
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
    const ease = 1 - Math.exp(-10 * frame.delta);
    for (const actor of frame.actors) {
      const dx = frame.player.x - actor.position.x;
      const dz = frame.player.z - actor.position.z;
      actor.yaw = Math.atan2(dx, dz);
      const batch = frame.animationBatches.get(actor.kind);
      if (!batch) continue;
      const fx = response(actor);
      if (fx.event === "blast" || fx.event === "brand") continue;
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
      const turns = batch.animation.turns;
      const previous = this.actorState.get(actor);
      let relative: number;
      if (frame.frozen && previous) {
        // Time stops the pose and world heading. The player can still walk around it.
        if (!actor.castStrip || actor.castPose === undefined || actor.bearing === undefined)
          continue;
        relative = actor.yaw - actor.bearing;
        const view = viewFromBearing(relative);
        if (view === actor.turnFrame?.view) continue;
        actor.turnFrame = actor.castStrip[actor.castPose * 8 + view];
      } else {
        const x = previous ? actor.position.x - previous.x : 0;
        const z = previous ? actor.position.z - previous.z : 0;
        const travel = Math.hypot(x, z);
        // The billboard faces the lens. Only the illustrated body turns in world space.
        const hunt = actor.hunt;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const spin = fx.turn.advance(fx, frame.delta, distance);
        const windingUp = actor.attackPulse >= 0.5;
        const aim = windingUp || !!hunt?.gather;
        const tracking = hunt?.visible && hunt.memory && !hunt.notice;
        const moving = actor.moving && travel > 1e-5;
        const initial = hunt || !actor.moving ? actor.phase : actor.yaw;
        const current = actor.bearing ?? initial;
        // Hunters lead a runner with their feet. Looking at the interception
        // point as well would cancel the lag when the player circles them.
        const leading =
          tracking &&
          !hunt.routing &&
          !hunt.locked &&
          (actor.kind === "ratling" || actor.kind === "carrion-stalker") &&
          x * dx + z * dz > 0;
        const sidestep = moving && Math.abs(x * dz - z * dx) > Math.abs(x * dx + z * dz);
        if (
          fx.turn.recover ||
          aim ||
          (tracking && !attacking && (!moving || (leading && !sidestep)))
        )
          actor.targetBearing = actor.yaw;
        else if (moving && !hunt?.notice) actor.targetBearing = Math.atan2(x, z);
        else if (!hunt?.memory && !actor.moving && !attacking) {
          // Scan around a fixed heading. Losing sight must not reveal the player through walls.
          actor.targetBearing =
            actor.phase +
            1.42 * Math.sin(frame.animationElapsed * 0.91 + actor.phase) +
            0.31 * Math.sin(frame.animationElapsed * 2.35 + actor.phase);
        }
        // A near miss turns the shoulders away from the source. Keep the
        // attack tell free to reacquire the player before the strike.
        let target = actor.targetBearing ?? current;
        if (!aim && fx.event === "flinch" && fx.age >= 0 && !fx.reduced) {
          const cross = fx.dx * Math.cos(actor.yaw) - fx.dz * Math.sin(actor.yaw);
          target +=
            (Math.abs(cross) > 0.1 ? Math.sign(cross) : fx.sign) *
            Math.sin(Math.PI * Math.min(1, fx.age / 0.42)) *
            1.46 *
            fx.weight;
        }
        const gap = target - current;
        const angle = Math.atan2(Math.sin(gap), Math.cos(gap));
        const quick = actor.kind === "ratling" || actor.kind === "imp";
        const heavy =
          actor.kind === "zombie-orc" || actor.kind === "ghost" || actor.kind === "husk";
        const tempo = 0.86 + fx.variation * 0.28;
        // Keep the first gather step under half a sector at 60 Hz. A strike
        // still turns faster so it can face the player before contact.
        const rate = aim
          ? windingUp
            ? 26
            : 22
          : fx.turn.recover
            ? heavy
              ? 7
              : 12
            : (quick ? 12 : heavy ? 2.45 : 10) * tempo;
        const lag = quick ? 0.205 : heavy ? 0.4 : 0.285;
        const follow =
          aim || fx.turn.recover || fx.event === "flinch" || sidestep || (actor.moving && !tracking)
            ? 1
            : 1 - Math.exp((-frame.delta * tempo) / lag);
        const limit = Math.min(Math.PI / 4, frame.delta * rate);
        actor.bearing =
          current + (fx.turn.age ? spin : THREE.MathUtils.clamp(angle * follow, -limit, limit));
        relative = actor.yaw - actor.bearing;
        if (turns) {
          actor.stepPhase ??=
            (frame.animationElapsed + fx.gait + batch.phaseOffset + actor.phase) * 12;
          if (moving) {
            // Lengthen the step during a charge instead of aliasing multiple
            // feet across one frame. At normal speed keep the authored stride.
            const cadence = heavy ? 14 : 21;
            const steps = Math.min(1, frame.delta * cadence, (travel * 6) / turns.stride);
            actor.stepPhase = (actor.stepPhase + steps) % 6;
          }
          if (!frame.frozen && hunt)
            fx.motion.advance(fx, frame.animationElapsed, frame.delta, distance);
          const view = viewFromBearing(relative);
          const hitAge = fx.turn.age
            ? Math.min(0.24, fx.turn.age)
            : fx.event === "flinch"
              ? fx.age
              : undefined;
          const hit = hitAge !== undefined && hitAge >= 0 && hitAge < 0.25;
          const strip = attacking
            ? turns.attack
            : hit
              ? turns.hit
              : actor.moving
                ? turns.move
                : turns.idle;
          // Centre 16 Hz samples on contact. The outer poses absorb the 25 ms remainder.
          const pose = attacking
            ? THREE.MathUtils.clamp(3 + Math.floor((0.5 - attack) * 0.4 * animation.fps), 0, 5)
            : hit
              ? Math.floor(hitAge * 12)
              : actor.moving
                ? Math.floor(actor.stepPhase) % 6
                : Math.floor((frame.animationElapsed + actor.phase) * 12) % 12;
          actor.castStrip = strip;
          actor.castPose = pose;
          actor.castBearing = actor.bearing;
          actor.turnFrame = strip[pose * 8 + view];
          actor.projectedWidth = viewWidth(strip[pose * 8]);
        } else {
          // Single-angle sheets keep their own skin. Bank the plane into the
          // stride and move the gaze with it, without ever reversing the UVs.
          const bank = 0.85 * Math.sin(relative);
          actor.yaw -= bank;
          actor.projectedWidth = Math.cos(bank);
        }
      }
      const pose = actor.turnFrame?.metric ?? frameIndex + (attacking ? 4 : 0);
      const shape = ENEMY_VISUAL_METRICS[frame.moodId as DungeonMoodId]?.[actor.kind];
      // The feet stay at the idle anchor. Animation may still reach higher.
      if (shape) {
        actor.frameLift =
          (shape.bottom[0]! - shape.bottom[pose]!) / ENEMY_VISUAL_METRIC_FRAME_SIZE +
          (viewHeight(actor.turnFrame) - 1) * 0.5;
        // Turning the illustration must not change vault clearance mid-strike.
        const front = actor.castStrip?.[(actor.castPose ?? 0) * 8]?.metric ?? pose;
        actor.topPaddingRatio =
          1 - (shape.bottom[0]! + shape.height[front]!) / ENEMY_VISUAL_METRIC_FRAME_SIZE;
      }
      const eyes = turns
        ? actor.turnFrame?.eyes
        : eyeLayout(frame.moodId, actor.kind)[frameIndex + (attacking ? 4 : 0)];
      const i = actor.instanceIndex;
      const extra = actor.batch.geometry.getAttribute("aExtraEyes");
      const iris = actor.batch.geometry.getAttribute("aIris");
      if (eyes && (turns || Math.cos(relative) > -0.4)) {
        const elite = actor.pursuer?.active;
        const separation = eyes[2]! - eyes[0]!;
        const radius = Math.min(actor.kind === "spider" ? 1.65 : 3.1, 0.96 + separation * 0.082);
        const signal = Math.max(actor.hunt?.gather ?? 0, actor.attackPulse);
        // Behind the head turn by a fraction of a second. Travel stays inside the socket.
        const lateral = !turns
          ? -Math.sin(relative)
          : actor.turnFrame?.view
            ? -Math.sin((actor.turnFrame.view * Math.PI) / 4)
            : Math.sin(relative - fx.yaw);
        const dy =
          actor.position.y +
          ((actor.frameLift ?? 0) + (0.5 - eyes[1]! / 160) * viewHeight(actor.turnFrame)) *
            actor.scaleY -
          frame.player.y;
        fx.gazeX += (THREE.MathUtils.clamp(lateral * 6, -1, 1) - fx.gazeX) * ease;
        fx.gazeY += (dy / Math.max(0.01, Math.sqrt(dx * dx + dz * dz + dy * dy)) - fx.gazeY) * ease;
        const x = fx.gazeX * radius * 0.41,
          y = fx.gazeY * radius * 0.38;
        batch.eyeAttribute.setXYZW(
          i,
          eyes[0]! + x,
          (elite ? 1 : -1) * (eyes[1]! + y),
          eyes[2]! + x,
          (fx.glint > 0 ? -1 : 1) * (eyes[3]! + y),
        );
        if (eyes.length === 8)
          extra?.setXYZW(i, eyes[4]! + x, eyes[5]! + y, eyes[6]! + x, eyes[7]! + y);
        else extra?.setXYZW(i, -160, -160, -160, -160);
        const glow = 1 + signal * signal * (elite ? 0.4 : 1.42);
        iris?.setXY(i, radius, glow);
        fx.eyePower = glow;
      } else {
        batch.eyeAttribute.setXYZW(i, actor.pursuer?.active ? -1 : 0, 0, 0, 0);
        fx.eyePower = 0;
      }
      batch.eyeAttribute.needsUpdate = true;
      if (extra) extra.needsUpdate = true;
      if (iris) iris.needsUpdate = true;
      setEnemyBillboardInstanceFrame(
        batch.atlasFrameAttribute,
        actor.instanceIndex,
        animation,
        frameIndex,
        actor.turnFrame,
      );
    }
    for (const batch of frame.animationBatches.values()) {
      batch.atlasFrameAttribute.needsUpdate = true;
    }
  }
}
