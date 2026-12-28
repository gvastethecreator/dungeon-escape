import { describe, expect, test } from "bun:test";
import * as THREE from "three";

import {
  EnemyPresentation,
  type EnemyAnimationBatch,
  type EnemyPresentationActor,
  type EnemyPresentationTrail,
} from "../src/world/EnemyPresentation";
import { animationFrameIndex, enemyAnimationSetsForMood } from "../src/world/EnemySpriteAtlas";

class TrailProbe implements EnemyPresentationTrail {
  synced: Array<{ kind: string; frame: number }> = [];
  updateCount = 0;
  frozen = false;

  syncAnimationFrame(kind: EnemyPresentationActor["kind"], frame: number): void {
    this.synced.push({ kind, frame });
  }

  update(targets: readonly EnemyPresentationActor[], _delta: number, frozen: boolean): void {
    this.updateCount = targets.length;
    this.frozen = frozen;
  }
}

describe("EnemyPresentation", () => {
  test("projects actor pose, visibility, shadow, animation, freeze, and trail state", () => {
    const billboard = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial(),
      2,
    );
    const shadow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial(),
      2,
    );
    const visibility = new THREE.InstancedBufferAttribute(new Float32Array(2), 1);
    const material = billboard.material as THREE.MeshStandardMaterial;
    material.userData.enemyAtlasFrame = new THREE.Vector4(0, 0, 1, 1);
    material.userData.enemyFreezeAmount = { value: 0 };
    const fill = { value: 1 };
    material.userData.enemyBounce = fill;
    const animations = enemyAnimationSetsForMood("ancient").goblin;
    const animation = animations.movement;
    const atlasFrames = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
    billboard.geometry.setAttribute("aEnemyAtlasFrame", atlasFrames);
    const animationBatch: EnemyAnimationBatch = {
      kind: "goblin",
      material,
      animation,
      attackAnimation: animations.attack,
      atlasFrameAttribute: atlasFrames,
      eyeAttribute: new THREE.InstancedBufferAttribute(new Float32Array(8), 4),
      frame: -1,
      phaseOffset: 0,
    };
    const actor: EnemyPresentationActor = {
      kind: "goblin",
      position: new THREE.Vector3(2, 0.9, 3),
      batch: billboard,
      shadowBatch: shadow,
      instanceIndex: 0,
      shadowInstanceIndex: 0,
      baseScale: new THREE.Vector2(1.2, 1.4),
      attackPulse: 0,
      scaleX: 1.2,
      scaleY: 1.4,
      roll: 0.1,
      yaw: 0,
      phaseVisibility: 0.8,
      spawnReveal: 0.25,
      startsActive: true,
      moving: true,
      phase: 0,
      visibilityAttribute: visibility,
      tier: 1,
      defeated: false,
    };
    const trail = new TrailProbe();
    const presentation = new EnemyPresentation();
    const otherActor = {
      ...actor,
      instanceIndex: 1,
      shadowInstanceIndex: 1,
      phase: 1 / animation.fps,
    };

    presentation.update({
      actors: [actor, otherActor],
      handTorchBurn: 1,
      billboardBatches: new Set([billboard]),
      shadowBatches: new Set([shadow]),
      visibilityAttributes: new Set([visibility]),
      animationBatches: new Map([["goblin", animationBatch]]),
      animationElapsed: 0.2,
      revealSeconds: 1,
      frozen: true,
      player: new THREE.Vector3(5, 1.62, 6),
      delta: 0.25,
      moodId: "ancient",
      trail,
    });

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    billboard.getMatrixAt(0, matrix);
    matrix.decompose(position, rotation, scale);

    expect(actor.spawnReveal).toBe(0.25);
    expect(actor.yaw).toBeCloseTo(Math.PI / 4, 5);
    expect(visibility.getX(0)).toBeCloseTo(0.2, 5);
    expect(position.x).toBeCloseTo(2, 5);
    // The second stride raises the billboard by one texel to keep its soles planted.
    expect(position.y).toBeCloseTo(0.9 + 1.4 / 160, 5);
    expect(position.z).toBeCloseTo(3, 5);
    expect(scale.x).toBeCloseTo(1.2, 5);
    expect(scale.y).toBeCloseTo(1.4, 5);
    expect(scale.z).toBeCloseTo(1, 5);
    expect(billboard.instanceMatrix.version).toBeGreaterThan(0);
    expect(shadow.instanceMatrix.version).toBeGreaterThan(0);
    expect(visibility.version).toBeGreaterThan(0);
    expect((material.userData.enemyFreezeAmount as { value: number }).value).toBe(1);
    expect(animationBatch.frame).toBe(animationFrameIndex(animation, 0.2));
    expect(trail.synced).toEqual([{ kind: "goblin", frame: animationBatch.frame }]);
    expect(trail.updateCount).toBe(2);
    expect(trail.frozen).toBe(true);
    expect(atlasFrames.version).toBeGreaterThan(0);
    expect(atlasFrames.getX(0)).not.toBe(atlasFrames.getX(1));
    expect(atlasFrames.getY(0)).toBeCloseTo(1 - (animation.frames[2]!.y + 160) / 4096, 6);

    const update = (handTorchBurn = 0) =>
      presentation.update({
        actors: [actor],
        handTorchBurn,
        billboardBatches: new Set([billboard]),
        shadowBatches: new Set([shadow]),
        visibilityAttributes: new Set([visibility]),
        animationBatches: new Map([["goblin", animationBatch]]),
        animationElapsed: 0.2,
        revealSeconds: 1,
        frozen: false,
        player: new THREE.Vector3(5, 1.62, 6),
        delta: 1 / 60,
        moodId: "ancient",
        trail: null,
      });
    actor.position.x -= 0.1;
    actor.position.z -= 0.1;
    // Fade while the torch is still active, including a weak final ember.
    expect(fill.value).toBeLessThan(0.2);
    for (let i = 0; i < 20; i++) update(1 - i / 20);
    const ember = fill.value;
    expect(ember).toBeGreaterThan(0.8);
    update(0);
    expect(Math.abs(fill.value - ember)).toBeLessThan(0.05);
    expect(actor.turnFrame?.view).toBe(4);
    expect(animationBatch.eyeAttribute.getZ(0)).toBe(0);
    expect(atlasFrames.getZ(0)).toBeCloseTo(actor.turnFrame!.w / 4096, 6);
    billboard.getMatrixAt(0, matrix);
    matrix.decompose(position, rotation, scale);
    expect(scale.x / actor.scaleX).toBeCloseTo(actor.turnFrame!.w / 112, 5);
    expect(scale.y / actor.scaleY).toBeCloseTo(actor.turnFrame!.h / 112, 5);
    actor.hunt = { gather: 1 };
    const views = new Set<number>();
    for (let i = 0; i < 10; i++) {
      update();
      views.add(actor.turnFrame!.view);
    }
    expect(views.size).toBe(5);
    expect(actor.turnFrame?.view).toBe(0);
    expect(animationBatch.eyeAttribute.getZ(0)).toBeGreaterThan(0);
    actor.hunt.gather = 0;
    actor.attackPulse = 0.5;
    actor.moving = false;
    update();
    expect(atlasFrames.getY(0)).toBeCloseTo(1 - (animations.attack!.frames[3]!.y + 160) / 4096, 6);

    expect(atlasFrames.getX(0)).toBeCloseTo(animations.attack!.frames[3]!.x / 4096, 6);
    expect(actor.turnFrame?.view).toBe(0);
    shadow.getMatrixAt(0, matrix);
    matrix.decompose(position, rotation, scale);
    expect(position.x).toBeCloseTo(actor.position.x, 5);
    expect(position.z).toBeCloseTo(actor.position.z, 5);
    expect(scale.x).toBeGreaterThan(0);
    expect(scale.y).toBeGreaterThan(0);

    // A fixed camera and a stationary seat used to keep showing the front
    // throughout a fling. Cross the wrap, then recover through adjacent views.
    actor.attackPulse = 0;
    actor.air = 0.5;
    actor.spinRate = 16;
    views.clear();
    for (let i = 0; i < 30; i++) {
      update();
      views.add(actor.turnFrame!.view);
      expect(actor.castBearing).toBe(actor.bearing);
    }
    expect(views.size).toBe(8);
    actor.air = actor.spinRate = 0;
    for (let i = 0; i < 24; i++) {
      const previous = actor.turnFrame!.view;
      update();
      expect([0, 1, 7]).toContain((actor.turnFrame!.view - previous) & 7);
    }
    expect(actor.turnFrame!.view).toBe(0);
  });

  test("uploads only changed billboard batches while staggering idle shadows", () => {
    const billboard = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial(),
      1,
    );
    const shadow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial(),
      1,
    );
    const visibility = new THREE.InstancedBufferAttribute(new Float32Array(1), 1);
    const actor = {
      kind: "goblin" as const,
      position: new THREE.Vector3(),
      batch: billboard,
      shadowBatch: shadow,
      instanceIndex: 0,
      shadowInstanceIndex: 0,
      hitCooldown: 0,
      baseY: 0,
      baseScale: new THREE.Vector2(1, 1),
      phase: 0,
      attackPulse: 0,
      scaleX: 1,
      scaleY: 1,
      roll: 0,
      yaw: 0,
      phaseEpoch: 0,
      phaseVisibility: 1,
      spawnReveal: 1,
      startsActive: true,
      moving: false,
      visibilityAttribute: visibility,
      tier: 0,
      defeated: false,
    };
    const presentation = new EnemyPresentation();
    const frame = {
      actors: [actor],
      billboardBatches: new Set([billboard]),
      shadowBatches: new Set([shadow]),
      visibilityAttributes: new Set([visibility]),
      animationBatches: new Map(),
      animationElapsed: 0,
      revealSeconds: 1,
      frozen: true,
      player: new THREE.Vector3(0, 0, 1),
      delta: 0,
      moodId: "ash",
      trail: null,
    };

    presentation.update(frame);
    const billboardVersion = billboard.instanceMatrix.version;
    const shadowVersion = shadow.instanceMatrix.version;
    const visibilityVersion = visibility.version;
    presentation.update(frame);

    expect(billboard.instanceMatrix.version).toBe(billboardVersion);
    expect(visibility.version).toBe(visibilityVersion);
    expect(shadow.instanceMatrix.version).toBe(shadowVersion);
  });
});
