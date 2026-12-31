import { motionPreference } from "../game/MotionPreference";
import { restoreMetal, showMetal } from "./Patina";
import { enterPieces, leavePieces, leavingFor } from "./Motion";
import type { BiomeId } from "../systems/BiomeIdentity";
import { menuCorridor } from "../world/MenuCorridor";

/** The hall lives in the light shell. Keep it mounted through engine handoff. */
export function lightThreshold(welcome: HTMLElement) {
  restoreMetal();
  // The selection follows the last device used, in every menu.
  document.addEventListener("pointermove", (event) => {
    if (event.movementX || event.movementY)
      document.documentElement.removeAttribute("data-navigating");
  });
  welcome.addEventListener("pointermove", (event) => {
    if (!event.movementX && !event.movementY) return;
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("#welcome-home button:enabled")
        : null;
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  });
  document.addEventListener("animationstart", (event) => {
    if (
      event.animationName !== "fracture" ||
      !(event.target instanceof HTMLElement) ||
      motion.matches
    )
      return;
    const surface = event.target;
    const box = surface.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const fracture = surface
      .getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === "fracture");
    if (!fracture) return;
    const duration = fracture.effect?.getTiming().duration;
    if (typeof duration !== "number") return;
    const flakes = document.createElement("div");
    flakes.className = "material-flakes";
    flakes.setAttribute("aria-hidden", "true");
    const small = duration <= 230;
    const shape = document.body.dataset.metal;
    const ash = shape === "molten" || shape === "ash";
    const wet = shape === "sunken";
    const splinter = shape === "frost" || shape === "obsidian";
    const leaf = shape === "verdant" || shape === "grim";
    const paper = shape === "backrooms";
    const count = small ? 7 : 22;
    for (let i = 0; i < count; i++) {
      const flake = document.createElement("i");
      const t = ((i * 73 + 35) % 101) / 100;
      const x = i % 2 ? t : i % 4 ? 0 : 1;
      const y = i % 2 ? (i % 4 === 1 ? 1 : 0) : t;
      const size = (small ? 2 : 4) + (i % 5);
      flake.style.left = box.left + x * box.width + "px";
      flake.style.top = box.top + y * box.height + "px";
      flake.style.width = size + "px";
      flake.style.height =
        (ash
          ? size * 0.56
          : splinter
            ? size * 2.25
            : paper
              ? size * 0.4
              : wet
                ? size * 1.25
                : size * 0.82) + "px";
      if (leaf) flake.style.borderRadius = "80% 0";
      if (splinter) flake.style.clipPath = "polygon(0 10%,100% 0,72% 100%)";
      flakes.append(flake);
      const dx = ((i % 3) - 1) * (7 + (leaf || paper ? 40 : 17) * t),
        dy = (ash ? -1 : 1) * (small ? 14 : 32) * (1 + t);
      flake.animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.2 },
          {
            opacity: 0,
            transform: "translate(" + dx + "px," + dy + "px) rotate(" + (50 + i * 33) + "deg)",
          },
        ],
        {
          delay: t * duration * 0.32,
          duration: duration * (0.65 - 0.2 * t),
          easing: ash || paper ? "ease-out" : "ease-in",
          fill: "both",
        },
      );
    }
    document.body.append(flakes);
    const clear = () => flakes.remove();
    void fracture.finished.then(clear, clear);
  });
  const motion = motionPreference;
  const picker = document.getElementById("welcome-biome-picker")!;
  new MutationObserver(() => {
    if (!welcome.hidden && picker.hidden) {
      showMetal();
      void menuCorridor.setBiome(menuCorridor.lastPlayed);
    }
  }).observe(picker, { attributeFilter: ["hidden"] });
}

// The picker can cover the page before the game module starts. Observe
// movement before the caption consumes shortcuts, then transfer ownership
// to the walk so a release during the fade still cancels the held key.
function trackArrivalMovement() {
  const controller = new AbortController();
  const held = new Set<string>();
  const options = { capture: true, signal: controller.signal };
  window.addEventListener(
    "keydown",
    (e) => {
      if (!e.repeat && !e.altKey && !e.metaKey && !e.ctrlKey && /^Key[WASD]$/.test(e.code))
        held.add(e.code);
    },
    options,
  );
  window.addEventListener("keyup", (e) => held.delete(e.code), options);
  // Moving focus from the results button to the canvas also fires a
  // capturing blur. Clear physical state only if the window loses focus.
  window.addEventListener("blur", () => held.clear(), { signal: options.signal });
  document.addEventListener("visibilitychange", () => held.clear(), options);
  return { held, stop: () => controller.abort() };
}

// Keep the live corridor and the selected lettering across the runtime import.
let threshold: ReturnType<typeof crossThreshold> | undefined;

export function takeArrivalMovement() {
  return threshold?.takeMovement() ?? trackArrivalMovement();
}

export function closeThreshold() {
  threshold?.dispose();
  threshold = undefined;
}

export function holdThreshold(biome: BiomeId, label: string) {
  return threshold ?? crossThreshold(undefined, biome, label);
}

export function crossThreshold(from: HTMLElement | undefined, biome: BiomeId, label: string) {
  closeThreshold();
  const surface = document.createElement("div");
  surface.className = "threshold";
  surface.setAttribute("role", "status");
  surface.dataset.biomeId = biome;
  const motion = motionPreference;
  const events = new AbortController();
  const shorten = new AbortController();
  const signal = events.signal;
  const caption = document.createElement("div");
  caption.className = "threshold-caption";
  caption.textContent = label;
  surface.append(caption);
  const panel = from?.closest<HTMLElement>("#welcome-biome-picker");
  const name = panel?.querySelector<HTMLElement>(".map-name");
  // The caption is the name that was chosen, so it goes on from the pose the name had. A
  // quick choice can come before the selector was drawn. Then it waits for the last screen.
  const { opacity, scale } = from ? getComputedStyle(from) : { opacity: "0", scale: "none" };
  let delay = Number(opacity) > 0.01 ? 0 : leavingFor();
  if (document.querySelector(".map-results")?.checkVisibility()) delay = 100;
  if (panel && name) {
    name.style.visibility = "hidden";
    leavePieces([panel], "deeper");
  }
  document.body.append(surface);
  // The name stands under its drawing. Alone, it travels to the middle.
  const start = name?.getBoundingClientRect();
  const rest = caption.getBoundingClientRect();
  const drop = start?.height && !motion.matches ? start.top - rest.top : 0;
  const opening = caption.animate([{ opacity, scale, transform: `translateY(${drop}px)` }, {}], {
    duration: motion.matches ? 100 : 160,
    delay,
    fill: "backwards",
  });
  let movement = from ? trackArrivalMovement() : undefined;
  const hurry = () => {
    if (opening.playState === "finished") shorten.abort();
  };
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!event.repeat) hurry();
    },
    { capture: true, signal },
  );
  surface.addEventListener("pointerdown", hurry, { signal });
  motion.addEventListener(
    "change",
    () => {
      if (motion.matches) {
        for (const animation of surface.getAnimations({ subtree: true })) {
          if (animation.effect?.getTiming().iterations !== Infinity) animation.finish();
        }
        shorten.abort();
      }
    },
    { signal },
  );

  const ready = opening.finished.catch(() => undefined);
  const crossing = {
    surface,
    ready,
    shorten: shorten.signal,
    takeMovement() {
      const tracking = movement;
      movement = undefined;
      return tracking;
    },
    async reveal() {
      const duration = motion.matches ? 180 : shorten.signal.aborted ? 100 : 260;
      const fade = surface.animate([{ opacity: 1 }, { opacity: 1, offset: 0.14 }, { opacity: 0 }], {
        duration,
        easing: "ease-in-out",
        fill: "forwards",
      });
      await fade.finished.catch(() => undefined);
      events.abort();
      surface.style.pointerEvents = "none";
    },
    dispose() {
      movement?.stop();
      events.abort();
      opening.cancel();
      for (const animation of surface.getAnimations({ subtree: true })) animation.cancel();
      surface.remove();
      // The game did not start and the selector is still here.
      if (panel && name) {
        name.style.visibility = "";
        enterPieces([panel], "back");
      }
    },
  };
  threshold = crossing;
  return crossing;
}

// Only the incoming pane animates. Its controls are usable from the first frame.
let crossing: Animation | undefined;
function travel(target: HTMLElement, frames: Keyframe[], duration: number) {
  crossing?.cancel();
  const motion = motionPreference;
  const dissolve = () => target.animate([{ opacity: 0.55 }, { opacity: 1 }], 100);
  if (motion.matches) {
    crossing = dissolve();
    return;
  }
  const animation = target.animate(frames, { duration, easing: "cubic-bezier(.18,.72,.24,1)" });
  const reduce = () => {
    if (crossing !== animation) return;
    animation.cancel();
    crossing = dissolve();
  };
  motion.addEventListener("change", reduce);
  const done = () => {
    motion.removeEventListener("change", reduce);
    if (crossing === animation) crossing = undefined;
  };
  animation.onfinish = done;
  animation.oncancel = done;
  crossing = animation;
}
// Reveal the floor from the pocket map. The window changes size, never
// the lettering or player marker. On close keep only a copy of the outgoing
// plan so the real button and pocket map are immediately usable.
export function turnMap(panel: HTMLElement, canvas: HTMLCanvasElement, from: DOMRect) {
  crossing?.cancel();
  const to = panel.getBoundingClientRect();
  if (!from.width || !to.width) return;
  const opening = to.width > from.width;
  const small = opening ? from : to;
  const large = opening ? to : from;
  const pocket = {
    clipPath: `inset(0 0 ${100 * (1 - small.height / large.height)}% ${100 * (1 - small.width / large.width)}%)`,
  };
  const full = { clipPath: "inset(0)" };
  if (opening || motionPreference.matches) {
    travel(panel, [pocket, full], 230);
    return;
  }
  const sheet = document.createElement("div");
  const copy = document.createElement("canvas");
  sheet.append(copy);
  copy.style.scale = canvas.style.scale;
  copy.style.transform = canvas.style.transform;
  copy.width = canvas.width;
  copy.height = canvas.height;
  copy.getContext("2d")!.drawImage(canvas, 0, 0);
  sheet.className = "folding-plan";
  sheet.setAttribute("aria-hidden", "true");
  panel.after(sheet);
  travel(
    sheet,
    [
      { ...full, opacity: 1 },
      { opacity: 1, offset: 0.6 },
      { ...pocket, opacity: 0 },
    ],
    180,
  );
  const remove = () => sheet.remove();
  crossing?.addEventListener("finish", remove, { once: true });
  crossing?.addEventListener("cancel", remove, { once: true });
}
