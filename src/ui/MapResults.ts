import { formatRunClock } from "../game/DifficultyDirector";
import type { LocalRunResumeState } from "../game/LocalRunSave";
import type { PlayRuntimeQuestState } from "../game/PlayRuntime";
import { biomeCampaignFloorCount } from "../systems/BiomeCampaign";
import type { BiomeId } from "../systems/BiomeIdentity";
import { biomeScreenArtSrc } from "../systems/BiomeScreenArt";
import { getDungeonMood } from "../systems/DungeonMood";
import { elements } from "./AppElements";
import { input } from "./Controls";
import { openNamePad } from "./NamePad";
import "../styles/map-results.css";

interface MapResult {
  current: BiomeId;
  floor: number;
  mood: BiomeId;
  activeFloor: number;
  resume: LocalRunResumeState;
  quest: PlayRuntimeQuestState;
}

export const mapResults = document.createElement("dialog");
mapResults.className = "map-results";
mapResults.setAttribute("aria-labelledby", "survived");
mapResults.addEventListener("cancel", (event) => event.preventDefault());
// A repeating key bypasses the input mapper. Block native button activation too.
mapResults.addEventListener("keydown", (event) => {
  if (event.repeat && (event.key === "Enter" || event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
  }
});

export function showMapResults(
  result: MapResult,
  showScore: (seconds: number, distance: number, next: HTMLButtonElement) => () => boolean,
  next: () => void,
) {
  const { current, floor, mood, activeFloor, resume, quest } = result;
  const es = navigator.language.startsWith("es");
  const map = (id: BiomeId, index: number) => {
    const name = getDungeonMood(id).label;
    return biomeCampaignFloorCount(id) > 1
      ? `${name} · ${es ? "Piso" : "Floor"} ${index + 1}`
      : name;
  };
  const progress = resume.mapProgress!;
  const seconds = resume.runSeconds - progress.startSeconds;
  const time = formatRunClock(seconds);
  const distance = Math.round(resume.player.distanceTravelled - progress.startDistance);
  mapResults.lang = es ? "es" : "en";
  mapResults.style.setProperty("--art", `url("${biomeScreenArtSrc(current, "ending")}")`);
  mapResults.innerHTML = `
    <div>
      <p>${map(current, floor)}</p>
      <h1 id="survived">${es ? "Sobreviviste" : "You survived"}</h1>
      <dl>
        <div><dt>${es ? "Tiempo" : "Time"}</dt><dd>${time}</dd></div>
        <div><dt>${es ? "Criaturas abatidas" : "Creatures slain"}</dt><dd>${progress.defeated}</dd></div>
        <div><dt>${es ? "Llaves" : "Keys"}</dt><dd>${quest.keysFound} / ${quest.keysTotal}</dd></div>
        <div><dt>${es ? "Distancia" : "Distance"}</dt><dd>${distance} m</dd></div>
      </dl>
      <p id="destination">${map(mood, activeFloor)}</p>
      <button type="button" aria-describedby="destination">
        ${es ? "Siguiente mapa" : "Next map"}
      </button>
    </div>`;
  const button = mapResults.querySelector("button")!;
  mapResults.querySelector("#destination")!.before(elements.endLeaderboardForm);
  document.body.append(mapResults);
  const finish = showScore(seconds, distance, button);
  button.onclick = () => {
    if (!mapResults.open || mapResults.inert || !finish()) return;
    // Keep the dialog in the top layer until its last visible frame.
    mapResults.inert = true;
    const advance = () => {
      mapResults.close();
      mapResults.inert = false;
      next();
    };
    const exit = mapResults
      .getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === "dim-results");
    if (exit) void exit.finished.then(advance, advance);
    else advance();
  };
  mapResults.showModal();
  if (input.usingPad && document.activeElement instanceof HTMLInputElement) {
    openNamePad(document.activeElement);
  }
}
