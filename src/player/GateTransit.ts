import type { DungeonGenerationRequest } from "../dungeon/DungeonGenerationEngine";
import type { DungeonData } from "../dungeon/types";
import type { PerspectiveCamera, Texture } from "three";
import { installKeyAtlas } from "../world/KeyForge";

export type TransitMessage =
  | {
      canvas: OffscreenCanvas;
      images: ImageBitmap[];
      tint: number;
      request: DungeonGenerationRequest;
      fov: number;
      aspect: number;
    }
  | { t: number; reduced: boolean; ready: boolean; running: boolean };

export function createTransit(
  scene: HTMLCanvasElement,
  camera: PerspectiveCamera,
  textures: Texture[],
  tint: number,
  request: DungeonGenerationRequest,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1440, scene.width);
  canvas.height = Math.round(canvas.width / camera.aspect);
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  const worker = new Worker(new URL("../world/GateTransit.worker.ts", import.meta.url), {
    type: "module",
  });
  let disposed = false;
  let warmed = false;
  let playing: boolean | undefined;
  let revealing = false;
  const prepared = new Promise<DungeonData>((resolve, reject) => {
    worker.onerror = (event) => reject(new Error(event.message));
    worker.onmessage = ({ data }: { data: { dungeon: DungeonData; pixels: Uint8Array[] } }) => {
      installKeyAtlas(tint, data.pixels);
      warmed = true;
      resolve(data.dungeon);
    };
    const prepare = async () => {
      // A restored four-key save may start preparing before the textures
      // requested by setDestination have finished decoding.
      const requested = performance.now();
      while (textures.some((texture) => !texture.image)) {
        if (disposed) return;
        if (performance.now() - requested > 15000) throw new Error("Passage textures unavailable");
        await new Promise(requestAnimationFrame);
      }
      const images = await Promise.all(
        textures.map((texture) =>
          createImageBitmap(texture.image as ImageBitmapSource, {
            imageOrientation: texture.flipY ? "flipY" : "none",
          }),
        ),
      );
      if (disposed) {
        for (const image of images) image.close();
        return;
      }
      const surface = canvas.transferControlToOffscreen();
      worker.postMessage(
        {
          canvas: surface,
          images,
          tint,
          request,
          fov: camera.fov,
          aspect: camera.aspect,
        } satisfies TransitMessage,
        [surface, ...images],
      );
    };
    void prepare().catch(reject);
  });
  return {
    prepared,
    get warmed() {
      return warmed;
    },
    present(t: number, reduced: boolean, running: boolean, ready: boolean, cover: number) {
      if (playing !== running || revealing !== ready) {
        if (playing === undefined) scene.after(canvas);
        playing = running;
        revealing = ready;
        worker.postMessage({ t, reduced, running, ready } satisfies TransitMessage);
      }
      if (cover > 0) {
        const radius = cover * 145;
        canvas.style.maskImage = `radial-gradient(ellipse at 50% 49%, transparent ${radius - 45}%, black ${radius}%)`;
      }
    },
    dispose() {
      disposed = true;
      canvas.remove();
      worker.terminate();
    },
  };
}
