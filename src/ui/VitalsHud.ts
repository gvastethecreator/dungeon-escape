import { HEART, heartLabel } from "../game/Hearts";
import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { Heart } from "./Heart";
import { PER_ROW } from "./HeartArt";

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
let capacity = 0;
export function resetVitalsHud(): void {
  previous = -1;
}

export function showResolve(health: number, count: number): void {
  if (health === previous && capacity === count) return;
  capacity = count;
  const display = elements.playVitals;
  if (previous >= 0 && health > previous) delete display.dataset.damageKind;
  heart.setHealth(health, count, previous < 0);
  if (previous >= 0) revealHud(display);
  previous = health;
  display.classList.toggle("is-low", health <= 30);
  display.classList.toggle("is-wide", count > PER_ROW / 2);
  display.classList.toggle("is-tall", count > PER_ROW);
  const value = health / HEART;
  display.setAttribute("aria-valuemax", String(count));
  display.setAttribute("aria-valuenow", String(value));
  const es = mapLanguage === "es";
  display.setAttribute("aria-label", es ? "Salud" : "Health");
  display.setAttribute("aria-valuetext", heartLabel(health, count, es));
}
