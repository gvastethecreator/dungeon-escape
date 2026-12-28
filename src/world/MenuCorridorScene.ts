import { advanceStride, sampleWalk } from "../player/WalkCycle";
import * as THREE from "three";
import type { BiomeId } from "../systems/BiomeIdentity";
import { getBiomeParticleProfile } from "../systems/BiomeParticleProfile";
import { PLAYER_LANTERN_TUNING as lamp } from "../systems/LightTuning";
import { createPlayRendererHandle } from "../systems/PlayRendererFactory";
import type { CorridorFrame } from "./MenuCorridor";
import { makeBays } from "./MenuCorridorBays";
import { makeRunners } from "./MenuCorridorRunners";
import { blendAt, corridorSkin, type CorridorSkin } from "./MenuCorridorSkin";

function makeDust(scene: THREE.Scene) {
  const dust = new THREE.CircleGeometry(0.5, 8);
  const tint = new THREE.BufferAttribute(
    new Float32Array(dust.getAttribute("position").count * 3),
    3,
  );
  tint.setXYZ(0, 1, 1, 1);
  dust.setAttribute("color", tint);
  const mesh = new THREE.InstancedMesh(
    dust,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    74,
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  scene.add(mesh);
  // The bays recycle their lights behind the camera. Keep their references
  // and sample the moving pools without searching the scene on every frame.
  const lamps = scene.children.filter((o): o is THREE.PointLight => o instanceof THREE.PointLight);
  const incident = new THREE.Color();
  const pos = new THREE.Object3D(),
    color = new THREE.Color();
  return (a: CorridorSkin, b: CorridorSkin | undefined, z: number, edge: number, time: number) => {
    const old = getBiomeParticleProfile(a.id),
      fresh = b && getBiomeParticleProfile(b.id);
    for (let i = 0; i < mesh.count; i++) {
      const d = (i * 13.731 + (z % 19) + 19) % 19;
      const mix = fresh ? blendAt(d, edge) : 0;
      const profile = fresh && mix > 0.5 ? fresh : old;
      const layer = i % 5 === 0 ? profile.ceiling : i % 3 ? profile.support : profile.signature;
      const t = time * layer.speed * (1 + 0.29 * Math.sin(i * 2.4));
      const drip = layer.motion === "drip";
      // Leave a pause between drops. The same source stays fixed over the floor.
      const age = (time + i * 1.71) % 2.77;
      const y = drip
        ? Math.max(0, 4.4 - 4.9 * age * age)
        : (i * 2.135 + ((layer.flowY * 2.2 * t) % 4.4) + 4.4) % 4.4;
      const x =
        Math.sin(i * 79.561) * 0.9 +
        (drip ? 0 : Math.sin(t + i) * layer.turbulence + layer.flowX * Math.sin(t * 0.5));
      pos.position.set(x, y, z - d);
      const size = (layer.sizeMin + ((layer.sizeMax - layer.sizeMin) * (i % 11)) / 11) * 0.24;
      pos.scale.set(size, drip ? size * (1 + 3 * age) : size * (1 + 0.22 * Math.sin(i + t)), 1);
      pos.rotation.z = drip ? 0 : t + i;
      pos.updateMatrix();
      incident.setRGB(0, 0, 0);
      for (const light of lamps) {
        const r2 = pos.position.distanceToSquared(light.position);
        if (r2 >= 25) continue;
        const weight = (light.intensity * (1 - r2 / 25) ** 2) / (18 + 2 * r2);
        incident.r += light.color.r * weight;
        incident.g += light.color.g * weight;
        incident.b += light.color.b * weight;
      }
      mesh.setMatrixAt(i, pos.matrix);
      color
        .setHex(i % 2 ? layer.color : layer.colorAlt)
        .multiply(incident)
        .multiplyScalar(
          (layer.glow ? 1 : 0.34) *
            layer.opacity *
            THREE.MathUtils.smoothstep(d, 1.1, 2.5) *
            THREE.MathUtils.smoothstep(Math.min(y, 4.4 - y), 0, 0.38) *
            (1 - THREE.MathUtils.smoothstep(d, 13, 18)) *
            THREE.MathUtils.smoothstep(Math.abs(2 * mix - 1), 0, 1),
        );
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  };
}

export async function createCorridorScene(
  canvas: OffscreenCanvas,
  frame: CorridorFrame,
  webgpu: boolean,
) {
  const [handle, first] = await Promise.all([
    createPlayRendererHandle({
      canvas: canvas as unknown as HTMLCanvasElement,
      preference: webgpu ? "webgpu" : "webgl",
      preferDefaultGpu: false,
    }),
    corridorSkin(frame.biome, new AbortController().signal),
  ]);
  if (webgpu) await import("./ProceduralFlameVfx.tsl");
  const renderer = handle.raw as THREE.WebGLRenderer;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  let phase = 0;
  const gait = { rightOffset: 0, verticalOffset: 0, roll: 0 };
  const camera = new THREE.PerspectiveCamera(frame.fov, 1, 0.08, 48);
  const fog = new THREE.FogExp2(0);
  scene.fog = fog;
  scene.background = fog.color;
  const fill = new THREE.PointLight(0xffffff, 1, 4.4);
  const beam = new THREE.SpotLight(0xffffff, 1, 4.7, lamp.forwardAngle, lamp.forwardPenumbra);
  const bounce = new THREE.HemisphereLight(0xffffff, 0x191411, 0.19);
  scene.add(fill, beam, beam.target, bounce, first.root);
  const bays = makeBays(scene, webgpu, first);
  const runners = makeRunners(scene, renderer);
  const dust = makeDust(scene);
  dust(first, undefined, 0, 45, 0);
  await renderer.compileAsync(scene, camera);
  let current = first;
  let incoming: CorridorSkin | undefined;
  let target = current.id;
  let loading: AbortController | undefined;
  let edge = 45;
  let time = 0;

  function prepare(id: BiomeId, hidden = false) {
    const controller = new AbortController();
    loading = controller;
    void corridorSkin(id, controller.signal)
      .then(async (skin) => {
        // Upload in small batches while the current hall keeps drawing.
        for (let i = 0; i < skin.textures.length; i++) {
          if (controller.signal.aborted) return skin.dispose();
          renderer.initTexture(skin.textures[i]);
          if (i % 2 === 0) await new Promise<number>(requestAnimationFrame);
        }
        if (controller.signal.aborted) return skin.dispose();
        // With both the gate and scorecard in front, cross the boundary
        // offscreen. The first visible frame belongs entirely to the destination.
        if (hidden) edge = -3;
        incoming = skin;
        loading = undefined;
        scene.add(skin.root);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        loading = undefined;
        api.failed = id;
        console.error("Corridor textures", error);
      });
  }

  const api = {
    failed: undefined as BiomeId | undefined,
    centreClear: true,
    resize(width: number, height: number) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const scale = Math.min(1, 1080 / height);
      renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
    },
    select(id: BiomeId, hidden = false) {
      if (id === target && !api.failed) return;
      api.failed = undefined;
      target = id;
      loading?.abort();
      loading = undefined;
      if (!incoming && id !== current.id) prepare(id, hidden);
    },
    settled(id: BiomeId) {
      return id === current.id && !incoming;
    },
    advance(dt: number, speed: number, arrival: boolean, reduced: boolean, motion: number) {
      time += reduced ? 0 : dt;
      frame.speed = reduced ? 0 : THREE.MathUtils.damp(frame.speed, speed, 4, dt);
      if (Math.abs(frame.speed - speed) < 0.001 && !reduced) frame.speed = speed;
      frame.position.z -= dt * frame.speed;
      const z = frame.position.z;
      camera.position.copy(frame.position);
      phase = advanceStride(phase, dt * frame.speed, dt);
      sampleWalk(
        gait,
        phase,
        reduced ? 0 : motion * THREE.MathUtils.smoothstep(frame.speed, 1.65, 2.7),
      );
      camera.position.x += gait.rightOffset;
      camera.position.y += gait.verticalOffset;
      camera.rotation.z = gait.roll;
      if (incoming) {
        // A reversal rolls the same boundary back. A third choice goes to
        // the nearer endpoint first, never retaining a third set of maps.
        const redirect = target !== incoming.id;
        const reverse = redirect && (target === current.id || edge > 2);
        const step = (Math.max(0, edge) * 3.8 + 8) * dt * (redirect ? 3 : 1);
        edge = reduced ? edge + (reverse ? 1 : -1) * dt * 145 : edge + (reverse ? step : -step);
        if (edge >= 45 || edge <= -2.6) {
          const old = edge >= 45 ? incoming : current;
          if (old === current) {
            current = incoming;
            current.paint(z, -3, true, time);
            frame.biome = current.id;
          }
          incoming = undefined;
          edge = 45;
          scene.remove(old.root);
          old.dispose();
          if (target !== current.id) prepare(target);
        }
      }
      const mix = incoming ? blendAt(0, edge) : 0;
      const other = incoming ?? current;
      const a = current.mood,
        b = other.mood;
      const power = THREE.MathUtils.lerp(a.playerLightScale, b.playerLightScale, mix);
      renderer.toneMappingExposure =
        0.98 + 0.4 * THREE.MathUtils.lerp(a.exposureBias, b.exposureBias, mix);
      fog.color.copy(current.fog).lerp(other.fog, mix);
      fog.density = THREE.MathUtils.lerp(current.density, other.density, mix);
      fill.color.copy(current.light).lerp(other.light, mix);
      fill.position.set(0, camera.position.y + 0.82, z + lamp.backwardOffset);
      fill.intensity = lamp.intensity * power * 0.155;
      beam.position.set(0, camera.position.y + 0.72, z + 1.15);
      beam.target.position.set(0, beam.position.y - 0.35, z - 6.85);
      beam.color.copy(fill.color);
      beam.intensity = lamp.forwardIntensity * power * 0.115;
      frame.light.color = fill.color.getHex();
      frame.light.intensity = fill.intensity;
      frame.fog.color = fog.color.getHex();
      frame.fog.density = fog.density;
      current.paint(z, edge, false, time, !!incoming);
      incoming?.paint(z, edge, true, time);
      frame.archZ = bays(current, incoming, edge, z, time, reduced);
      dust(current, incoming, z, edge, time);
      api.centreClear = runners(current.id, dt, z, edge, !!incoming, arrival, reduced);
      renderer.render(scene, camera);
    },
  };
  return api;
}
