import "../styles/hall.css";
import { formatTime } from "../ui/copy";
import { turnScreen } from "../ui/Motion";
import { loadCampaignPlayer, type PlayerProfile } from "../game/PlayerProfile";
import { mapLanguage } from "../systems/BiomeIdentity";
import { biomeIdFromLabel, campaignMapLabel, expandBiomeStars } from "../systems/BiomeUi";
import type { LeaderboardEntry, PlayerBiomeStars } from "./contract";

export interface WelcomeLeaderboardRenderOptions {
  readonly list: HTMLOListElement;
  readonly player?: PlayerProfile;
  readonly entries: readonly LeaderboardEntry[];
  readonly playerBiomeStars: PlayerBiomeStars;
  readonly onPlaySeed: (entry: LeaderboardEntry) => void;
}

/** Render the Hall identically in the deferred welcome shell and full runtime. */
export function renderWelcomeLeaderboard(options: WelcomeLeaderboardRenderOptions): void {
  const { list, entries, playerBiomeStars, onPlaySeed } = options;
  const player = options.player ?? loadCampaignPlayer();
  function mapName(key: string) {
    const id = biomeIdFromLabel(key);
    return id ? campaignMapLabel(id, player) : key;
  }
  const es = mapLanguage === "es";
  const document = list.ownerDocument;
  const fragment = document.createDocumentFragment();

  const starSummaries = new Map<
    string,
    { tokens: ReturnType<typeof expandBiomeStars>; counts: string }
  >();

  if (!entries.length) {
    const empty = document.createElement("li");
    empty.textContent = es
      ? "Todavía no hay puntajes. Escapá de un mapa para registrar el primero."
      : "No scores yet. Escape a map to post the first one.";
    fragment.append(empty);
  }
  for (const entry of entries) {
    let summary = starSummaries.get(entry.playerName);
    if (!summary) {
      const playerStars = playerBiomeStars[entry.playerName] ?? {};
      summary = {
        tokens: expandBiomeStars(playerStars),
        counts: Object.entries(playerStars)
          .filter(([, count]) => count > 0)
          .map(([biomeLabel, count]) => `${mapName(biomeLabel)}: ${count}`)
          .join(" · "),
      };
      starSummaries.set(entry.playerName, summary);
    }
    const { tokens: starTokens, counts } = summary;
    const item = document.createElement("li");
    const rank = document.createElement("span");
    const nameBlock = document.createElement("div");
    const name = document.createElement("span");
    const stars = document.createElement("div");
    const score = document.createElement("span");
    const time = document.createElement("span");
    const biome = document.createElement("span");
    const seed = document.createElement("button");

    item.className = "leaderboard-entry";
    if (entry.playerName === player.name) item.classList.add("is-player");
    rank.className = "leaderboard-rank";
    nameBlock.className = "leaderboard-name-block";
    name.className = "leaderboard-name";
    stars.className = "leaderboard-stars";
    score.className = "leaderboard-score";
    time.className = "leaderboard-time";
    biome.className = "leaderboard-biome";
    seed.className = "leaderboard-seed";
    seed.type = "button";

    rank.textContent = String(entry.rank);
    rank.setAttribute("aria-label", `${es ? "Puesto" : "Rank"} ${entry.rank}`);
    name.textContent = entry.playerName;
    name.title = `${entry.playerName} · ${mapName(entry.biome)} · ${entry.difficulty}`;
    if (starTokens.length > 0) {
      stars.title = counts;
      stars.setAttribute("aria-label", `${es ? "Estrellas por mapa" : "Biome stars"}: ${counts}`);
      for (const token of starTokens) {
        const star = document.createElement("span");
        star.className = "leaderboard-star";
        if (token.id) star.dataset.biome = token.id;
        star.textContent = "★";
        star.style.color = token.color;
        star.title = mapName(token.label);
        stars.append(star);
      }
    } else {
      stars.hidden = true;
    }
    score.textContent = entry.score.toLocaleString("en-US");
    score.title = es ? "Puntos" : "Score";
    time.textContent = formatTime(entry.durationMs / 1000);
    time.title = es ? "Tiempo de fuga" : "Escape time";
    biome.textContent = mapName(entry.biome);
    biome.title = es ? "Mapa" : "Biome";
    seed.textContent = entry.seed;
    seed.title = `${es ? "Jugar semilla" : "Play seed"} ${entry.seed}`;
    seed.setAttribute("aria-label", seed.title);
    seed.addEventListener("click", (event) => {
      event.preventDefault();
      onPlaySeed(entry);
    });

    nameBlock.append(name, stars);
    item.append(rank, nameBlock, biome, time, seed, score);
    fragment.append(item);
  }

  list.replaceChildren(fragment);
}

export function toggleHall(hall: HTMLElement, button: HTMLButtonElement) {
  const home = hall.ownerDocument.getElementById("welcome-home")!;
  const expanded = !hall.classList.contains("is-expanded");
  const [from, to] = expanded ? [home, hall] : [hall, home];
  turnScreen([from], to, expanded ? "deeper" : "back", () => {
    hall.classList.toggle("is-expanded", expanded);
    button.setAttribute("aria-expanded", String(expanded));
    hall.inert = !expanded;
    home.hidden = expanded;
  });
  if (expanded) hall.querySelector<HTMLButtonElement>(".leaderboard-seed, #hall-back")?.focus();
  else button.focus();
  return expanded;
}
