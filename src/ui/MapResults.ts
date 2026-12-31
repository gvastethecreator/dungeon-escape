import { formatRunClock } from "../game/DifficultyDirector";
import type { LocalRunResumeState } from "../game/LocalRunSave";
import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { COPY } from "./copy";
import "../styles/map-results.css";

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
  resume: LocalRunResumeState,
  showScore: (seconds: number, distance: number, next: HTMLButtonElement) => () => boolean,
  next: () => void,
) {
  const es = mapLanguage === "es";
  const progress = resume.mapProgress!;
  const seconds = resume.runSeconds - progress.startSeconds;
  const time = formatRunClock(seconds);
  const distance = Math.round(resume.player.distanceTravelled - progress.startDistance);
  mapResults.lang = es ? "es" : "en";
  mapResults.innerHTML = `
    <div>
      <h1 id="survived">${es ? "Sobreviviste" : "You survived"}</h1>
      <dl>
        <div><dt>${es ? "Tiempo" : "Time"}</dt><dd>${time}</dd></div>
        <div><dt>${es ? "Bajas" : "Kills"}</dt><dd>${progress.defeated}</dd></div>
      </dl>
      <button type="button" autofocus>${COPY.end.next}</button>
    </div>`;
  const button = mapResults.querySelector("button")!;
  button.before(elements.endLeaderboardForm);
  document.body.append(mapResults);
  const finish = showScore(seconds, distance, button);
  let advancing = false;
  button.onclick = () => {
    if (advancing || !mapResults.open || !finish()) return;
    advancing = true;
    button.disabled = true;
    mapResults.close();
    next();
  };
  mapResults.showModal();
}
