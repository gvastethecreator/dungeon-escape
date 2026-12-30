import { mapBest } from "../game/MapBest";
import { isBiomeUnlocked, type PlayerProfile } from "../game/PlayerProfile";
import {
  CAMPAIGN_ORDER,
  getBiomeIdentity,
  mapLanguage,
  type BiomeId,
} from "../systems/BiomeIdentity";
import { campaignMapLabel } from "../systems/BiomeUi";
import { menuCorridor } from "../world/MenuCorridor";
import { formatTime } from "./copy";
import { createBiomeSymbol } from "./MenuSymbols";
import { turning } from "./Motion";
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
  crest.setAttribute("aria-hidden", "true");
  const trail = document.createElement("div");
  trail.className = "map-trail";
  const stops = maps.map((map, i) => {
    const stop = document.createElement("button");
    stop.type = "button";
    const locked = !isBiomeUnlocked(playerProfile, map.id);
    const cleared = !!playerProfile.clears[map.id];
    stop.dataset.state = locked ? "locked" : cleared ? "cleared" : "open";
    const state = cleared ? (es ? "Completado" : "Cleared") : es ? "Disponible" : "Open";
    stop.title = locked
      ? [i + 1, campaignMapLabel(map.id, playerProfile)].join(" · ")
      : [i + 1, map.label, state].join(" · ");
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
    crest.dataset.biomeId = map.id;
    crest.dataset.locked = String(!unlocked);
    crest.replaceChildren(createBiomeSymbol(grid.ownerDocument, map.id));
    stops.forEach((stop, i) => stop.setAttribute("aria-current", String(index === i)));
    rank.textContent = String(index + 1).padStart(2, "0") + " / " + maps.length;
    button.setAttribute("aria-disabled", String(!unlocked));
    enter.hidden = !unlocked;
    const name = document.createElement("span");
    name.className = "map-name";
    const text = document.createElement("span");
    text.textContent = campaignMapLabel(map.id, playerProfile);
    name.append(text);
    if (direction) {
      name.classList.add("is-changing");
      name.style.setProperty("--shift", direction * 18 + "px");
      crest.classList.remove("is-changing");
      crest.style.setProperty("--shift", direction * 18 + "px");
      void crest.offsetWidth;
      // Changed before the selector was drawn, it only has its entrance to play.
      if (!turning(crest)) crest.classList.add("is-changing");
    } else {
      crest.classList.remove("is-changing");
    }
    button.classList.remove("is-denied");
    title.replaceChildren(name);
    best.textContent = !unlocked
      ? (es ? "Completá el mapa " : "Clear map ") + index.toString().padStart(2, "0")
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
    crossThreshold(button, id, campaignMapLabel(id, playerProfile));
    select(id);
  };
  update(0);
}
