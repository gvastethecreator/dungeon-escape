import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { Heart } from "./Heart";

export const heart = new Heart(elements.playVitals);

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

let previous = -1;
export function resetVitalsHud(): void {
  previous = -1;
}

export function showResolve(resolve: number): void {
  const health = Math.max(0, Math.min(100, resolve));
  if (health === previous) return;
  const display = elements.playVitals;
  if (previous >= 0 && health > previous) delete display.dataset.damageKind;
  heart.setHealth(health, previous < 0);
  if (previous >= 0) revealHud(display);
  previous = health;
  display.classList.toggle("is-low", health <= 30);
  const value = Math.ceil(health);
  display.setAttribute("aria-valuenow", String(value));
  const es = mapLanguage === "es";
  display.setAttribute("aria-label", es ? "Salud" : "Health");
  display.setAttribute("aria-valuetext", value + (es ? " de salud" : " health"));
}
