import { mapBest } from "../game/MapBest";
import { isBiomeUnlocked, type PlayerProfile } from "../game/PlayerProfile";
import { listBiomeIdentities, mapLanguage, type BiomeId } from "../systems/BiomeIdentity";
import { menuCorridor } from "../world/MenuCorridor";
import { formatTime } from "./copy";
import { showMetal } from "./Patina";
import { crossThreshold } from "./Threshold";

export function renderBiomePicker(
  grid: HTMLElement,
  playerProfile: PlayerProfile,
  select: (id: BiomeId) => void,
): void {
  const maps = listBiomeIdentities();
  const es = mapLanguage === "es";
  const last = menuCorridor.lastPlayed;
  let index = isBiomeUnlocked(playerProfile, last) ? maps.findIndex((m) => m.id === last) : 0;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "biome-picker-option";
  const name = document.createElement("span");
  name.className = "map-name";
  name.setAttribute("aria-live", "polite");
  const best = document.createElement("span");
  best.className = "map-best";
  const enter = document.createElement("span");
  enter.className = "map-enter";
  enter.textContent = es ? "Entrar" : "Enter";
  button.append(name, best, enter);

  function arrow(step: number, label: string) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "map-arrow";
    control.dataset.step = String(step);
    control.setAttribute("aria-label", label);
    control.onclick = () => {
      index = (index + step + maps.length) % maps.length;
      update(step);
      button.focus({ preventScroll: true });
    };
    return control;
  }

  const previous = arrow(-1, es ? "Mapa anterior" : "Previous map");
  const next = arrow(1, es ? "Mapa siguiente" : "Next map");
  const rank = document.createElement("span");
  rank.className = "map-rank";
  grid.replaceChildren(button, previous, next, rank);

  let change: Animation | undefined;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function update(direction: number) {
    const map = maps[index];
    const unlocked = isBiomeUnlocked(playerProfile, map.id);
    const seconds = unlocked ? mapBest(map.id) : null;
    rank.textContent = String(index + 1).padStart(2, "0") + " / " + maps.length;
    button.setAttribute("aria-disabled", String(!unlocked));
    enter.hidden = !unlocked;
    name.textContent = unlocked ? map.label : es ? "Bloqueado" : "Locked";
    best.textContent = seconds
      ? (es ? "Récord personal · " : "Personal best · ") + formatTime(seconds)
      : "";
    if (unlocked) {
      button.dataset.biomeId = map.id;
      showMetal(map.id);
      void menuCorridor.setBiome(map.id);
    } else {
      delete button.dataset.biomeId;
    }
    change?.cancel();
    if (direction && !motion.matches) {
      change = name.animate(
        [
          { opacity: 0, translate: direction * 16 + "px 0" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 240, easing: "ease-out" },
      );
    }
  }

  button.onclick = () => {
    const id = maps[index].id;
    if (!isBiomeUnlocked(playerProfile, id)) return;
    document.body.dataset.biomeId = id;
    change?.finish();
    crossThreshold(button);
    select(id);
  };
  update(0);
}
