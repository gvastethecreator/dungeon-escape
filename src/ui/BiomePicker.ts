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
import { confirmReplace } from "./LeaveRun";
import { createMapIcon } from "./MapIcons";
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
  button.append(title, best);
  let activating = false;
  let denyTimer: ReturnType<typeof setTimeout> | null = null;

  // The maps stand on a drum seen from the front. The stylesheet turns it to --turn.
  let turn = index;
  const drum = document.createElement("div");
  drum.className = "map-drum";
  const faces = maps.map((map, i) => {
    const face = document.createElement("button");
    face.type = "button";
    // The keyboard has the arrows and the name under the front face.
    face.tabIndex = -1;
    const locked = !isBiomeUnlocked(playerProfile, map.id);
    face.dataset.state = locked ? "locked" : playerProfile.clears[map.id] ? "cleared" : "open";
    face.setAttribute("aria-label", `${i + 1} · ${campaignMapLabel(map.id, playerProfile)}`);
    face.style.setProperty("--face", String(i));
    face.append(createMapIcon(grid.ownerDocument, locked ? "locked" : map.id));
    face.onclick = () => {
      const step = away(i);
      button.focus({ preventScroll: true });
      if (!step) {
        button.click();
        return;
      }
      go(step);
    };
    drum.append(face);
    return face;
  });
  /** Faces between a map and the front one, the short way around. */
  function away(i: number): number {
    const half = maps.length / 2;
    return ((i - index + half + maps.length) % maps.length) - half;
  }
  function go(step: number) {
    index = (index + step + maps.length) % maps.length;
    turn += step;
    update(Math.sign(step));
  }
  function arrow(step: 1 | -1, label: string) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "map-arrow";
    control.dataset.side = String(step);
    control.setAttribute("aria-label", label);
    control.append(createMapIcon(grid.ownerDocument, "next"));
    control.onclick = (event) => {
      // After a mouse or a finger, Enter belongs to the map. The keyboard stays on the arrow.
      if (event.detail) button.focus({ preventScroll: true });
      go(step);
    };
    return control;
  }
  const previous = arrow(-1, es ? "Mapa anterior" : "Previous map");
  const next = arrow(1, es ? "Mapa siguiente" : "Next map");
  grid.replaceChildren(button, previous, drum, next);

  function update(direction: number) {
    const map = maps[index];
    const unlocked = isBiomeUnlocked(playerProfile, map.id);
    const seconds = unlocked ? mapBest(map.id) : null;
    drum.style.setProperty("--turn", String(turn));
    faces.forEach((face, i) => {
      const step = away(i);
      face.inert = Math.abs(step) > 2;
      face.dataset.step = String(step);
      face.setAttribute("aria-hidden", String(!step));
    });
    button.setAttribute("aria-disabled", String(!unlocked));
    const name = document.createElement("span");
    name.className = "map-name";
    const text = document.createElement("span");
    text.textContent = campaignMapLabel(map.id, playerProfile);
    name.append(text);
    if (direction) {
      name.classList.add("is-changing");
      name.style.setProperty("--shift", direction * 18 + "px");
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
    confirmReplace(() => {
      activating = true;
      document.body.dataset.biomeId = id;
      for (const animation of title.getAnimations({ subtree: true })) animation.finish();
      crossThreshold(button, id, campaignMapLabel(id, playerProfile));
      select(id);
    });
  };
  update(0);
}
