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
  const title = document.createElement("span");
  title.setAttribute("aria-live", "polite");
  const best = document.createElement("span");
  best.className = "map-best";
  const enter = document.createElement("span");
  enter.className = "map-enter";
  enter.textContent = es ? "Entrar" : "Enter";
  button.append(title, best, enter);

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

  function update(direction: number) {
    const map = maps[index];
    const unlocked = isBiomeUnlocked(playerProfile, map.id);
    const seconds = unlocked ? mapBest(map.id) : null;
    rank.textContent = String(index + 1).padStart(2, "0") + " / " + maps.length;
    button.setAttribute("aria-disabled", String(!unlocked));
    enter.hidden = !unlocked;
    const name = document.createElement("span");
    name.className = "map-name";
    const text = document.createElement("span");
    text.textContent = unlocked ? map.label : es ? "Bloqueado" : "Locked";
    name.append(text);
    if (direction) {
      name.classList.add("is-changing");
      name.style.setProperty("--shift", direction * 18 + "px");
      if (unlocked && button.dataset.biomeId) name.dataset.previous = title.textContent ?? "";
    }
    title.replaceChildren(name);
    best.textContent = seconds
      ? (es ? "Récord personal · " : "Personal best · ") + formatTime(seconds)
      : "";
    if (unlocked) {
      button.dataset.biomeId = map.id;
      showMetal(map.id);
      const crossing = menuCorridor.setBiome(map.id);
      if (direction) {
        name.classList.add("is-crossing");
        void crossing.then(() => name.classList.remove("is-crossing"));
      }
    } else {
      delete button.dataset.biomeId;
    }
  }

  button.onclick = () => {
    const id = maps[index].id;
    if (!isBiomeUnlocked(playerProfile, id)) return;
    document.body.dataset.biomeId = id;
    for (const animation of title.getAnimations({ subtree: true })) animation.finish();
    crossThreshold(button);
    select(id);
  };
  update(0);
}
