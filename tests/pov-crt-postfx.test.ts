import { loadReport, trackLoadProgress, watchLoading } from "../src/ui/LoadRecovery";
import { beforeAll, describe, expect, test } from "bun:test";
import { loadTslMaterialModules } from "../src/systems/TslMaterialModules";
import * as THREE from "three";
import type { DungeonRenderer } from "../src/systems/DungeonRenderer";

import {
  POV_CRT_HALATION_STRENGTH,
  POV_CRT_HISTORY_WEIGHT,
  POV_CRT_RENDER_SCALE,
  PovPostFx,
} from "../src/systems/PovPostFx";
import { createPovPostFxTslUniforms, PovPostFxTslPipeline } from "../src/systems/PovPostFxTsl";

interface PovPostFxInternals {
  sceneTarget: THREE.WebGLRenderTarget;
  historyTargets: readonly [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  historyReady: boolean;
  material: THREE.ShaderMaterial;
  programMode: "glsl" | "tsl";
  tslUniforms: ReturnType<typeof createPovPostFxTslUniforms> | null;
  tslPipeline: PovPostFxTslPipeline | null;
}

interface PovPostFxTslPipelineInternals {
  historyNode: {
    getHistoryTargets(): readonly [
      { width: number; height: number },
      { width: number; height: number },
    ];
  } | null;
}

// TSL builders live in lazily imported `*.tsl` siblings so the WebGL bundle
// never pulls in `three/webgpu`; tests must preload them like Play boot does.
beforeAll(async () => {
  await loadTslMaterialModules();
});

describe("POV CRT post effect", () => {
  test("precompiles the live scene target and restores the caller target on failure", async () => {
    const post = new PovPostFx();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const callerTarget = new THREE.WebGLRenderTarget(1, 1);
    let target: THREE.WebGLRenderTarget | null = callerTarget;
    let compileTarget: THREE.WebGLRenderTarget | null = null;
    let drawTarget: THREE.WebGLRenderTarget | null = null;
    const renderer: DungeonRenderer = {
      getRenderTarget: () => target,
      setRenderTarget: (next) => {
        target = next;
      },
      compileAsync: async (actualScene, actualCamera) => {
        expect(actualScene).toBe(scene);
        expect(actualCamera).toBe(camera);
        compileTarget = target;
      },
      render: (actualScene) => {
        if (actualScene === scene) drawTarget = target;
      },
      clear() {},
      setAnimationLoop() {},
      toneMapping: THREE.ACESFilmicToneMapping,
      autoClear: true,
    };
    try {
      await post.compileAsync(renderer, scene, camera);
      expect(target).toBe(callerTarget);
      post.render(renderer, scene, camera);
      expect(compileTarget).not.toBeNull();
      expect(compileTarget).toBe(drawTarget);
      post.setEnabled(false);
      await post.compileAsync(renderer, scene, camera);
      post.render(renderer, scene, camera);
      expect(compileTarget).toBeNull();
      expect(compileTarget).toBe(drawTarget);
      renderer.compileAsync = async () => {
        throw new Error("compile failed");
      };
      await expect(post.compileAsync(renderer, scene, camera)).rejects.toThrow("compile failed");
      expect(target).toBe(callerTarget);
      expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);

      // An aborted stair warmup must leave both the live draw and the
      // caller's target untouched, even inside the nested history pass.
      const live = new THREE.Mesh(),
        incoming = new THREE.Group(),
        detached = new THREE.Group();
      scene.add(live);
      live.layers.enable(30);
      const mask = live.layers.mask;
      detached.add(incoming);
      incoming.add(new THREE.Mesh());
      const gpu = new PovPostFx({ programMode: "tsl" });
      const targets = new Set([callerTarget]);
      renderer.render = (object) => {
        const current = renderer.getRenderTarget()!;
        expect(current).not.toBeNull();
        expect(targets.has(current)).toBe(false);
        targets.add(current);
        if (object !== scene) {
          Reflect.apply(object.onBeforeRender, object, [renderer, object, camera]);
          return;
        }
        expect(incoming.parent).toBe(scene);
        expect(live.layers.test(camera.layers)).toBe(false);
        throw new Error("stair draw failed");
      };
      try {
        await expect(
          gpu.compileFloor(renderer, scene, camera, incoming, {
            current: () => true,
            nextFrame: async () => {},
          }),
        ).rejects.toThrow("stair draw failed");
        expect(targets.size).toBeGreaterThan(2);
        expect(target).toBe(callerTarget);
        expect(incoming.parent).toBe(detached);
        expect(live.layers.mask).toBe(mask);

        // With CRT off the canvas compiles before the depth pass. Cancel A
        // during that await and leave B stalled while A finishes at 7 s.
        gpu.setCrtEnabled(false);
        gpu.setEnabled(false);
        let now = 0;
        let tick!: () => void;
        const retries: number[] = [];
        const globals = {
          document: new EventTarget(),
          window: {
            setInterval(fn: () => void) {
              tick = fn;
              return 0;
            },
            stop() {},
          },
          performance: { now: () => now },
          sessionStorage: { getItem: () => null, setItem() {} },
          location: { reload: () => retries.push(now) },
        };
        const previous = Object.keys(globals).map((key) => ({
          key,
          descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
        }));
        Object.assign(renderer, {
          getMRT: () => null,
          setMRT() {},
          getDrawingBufferSize: (size: THREE.Vector2) => size.set(1, 1),
          async compileAsync() {
            const progress = trackLoadProgress();
            await Promise.resolve();
            progress?.({ loaded: 1 } as ProgressEvent);
          },
        });
        try {
          for (const [key, value] of Object.entries(globals)) {
            Object.defineProperty(globalThis, key, { configurable: true, value });
          }
          for (const stair of [false, true]) {
            now = 0;
            const first = watchLoading(() => "warmup");
            let current = true;
            const load = stair ? undefined : { current: () => current, nextFrame: async () => {} };
            const pending = gpu.compileAsync(renderer, scene, camera, load);
            current = false;
            first.finish();
            const second = watchLoading(() => "warmup");
            try {
              tick();
              now = 7000;
              await pending;
              const before = retries.length;
              for (; now <= 23000 && retries.length === before; now += 250) tick();
            } finally {
              second.finish();
            }
          }
          expect(retries).toEqual([16000, 16000]);
        } finally {
          for (const { key, descriptor } of previous) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
          }
        }
      } finally {
        gpu.dispose();
      }
    } finally {
      post.dispose();
      callerTarget.dispose();
    }
  });

  test("keeps a bounded halation and temporal phosphor stage", () => {
    const post = new PovPostFx();
    const internals = post as unknown as PovPostFxInternals;

    expect(POV_CRT_HALATION_STRENGTH).toBeGreaterThan(0.1);
    expect(POV_CRT_HALATION_STRENGTH).toBeLessThan(0.2);
    expect(POV_CRT_HISTORY_WEIGHT).toBeGreaterThan(0.1);
    expect(POV_CRT_HISTORY_WEIGHT).toBeLessThan(0.2);
    expect(POV_CRT_RENDER_SCALE).toBe(0.8);
    expect(internals.material.fragmentShader).toContain("vec3 crtHalation");
    expect(internals.material.fragmentShader).toContain("uniform sampler2D tHistory");
    expect(internals.material.fragmentShader).toContain("decayedHistory");
    expect(internals.material.fragmentShader).toContain("jitterGate");
    expect(internals.material.fragmentShader).toContain("scanBeam");
    expect(internals.material.fragmentShader).toContain("crtPhosphorMask");
    expect(internals.material.fragmentShader).toContain("uCrtHalation");
    expect(internals.material.fragmentShader).toContain("uCrtPersistence");
    expect(internals.material.fragmentShader).toContain("uCrtScanlines");
    expect(internals.material.fragmentShader).toContain("uCrtPhosphor");
    expect(internals.material.fragmentShader).toContain("vec3 crtGlow");
    expect(internals.material.fragmentShader).toContain("baseColor += crtGlow");
    expect(internals.material.fragmentShader).toContain("uAir.rgb");
    expect(internals.material.fragmentShader).toContain("texture2D(uDepth,uvG)");
    expect(internals.material.fragmentShader).toContain("float dither");
    expect(internals.material.fragmentShader).toContain("heatwaveOffset");
    expect(internals.material.fragmentShader).toContain("uHeatwave");
    expect(internals.material.fragmentShader).toContain("uToxinGreen");
    expect(internals.material.fragmentShader.match(/texture2D\(tDiffuse/g)).toHaveLength(8);

    post.dispose();
  });

  test("tunes the CRT without a palette quantization stage", () => {
    const post = new PovPostFx();
    const internals = post as unknown as PovPostFxInternals;

    post.setDisplayTuning({
      halation: 0.21,
      persistence: 0.19,
      scanlines: 0.62,
      phosphorMask: 0.44,
      brightness: 1.06,
      curvatureScale: 1.25,
      grainScale: 0.5,
    });
    post.setParams(0.04, 0, 0, 0.01);

    expect(post.getDisplayTuning().halation).toBe(0.21);
    expect(internals.material.uniforms.uPaletteStage).toBeUndefined();
    expect(internals.material.uniforms.uCrtHalation.value).toBe(0.21);
    expect(internals.material.uniforms.uCrtPersistence.value).toBe(0.19);
    expect(internals.material.uniforms.uCrtScanlines.value).toBe(0.62);
    expect(internals.material.uniforms.uCrtPhosphor.value).toBe(0.44);
    expect(internals.material.uniforms.uCrtBrightness.value).toBe(1.06);
    expect(internals.material.uniforms.uCurvature.value).toBeCloseTo(0.05, 5);
    expect(internals.material.uniforms.uGrain.value).toBeCloseTo(0.005, 5);

    post.dispose();
  });

  test("entry can draw while curses link and the late warmup never replaces the live pass", async () => {
    const post = new PovPostFx();
    const { material } = post as unknown as PovPostFxInternals;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const draws: THREE.ShaderMaterial[] = [];
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const renderer: DungeonRenderer = {
      compileAsync: async (object) => {
        if (object instanceof THREE.Mesh && object.material === material) await pending;
      },
      render(pass) {
        const plane = pass.children[0];
        if (plane instanceof THREE.Mesh && plane.material.uniforms.uClock)
          draws.push(plane.material);
      },
      setRenderTarget() {},
      getRenderTarget: () => null,
      setAnimationLoop() {},
      clear() {},
      autoClear: true,
      toneMapping: THREE.ACESFilmicToneMapping,
    };
    try {
      await post.compileComposite(renderer);
      post.warmup(renderer, scene, camera);
      expect(draws).not.toContain(material);
      const entry = draws.at(-1)!;
      expect(entry).toBeDefined();
      // The chest opens before the last link. A revive can overlap its curse.
      post.power.clock.z = 1;
      post.power.omens.elements[3] = 0;
      post.render(renderer, scene, camera);
      expect(draws.at(-1)!.defines).toEqual({ PICKUPS: 1 });
      post.power.clock.y = 0.4;
      post.power.blessings.elements[15] = 1;
      post.render(renderer, scene, camera);
      expect(draws.at(-1)!.defines.WAVE).toBe(1);
      expect(draws).not.toContain(material);
      post.power.clock.set(-1, -1, 0, 1);
      finish();
      await post.fullCompositeReady;
      draws.length = 0;
      post.render(renderer, scene, camera);
      post.render(renderer, scene, camera);
      expect(draws).toHaveLength(3);
      expect(draws[0]).toBe(material);
      expect(draws[1]).toBe(entry);
      expect(draws[2]).toBe(entry);
      post.power.clock.z = 1;
      post.power.omens.elements[3] = 0;
      post.render(renderer, scene, camera);
      expect(draws.at(-1)).toBe(material);

      const retry = new PovPostFx();
      const full = (retry as unknown as PovPostFxInternals).material;
      let reject!: (error: Error) => void;
      const late = new Promise<void>((_, fail) => {
        reject = fail;
      });
      renderer.compileAsync = async (object) => {
        if (object instanceof THREE.Mesh && object.material === full) await late;
      };
      try {
        draws.length = 0;
        await retry.compileComposite(renderer);
        retry.warmup(renderer, scene, camera);
        retry.render(renderer, scene, camera);
        reject(new Error("rejected late composite"));
        await retry.fullCompositeReady;
        retry.render(renderer, scene, camera);
        retry.setCrtEnabled(false);
        retry.setSize(960, 540, 1);
        retry.setMood("molten");
        retry.power.clock.z = 1;
        retry.power.omens.elements[3] = 0;
        retry.warmup(renderer, scene, camera);
        retry.render(renderer, scene, camera);
        expect(draws).not.toContain(full);
        expect(draws.at(-1)!.defines).toEqual({ PICKUPS: 1 });
        expect(loadReport().match(/rejected late composite/g)).toHaveLength(1);
      } finally {
        retry.dispose();
      }
    } finally {
      finish();
      post.dispose();
    }
  });

  test("sizes both history buffers at the effective render ratio", () => {
    const post = new PovPostFx();
    const internals = post as unknown as PovPostFxInternals;

    post.setSize(1000, 700, 0.7);

    expect(internals.sceneTarget.width).toBe(700);
    expect(internals.sceneTarget.height).toBe(490);
    for (const target of internals.historyTargets) {
      expect(target.width).toBe(560);
      expect(target.height).toBe(392);
    }

    post.dispose();
  });

  test("the CRT toggle clears history without disabling POV feedback", () => {
    const post = new PovPostFx();
    const internals = post as unknown as PovPostFxInternals;
    internals.historyReady = true;

    post.setCrtEnabled(false);

    expect(post.isCrtEnabled()).toBe(false);
    expect(post.isEnabled()).toBe(true);
    expect(internals.historyReady).toBe(false);
    expect(internals.material.uniforms.uCrtEnabled.value).toBe(0);
    expect(internals.material.uniforms.uHistoryReady.value).toBe(0);

    post.dispose();
  });

  test("hazard feel uniforms drive heatwave and toxin grade", () => {
    const post = new PovPostFx();
    const internals = post as unknown as PovPostFxInternals;

    post.setHazardFeel(0.7, 0.4, 0.2, 0.3);

    expect(internals.material.uniforms.uHeatwave.value).toBeCloseTo(0.7, 5);
    expect(internals.material.uniforms.uToxinGreen.value).toBeCloseTo(0.4, 5);
    expect(internals.material.uniforms.uIceBlue.value).toBeCloseTo(0.2, 5);
    expect(internals.material.uniforms.uSpikeEdge.value).toBeCloseTo(0.3, 5);

    post.setHazardFeel(2, -1, 0.5, 0);
    expect(internals.material.uniforms.uHeatwave.value).toBe(1);
    expect(internals.material.uniforms.uToxinGreen.value).toBe(0);

    post.dispose();
  });

  test("restores renderer state when any enabled render pass fails", () => {
    for (const failingPass of [1, 2, 3]) {
      const post = new PovPostFx();
      const previousTarget = { name: "previous" } as unknown as THREE.WebGLRenderTarget;
      const renderer = {
        currentTarget: previousTarget as THREE.WebGLRenderTarget | null,
        toneMapping: THREE.ACESFilmicToneMapping,
        autoClear: false,
        getRenderTarget() {
          return this.currentTarget;
        },
        setRenderTarget(target: THREE.WebGLRenderTarget | null) {
          this.currentTarget = target;
        },
        clear() {},
        renderCalls: 0,
        render() {
          this.renderCalls += 1;
          if (this.renderCalls === failingPass) throw new Error(`pass ${failingPass}`);
        },
      };

      expect(() =>
        post.render(
          renderer as unknown as THREE.WebGLRenderer,
          new THREE.Scene(),
          new THREE.Camera(),
        ),
      ).toThrow(`pass ${failingPass}`);
      expect(renderer.currentTarget).toBe(previousTarget);
      expect(renderer.toneMapping).toBe(THREE.ACESFilmicToneMapping);
      expect(renderer.autoClear).toBe(false);
      post.dispose();
    }
  });

  test("restores the prior target when a disabled-path draw fails", () => {
    const post = new PovPostFx();
    const previousTarget = { name: "previous" } as unknown as THREE.WebGLRenderTarget;
    const renderer = {
      currentTarget: previousTarget as THREE.WebGLRenderTarget | null,
      getRenderTarget() {
        return this.currentTarget;
      },
      setRenderTarget(target: THREE.WebGLRenderTarget | null) {
        this.currentTarget = target;
      },
      render() {
        throw new Error("disabled pass");
      },
    };
    post.setEnabled(false);

    expect(() =>
      post.render(
        renderer as unknown as THREE.WebGLRenderer,
        new THREE.Scene(),
        new THREE.Camera(),
      ),
    ).toThrow("disabled pass");
    expect(renderer.currentTarget).toBe(previousTarget);
    post.dispose();
  });

  test("TSL program mode builds Rec.601 CRT history and pincushion (not barrelUV)", async () => {
    const post = new PovPostFx({ programMode: "tsl" });
    const internals = post as unknown as PovPostFxInternals;
    const tslSource = await Bun.file(
      new URL("../src/systems/PovPostFxTsl.ts", import.meta.url),
    ).text();

    expect(post.programMode).toBe("tsl");
    expect(internals.material).toBeNull();
    expect(internals.tslUniforms).not.toBeNull();
    expect(tslSource).toContain("rec601Luma");
    expect(tslSource).toContain("0.299, 0.587, 0.114");
    expect(tslSource).toContain("pincushion");
    expect(tslSource).not.toMatch(/\bbarrelUV\b/);
    expect(tslSource).not.toContain('from "three/addons/tsl/display/CRT.js"');
    expect(tslSource).not.toMatch(/\bluminance\s*\(/);
    expect(tslSource).toContain("PovCrtHistoryNode");
    expect(tslSource).toContain("passTexture");
    expect(tslSource).toContain("decayedHistory");
    expect(tslSource).toContain("smoothstep(0.012, 0.24, historyDelta)");
    expect(tslSource).toContain("RenderPipeline");

    expect(post.hasGameplayGrade()).toBe(false);
    post.setHazardFeel(0.5, 0.25, 0.1, 0.2);
    expect(post.hasGameplayGrade()).toBe(true);
    expect(internals.tslUniforms!.uHeatwave.value).toBeCloseTo(0.5, 5);
    expect(internals.tslUniforms!.uToxinGreen.value).toBeCloseTo(0.25, 5);

    post.setCrtEnabled(false);
    expect(internals.tslUniforms!.uCrtEnabled.value).toBe(0);
    expect(internals.tslUniforms!.uHistoryReady.value).toBe(0);

    post.dispose();
  });

  test("TSL history buffers use the CRT render scale and reset latch", () => {
    const post = new PovPostFx({ programMode: "tsl" });
    const internals = post as unknown as PovPostFxInternals;
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();

    post.setSize(1000, 700, 0.7);
    internals.tslPipeline!.ensure({} as never, scene, camera);

    const pipelineInternals = internals.tslPipeline as unknown as PovPostFxTslPipelineInternals;
    expect(internals.tslUniforms!.uResolution.value.x).toBe(560);
    expect(internals.tslUniforms!.uResolution.value.y).toBe(392);
    for (const target of pipelineInternals.historyNode!.getHistoryTargets()) {
      expect(target.width).toBe(560);
      expect(target.height).toBe(392);
    }

    internals.tslUniforms!.uHistoryReady.value = 1;
    post.resetCrtHistory();
    expect(internals.tslUniforms!.uHistoryReady.value).toBe(0);

    post.dispose();
  });

  test("default constructor stays on the GLSL expand path", () => {
    const post = new PovPostFx();
    expect(post.programMode).toBe("glsl");
    expect((post as unknown as PovPostFxInternals).material).toBeInstanceOf(THREE.ShaderMaterial);
    post.dispose();
  });

  test("bodycam wide-lens uniforms default to zero, engage TSL gameplay grade, and revert cleanly", () => {
    for (const mode of ["glsl", "tsl"] as const) {
      const post = new PovPostFx({ programMode: mode });
      expect(post.bodycamPanini).toBe(0);
      expect(post.bodycamBarrel).toBe(0);
      if (mode === "tsl") expect(post.hasGameplayGrade()).toBe(false);
      post.setBodycamLens(0.14, 0.05);
      expect(post.bodycamPanini).toBeCloseTo(0.14, 5);
      expect(post.bodycamBarrel).toBeCloseTo(0.05, 5);
      if (mode === "tsl") expect(post.hasGameplayGrade()).toBe(true);
      post.setBodycamLens(0, 0);
      expect(post.bodycamPanini).toBe(0);
      expect(post.bodycamBarrel).toBe(0);
      if (mode === "tsl") expect(post.hasGameplayGrade()).toBe(false);
      post.dispose();
    }
  });
});
