import { mapBest } from "../game/MapBest";
import { isBiomeUnlocked, type PlayerProfile } from "../game/PlayerProfile";
import {
  CAMPAIGN_ORDER,
  getBiomeIdentity,
  listBiomeIds,
  mapLanguage,
  type BiomeId,
} from "../systems/BiomeIdentity";
import { biomeIconSrc } from "../systems/BiomeUi";
import { menuCorridor } from "../world/MenuCorridor";
import { formatTime } from "./copy";
import { showMetal } from "./Patina";
import { crossThreshold } from "./Threshold";

export function renderBiomePicker(
  grid: HTMLElement,
  playerProfile: PlayerProfile,
  select: (id: BiomeId) => void,
): void {
  const maps = CAMPAIGN_ORDER.map(getBiomeIdentity);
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
  let activating = false;
  let denyTimer: ReturnType<typeof setTimeout> | null = null;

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
  const crest = document.createElement("span");
  crest.className = "map-crest";
  const trail = document.createElement("div");
  trail.className = "map-trail";
  const stops = maps.map((map, i) => {
    const stop = document.createElement("button");
    stop.type = "button";
    const locked = !isBiomeUnlocked(playerProfile, map.id);
    const cleared = !!playerProfile.clears[map.id];
    stop.dataset.state = locked ? "locked" : cleared ? "cleared" : "open";
    const state = locked
      ? es
        ? "Bloqueado"
        : "Locked"
      : cleared
        ? es
          ? "Completado"
          : "Cleared"
        : es
          ? "Disponible"
          : "Open";
    stop.title = [i + 1, map.label, state].join(" · ");
    stop.setAttribute("aria-label", stop.title);
    stop.onclick = () => {
      const direction = Math.sign(i - index);
      index = i;
      if (direction) update(direction);
      button.focus({ preventScroll: true });
    };
    trail.append(stop);
    return stop;
  });
  const help = document.createElement("p");
  help.className = "first-steps";
  help.hidden = playerProfile.hasCompletedRun || Object.keys(playerProfile.clears).length > 0;
  help.textContent = es
    ? "Buscá cuatro llaves y seguí la brújula al portón. En pausa podés ver los controles."
    : "Find four keys and follow the compass to the gate. Pause to see controls.";
  grid.replaceChildren(button, previous, next, rank, crest, trail, help);

  function update(direction: number) {
    const map = maps[index];
    const unlocked = isBiomeUnlocked(playerProfile, map.id);
    const seconds = unlocked ? mapBest(map.id) : null;
    // The original sheet ends at Backrooms. Inferno has its own crest.
    const ids = listBiomeIds();
    crest.style.backgroundImage = map.id === "inferno" ? 'url("' + biomeIconSrc(map.id) + '")' : "";
    crest.style.backgroundSize = map.id === "inferno" ? "contain" : "";
    crest.style.backgroundPositionY =
      map.id === "inferno" ? "50%" : (100 * ids.indexOf(map.id)) / ids.indexOf("backrooms") + "%";
    stops.forEach((stop, i) => stop.setAttribute("aria-current", String(index === i)));
    rank.textContent = String(index + 1).padStart(2, "0") + " / " + maps.length;
    button.setAttribute("aria-disabled", String(!unlocked));
    enter.hidden = !unlocked;
    const name = document.createElement("span");
    name.className = "map-name";
    const text = document.createElement("span");
    text.textContent = map.label;
    name.append(text);
    if (direction) {
      name.classList.add("is-changing");
      name.style.setProperty("--shift", direction * 18 + "px");
      crest.classList.remove("is-changing");
      crest.style.setProperty("--shift", direction * 18 + "px");
      void crest.offsetWidth;
      crest.classList.add("is-changing");
    } else {
      crest.classList.remove("is-changing");
    }
    button.classList.remove("is-denied");
    title.replaceChildren(name);
    best.textContent = !unlocked
      ? (es ? "Bloqueado · Completá " : "Locked · Clear ") + maps[index - 1].label
      : seconds
        ? (es ? "Récord personal · " : "Personal best · ") + formatTime(seconds)
        : playerProfile.clears[map.id]
          ? es
            ? "Completado"
            : "Cleared"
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
    if (activating) return;
    const id = maps[index].id;
    if (!isBiomeUnlocked(playerProfile, id)) {
      button.classList.remove("is-denied");
      void button.offsetWidth;
      button.classList.add("is-denied");
      if (denyTimer !== null) clearTimeout(denyTimer);
      denyTimer = setTimeout(() => {
        button.classList.remove("is-denied");
        denyTimer = null;
      }, 240);
      return;
    }
    activating = true;
    document.body.dataset.biomeId = id;
    for (const animation of title.getAnimations({ subtree: true })) animation.finish();
    crossThreshold(button);
    select(id);
  };
  update(0);
}
