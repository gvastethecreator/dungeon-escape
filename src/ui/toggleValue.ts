import { mapLanguage } from "../systems/BiomeIdentity";
import { say } from "./Motion";

const spanish: Record<string, string> = { HIGH: "ALTA", LOW: "BAJA", ON: "SÍ", OFF: "NO" };

/** Writes the state of an on/off button for the eye and for a screen reader. */
export function setToggleValue(
  button: HTMLButtonElement,
  on: boolean,
  onLabel: string,
  offLabel: string,
): void {
  const value = button.querySelector<HTMLElement>("[data-toggle-value]");
  const state = on ? onLabel : offLabel;
  const label = mapLanguage === "es" ? (spanish[state] ?? state) : state;
  if (value) say(value, label);
  else button.textContent = label;
  button.classList.toggle("is-active", on);
  button.setAttribute("aria-pressed", String(on));
}
