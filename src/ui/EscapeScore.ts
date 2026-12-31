import { writePlayerProfile, type PlayerProfile } from "../game/PlayerProfile";
import { loadLeaderboard } from "../leaderboard/client";
import {
  computeLeaderboardScore,
  LEADERBOARD_MAX_LIMIT,
  type LeaderboardEntry,
  type LeaderboardSubmissionInput,
} from "../leaderboard/contract";
import { saveEscape } from "../leaderboard/pending";
import { elements } from "./AppElements";
import { COPY } from "./copy";
import "../styles/escape-score.css";

type Escape = Omit<LeaderboardSubmissionInput, "playerName">;

const points = (score: number, es: boolean) =>
  score.toLocaleString(es ? "es-AR" : "en-US") + " pts";

function showRank(
  list: HTMLOListElement,
  entry: LeaderboardEntry,
  entries: LeaderboardEntry[],
  es: boolean,
) {
  const own = entries.find((row) => row.runId === entry.runId);
  const rows = own ? entries.filter((row) => Math.abs(row.rank - own.rank) <= 1) : [entry];
  list.replaceChildren(
    ...rows.map((row) => {
      const line = document.createElement("li");
      if (row.runId === entry.runId) line.setAttribute("aria-current", "true");
      for (const value of ["#" + row.rank, row.playerName, points(row.score, es)]) {
        const cell = document.createElement("span");
        cell.textContent = value;
        line.append(cell);
      }
      return line;
    }),
  );
}

/** One form, mounted in the active results surface. Ignore replies for an earlier map. */
export function createEscapeScore(profile: { readonly current: PlayerProfile }) {
  const {
    endLeaderboardForm: form,
    leaderboardSubmit: submit,
    leaderboardSubmitStatus: status,
  } = elements;
  const label = form.querySelector<HTMLElement>("#leaderboard-score")!;
  const list = form.querySelector("ol")!;

  function close() {
    form.hidden = true;
    form.onsubmit = null;
  }

  function show(
    result: Escape,
    next: HTMLButtonElement,
    saved?: (entry: LeaderboardEntry) => void,
  ) {
    let ranked = false;
    const es = form.matches(":lang(es)");
    const guest = (es ? "Invitado " : "Guest ") + result.runId.slice(-6).toUpperCase();
    const { name, autoSubmitScores } = profile.current;
    const submission = { ...result, playerName: name || guest };
    form.hidden = false;
    list.replaceChildren();
    list.setAttribute("aria-label", es ? "Clasificación" : "Leaderboard");
    // The end of the campaign already shows the score.
    label.textContent = saved ? "" : points(computeLeaderboardScore(result), es);
    submit.disabled = false;
    submit.textContent = COPY.leaderboard.submit;
    status.textContent = "";

    function retry(message: string) {
      submit.disabled = false;
      submit.textContent = COPY.load.retry;
      status.textContent = message;
      if (document.activeElement === next || document.activeElement === document.body)
        submit.focus();
    }

    function send() {
      if (submit.disabled) return;
      const localSaved = writePlayerProfile(profile.current);
      submit.disabled = true;
      status.textContent = COPY.leaderboard.saving;
      if (document.activeElement === document.body || form.contains(document.activeElement))
        next.focus();
      void save(localSaved);
    }

    async function save(localSaved: boolean) {
      if (!ranked) {
        let entry: LeaderboardEntry;
        try {
          entry = await saveEscape(submission);
        } catch {
          if (form.onsubmit === onSubmit) retry(COPY.leaderboard.failed);
          return;
        }
        if (form.onsubmit !== onSubmit) return;
        ranked = true;
        if (saved) saved(entry);
        else showRank(list, entry, [], es);
        if (!saved && entry.rank <= LEADERBOARD_MAX_LIMIT) {
          void loadLeaderboard(entry.rank + 1)
            .then(({ entries }) => {
              if (form.onsubmit === onSubmit) showRank(list, entry, entries, es);
            })
            .catch(() => {
              // The creation response already contains the authoritative rank.
            });
        }
      }
      if (localSaved) status.textContent = "";
      else retry(COPY.leaderboard.profileFailed);
    }

    function onSubmit(event: SubmitEvent) {
      event.preventDefault();
      send();
    }
    form.onsubmit = onSubmit;
    if (autoSubmitScores) send();

    // Continuing never opts the player into the leaderboard.
    return function leaveResults() {
      if (form.onsubmit !== onSubmit) return false;
      close();
      return true;
    };
  }

  return { show, close };
}
