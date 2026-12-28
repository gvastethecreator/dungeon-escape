import * as THREE from "three";
import { getDungeonMood, type DungeonMoodId } from "../systems/DungeonMood";
import {
  INTERIOR_LIGHT_TUNING,
  PLAYER_LANTERN_TUNING,
  resolvePlayerLanternColor,
} from "../systems/LightTuning";
import { createPlayRendererHandle } from "../systems/PlayRendererFactory";
import type { CorridorFrame } from "./MenuCorridor";

export type CorridorScene = Awaited<ReturnType<typeof createCorridorScene>>;

export async function createCorridorScene(canvas: HTMLCanvasElement, frame: CorridorFrame) {
  const handle = await createPlayRendererHandle({
    canvas,
    preference:
      new URLSearchParams(location.search).get("renderer") === "webgpu" ? "webgpu" : "webgl",
    preferDefaultGpu: false,
  });
  const renderer = handle.raw as THREE.WebGLRenderer;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(frame.fov, 1, 0.08, 60);
  const lamp = new THREE.PointLight(0xffffff, 1, PLAYER_LANTERN_TUNING.range);
  const fog = new THREE.FogExp2(0);
  scene.fog = fog;
  scene.background = fog.color;
  const stone = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  const vault = new THREE.BoxGeometry(frame.width, frame.height, 55);
  const shell = new THREE.Mesh(vault, stone);
  shell.position.set(0, frame.height / 2, -24);
  scene.add(lamp, shell);
  const pier = new THREE.BoxGeometry(0.24, frame.height, 0.32);
  const masonry = new THREE.MeshStandardMaterial({ color: 0x514744 });
  const columns = Array.from({ length: 20 }, (_, i) => {
    const mesh = new THREE.Mesh(pier, masonry);
    mesh.position.set(i % 2 ? 1.18 : -1.18, frame.height / 2, 0);
    scene.add(mesh);
    return mesh;
  });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0,
    height = 0;
  return {
    centreClear: true,
    select(id: DungeonMoodId) {
      const mood = getDungeonMood(id);
      frame.biome = id;
      frame.fog.color = mood.fog;
      frame.fog.density = mood.fogDensity * mood.fogMul * INTERIOR_LIGHT_TUNING.fogScale;
      fog.color.setHex(frame.fog.color);
      fog.density = frame.fog.density;
      frame.light.color = resolvePlayerLanternColor(mood.lanternColor);
      frame.light.intensity = PLAYER_LANTERN_TUNING.intensity * mood.playerLightScale;
      lamp.color.setHex(frame.light.color);
      lamp.intensity = frame.light.intensity;
      stone.color.setHex(mood.surfaceTint).multiplyScalar(0.12);
    },
    advance(dt: number, speed: number, arrival: boolean) {
      if (width !== innerWidth || height !== innerHeight) {
        width = innerWidth;
        height = innerHeight;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      frame.speed = THREE.MathUtils.damp(
        frame.speed,
        reduced.matches && !arrival ? 0 : speed,
        4,
        dt,
      );
      frame.position.z -= dt * frame.speed;
      camera.position.copy(frame.position);
      lamp.position.copy(camera.position);
      lamp.position.z += PLAYER_LANTERN_TUNING.backwardOffset;
      shell.position.z = camera.position.z - 24;
      for (let i = 0; i < columns.length; i++)
        columns[i].position.z = camera.position.z - 5 * (i >> 1) - (camera.position.z % 5);
      renderer.render(scene, camera);
      return true;
    },
    dispose() {
      vault.dispose();
      pier.dispose();
      masonry.dispose();
      stone.dispose();
      handle.dispose();
    },
  };
}
