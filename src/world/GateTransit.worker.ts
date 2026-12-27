import * as THREE from "three";
import { generateDungeonBuild } from "../dungeon/DungeonGenerationEngine";
import type { TransitMessage } from "../player/GateTransit";
import { stairDepth, stairHeight, STAIR_PITCH, STAIR_SECONDS, stairTime } from "../player/GateWalk";
import { roomLight } from "../systems/LivingLight";
import { createPassage } from "./GateTunnel";
import { prepareKeyAtlas } from "./KeyForge";

// This canvas stays on the compositor while the main renderer installs the new floor.
let draw: (t: number, clock: number, reduced: boolean) => void;
let frame = 0;
let t = 0;
let clock = 0;
async function receive({ data }: MessageEvent<TransitMessage>) {
  if ("canvas" in data) {
    const { canvas, images, tint, request, fov, aspect } = data;
    const { dungeon } = generateDungeonBuild(request);
    const atlas = prepareKeyAtlas(tint);
    let result = atlas.next();
    while (!result.done) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      result = atlas.next();
    }
    const renderer = new THREE.WebGLRenderer({ canvas });
    const camera = new THREE.PerspectiveCamera(fov, aspect, 0.03, 35);
    const tunnel = createPassage();
    const [wall, floor] = images.map((image) => {
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      return texture;
    });
    tunnel.configure(false, wall, floor, roomLight[dungeon.options.biome!].shaft);
    const passage = tunnel.enter(new THREE.Group());
    draw = (t, time, reduced) => {
      const depth = stairDepth(t, STAIR_SECONDS);
      camera.position.set(0, 1.59 + stairHeight(t, depth, reduced), -depth);
      camera.rotation.x = STAIR_PITCH;
      passage.advance(time, reduced);
      renderer.render(passage.scene, camera);
    };
    draw(0.45, 0.45, false);
    const pixels = result.value;
    self.postMessage({ dungeon, pixels }, { transfer: pixels.map((data) => data.buffer) });
    return;
  }
  cancelAnimationFrame(frame);
  if (!data.running) return;
  const { ready, reduced } = data;
  t = Math.max(t, data.t);
  clock = Math.max(clock, t);
  let last = performance.now();
  function tick(now: number) {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    clock += dt;
    t = stairTime(t, dt, STAIR_SECONDS, ready);
    draw(t, clock, reduced);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}
self.onmessage = (event: MessageEvent<TransitMessage>) => {
  void receive(event).catch((error) => {
    setTimeout(() => {
      throw error;
    }, 0);
  });
};
