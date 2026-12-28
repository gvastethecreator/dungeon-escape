import { mapLanguage } from "../systems/BiomeIdentity";

export function applyWelcomeMusicToggle(button: HTMLElement, muted: boolean): void {
  const es = mapLanguage === "es";
  button.setAttribute("aria-pressed", String(!muted));
  button.classList.toggle("is-active", !muted);
  button.classList.toggle("is-muted", muted);
  button.textContent = es
    ? muted
      ? "Música apagada"
      : "Música encendida"
    : muted
      ? "Music off"
      : "Music on";
}
