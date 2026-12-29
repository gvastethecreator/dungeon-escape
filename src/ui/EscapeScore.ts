import {
  updatePlayerIdentity,
  writePlayerProfile,
  type PlayerProfile,
} from "../game/PlayerProfile";
import { loadLeaderboard } from "../leaderboard/client";
import {
  computeLeaderboardScore,
  LEADERBOARD_MAX_LIMIT,
  normalizePlayerName,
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
export function createEscapeScore(profile: { current: PlayerProfile }, syncName: () => void) {
  const {
    endLeaderboardForm: form,
    leaderboardName: name,
    leaderboardSubmit: submit,
    leaderboardSubmitStatus: status,
  } = elements;
  const label = form.querySelector("label")!;
  const list = form.querySelector("ol")!;

  function close() {
    name.value = "";
    form.hidden = true;
    form.onsubmit = null;
    name.oninput = null;
  }

  function show(
    result: Escape,
    next: HTMLButtonElement,
    saved?: (entry: LeaderboardEntry) => void,
  ) {
    let request: LeaderboardSubmissionInput | undefined;
    let ranked = false;
    const es = form.matches(":lang(es)");
    const guest = (es ? "Invitado " : "Guest ") + result.runId.slice(-6).toUpperCase();
    const hint = es ? "En blanco se guarda como " + guest : "Leave blank to save as " + guest;
    const hall = es ? "Clasificación" : COPY.leaderboard.title;
    const score = points(computeLeaderboardScore(result), es);
    form.hidden = false;
    list.replaceChildren();
    list.setAttribute("aria-label", hall);
    label.textContent = (es ? "Tu nombre en la clasificación" : "Leaderboard name") + " · " + score;
    name.value = profile.current.name;
    name.disabled = false;
    name.removeAttribute("aria-invalid");
    name.placeholder = es ? "Hasta 20 caracteres" : "Up to 20 characters";
    submit.disabled = false;
    submit.textContent = es ? "Guardar" : COPY.leaderboard.submit;
    status.textContent = hint;
    name.oninput = () => {
      name.removeAttribute("aria-invalid");
      status.textContent = name.value.trim() ? "" : hint;
    };

    function retry(message: string) {
      submit.disabled = false;
      submit.textContent = es ? "Reintentar" : "Retry save";
      status.textContent = message;
      if (document.activeElement === next || document.activeElement === document.body)
        submit.focus();
    }

    function send() {
      if (submit.disabled) return true;
      const playerName = normalizePlayerName(name.value.trim() || guest);
      if (!playerName) {
        name.setAttribute("aria-invalid", "true");
        status.textContent = es
          ? "Empezá con una letra o número. También se admite espacio y . _ ' -"
          : "Start with a letter or number. Spaces and . _ ' - are allowed.";
        name.focus();
        return false;
      }
      if (!request) {
        request = { ...result, playerName };
        if (!profile.current.name) {
          profile.current = updatePlayerIdentity(profile.current, playerName)!;
          syncName();
        }
      }
      const localSaved = writePlayerProfile(profile.current);
      name.disabled = true;
      submit.disabled = true;
      status.textContent = es ? "Guardando…" : COPY.leaderboard.saving;
      if (document.activeElement === document.body || form.contains(document.activeElement))
        next.focus();
      void save(request, localSaved);
      return true;
    }

    async function save(submission: LeaderboardSubmissionInput, localSaved: boolean) {
      if (!ranked) {
        let entry: LeaderboardEntry;
        try {
          entry = await saveEscape(submission);
        } catch {
          if (form.onsubmit === onSubmit) {
            const failure = es ? "No se guardó el puntaje de " : "Score not saved for ";
            retry(failure + submission.playerName + " · " + score);
          }
          return;
        }
        if (form.onsubmit !== onSubmit) return;
        ranked = true;
        saved?.(entry);
        showRank(list, entry, [], es);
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
      if (!localSaved) {
        retry(
          es
            ? "Puntaje guardado. El navegador no guardó tu perfil."
            : "Score saved. Browser could not save your profile.",
        );
      } else {
        status.textContent = es ? "Clasificación · Puntaje guardado" : "Leaderboard · Score saved";
      }
    }

    function onSubmit(event: SubmitEvent) {
      event.preventDefault();
      send();
    }
    form.onsubmit = onSubmit;
    if (profile.current.name) send();
    else if (form.checkVisibility()) name.focus();

    // Only the intermediate map's Next map button also confirms a name.
    return function submitForNextMap() {
      if (form.onsubmit !== onSubmit || (!request && !send())) return false;
      close();
      return true;
    };
  }

  return { show, close };
}
