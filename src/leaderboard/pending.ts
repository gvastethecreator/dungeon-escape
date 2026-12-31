import { COPY } from "../ui/copy";
import { submitLeaderboardEntry } from "./client";
import { parseLeaderboardSubmission, type LeaderboardSubmissionInput } from "./contract";

// Keep the original id across retries, including a lost response after INSERT.
const key = "dungeon-escape:pending-scores-v1";
function readPending(): LeaderboardSubmissionInput[] {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(records)) {
      return records.filter(
        (record) => record?.runSource === "campaign" && parseLeaderboardSubmission(record).ok,
      );
    }
  } catch {
    // The in-memory list still works when browser storage is unavailable.
  }
  return [];
}

const pending = new Map(readPending().map((entry) => [entry.runId, entry]));
const sending = new Set<string>();
let updateMenu: () => void = () => {};

function persist(): void {
  try {
    if (pending.size) localStorage.setItem(key, JSON.stringify([...pending.values()]));
    else localStorage.removeItem(key);
  } catch {
    // Keep the in-memory retry.
  }
  updateMenu();
}

/** Preserve a signed escape without starting a request during the exit walk. */
export function queueEscape(score: LeaderboardSubmissionInput) {
  pending.set(score.runId, score);
  persist();
}

export async function saveEscape(score: LeaderboardSubmissionInput) {
  sending.add(score.runId);
  const queued = pending.get(score.runId);
  if (queued) updateMenu();
  else queueEscape(score);
  try {
    const { entry } = await submitLeaderboardEntry(queued ?? score);
    pending.delete(score.runId);
    return entry;
  } finally {
    sending.delete(score.runId);
    persist();
  }
}

/** Leaving the results during a failed request must not strand that score. */
export function bindScoreRetry(button: HTMLButtonElement, refresh: () => Promise<void>): void {
  updateMenu = () => {
    button.hidden = pending.size === 0;
    button.disabled = sending.size > 0;
    button.textContent = button.disabled ? COPY.leaderboard.saving : COPY.leaderboard.pending;
  };
  button.onclick = async () => {
    const results = await Promise.allSettled([...pending.values()].map(saveEscape));
    if (results.some((result) => result.status === "fulfilled")) await refresh();
    if (pending.size === 0 && document.activeElement === document.body) {
      button.parentElement?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
    }
  };
  updateMenu();
}
