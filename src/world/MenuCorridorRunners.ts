import * as THREE from "three";
import type { BiomeId } from "../systems/BiomeIdentity";
import { viewFromBearing, viewHeight, viewWidth, type TurnSet } from "./AncientTurns";
import { getEnemySpriteRenderMetrics } from "./EnemyArchetypes";
import { ENEMY_ROSTER, enemyAtlasSrcForMood, enemyAnimationsForMood } from "./EnemySpriteAtlas";
import { ENEMY_VISUAL_METRICS, ENEMY_VISUAL_METRIC_FRAME_SIZE } from "./EnemyVisualSizes.generated";
import { bitmap, blendAt } from "./MenuCorridorSkin";

// Keep just the eight walking views of the current pack on the GPU. The
// source sheet stays decoded for the next pack and closes on a biome change.
function strip(sheet: ImageBitmap, turns: TurnSet) {
  const size = 160;
  const canvas = new OffscreenCanvas(size * 8, size * 6);
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < turns.move.length; i++) {
    const f = turns.move[i];
    ctx.drawImage(
      sheet,
      f.x,
      sheet.height - f.y - f.h,
      f.w,
      f.h,
      (i % 8) * size,
      (i >> 3) * size,
      size,
      size,
    );
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

function runner(scene: THREE.Scene, placeholder: THREE.Texture) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshStandardMaterial({
      alphaTest: 0.055,
      map: placeholder,
      emissiveMap: placeholder,
      transparent: true,
      roughness: 0.88,
      emissive: 0x252326,
    }),
  );
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 16),
    new THREE.MeshBasicMaterial({
      color: 0x020101,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 6;
  shadow.renderOrder = 5;
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.42, 0.27, 1);
  mesh.visible = shadow.visible = false;
  scene.add(mesh, shadow);
  return {
    mesh,
    shadow,
    view: 0,
    turns: null as TurnSet | null,
    bottom: [] as readonly number[],
    scale: 1,
    side: 1,
    age: 0,
    velocity: 0,
  };
}

export function makeRunners(scene: THREE.Scene) {
  const placeholder = new THREE.Texture();
  const pack = Array.from({ length: 3 }, () => runner(scene, placeholder));
  let sheet: ImageBitmap | undefined;
  let request: AbortController | undefined;
  let owner: BiomeId | undefined;
  let clock = 0,
    next = 2.3;
  let active = false;
  function release() {
    request?.abort();
    request = undefined;
    sheet?.close();
    sheet = undefined;
    for (let i = 0; i < pack.length; i++) {
      const r = pack[i];
      r.mesh.visible = r.shadow.visible = false;
      if (r.mesh.material.map !== placeholder) r.mesh.material.map?.dispose();
      r.mesh.material.map = r.mesh.material.emissiveMap = null;
      r.turns = null;
    }
    active = false;
  }

  function start(id: BiomeId) {
    const animations = enemyAnimationsForMood(id);
    const direction = Math.random() < 0.5 ? -1 : 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    const count = Math.random() < 0.55 ? 1 : Math.random() < 0.75 ? 2 : 3;
    const velocity = direction * (5.2 + Math.random() * 1.6);
    for (let i = 0; i < count; i++) {
      const actor = pack[i];
      const kind = ENEMY_ROSTER[Math.floor(Math.random() * ENEMY_ROSTER.length)];
      actor.turns = animations[kind].turns!;
      actor.scale = getEnemySpriteRenderMetrics(kind, id).planeHeight;
      actor.bottom = ENEMY_VISUAL_METRICS[id][kind].bottom;
      actor.side = i % 2 ? -side : side;
      actor.velocity = velocity;
      actor.age = -i * 0.37;
      actor.view = direction > 0 ? 0 : 4;
      const material = actor.mesh.material;
      if (material.map !== placeholder) material.map?.dispose();
      material.map = material.emissiveMap = strip(sheet!, actor.turns);
    }
    active = true;
    next = clock + 7 + Math.random() * 11;
  }

  return (
    id: BiomeId,
    dt: number,
    eye: number,
    edge: number,
    changing: boolean,
    arrival: boolean,
    reduced: boolean,
  ) => {
    if (id !== owner || arrival || reduced) {
      if (owner) release();
      owner = arrival || reduced ? undefined : id;
      clock = 0;
      next = 2.3 + Math.random() * 2;
    }
    if (!owner) return true;
    clock += dt;
    if (!changing && !request && clock > 1.25) {
      request = new AbortController();
      const signal = request.signal;
      void bitmap(enemyAtlasSrcForMood(id), signal)
        .then((image) => {
          if (signal.aborted) image.close();
          else sheet = image;
        })
        .catch((error) => {
          if (!signal.aborted) console.warn("Corridor runners", error);
        });
    }
    if (!active && !changing && sheet && clock >= next) start(id);
    if (!active) return true;
    active = false;
    let clear = true;
    for (let i = 0; i < pack.length; i++) {
      const actor = pack[i];
      const { turns, mesh, shadow, velocity, side } = actor;
      if (!turns) continue;
      actor.age += dt;
      if (actor.age < 0) {
        active = true;
        continue;
      }
      const distance = (velocity > 0 ? 18 : -1.2) - velocity * actor.age;
      if (distance < -1.4 || distance > 19) {
        mesh.visible = shadow.visible = false;
        if (actor.age > 0) actor.turns = null;
        else active = true;
        continue;
      }
      active = true;
      const run = velocity * actor.age;
      const x = side * (0.57 + 0.17 * Math.sin(run * 0.95));
      const yaw = Math.atan2(-x, distance);
      actor.view = viewFromBearing(
        yaw - Math.atan2(side * 0.16 * velocity * Math.cos(run * 0.95), velocity),
        actor.view,
      );
      const pose = Math.floor((Math.abs(run) * 6) / turns.stride) % 6;
      const f = turns.move[pose * 8 + actor.view];
      const uv = mesh.geometry.getAttribute("uv");
      for (let j = 0; j < 4; j++)
        uv.setXY(
          j,
          (actor.view + (j % 2 ? 0.997 : 0.003)) / 8,
          (pose + (j < 2 ? 0.997 : 0.003)) / 6,
        );
      uv.needsUpdate = true;
      const lift = actor.bottom[f.metric] / ENEMY_VISUAL_METRIC_FRAME_SIZE;
      mesh.scale.set(viewWidth(f) * actor.scale, viewHeight(f) * actor.scale, 1);
      mesh.position.set(x, mesh.scale.y / 2 - actor.scale * lift, eye - distance);
      mesh.rotation.y = yaw;
      shadow.position.set(x, 0.024, eye - distance);
      const alpha =
        (1 - THREE.MathUtils.smoothstep(distance, 12, 18)) *
        (changing ? 1 - blendAt(distance, edge) : 1);
      mesh.material.opacity = alpha;
      shadow.material.opacity = 0.72 * alpha;
      mesh.visible = shadow.visible = distance > 0 && alpha > 0.02;
      if (mesh.visible && distance < 6) clear = false;
    }
    return clear;
  };
}
