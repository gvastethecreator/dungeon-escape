import { MathUtils, type PerspectiveCamera } from "three";
import type { GameAudio } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import { parseBiomeId } from "../systems/BiomeIdentity";
import { waitForFrame } from "../ui/waitForFrame";
import { holdThreshold } from "../ui/Threshold";
import { menuCorridor, type CorridorFrame } from "../world/MenuCorridor";
import { findRoomEntrance } from "../world/RoomEntrance";
import type { DungeonWorld } from "../world/DungeonWorld";
import type { MapPresentationStart } from "./RunIntroDirector";

// The two cameras share their optical axis. Cut the opening out of the live
// corridor at its physical dimensions. The play near plane follows that same
// plane, so even rooms on the opposite side of a thin wall stay out of sight.
function opening(frame: CorridorFrame, arch: boolean, scale: number) {
  const bottom = (frame.position.y - frame.floor) * scale;
  const point = (x: number, y: number) => `calc(50% + ${x}vh) calc(50% + ${y}vh)`;
  // Inside edge of the thirteen voussoirs from MenuCorridorBays, or the
  // rectangular end of an unvaulted section.
  const w = (arch ? 0.97 : frame.width / 2) * scale;
  const spring = bottom - (arch ? 2.31 : frame.height) * scale;
  const rim = [point(-w, bottom), point(-w, spring)];
  if (arch) {
    for (let i = -6; i <= 6; i++) {
      const a = (i * Math.PI) / 13;
      const radius = i ? w : 0.915 * scale;
      rim.push(point(radius * Math.sin(a), spring - radius * Math.cos(a)));
    }
  }
  rim.push(point(w, spring), point(w, bottom), point(-w, bottom));
  return { clipPath: `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${rim.join(",")})` };
}

export class MenuArrival {
  private readonly near: number;
  private readonly eye;
  private readonly back;
  private crossing?: Promise<boolean>;
  private portal?: Animation;
  private finish?: () => void;
  private depth = 0;
  private distance = 0;
  private stride = 0;
  private doorZ = 0;
  private speed = 0;
  private focal = 0;
  private resumed = false;
  private fov = 0;
  hands = 0;

  constructor(
    private shell: HTMLElement,
    private camera: PerspectiveCamera,
    private audio: GameAudio,
    private motion: Pick<MediaQueryList, "matches">,
  ) {
    this.near = camera.near;
    this.eye = camera.position.clone();
    this.back = camera.position.clone();
  }

  get active() {
    return !!this.crossing;
  }

  begin(mood: string, resume: boolean) {
    menuCorridor.mount();
    menuCorridor.setPace("loading");
    this.shell.dataset.arrival = "loading";
    this.resumed = resume;
    const line = document.createElement("div");
    line.className = "arrival-progress";
    holdThreshold(mood).surface.append(line);
    this.crossing = menuCorridor.setBiome(parseBiomeId(mood) ?? menuCorridor.lastPlayed);
  }

  approach(map: DungeonData, world: DungeonWorld) {
    if (!this.active || this.resumed) return;
    const route = findRoomEntrance(
      map,
      world.getSolidColliders(),
      world.getActiveEnemyRuntime()?.actors ?? [],
    );
    this.depth = route.depth;
    return route.yaw;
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

  async reveal(caption: ReturnType<typeof holdThreshold>, signal: AbortSignal) {
    const canvas = document.getElementById("menu-corridor");
    if (!canvas) throw new Error("The corridor closed before arrival.");
    while (!menuCorridor.centreClear && !signal.aborted) await waitForFrame(32, signal);
    if (signal.aborted) return;
    menuCorridor.setPace("arrival");
    this.audio.setPaused(false);
    const title = caption.reveal();
    // A save can be against a wall, airborne or looking down. Never move it
    // to an invented approach, even for a frame.
    if (this.resumed || this.motion.matches || !this.depth) {
      const fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: this.motion.matches ? 180 : 420,
        fill: "forwards",
      });
      await Promise.all([title, fade.finished.catch(() => undefined)]);
      return;
    }

    const frame = menuCorridor.exitFrame();
    this.eye.copy(this.camera.position);
    this.camera.getWorldDirection(this.back).negate();
    this.fov = this.camera.fov;
    this.focal = 50 / Math.tan(MathUtils.degToRad(frame.fov / 2));
    // Pick a fixed world plane once. The worker advances independently even
    // during a slow render. Never chase the next ring as this one passes.
    const z = frame.position.z;
    const arch = z - frame.archZ <= (caption.shorten.aborted ? 4.2 : 7.2);
    this.doorZ = arch ? frame.archZ - 0.2 : z - (caption.shorten.aborted ? 3.3 : 4.4);
    this.portal = canvas.animate([opening(frame, arch, 0), opening(frame, arch, 300)], {
      duration: 300,
      fill: "both",
    });
    this.portal.pause();
    this.portal.currentTime = 0;
    this.shell.querySelector("#scene")!.animate([{ opacity: 0.12 }, { opacity: 1 }], {
      duration: 460,
      easing: "ease-out",
    });
    this.distance = this.depth + z - this.doorZ;
    this.speed = frame.speed;
    this.stride = 0;
    this.shell.dataset.arrival = "walk";
    const walk = new Promise<void>((resolve) => {
      this.finish = resolve;
    });
    signal.addEventListener("abort", this.reset, { once: true });
    await Promise.all([title, walk]);
    signal.removeEventListener("abort", this.reset);
  }

  step(dt: number) {
    if (!this.finish) return;
    const frame = menuCorridor.exitFrame();
    // Smooth the worker's discrete reports without drifting off the arch.
    const error =
      this.distance > this.depth ? this.distance - this.depth - (frame.position.z - this.doorZ) : 0;
    this.speed = MathUtils.damp(this.speed, Math.max(1.65, frame.speed), 18, dt);
    const move = Math.min(
      this.distance,
      (this.speed + MathUtils.clamp(error * 8, -0.55, 0.55)) *
        dt *
        Math.min(1, Math.sqrt(this.distance / 0.9)),
    );
    this.distance = this.motion.matches ? 0 : this.distance - Math.max(0, move);
    this.stride += move;
    if (this.stride > 1.48) {
      this.stride -= 1.48;
      this.audio.playFootstep("stone", 0.62);
    }
    const gap = this.distance - this.depth;
    const camera = this.camera;
    camera.position.copy(this.eye).addScaledVector(this.back, this.distance);
    camera.near = Math.max(this.near, gap + 0.035);
    camera.fov = MathUtils.lerp(
      this.fov,
      frame.fov,
      MathUtils.smoothstep(this.distance, 0, this.depth),
    );
    camera.updateProjectionMatrix();
    if (gap + move > 0) {
      this.portal!.currentTime = Math.min(300, this.focal / Math.max(gap, 0.1));
      if (gap <= 0) menuCorridor.dispose();
    }
    this.hands = MathUtils.smoothstep(-gap, 0, 0.65) * MathUtils.smoothstep(this.distance, 0, 0.92);
    if (!this.distance) {
      this.finish();
      this.finish = undefined;
    }
  }

  reset = () => {
    if (!this.active) return;
    if (this.portal) {
      this.camera.position.copy(this.eye);
      this.camera.near = this.near;
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
      this.portal.cancel();
      this.portal = undefined;
    }
    this.finish?.();
    this.finish = undefined;
    this.crossing = undefined;
    this.hands = this.depth = 0;
    delete this.shell.dataset.arrival;
    menuCorridor.dispose();
  };
}
