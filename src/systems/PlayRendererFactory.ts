import * as THREE from "three";

import type { LaunchRendererPreference } from "../launch/LaunchConfiguration";
import { trackLoadProgress } from "../ui/LoadRecovery";
import type { DungeonRenderer } from "./DungeonRenderer";
import {
  detectWebGpuAvailability,
  skippedWebGpuAvailability,
  type WebGpuAvailability,
} from "./WebGpuAvailability";

export type PlayRendererBackend = "webgl" | "webgpu";

export interface PlayRendererCreateOptions {
  readonly canvas: HTMLCanvasElement;
  readonly preference: LaunchRendererPreference;
  readonly preferDefaultGpu: boolean;
  /** When true, `?renderer=auto` selects WebGPU when an adapter exists. */
  readonly preferWebGpuWhenAuto?: boolean;
}

export interface PlayRendererHandle {
  readonly renderer: DungeonRenderer;
  readonly backend: PlayRendererBackend;
  readonly requested: LaunchRendererPreference;
  readonly availability: WebGpuAvailability;
  readonly fellBack: boolean;
  readonly fallbackReason: string | null;
  readonly initDurationMs: number;
  readonly isWebGpuRenderer: boolean;
  readonly shaderProgramMode: "glsl" | "tsl";
  /** Concrete Three renderer for diagnostics that still need backend-specific fields. */
  readonly raw:
    | THREE.WebGLRenderer
    | {
        isWebGPURenderer?: boolean;
        backend?: { isWebGPUBackend?: boolean; constructor?: { name?: string } };
      };
  dispose(): void;
}

function createWebGlRenderer(
  canvas: HTMLCanvasElement,
  preferDefaultGpu: boolean,
): THREE.WebGLRenderer {
  const common = { canvas, antialias: false as const };
  try {
    return new THREE.WebGLRenderer({
      ...common,
      powerPreference: preferDefaultGpu ? "default" : "high-performance",
    });
  } catch (error) {
    console.warn("Primary WebGL context failed; retrying with defaults", error);
    return new THREE.WebGLRenderer(common);
  }
}

async function createWebGpuRenderer(canvas: HTMLCanvasElement): Promise<{
  renderer: DungeonRenderer;
  raw: {
    isWebGPURenderer?: boolean;
    backend?: { isWebGPUBackend?: boolean; constructor?: { name?: string } };
    dispose(): void;
  };
}> {
  const WEBGPU = await import("three/webgpu");
  // In r187 PassNode calls compileAsync without forwarding a progress callback.
  // Supply it here for both the pass and the direct canvas warmup.
  class PlayWebGpuRenderer extends WEBGPU.WebGPURenderer {
    override compileAsync(
      scene: THREE.Object3D,
      camera: THREE.Camera,
      targetScene?: THREE.Scene | null,
      onProgress?: ((event: ProgressEvent) => void) | null,
    ) {
      return super.compileAsync(scene, camera, targetScene, onProgress ?? trackLoadProgress());
    }
  }
  const renderer = new PlayWebGpuRenderer({
    canvas,
    antialias: false,
    forceWebGL: false,
  });
  await renderer.init();
  return {
    renderer: renderer as unknown as DungeonRenderer,
    raw: renderer as unknown as {
      isWebGPURenderer?: boolean;
      backend?: { isWebGPUBackend?: boolean; constructor?: { name?: string } };
      dispose(): void;
    },
  };
}

function withShaderMode(handle: Omit<PlayRendererHandle, "shaderProgramMode">): PlayRendererHandle {
  return {
    ...handle,
    shaderProgramMode: handle.isWebGpuRenderer ? "tsl" : "glsl",
  };
}

export async function createPlayRendererHandle(
  options: PlayRendererCreateOptions,
): Promise<PlayRendererHandle> {
  const startedAt = performance.now();
  const wantsWebGpu =
    options.preference === "webgpu" ||
    (options.preference === "auto" && options.preferWebGpuWhenAuto === true);
  const availability = wantsWebGpu ? await detectWebGpuAvailability() : skippedWebGpuAvailability();

  if (wantsWebGpu) {
    if (!availability.hasAdapter) {
      if (options.preference === "webgpu") {
        throw new Error(
          `WebGPU was requested (?renderer=webgpu) but no adapter is available (${availability.failureReason ?? "unknown"}).`,
        );
      }
      const webgl = createWebGlRenderer(options.canvas, options.preferDefaultGpu);
      return withShaderMode({
        renderer: webgl,
        backend: "webgl",
        requested: options.preference,
        availability,
        fellBack: true,
        fallbackReason: availability.failureReason ?? "no-adapter",
        initDurationMs: performance.now() - startedAt,
        isWebGpuRenderer: false,
        raw: webgl,
        dispose: () => webgl.dispose(),
      });
    }

    try {
      const created = await createWebGpuRenderer(options.canvas);
      const actuallyWebGpu = created.raw.backend?.isWebGPUBackend === true;
      // Three can select its own WebGL backend after requestDevice fails.
      // That renderer still requires node materials and cannot run our GLSL.
      if (!actuallyWebGpu) {
        created.raw.dispose();
        throw new Error(
          "WebGPU device creation failed. Open without ?renderer=webgpu to use WebGL2.",
        );
      }
      return withShaderMode({
        renderer: created.renderer,
        backend: "webgpu",
        requested: options.preference,
        availability,
        fellBack: false,
        fallbackReason: null,
        initDurationMs: performance.now() - startedAt,
        isWebGpuRenderer: true,
        raw: created.raw,
        dispose: () => created.raw.dispose(),
      });
    } catch (error) {
      if (options.preference === "webgpu") {
        throw error instanceof Error ? error : new Error("WebGPU renderer failed to initialize.");
      }
      console.warn("WebGPU renderer init failed; falling back to WebGL", error);
      const webgl = createWebGlRenderer(options.canvas, options.preferDefaultGpu);
      return withShaderMode({
        renderer: webgl,
        backend: "webgl",
        requested: options.preference,
        availability,
        fellBack: true,
        fallbackReason: "webgpu-init-failed",
        initDurationMs: performance.now() - startedAt,
        isWebGpuRenderer: false,
        raw: webgl,
        dispose: () => webgl.dispose(),
      });
    }
  }

  const webgl = createWebGlRenderer(options.canvas, options.preferDefaultGpu);
  return withShaderMode({
    renderer: webgl,
    backend: "webgl",
    requested: options.preference,
    availability,
    fellBack: false,
    fallbackReason: null,
    initDurationMs: performance.now() - startedAt,
    isWebGpuRenderer: false,
    raw: webgl,
    dispose: () => webgl.dispose(),
  });
}

export function readPlayRendererBackendName(handle: PlayRendererHandle): string {
  if (!handle.isWebGpuRenderer) return "WebGLRenderer";
  const backendName = (handle.raw as { backend?: { constructor?: { name?: string } } }).backend
    ?.constructor?.name;
  return backendName ?? "WebGPURenderer";
}
