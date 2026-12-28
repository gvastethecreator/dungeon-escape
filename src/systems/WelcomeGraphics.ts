import { ACESFilmicToneMapping } from "three";

import { parseLaunchConfiguration } from "../launch/LaunchConfiguration";
import { createPlayRendererHandle, type PlayRendererHandle } from "./PlayRendererFactory";
import { PovPostFx } from "./PovPostFx";
import { detectRenderCapabilities, detectRendererCompileCapabilities } from "./RenderCapabilities";
import { resolvePreferWebGpuWhenAuto, WEBGPU_FLIP_POLICY } from "./WebGpuFlipPolicy";

interface WelcomeGraphics {
  handle: PlayRendererHandle;
  post?: PovPostFx;
  composite?: Promise<null | { error: unknown }>;
}

let prepared: WelcomeGraphics | undefined;

// The shell hands ownership of its canvas and resources to main exactly once.
export function takeWelcomeGraphics() {
  const graphics = prepared;
  prepared = undefined;
  return graphics;
}

function idle(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function")
        window.requestIdleCallback(() => resolve());
      else resolve();
    });
  });
}

// The corridor already fetches the selected biome's complete surface stack.
export async function prepareWelcomeGraphics(canvas: HTMLCanvasElement, signal: AbortSignal) {
  if (signal.aborted) return;
  const caps = detectRenderCapabilities({
    overrides: parseLaunchConfiguration(location.search).render,
  });
  if (
    !caps.allowAsyncShaderWarmup ||
    caps.requestedRenderer === "webgpu" ||
    (caps.requestedRenderer === "auto" && resolvePreferWebGpuWhenAuto(WEBGPU_FLIP_POLICY))
  )
    return;
  await idle();
  if (signal.aborted) return;
  const handle = await createPlayRendererHandle({
    canvas,
    preference: caps.requestedRenderer,
    preferDefaultGpu: caps.preferDefaultGpu,
  });
  prepared = { handle };
  const renderer = handle.raw;
  if (!("extensions" in renderer) || !detectRendererCompileCapabilities(renderer).canCompileAsync)
    return;
  await idle();
  if (signal.aborted) return;
  // Use the same program cache and output transform as the first game frame.
  renderer.toneMapping = ACESFilmicToneMapping;
  const post = new PovPostFx();
  prepared.post = post;
  prepared.composite = post.compileComposite(renderer).then(
    () => null,
    (error: unknown) => ({ error }),
  );
}
