import { campaignMapLabel } from "../systems/BiomeUi";
import { mapLanguage, parseBiomeId, setMapLanguage } from "../systems/BiomeIdentity";
import { applyWelcomeMusicToggle } from "./WelcomeMusicToggle";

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

export function showSaveDetails(
  details: HTMLElement,
  floor: number,
  keys: number,
  seconds?: number,
) {
  const es = mapLanguage === "es";
  const minutes = Math.floor((seconds ?? 0) / 60);
  const duration =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
  const progress = seconds === undefined ? `${keys}/4 ${es ? "llaves" : "keys"}` : duration;
  details.textContent = `${es ? "Piso" : "Floor"} ${Math.max(1, floor)} · ${progress}`;
  details.dataset.floor = String(floor);
  details.dataset.keys = String(keys);
  if (seconds === undefined) delete details.dataset.seconds;
  else details.dataset.seconds = String(seconds);
}

export function refreshSaveTitle(welcome: HTMLElement) {
  const title = welcome.querySelector<HTMLElement>("#welcome-save-title")!;
  const id = parseBiomeId(title.dataset.biomeId);
  if (id) title.textContent = campaignMapLabel(id);
  return id;
}

export function bindMenuLanguage(welcome: HTMLElement) {
  setMapLanguage(initialLanguage());
  const language = welcome.querySelector<HTMLButtonElement>("#menu-language")!;
  const music = welcome.querySelector<HTMLButtonElement>("#welcome-music-toggle")!;
  const labels = Array.from(
    welcome.ownerDocument.querySelectorAll<HTMLElement>("[data-es]"),
    (node) => ({ node, en: node.textContent, es: node.dataset.es! }),
  );
  const label = (selector: string, text: string) => {
    document.querySelector(selector)!.textContent = text;
  };
  function sync() {
    welcome.lang = mapLanguage;
    welcome.ownerDocument.documentElement.lang = mapLanguage;
    welcome.ownerDocument.querySelector(".interaction-prompt__coarse")!.textContent =
      mapLanguage === "es" ? "TOCÁ" : "TAP";
    const es = mapLanguage === "es";
    for (const { node, en, es: spanish } of labels) node.textContent = es ? spanish : en;
    welcome.ownerDocument.getElementById("options-home")!.title = es
      ? "Volver al menú principal"
      : "Return to the main menu";
    welcome.ownerDocument.getElementById("options-restart")!.title = es
      ? "Reiniciar este mapa"
      : "Restart this map";
    language.textContent = es ? "English" : "Español";
    applyWelcomeMusicToggle(music, music.getAttribute("aria-pressed") === "false");
    label("#welcome-continue strong", es ? "Continuar" : "Continue");
    label("#welcome-new strong", es ? "Empezar partida" : "Start game");
    label("#welcome-profile-edit", es ? "Ajustes" : "Settings");
    label("#welcome-profile-title", es ? "Ajustes" : "Settings");
    label("#welcome-profile-back", es ? "Volver" : "Back");
    label("#hall-back", es ? "Volver" : "Back");
    label("#biome-picker-back", es ? "Volver" : "Back");
    label("#biome-picker-title", es ? "Elegí un mapa" : "Choose a map");
    label("#leaderboard-title", es ? "Clasificación" : "Leaderboard");
    label("#welcome-hall-toggle span", es ? "Clasificación" : "Leaderboard");
    label("#leaderboard-retry", es ? "Reintentar" : "Retry");
    for (const [selector, en, spanish] of [
      [".settings-pages", "Settings pages", "Secciones de ajustes"],
      [".control-profiles", "Control profile", "Perfil de control"],
      [".options-session", "Run actions", "Opciones de partida"],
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
    const columns = es
      ? ["#", "Nombre", "Mapa", "Tiempo", "Semilla", "Puntos"]
      : ["#", "Name", "Map", "Time", "Play seed", "Score"];
    welcome
      .querySelectorAll(".hall-columns span")
      .forEach((el, i) => (el.textContent = columns[i]));
    if (refreshSaveTitle(welcome)) {
      const details = welcome.querySelector<HTMLElement>("#welcome-save-details")!;
      const { floor, keys, seconds } = details.dataset;
      showSaveDetails(
        details,
        Number(floor),
        Number(keys),
        seconds === undefined ? undefined : Number(seconds),
      );
    }
  }
  language.addEventListener("click", () => {
    setMapLanguage(mapLanguage === "es" ? "en" : "es");
    try {
      localStorage.setItem(languageKey, mapLanguage);
    } catch {
      // Keep the choice for this session.
    }
    sync();
    welcome.dispatchEvent(new Event("menulanguage"));
  });
  sync();
}
