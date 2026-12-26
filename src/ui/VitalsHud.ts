import { elements } from "./AppElements";

const ORB_SPLASH_DROPS = 16;

/**
 * Pool of orb-splash droplets. Pre-created at boot and recycled each hit so a
 * damage burst doesn't allocate 16 spans + 16 listeners + 16 timers. The drops
 * live hidden in the splatter layer; a hit re-arms their animation in place.
 */
let orbSplashPool: HTMLElement[] | null = null;
let orbHurtTimer: ReturnType<typeof setTimeout> | null = null;

function initOrbSplashPool(): void {
  if (orbSplashPool) return;
  const layer = elements.healthOrb.querySelector<HTMLElement>(".health-orb__splatter");
  if (!layer) return;
  const pool: HTMLElement[] = [];
  for (let i = 0; i < ORB_SPLASH_DROPS; i += 1) {
    const drop = document.createElement("span");
    drop.className = "health-orb__drop";
    // Keep it parked (no animation) until a hit re-arms it.
    drop.style.animation = "none";
    drop.style.opacity = "0";
    // Single permanent listener — recycles itself, never added/removed per hit.
    drop.addEventListener("animationend", () => {
      drop.style.animation = "none";
      drop.style.opacity = "0";
    });
    layer.appendChild(drop);
    pool.push(drop);
  }
  orbSplashPool = pool;
}

/** Spawn red droplets that fly out of the health orb on hit (recycled pool). */
export function spawnOrbBloodSplash(): void {
  if (!orbSplashPool) initOrbSplashPool();
  const pool = orbSplashPool;
  if (!pool) return;
  elements.healthOrb.classList.remove("is-hurt");
  for (let i = 0; i < pool.length; i += 1) {
    const drop = pool[i]!;
    const angle = (Math.PI * 2 * i) / pool.length + (Math.random() - 0.5) * 0.55;
    const dist = 22 + Math.random() * 52;
    drop.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    // Bias upward so blood reads as a splash out of the phial.
    drop.style.setProperty("--dy", `${Math.sin(angle) * dist * 0.85 - 10 - Math.random() * 18}px`);
    drop.style.setProperty("--size", `${3.5 + Math.random() * 7}px`);
    drop.style.setProperty("--delay", `${Math.floor(Math.random() * 70)}ms`);
    drop.style.animation = "none";
    drop.style.opacity = "1";
  }
  // Restart the orb and every droplet together after a single layout flush.
  void elements.healthOrb.offsetWidth;
  elements.healthOrb.classList.add("is-hurt");
  for (const drop of pool) drop.style.animation = "";
  if (orbHurtTimer) clearTimeout(orbHurtTimer);
  orbHurtTimer = setTimeout(() => elements.healthOrb.classList.remove("is-hurt"), 420);
}

// CSS keeps an instrument visible for as long as its warning is active.
const holds = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
export function revealHud(item: HTMLElement): void {
  clearTimeout(holds.get(item));
  item.classList.add("recent");
  holds.set(
    item,
    setTimeout(() => item.classList.remove("recent"), 2800),
  );
}

/** Last painted state, so that an unchanged frame does not touch the DOM. */
let lastDashPercent = -1;
let lastResolveHudKey = "";

/** Repaint both meters on the next update: a new dungeon starts. */
export function resetVitalsHud(): void {
  lastDashPercent = -1;
  lastResolveHudKey = "";
}

/** Health orb: fill, number and low state. */
export function showResolve(resolve: number): void {
  const clamped = Math.max(0, Math.min(100, resolve));
  const shown = Math.ceil(clamped);
  const low = clamped <= 30;
  const key = `${shown}|${low ? 1 : 0}`;
  if (key === lastResolveHudKey) return;
  if (lastResolveHudKey || shown < 100) revealHud(elements.playVitals);
  lastResolveHudKey = key;
  const fill = `${clamped}%`;
  elements.resolveValue.value = String(shown);
  // --fill drives liquid height + meniscus on the orb root.
  elements.healthOrb.style.setProperty("--fill", fill);
  elements.healthOrb.classList.toggle("is-low", low);
  elements.healthOrb.setAttribute("aria-valuenow", String(shown));
  elements.healthOrb.setAttribute("aria-valuetext", `${shown} health`);
}

/** Never signal readiness during the last fraction of the cooldown. */
export function updateDashHud(ratio: number): void {
  const percent = Math.floor(Math.max(0, Math.min(1, ratio)) * 100);
  if (percent === lastDashPercent) return;
  if (percent === 100 && lastDashPercent >= 0) revealHud(elements.playVitals);
  lastDashPercent = percent;
  const ready = percent === 100;
  const { dashMeter, dashState } = elements;
  dashState.textContent = ready ? "Ready" : `${percent}%`;
  dashMeter.style.setProperty("--fill", `${percent}%`);
  dashMeter.setAttribute("aria-valuenow", String(percent));
  dashMeter.setAttribute(
    "aria-valuetext",
    ready ? "Dash and slide ready" : `Dash and slide charging, ${percent}%`,
  );
}
