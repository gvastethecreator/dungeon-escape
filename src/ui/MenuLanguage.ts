import { mapLanguage, setMapLanguage } from "../systems/BiomeIdentity";
import { COPY } from "./copy";

export type MenuNotice = keyof typeof COPY.menu;

/** The line under the menu. It follows the language while it stays there. */
export function showMenuNotice(status: HTMLElement, notice?: MenuNotice): void {
  if (notice) status.dataset.notice = notice;
  else delete status.dataset.notice;
  status.textContent = notice ? COPY.menu[notice] : "";
}

const languageKey = "dungeon-escape:language";

function initialLanguage(): "en" | "es" {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    // Local storage is optional.
  }
  return navigator.language.startsWith("es") ? "es" : "en";
}

/** Settings holds the only switch. */
export let switchLanguage = (): void => {};

export function bindMenuLanguage(welcome: HTMLElement) {
  setMapLanguage(initialLanguage());
  const labels = Array.from(
    welcome.ownerDocument.querySelectorAll<HTMLElement>("[data-es]"),
    (node) => ({ node, en: node.textContent, es: node.dataset.es! }),
  );
  function sync() {
    welcome.lang = mapLanguage;
    welcome.ownerDocument.documentElement.lang = mapLanguage;
    const es = mapLanguage === "es";
    const status = welcome.querySelector<HTMLElement>("#welcome-status");
    if (status) showMenuNotice(status, status.dataset.notice as MenuNotice | undefined);
    for (const { node, en, es: spanish } of labels) node.textContent = es ? spanish : en;
    for (const [selector, en, spanish] of [
      [".welcome-menu", "Main menu", "Menú principal"],
      ["#welcome-biome-picker", "Choose a map", "Elegí un mapa"],
      [".settings-pages", "Settings pages", "Secciones de ajustes"],
      [".control-profiles", "Control profile", "Perfil de control"],
      [".touch-controls", "Touch controls", "Controles táctiles"],
      ["[data-move=forward]", "Move forward", "Avanzar"],
      ["[data-move=left]", "Move left", "Ir a la izquierda"],
      ["[data-move=backward]", "Move back", "Retroceder"],
      ["[data-move=right]", "Move right", "Ir a la derecha"],
      ["[data-move=turnLeft]", "Turn left", "Girar a la izquierda"],
      ["[data-move=turnRight]", "Turn right", "Girar a la derecha"],
      ["#touch-pause", "Pause game", "Pausar"],
      ["[data-move=interact]", "Interact", "Interactuar"],
      ["[data-move=fire]", "Fire shotgun", "Disparar"],
      ["[data-move=jump]", "Jump", "Saltar"],
    ])
      document.querySelector(selector)?.setAttribute("aria-label", es ? spanish : en);
  }
  switchLanguage = () => {
    setMapLanguage(mapLanguage === "es" ? "en" : "es");
    try {
      localStorage.setItem(languageKey, mapLanguage);
    } catch {
      // Keep the choice for this session.
    }
    sync();
    welcome.dispatchEvent(new Event("menulanguage"));
  };
  sync();
}
