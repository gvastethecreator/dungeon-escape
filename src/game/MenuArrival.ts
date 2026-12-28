import { MathUtils, type PerspectiveCamera } from "three";
import { advanceStride, footPlanted, sampleWalk } from "../player/WalkCycle";
import type { InputMapper } from "../input";
import type { GameAudio } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import { parseBiomeId } from "../systems/BiomeIdentity";
import { waitForFrame } from "../ui/waitForFrame";
import { holdThreshold } from "../ui/Threshold";
import { menuCorridor } from "../world/MenuCorridor";
import { findRoomEntrance } from "../world/RoomEntrance";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { MapPresentationStart } from "./RunIntroDirector";

export class MenuArrival {
  private readonly eye;
  private readonly back;
  private readonly orientation;
  private readonly pose = { rightOffset: 0, verticalOffset: 0, roll: 0 };
  private crossing?: Promise<boolean>;
  private finish?: () => void;
  private depth = 0;
  private turn = 0;
  private elapsed = 0;
  private darkAt = 0;
  private duration = 0;
  private resumed = false;
  private veil?: HTMLElement;
  private retry = false;
  private exposed = false;
  phase = 0;
  private pending = false;
  private walking = false;
  private readonly held = new Set<string>();
  private movement?: AbortController;
  equipment = 0;

  constructor(
    private shell: HTMLElement,
    private camera: PerspectiveCamera,
    private audio: GameAudio,
    private motion: Pick<MediaQueryList, "matches">,
  ) {
    this.orientation = camera.quaternion.clone();
    this.eye = camera.position.clone();
    this.back = camera.position.clone();
  }

  get active() {
    return !!this.crossing || this.retry;
  }

  // A key can go down in the results passage, before the threshold eats
  // shortcuts and before the mapper clears menu actions. Track releases too.
  listenForMovement() {
    if (this.movement) return;
    this.movement = new AbortController();
    const options = { capture: true, signal: this.movement.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat && !e.altKey && !e.metaKey && !e.ctrlKey && /^Key[WASD]$/.test(e.code))
          this.held.add(e.code);
      },
      options,
    );
    window.addEventListener("keyup", (e) => this.held.delete(e.code), options);
    // Moving focus from the results button to the canvas also fires a
    // capturing blur. Clear physical state only if the window loses focus.
    window.addEventListener("blur", () => this.held.clear(), { signal: options.signal });
    document.addEventListener("visibilitychange", () => this.held.clear(), options);
  }

  restoreMovement(input: InputMapper, playable: boolean) {
    if (!this.movement) return;
    if (playable && this.pending && this.held.size) {
      input.setContext({ menuOpen: false });
      for (const key of this.held) input.keyDown(key);
    }
    this.movement.abort();
    this.movement = undefined;
    this.held.clear();
  }

  begin(mood: string, resume: boolean) {
    this.listenForMovement();
    if (!this.veil) menuCorridor.mount();
    const crossing = menuCorridor.setBiome(parseBiomeId(mood) ?? menuCorridor.lastPlayed);
    this.crossing = crossing;
    if (this.veil) {
      const cover = this.veil;
      void crossing.then((ready) => {
        if (!ready || this.crossing !== crossing || this.veil !== cover) return;
        menuCorridor.showLanding();
        this.veil = undefined;
        const opening = cover.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: this.motion.matches ? 140 : 550,
        });
        opening.onfinish = () => cover.remove();
      });
    } else menuCorridor.showLanding();
    menuCorridor.setPace("loading");
    this.shell.dataset.arrival = "loading";
    this.pending = this.exposed = false;
    this.resumed = resume;
    const line = document.createElement("div");
    line.className = "arrival-progress";
    holdThreshold(mood).surface.append(line);
  }

  approach(map: DungeonData, world: DungeonWorld) {
    if (!this.active || this.resumed) return;
    const route = findRoomEntrance(
      map,
      world.getSolidColliders(),
      world.getActiveEnemyRuntime()?.actors ?? [],
    );
    this.depth = route.depth;
    this.back.set(Math.sin(route.yaw), 0, Math.cos(route.yaw));
    const difference = route.yaw - route.lookYaw;
    this.turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    return route.lookYaw;
  }

  present(mood: string, signal: AbortSignal): MapPresentationStart {
    const caption = holdThreshold(mood);
    const completion = Promise.all([this.crossing, caption.ready]).then(([ready]) => {
      if (signal.aborted) return "cancelled" as const;
      if (!ready) throw new Error("The corridor could not reach the dungeon.");
      return "completed" as const;
    });
    return { ok: true, session: { completion, stop: () => this.reset() } };
  }

  darken(amount: number) {
    if (!this.veil) {
      this.veil = document.createElement("div");
      this.veil.style.cssText =
        "position:fixed;inset:0;background:#000;z-index:249;pointer-events:none";
      document.body.append(this.veil);
    }
    this.veil.style.opacity = String(amount);
  }

  beginRetry() {
    this.listenForMovement();
    this.pending = this.exposed = this.resumed = false;
    this.retry = true;
  }

  revealRetry() {
    this.darken(1);
    return this.walk(true);
  }

  async reveal(caption: ReturnType<typeof holdThreshold>, signal: AbortSignal, motion: number) {
    // A worker can stop after passing the arch, leaving the last frame
    // permanently occupied. The dark crossing already masks this interval.
    const started = performance.now();
    while (!menuCorridor.centreClear && !signal.aborted && performance.now() - started < 1500)
      await waitForFrame(32, signal);
    if (signal.aborted) return;
    menuCorridor.setPace("arrival", motion);
    signal.addEventListener("abort", this.reset, { once: true });
    await Promise.all([caption.reveal(), this.walk(caption.shorten.aborted)]);
    signal.removeEventListener("abort", this.reset);
  }

  private walk(short: boolean) {
    this.audio.setPaused(false);
    if (short || this.motion.matches) this.audio.playFootstep("stone", 0.72);
    this.audio.playHurt("breath", 0.31);
    this.shell.dataset.arrival = "walk";
    this.eye.copy(this.camera.position);
    this.orientation.copy(this.camera.quaternion);
    this.walking = false;
    this.pending = false;
    this.elapsed = 0;
    this.phase = short ? 0 : advanceStride(0, -menuCorridor.exitFrame().position.z, Infinity);
    this.exposed = false;
    this.darkAt = this.retry ? 0 : this.motion.matches ? 0.16 : short ? 0.42 : 0.79;
    this.depth = this.resumed || this.motion.matches ? 0 : Math.min(this.depth, short ? 1.48 : 3.6);
    this.duration = this.motion.matches ? 0.24 : Math.max(short ? 0.6 : 0.87, this.depth / 2.85);
    return new Promise<void>((resolve) => {
      this.finish = resolve;
    });
  }

  get entering() {
    return this.exposed && (this.active || this.pending);
  }

  // Keep held movement across the handoff. Only a scene click can capture
  // the mouse. Never synthesize a click or enter pointer lock from a timer.
  takeControl(moving: boolean, locked: boolean, paused: boolean, ready: boolean) {
    if (!ready) return false;
    if (locked || paused) this.walking = false;
    else if (this.pending && moving) this.walking = true;
    this.pending = false;
    return this.walking;
  }

  step(dt: number, motion: number) {
    if (!this.finish) return;
    this.elapsed += dt;
    const time = this.elapsed - this.darkAt;
    const smooth = MathUtils.smoothstep;
    const start = this.retry ? 0.11 : 0.09;
    const progress = MathUtils.clamp((time - start) / this.duration, 0, 1);
    const speed =
      time < 0 ? menuCorridor.exitFrame().speed : time < start ? 2.85 : this.depth / this.duration;
    const prev = this.phase;
    this.phase = advanceStride(prev, speed * dt, dt);
    if (!this.motion.matches && footPlanted(prev, this.phase))
      this.audio.playFootstep("stone", 0.78);
    if (time < 0) {
      this.darken(smooth(this.elapsed, 0, this.darkAt));
      return;
    }
    if (!this.exposed) {
      this.exposed = true;
      menuCorridor.park();
    }
    this.darken(1 - smooth(progress, 0, 0.84));
    this.equipment = smooth(progress, 0.23, 0.9);
    const camera = this.camera;
    camera.position.copy(this.eye);
    camera.quaternion.copy(this.orientation);
    // A saved pose may be airborne or against a wall. Travel only along the
    // collision-tested route behind a fresh spawn and never change the body.
    if (this.depth && !this.motion.matches) {
      const amplitude = motion * (1 - smooth(progress, 0.78, 1));
      sampleWalk(this.pose, this.phase, amplitude);
      camera.position.addScaledVector(this.back, this.depth * (1 - progress));
      camera.rotateOnWorldAxis(
        camera.up,
        this.turn * 0.68 * amplitude * (1 - smooth(progress, 0.05, 0.93)),
      );
      camera.translateX(this.pose.rightOffset);
      camera.position.y += this.pose.verticalOffset;
      camera.rotateX(-0.137 * amplitude * (1 - smooth(progress, 0.18, 0.84)));
      camera.rotateZ(this.pose.roll);
    }
    if (progress >= 1) {
      this.pending = true;
      this.finish();
      this.finish = undefined;
    }
  }

  reset = () => {
    if (this.finish) {
      this.camera.position.copy(this.eye);
      this.camera.quaternion.copy(this.orientation);
      this.finish();
      this.finish = undefined;
    }
    if (!this.pending) {
      this.movement?.abort();
      this.movement = undefined;
      this.held.clear();
    }
    this.veil?.remove();
    this.veil = undefined;
    this.crossing = undefined;
    this.retry = false;
    this.exposed = this.pending;
    this.depth = 0;
    delete this.shell.dataset.arrival;
    if (!this.pending) menuCorridor.dispose();
  };
}
