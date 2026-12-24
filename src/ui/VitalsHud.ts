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
  void elements.healthOrb.offsetWidth;
  elements.healthOrb.classList.add("is-hurt");
  if (orbHurtTimer) clearTimeout(orbHurtTimer);
  orbHurtTimer = setTimeout(() => elements.healthOrb.classList.remove("is-hurt"), 420);

  for (let i = 0; i < pool.length; i += 1) {
    const drop = pool[i]!;
    const angle = (Math.PI * 2 * i) / pool.length + (Math.random() - 0.5) * 0.55;
    const dist = 22 + Math.random() * 52;
    drop.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    // Bias upward so blood reads as a splash out of the phial.
    drop.style.setProperty("--dy", `${Math.sin(angle) * dist * 0.85 - 10 - Math.random() * 18}px`);
    drop.style.setProperty("--size", `${3.5 + Math.random() * 7}px`);
    drop.style.setProperty("--delay", `${Math.floor(Math.random() * 70)}ms`);
    // Restart the CSS animation: clear, force a style recalc, re-enable.
    drop.style.animation = "none";
    drop.style.opacity = "1";
    void drop.offsetWidth;
    drop.style.animation = "";
  }
}

/** Last painted state, so that an unchanged frame does not touch the DOM. */
let lastStaminaHudKey = "";
let lastResolveHudKey = "";

/** Repaint both meters on the next update: a new dungeon starts. */
export function resetVitalsHud(): void {
  lastStaminaHudKey = "";
  lastResolveHudKey = "";
}

/** Health orb: fill, number and low state. */
export function showResolve(resolve: number): void {
  const clamped = Math.max(0, Math.min(100, resolve));
  const shown = Math.ceil(clamped);
  const low = clamped <= 30;
  const key = `${shown}|${low ? 1 : 0}`;
  if (key === lastResolveHudKey) return;
  lastResolveHudKey = key;
  const fill = `${clamped}%`;
  elements.resolveValue.value = String(shown);
  // --fill drives liquid height + meniscus on the orb root.
  elements.healthOrb.style.setProperty("--fill", fill);
  elements.healthOrb.classList.toggle("is-low", low);
  elements.healthOrb.setAttribute("aria-valuenow", String(shown));
  elements.healthOrb.setAttribute("aria-valuetext", `${shown} health`);
}

/** Stamina bar under the orb. */
export function updateStaminaHud(ratio: number, exhausted: boolean, draining: boolean): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  const percent = Math.round(clamped * 100);
  // Color follows fill so recharge recomposes: red → orange → yellow → green.
  // Bands: empty red, <10% orange, <20% yellow, otherwise green (full).
  const empty = percent <= 0;
  const critical = !empty && percent < 10;
  const warn = !empty && !critical && percent < 20;
  const key = `${percent}|${empty ? 1 : 0}|${critical ? 1 : 0}|${warn ? 1 : 0}|${exhausted ? 1 : 0}|${draining ? 1 : 0}`;
  if (key === lastStaminaHudKey) return;
  lastStaminaHudKey = key;
  const fill = `${percent}%`;
  elements.staminaMeter.style.setProperty("--fill", fill);
  elements.staminaMeter.classList.toggle("is-warn", warn);
  elements.staminaMeter.classList.toggle("is-critical", critical);
  elements.staminaMeter.classList.toggle("is-exhausted", empty);
  elements.staminaMeter.classList.toggle("is-draining", draining && percent > 0);
  elements.staminaMeter.setAttribute("aria-valuenow", String(percent));
  elements.staminaMeter.setAttribute(
    "aria-valuetext",
    exhausted || empty ? `${percent} stamina, exhausted` : `${percent} stamina`,
  );
}
