import { restoreMetal, showMetal } from "./Patina";
import { parseBiomeId, listBiomeIds } from "../systems/BiomeIdentity";
import { biomeScreenArtSrc } from "../systems/BiomeScreenArt";

/** The hall lives in the light shell. Keep it mounted through engine handoff. */
export function lightThreshold(welcome: HTMLElement) {
  restoreMetal();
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
  const canvas = document.createElement("canvas");
  canvas.className = "hall-light";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = 836;
  canvas.height = 470;
  welcome.append(canvas);
  const c = canvas.getContext("2d")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const picker = document.getElementById("welcome-biome-picker")!;
  const home = document.getElementById("welcome-home")!;
  // Let the browser decode the tiles during menu navigation, off the click path.
  const start = document.getElementById("welcome-new")!;
  function warmCovers() {
    start.removeEventListener("pointerenter", warmCovers);
    start.removeEventListener("focus", warmCovers);
    for (const id of listBiomeIds()) {
      const cover = new Image();
      cover.fetchPriority = "low";
      cover.src = biomeScreenArtSrc(id, "main");
      void cover.decode().catch(() => undefined);
    }
  }
  start.addEventListener("pointerenter", warmCovers);
  start.addEventListener("focus", warmCovers);
  const lamp = document.createElement("div");
  lamp.className = "hall-lamp";
  welcome.prepend(lamp);
  let x = 0,
    y = 0,
    last = 0,
    frame = 0,
    struck = -2000;
  function glow(px: number, py: number, r: number, color: string) {
    const light = c.createRadialGradient(px, py, 0, px, py, r);
    light.addColorStop(0, color);
    light.addColorStop(1, "transparent");
    c.fillStyle = light;
    c.fillRect(px - r, py - r, r * 2, r * 2);
  }
  function paint(now: number) {
    frame = requestAnimationFrame(paint);
    if (now - last < 40) return;
    last = now;
    const t = now / 1000;
    c.clearRect(0, 0, 836, 470);
    const pulse = 0.76 + 0.14 * Math.sin(t * 13) + 0.1 * Math.cos(t * 21);
    lamp.style.opacity = String(pulse);
    c.globalCompositeOperation = "lighter";
    for (const [a, b, size] of [
      [46, 245, 1],
      [742, 287, 0.48],
      [378, 91, 0.27],
    ] as const) {
      glow(a, b, size * (96 + 32 * pulse), "#ff601733");
      for (let i = 0; i < 32 * size; i++) {
        const s = (t * (0.42 + (i % 7) * 0.07) + i * 0.38197) % 1;
        const px = Math.round(
          a + size * (Math.cos(i * 43) * 24 + Math.sin(i + t * 4) * 5 + 16 * s * s),
        );
        const py = Math.round(b - size * (103 * s + 8 * Math.cos(i)));
        c.fillStyle = s < 0.48 ? "#de9367ba" : "#ff630e80";
        c.fillRect(px, py, s < 0.2 ? 2 : 1, s < 0.62 ? 2 : 1);
      }
    }
    for (let i = 0; i < 9; i++) {
      const u = (t * 0.034 + i * 0.147) % 1;
      glow(936 * u - 50, 389 + 25 * Math.sin(u * 12 + i), 100, "#a6a0aa0e");
    }
    c.globalCompositeOperation = "source-over";
    for (const [a, b, r, phase] of [
      [632, 154, 3, 0],
      [645, 157, 3, 0],
      [518, 125, 2, 1],
      [524, 125, 2, 1],
      [403, 264, 2, 2],
      [413, 264, 2, 2],
    ] as const) {
      const blink = (t + phase * 1.53) % 4.72 < 0.14;
      const dy = Math.round(y + Math.sin(t * 2.6 + phase) * 0.62);
      c.fillStyle = "#261610";
      c.fillRect(a - r, b - 1, 2 * r + 1, 3);
      if (blink) continue;
      glow(a, b, 10, "#ff7a186e");
      c.fillStyle = "#d97b53";
      c.fillRect(a - r + 1, b, 2 * r - 1, 1);
      c.fillRect(a - 1, b - 1, 3, 3);
      c.fillStyle = "#efb192";
      c.fillRect(a + Math.round(x * r * 0.65) - 1, b - 1 + dy, 2, 2);
    }
    const fall = (now - struck) / 640;
    if (fall < 1) {
      c.fillStyle = `rgba(193,120,86,${1 - fall})`;
      for (let i = 0; i < 20; i++)
        c.fillRect(
          91 + ((i * 41) % 262) + Math.sin(i) * fall * 22,
          128 + Math.cos(i) * 8 + fall * fall * (90 + i * 2),
          2,
          2,
        );
    }
  }
  function sync() {
    cancelAnimationFrame(frame);
    const lit = !welcome.hidden && picker.hidden && !document.hidden && !motion.matches;
    canvas.hidden = !lit;
    if (lit) frame = requestAnimationFrame(paint);
  }
  const profile = document.getElementById("welcome-profile")!;
  const hall = document.getElementById("welcome-leaderboard")!;
  const panel = () =>
    !picker.hidden
      ? picker
      : !profile.hidden
        ? profile
        : hall.classList.contains("is-expanded")
          ? hall
          : home;
  let current = panel();
  let visible = !welcome.hidden;
  const changes = new MutationObserver(() => {
    sync();
    const next = panel();
    if (!welcome.hidden && picker.hidden) showMetal();
    if (!welcome.hidden && (!visible || next !== current)) turnPanel(next, next === home);
    visible = !welcome.hidden;
    current = next;
  });
  changes.observe(hall, { attributeFilter: ["class"] });
  changes.observe(profile, { attributeFilter: ["hidden"] });
  for (const root of [welcome, picker]) changes.observe(root, { attributeFilter: ["hidden"] });
  motion.addEventListener("change", sync);
  // Keep the edge of the last control until this event has chosen a destination.
  document.addEventListener(
    "click",
    (event) => {
      if (motion.matches || !(event.target instanceof Element)) return;
      const button = event.target.closest("button");
      if (!button || !button.closest(".welcome-content, .options-card, .end-card")) return;
      origin = button.getBoundingClientRect();
      requestAnimationFrame(() => {
        origin = undefined;
      });
    },
    true,
  );
  document.addEventListener("visibilitychange", sync);
  welcome.addEventListener("pointermove", (e) => {
    const bounds = welcome.getBoundingClientRect();
    x = ((e.clientX - bounds.left) / bounds.width) * 2 - 1;
    y = ((e.clientY - bounds.top) / bounds.height) * 2 - 1;
  });
  const light = (e: Event) => {
    if (picker.hidden || !(e.target instanceof Element)) return;
    // A pointer preview ends at the tile edge. Keep the backdrop with the keyboard choice.
    const target =
      e.target.closest<HTMLElement>(".biome-picker-option:enabled") ??
      picker.querySelector<HTMLElement>(".biome-picker-option:enabled:focus");
    if (!target || target.hasAttribute("data-preview")) return;
    picker.querySelector("[data-preview]")?.removeAttribute("data-preview");
    target.setAttribute("data-preview", "");
    const style = getComputedStyle(target);
    showMetal(parseBiomeId(target.dataset.biomeId) ?? undefined);
    welcome.style.setProperty("--vista-focus", style.getPropertyValue("--vista-focus"));
    welcome.style.setProperty("--wall", style.getPropertyValue("--vista"));
  };
  welcome.addEventListener("pointerover", light);
  welcome.addEventListener("focusin", light);
  welcome.addEventListener(
    "click",
    (e) => {
      if (motion.matches || !(e.target instanceof Element) || !e.target.closest("button")) return;
      struck = performance.now();
    },
    true,
  );
  sync();
}

// The shell owns the click, but Play can arrive much later. Keep the same
// surface across the dynamic import, map drawing and first-person render.
let threshold: ReturnType<typeof crossThreshold> | undefined;

export function closeThreshold() {
  threshold?.dispose();
  threshold = undefined;
}

export function holdThreshold(biome: string) {
  return threshold ?? crossThreshold(undefined, biome);
}

export function crossThreshold(from?: HTMLElement, biome = from?.dataset.biomeId) {
  closeThreshold();
  const surface = document.createElement("div");
  surface.className = "threshold";
  surface.setAttribute("aria-hidden", "true");
  if (biome) surface.dataset.biomeId = biome;
  const vista = document.createElement("div");
  vista.className = "threshold-vista";
  surface.append(vista);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const shorten = new AbortController();
  const signal = events.signal;
  const reduced = motion.matches;
  let start: Keyframe = { transform: "scale(1)", opacity: 0 };
  const ending = document.querySelector<HTMLImageElement>(".end-overlay:not([hidden]) .end-art");
  if (!from && ending?.currentSrc) {
    surface.style.background = `#100b09 url("${ending.currentSrc}") left center/cover`;
  }
  if (from && !reduced) {
    const box = from.getBoundingClientRect();
    const height = parseFloat(getComputedStyle(from, "::before").height);
    const art = (height * box.width) / from.offsetWidth || box.height;
    const scale = Math.max(box.width / innerWidth, art / innerHeight);
    const x = box.left + (box.width - innerWidth) / 2;
    const y = box.top + (art - innerHeight) / 2;
    const insetX = Math.max(0, (innerWidth - box.width / scale) / 2);
    const insetY = Math.max(0, (innerHeight - art / scale) / 2);
    start = {
      transform: `translate(${x}px,${y}px) scale(${scale})`,
      clipPath: `inset(${insetY}px ${insetX}px)`,
      opacity: 1,
    };
    // Let the surrounding tiles recede while the shell releases the actual picker.
    const grid = from.closest<HTMLElement>(".biome-picker-grid");
    if (grid) {
      const rect = grid.getBoundingClientRect();
      const copy = grid.cloneNode(true) as HTMLElement;
      copy.removeAttribute("id");
      copy.inert = true;
      copy.style.left = rect.left + "px";
      copy.style.top = rect.top + "px";
      copy.style.width = grid.offsetWidth + "px";
      copy.style.transform = `scale(${rect.width / grid.offsetWidth})`;
      surface.prepend(copy);
      copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 410, fill: "both" }).onfinish =
        () => copy.remove();
    }
  }
  document.body.append(surface);
  const opening = vista.animate(
    reduced
      ? [{ opacity: 0.7 }, { opacity: 1, offset: 0.25 }, { opacity: 1 }]
      : [
          start,
          { opacity: 1, offset: 0.36 },
          { transform: "scale(1.005)", clipPath: "inset(0px)", offset: 0.72 },
          { transform: "scale(1.04)", clipPath: "inset(0px)" },
        ],
    { duration: reduced ? 850 : 1320, easing: "cubic-bezier(.32,0,.2,1)", fill: "both" },
  );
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
        opening.finish();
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
    async reveal() {
      const duration = motion.matches ? 260 : shorten.signal.aborted ? 520 : 1080;
      if (!motion.matches) surface.classList.add("arriving");
      surface.style.setProperty("--arrival", duration + "ms");
      const fade = surface.animate([{ opacity: 1 }, { opacity: 1, offset: 0.14 }, { opacity: 0 }], {
        duration,
        easing: "ease-in-out",
        fill: "forwards",
      });
      await fade.finished.catch(() => undefined);
    },
    dispose() {
      events.abort();
      opening.cancel();
      for (const animation of surface.getAnimations({ subtree: true })) animation.cancel();
      surface.remove();
    },
  };
  threshold = crossing;
  return crossing;
}

// The warm seam in the door moves into the leading edge of the next panel.
// Animate only presentation. Focus and hit testing belong to the new view immediately.
let origin: DOMRect | undefined;
let crossing: Animation | undefined;
let seam: Animation | undefined;
function travel(target: HTMLElement, frames: Keyframe[], duration: number) {
  crossing?.cancel();
  seam?.cancel();
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const dissolve = () => target.animate([{ opacity: 0.55 }, { opacity: 1 }], 100);
  if (motion.matches) {
    crossing = dissolve();
    return;
  }
  const animation = target.animate(frames, { duration, easing: "cubic-bezier(.18,.72,.24,1)" });
  const reduce = () => {
    if (crossing !== animation) return;
    animation.cancel();
    seam?.cancel();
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
export function turnPanel(target: HTMLElement, back = false) {
  const side = back ? -1 : 1;
  // Under attack keep the opening on the compositor. The real panel
  // still breaks up on dismissal, once the player has regained control.
  if (target.id === "options-card" && target.closest(".in-danger")) {
    travel(
      target,
      [
        { opacity: 0.55, translate: side * 18 + "px 0" },
        { opacity: 1, translate: "0 0" },
      ],
      200,
    );
    return;
  }
  const from = origin;
  // Step the mask in whole atlas cells. Interpolation scrolls across cuts.
  travel(
    target,
    Array.from({ length: 7 }, (_, i) => ({
      maskImage: 'url("/assets/ui/relicario/fracture.webp")',
      maskSize: "100% 1600%",
      maskPosition: "0 " + ((6 - i) * 100) / 15 + "%",

      easing: "steps(1, end)",
      opacity: 0.55 + 0.075 * i,
    })),
    210,
  );
  if (!from || !from.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = target.getBoundingClientRect();
  const light = document.createElement("i");
  light.className = "threshold-seam";
  light.setAttribute("aria-hidden", "true");
  document.body.append(light);
  const edge = (x: number, y: number, w: number) => `translate(${x}px,${y}px) scaleX(${w / 100})`;
  seam = light.animate(
    [
      { transform: edge(from.left, from.bottom, from.width), opacity: 0.8 },
      {
        transform: edge(to.left + to.width * 0.22, to.top + 5, to.width * 0.56),
        opacity: 1,
        offset: 0.72,
      },
      { transform: edge(to.left + to.width * 0.5, to.top + 5, 0), opacity: 0 },
    ],
    { duration: 210, easing: "ease-out" },
  );
  seam.onfinish = seam.oncancel = () => light.remove();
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
    opacity: 0.4,
    clipPath: `inset(0 0 ${100 * (1 - small.height / large.height)}% ${100 * (1 - small.width / large.width)}%)`,
  };
  const full = { clipPath: "inset(0)", opacity: 1 };
  if (opening || matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
  travel(sheet, [full, { ...pocket, opacity: 0 }], 180);
  const remove = () => sheet.remove();
  crossing?.addEventListener("finish", remove, { once: true });
  crossing?.addEventListener("cancel", remove, { once: true });
}
