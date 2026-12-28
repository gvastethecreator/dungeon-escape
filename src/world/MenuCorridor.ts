import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import { parseBiomeId, type BiomeId } from "../systems/BiomeIdentity";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./WorldMetrics";
import type { CorridorScene } from "./MenuCorridorScene";

const storageKey = "dungeon-escape.last-played";
const pace = { menu: 0.94, loading: 1.65, arrival: 3.5 };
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
  private scene?: CorridorScene;
  private canvas?: HTMLCanvasElement;
  private target = this.lastPlayed;
  private pace: Pace = "menu";
  private pending?: { done: (passed: boolean) => void; result: Promise<boolean> };
  private raf = 0;
  private last = 0;

  remember(id: BiomeId) {
    this.lastPlayed = id;
    try {
      localStorage.setItem(storageKey, id);
    } catch {
      // Keep the in-session choice when storage is unavailable.
    }
  }

  mount() {
    if (this.canvas) return;
    const canvas = document.createElement("canvas");
    canvas.id = "menu-corridor";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:29";
    document.querySelector(".app-shell")!.append(canvas);
    this.canvas = canvas;
    this.frame = initialFrame(this.target);
    void import("./MenuCorridorScene")
      .then(async ({ createCorridorScene }) => {
        if (this.canvas !== canvas) return;
        const scene = await createCorridorScene(canvas, this.frame);
        if (this.canvas !== canvas) return scene.dispose();
        this.scene = scene;
        scene.select(this.target);
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.tick);
      })
      .catch((error) => {
        if (this.canvas !== canvas) return;
        console.error("Menu corridor unavailable", error);
        this.dispose();
      });
  }

  private tick = (time: number) => {
    this.update(Math.max(0, Math.min(0.08, (time - this.last) / 1000)));
    this.last = time;
    this.raf = requestAnimationFrame(this.tick);
  };

  /** True on crossing, false if superseded or disposed. */
  setBiome(id: BiomeId): Promise<boolean> {
    if (id === this.target && this.pending) return this.pending.result;
    this.pending?.done(false);
    this.target = id;
    this.scene?.select(id);
    let done!: (passed: boolean) => void;
    const result = new Promise<boolean>((resolve) => {
      done = resolve;
    });
    this.pending = { done, result };
    return result;
  }

  setPace(value: Pace) {
    this.pace = value;
  }

  get centreClear() {
    return this.scene?.centreClear ?? true;
  }

  update(dt: number) {
    if (!this.scene) return;
    const speed = typeof this.pace === "number" ? this.pace : pace[this.pace];
    if (this.scene.advance(dt, speed, this.pace === "arrival") && this.pending) {
      this.pending.done(true);
      this.pending = undefined;
    }
  }

  /** Live frame in metres. Read after setBiome resolves. */
  exitFrame(): Readonly<CorridorFrame> {
    return this.frame;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.pending?.done(false);
    this.pending = undefined;
    this.scene?.dispose();
    this.scene = undefined;
    this.canvas?.remove();
    this.canvas = undefined;
    this.target = this.lastPlayed;
    this.pace = "menu";
  }
}

export const menuCorridor = new MenuCorridor();
