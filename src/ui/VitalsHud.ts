import { motionPreference } from "../game/MotionPreference";
import { HALF_HEART, HEART, heartLabel, heartSteps } from "../game/Hearts";
import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { Heart } from "./Heart";
import { PER_ROW } from "./HeartArt";

const life = {
  now: elements.playLife.querySelector("b")!,
  half: elements.playLife.querySelector("i")!,
  most: elements.playLife.querySelector("small")!,
};
export const heart = new Heart(elements.playVitals, elements.playLife.querySelector("canvas")!);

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

const HURT: Record<string, string> = { fire: "#ff9a3d", toxin: "#c0de4e" };
/** Writes the number beside the lone heart. Only the figures that change light up. */
function showLife(health: number, count: number): void {
  const halves = heartSteps(health) / HALF_HEART;
  const hue =
    health > previous ? "#ffd776" : (HURT[elements.playVitals.dataset.damageKind!] ?? "#ff6a52");
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent === text) return;
    el.textContent = text;
    if (previous < 0) return;
    const scale = motionPreference.matches ? 1 : 1.2;
    el.animate([{ color: hue, scale }, { color: hue, scale: 1, offset: 0.35 }, {}], {
      id: "piece",
      duration: 480,
    });
  };
  write(life.now, String(Math.floor(halves / 2)));
  write(life.half, halves % 2 ? "½" : "");
  write(life.most, `/${count}`);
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
  showLife(health, count);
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
