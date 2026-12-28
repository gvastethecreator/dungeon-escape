import { motionPreference } from "../game/MotionPreference";
import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import { parseBiomeId, type BiomeId } from "../systems/BiomeIdentity";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./WorldMetrics";

const storageKey = "dungeon-escape.last-played";
const pace = { menu: 0.94, loading: 1.65, arrival: 2.85 };
type Pace = keyof typeof pace | number;

function savedBiome() {
  try {
    return parseBiomeId(localStorage.getItem(storageKey)) ?? "ancient";
  } catch {
    return "ancient";
  }
}

function initialFrame(biome: BiomeId) {
  return {
    biome,
    position: { x: 0, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
    direction: { x: 0, y: 0, z: -1 },
    width: WORLD_TILE_SIZE,
    height: WORLD_WALL_HEIGHT,
    floor: 0,
    fov: 70,
    /** World Z of the first arch at least 3.3 metres ahead, NaN in unvaulted halls. */
    archZ: Number.NaN,
    speed: pace.menu,
    light: { color: 0, intensity: 0 },
    fog: { color: 0, density: 0 },
  };
}
export type CorridorFrame = ReturnType<typeof initialFrame>;

/** Shared across shell and play. The loading screen owns the final dispose. */
export class MenuCorridor {
  lastPlayed = savedBiome();
  private frame = initialFrame(this.lastPlayed);
  private worker?: Worker;
  private motion?: typeof motionPreference;
  private clear = true;
  private staging = false;
  private revision = 0;
  private canvas?: HTMLCanvasElement;
  private target = this.lastPlayed;
  private pace: Pace = "menu";
  private pending?: { done: (passed: boolean) => void; result: Promise<boolean> };

  remember(id: BiomeId) {
    this.lastPlayed = id;
    if (!this.canvas) this.target = id;
    try {
      localStorage.setItem(storageKey, id);
    } catch {
      // Keep the in-session choice when storage is unavailable.
    }
  }

  mount() {
    if (this.canvas) {
      if (this.canvas.style.opacity === "0") {
        this.setPace("menu");
        void this.setBiome(this.lastPlayed);
      }
      this.showLanding();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.id = "menu-corridor";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:29";
    document.querySelector(".app-shell")!.append(canvas);
    this.canvas = canvas;
    this.frame = initialFrame(this.target);
    const worker = new Worker(new URL("./MenuCorridor.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker = worker;
    this.motion = motionPreference;
    // Keep the previous scene underneath the menu until the worker paints.
    canvas.style.visibility = "hidden";
    this.motion.addEventListener("change", this.resize);
    window.addEventListener("resize", this.resize);
    worker.onmessage = ({ data }: MessageEvent<CorridorReport | number>) => {
      if (this.worker !== worker) return;
      if (typeof data === "number") {
        this.frame.position.z = data;
        return;
      }
      if (canvas.style.visibility) {
        canvas.style.visibility = "";
        if (canvas.closest(".is-welcome")) {
          canvas.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: this.motion?.matches ? 140 : 380,
            easing: "ease-in-out",
          });
        }
      }
      this.frame = data.frame;
      this.clear = data.clear;
      if (this.staging && data.passed && data.revision === this.revision) this.park();
      if (data.passed && data.revision === this.revision && this.pending) {
        this.pending.done(!data.failed);
        this.pending = undefined;
      }
    };
    worker.onerror = (e) => {
      console.error("Menu corridor", e.message, e.filename, e.lineno);
      if (this.worker === worker) this.dispose();
    };
    const surface = canvas.transferControlToOffscreen();
    worker.postMessage(
      {
        surface,
        frame: this.frame,
        webgpu: new URLSearchParams(location.search).get("renderer") === "webgpu",
      },
      [surface],
    );
    this.resize();
    this.setPace(this.pace);
    this.choose();
  }

  // Keep the compiled renderer through play. A cold context here blocks
  // presentation on both canvases, even if created on another thread.
  park() {
    this.staging = false;
    if (this.canvas) this.canvas.style.opacity = "0";
    this.worker?.postMessage({ parked: true });
  }

  // Direct starts have no title corridor. Pay for its context under the
  // same loading cover as the dungeon, never at the gate or scorecard.
  stage(id: BiomeId) {
    if (this.worker) return;
    this.target = id;
    this.mount();
    if (this.canvas) this.canvas.style.opacity = "0";
    this.staging = true;
  }

  prepareLanding(id: BiomeId) {
    this.stage(id);
    this.staging = true;
    this.setPace("loading");
    this.target = id;
    this.choose(true);
    this.worker?.postMessage({ parked: false });
  }

  showLanding() {
    if (this.canvas) this.canvas.style.opacity = "";
  }

  private resize = () => {
    this.worker?.postMessage({
      width: innerWidth,
      height: innerHeight,
      reduced: this.motion?.matches,
    });
  };

  private choose(hidden = false) {
    this.worker?.postMessage({ id: this.target, revision: ++this.revision, hidden });
  }

  /** True on crossing, false if superseded or disposed. */
  setBiome(id: BiomeId): Promise<boolean> {
    if (id === this.target && this.pending) return this.pending.result;
    this.staging = false;
    this.worker?.postMessage({ parked: false });
    this.pending?.done(false);
    this.target = id;
    this.choose();
    let done!: (passed: boolean) => void;
    const result = new Promise<boolean>((resolve) => {
      done = resolve;
    });
    // A lost worker can stop sending frames without firing onerror. Rebuild
    // only that canvas once, preserving the original promise and selection.
    const restart = () => {
      const pending = this.pending;
      if (!pending || document.hidden) return;
      document.removeEventListener("visibilitychange", visibility);
      const pace = this.pace;
      this.pending = undefined;
      this.dispose();
      this.target = id;
      this.pace = pace;
      this.pending = pending;
      this.mount();
    };
    let timer = window.setTimeout(restart, 12_000);
    const visibility = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(restart, 12_000);
    };
    document.addEventListener("visibilitychange", visibility);
    this.pending = {
      result,
      done: (passed) => {
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", visibility);
        done(passed);
      },
    };
    return result;
  }

  setPace(value: Pace, motion = 0) {
    this.pace = value;
    this.worker?.postMessage({
      speed: typeof value === "number" ? value : pace[value],
      arrival: value === "arrival",
      motion,
    });
  }

  get centreClear() {
    return this.clear;
  }

  update(dt: number) {
    this.worker?.postMessage({ dt });
  }

  /** Live frame in metres. Read after setBiome resolves. */
  exitFrame(): Readonly<CorridorFrame> {
    return this.frame;
  }

  dispose() {
    window.removeEventListener("resize", this.resize);
    this.motion?.removeEventListener("change", this.resize);
    this.worker?.terminate();
    this.worker = undefined;
    this.clear = true;
    this.staging = false;
    this.pending?.done(false);
    this.pending = undefined;
    this.canvas?.remove();
    this.canvas = undefined;
    this.target = this.lastPlayed;
    this.pace = "menu";
  }
}

export interface CorridorReport {
  frame: CorridorFrame;
  clear: boolean;
  revision: number;
  passed: boolean;
  failed: boolean;
}

export const menuCorridor = new MenuCorridor();
