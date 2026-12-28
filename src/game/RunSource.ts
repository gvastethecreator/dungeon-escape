/**
 * Campaign runs (Start game / leaderboard replay) may enter the leaderboard.
 * Maps started from Undercroft or Map Tools never rank.
 */

export type RunSource = "campaign" | "custom";

export function isRunSource(value: unknown): value is RunSource {
  return value === "campaign" || value === "custom";
}

export function isLeaderboardEligible(source: RunSource): boolean {
  return source === "campaign";
}
