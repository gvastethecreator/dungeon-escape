import type {
  LeaderboardCreateResponse,
  LeaderboardErrorResponse,
  LeaderboardListResponse,
  LeaderboardSubmissionInput,
} from "./contract";

export class LeaderboardTimeoutError extends Error {
  constructor() {
    super("Leaderboard request timed out.");
    this.name = "LeaderboardTimeoutError";
  }
}

const LEADERBOARD_ENDPOINT = "/api/leaderboard";

async function responseError(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as LeaderboardErrorResponse;
    if (body.error?.message) return new Error(body.error.message);
  } catch {
    // Use stable fallback below when an upstream proxy returns HTML or no body.
  }
  return new Error(`Leaderboard request failed (${response.status}).`);
}

async function fetchLeaderboardJson<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
    });
    if (!response.ok) throw await responseError(response);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new LeaderboardTimeoutError();
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export function loadLeaderboard(limit = 8): Promise<LeaderboardListResponse> {
  return fetchLeaderboardJson(`${LEADERBOARD_ENDPOINT}?limit=${encodeURIComponent(limit)}`);
}

export async function submitLeaderboardEntry(
  submission: LeaderboardSubmissionInput,
): Promise<LeaderboardCreateResponse> {
  const result = await fetchLeaderboardJson<LeaderboardCreateResponse>(LEADERBOARD_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submission),
  });
  // A list response cannot acknowledge a saved run. Keep it queued for retry.
  const entry = result?.entry;
  if (
    entry?.runId !== submission.runId ||
    !Number.isSafeInteger(entry.rank) ||
    entry.rank < 1 ||
    !Number.isSafeInteger(entry.score) ||
    entry.score < 1
  ) {
    throw new Error("Leaderboard did not confirm the submitted run.");
  }
  return result;
}
