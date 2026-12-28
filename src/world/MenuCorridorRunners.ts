import * as THREE from "three";
import type { BiomeId } from "../systems/BiomeIdentity";
import { viewFromBearing, viewHeight, viewWidth, type TurnSet } from "./AncientTurns";
import { ENEMY_ARCHETYPES, getEnemySpriteRenderMetrics } from "./EnemyArchetypes";
import { ENEMY_ROSTER, enemyAtlasSrcForMood, enemyAnimationsForMood } from "./EnemySpriteAtlas";
import { ENEMY_VISUAL_METRICS, ENEMY_VISUAL_METRIC_FRAME_SIZE } from "./EnemyVisualSizes.generated";
import { runnerChannel, blendAt } from "./MenuCorridorSkin";

// Low crawlers can pass entirely below the lettering. Give the first pack
// a readable silhouette at eye level, then draw from the complete roster.
const leaders = ENEMY_ROSTER.filter((kind) => ENEMY_ARCHETYPES[kind].height >= 1.4);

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
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  const colors = new THREE.BufferAttribute(
    new Float32Array(shadow.geometry.getAttribute("position").count * 4),
    4,
  );
  colors.setW(0, 1);
  shadow.geometry.setAttribute("color", colors);
  mesh.renderOrder = 6;
  shadow.renderOrder = 5;
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.62, 0.39, 1);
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
    lane: 0,
    age: 0,
    velocity: 0,
  };
}

export function makeRunners(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const placeholder = new THREE.Texture();
  const pack = Array.from({ length: 3 }, () => runner(scene, placeholder));
  let channel: MessagePort | undefined;
  let owner: BiomeId | undefined;
  let clock = 0,
    next = 2.3;
  let active = false;
  let first = true;
  function release() {
    channel?.postMessage(null);
    channel?.close();
    channel = undefined;
    for (let i = 0; i < pack.length; i++) {
      const r = pack[i];
      r.mesh.visible = r.shadow.visible = false;
      if (r.mesh.material.map !== placeholder) r.mesh.material.map?.dispose();
      r.mesh.material.map = r.mesh.material.emissiveMap = null;
      r.turns = null;
    }
    active = false;
  }

  function prepare(id: BiomeId, port: MessagePort) {
    const animations = enemyAnimationsForMood(id);
    const direction = Math.random() < 0.5 ? -1 : 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    const count = first ? 2 : Math.random() < 0.55 ? 1 : Math.random() < 0.75 ? 2 : 3;
    const velocity = direction * (5.2 + Math.random() * 1.6);
    for (let i = 0; i < count; i++) {
      const actor = pack[i];
      const roster = first && i === 0 ? leaders : ENEMY_ROSTER;
      const kind = roster[Math.floor(Math.random() * roster.length)];
      actor.turns = animations[kind].turns!;
      actor.scale = getEnemySpriteRenderMetrics(kind, id).planeHeight;
      // Reserve the widest pose of the whole stride, including turns.
      // The iron torch arms reach 0.49 m into a 2.4 m corridor.
      let widest = 0;
      for (const pose of actor.turns.move) widest = Math.max(widest, viewWidth(pose));
      actor.scale = Math.min(actor.scale, 1.06 / widest);
      actor.lane = 0.67 - 0.5 * widest * actor.scale;
      actor.bottom = ENEMY_VISUAL_METRICS[id][kind].bottom;
      actor.side = i % 2 ? -side : side;
      actor.velocity = velocity;
      actor.age = -i * 0.37;
      actor.view = direction > 0 ? 0 : 4;
    }
    next = Infinity;
    port.onmessage = async ({ data }: MessageEvent<ImageData[]>) => {
      for (let i = 0; i < data.length; i++) {
        if (channel !== port) return;
        const material = pack[i].mesh.material;
        if (material.map !== placeholder) material.map?.dispose();
        const { data: pixels, width, height } = data[i];
        const texture = new THREE.DataTexture(new Uint8Array(pixels.buffer), width, height);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.needsUpdate = true;
        renderer.initTexture(texture);
        material.map = material.emissiveMap = texture;
        await new Promise<number>(requestAnimationFrame);
      }
      if (channel !== port) return;
      first = false;
      active = true;
      next = clock + 7 + Math.random() * 11;
    };
    port.postMessage(pack.slice(0, count).map((actor) => actor.turns!.move));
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
    if (!changing && !channel && clock > 1.25) channel = runnerChannel(enemyAtlasSrcForMood(id));
    if (!active && !changing && channel && clock >= next) prepare(id, channel);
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
        actor.turns = null;
        continue;
      }
      active = true;
      const run = velocity * actor.age;
      const x = side * (actor.lane * (0.88 + 0.12 * Math.sin(run * 0.95)));
      const yaw = Math.atan2(-x, distance);
      actor.view = viewFromBearing(
        yaw - Math.atan2(side * actor.lane * 0.114 * velocity * Math.cos(run * 0.95), velocity),
        actor.view,
      );
      // Cap the cadence at four cycles per second even on a short stride.
      const pose = Math.floor(Math.min(Math.abs(run) / turns.stride, actor.age * 4) * 6) % 6;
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
        THREE.MathUtils.smoothstep(distance, 0, 0.42) *
        (1 - THREE.MathUtils.smoothstep(distance, 12, 18)) *
        (changing ? 1 - blendAt(distance, edge) : 1);
      mesh.material.opacity = alpha;
      shadow.material.opacity = 0.87 * alpha;
      mesh.visible = shadow.visible = distance > 0 && alpha > 0.02;
      if (mesh.visible && distance < 6) clear = false;
    }
    return clear;
  };
}
