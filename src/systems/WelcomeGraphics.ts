import { ACESFilmicToneMapping } from "three";

import { parseLaunchConfiguration } from "../launch/LaunchConfiguration";
import { biomeDoorTextureUrl, biomeTextureUrl } from "../world/AssetLibrary";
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

async function prepareComposite(canvas: HTMLCanvasElement, signal: AbortSignal) {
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

async function prepareImages(signal: AbortSignal) {
  const compact = window.matchMedia("(max-width: 760px)").matches;
  for (const kind of ["albedo", "normal", "rough", "depth"] as const) {
    if (compact && kind !== "albedo") break;
    for (const surface of ["wall", "floor", "ceiling"] as const) {
      await idle();
      if (signal.aborted) return;
      preload(biomeTextureUrl("ancient", surface, kind));
    }
  }
  if (!signal.aborted) preload(biomeDoorTextureUrl("ancient"));
}

function preload(url: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.fetchPriority = "low";
  image.decoding = "async";
  image.src = url;
}

export async function prepareWelcomeGraphics(canvas: HTMLCanvasElement, signal: AbortSignal) {
  if (signal.aborted) return;
  await Promise.all([prepareComposite(canvas, signal), prepareImages(signal)]);
}
