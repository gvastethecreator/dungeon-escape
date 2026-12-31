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
import { createMapIcon } from "./MapIcons";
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
    stop.setAttribute("aria-label", `${i + 1} · ${campaignMapLabel(map.id, playerProfile)}`);
    stop.append(createMapIcon(grid.ownerDocument, locked ? "locked" : map.id));
    stop.onclick = () => {
      const direction = Math.sign(i - index);
      index = i;
      if (direction) update(direction);
      button.focus({ preventScroll: true });
    };
    trail.append(stop);
    return stop;
  });
  grid.replaceChildren(button, previous, next, crest, trail);

  function update(direction: number) {
    const map = maps[index];
    const unlocked = isBiomeUnlocked(playerProfile, map.id);
    const seconds = unlocked ? mapBest(map.id) : null;
    crest.dataset.locked = String(!unlocked);
    crest.replaceChildren(createMapIcon(grid.ownerDocument, unlocked ? map.id : "locked"));
    stops.forEach((stop, i) => stop.setAttribute("aria-current", String(index === i)));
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
    best.textContent = seconds ? formatTime(seconds) : "";
    if (seconds)
      best.setAttribute("aria-label", `${es ? "Récord" : "Best"} ${formatTime(seconds)}`);
    else best.removeAttribute("aria-label");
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
