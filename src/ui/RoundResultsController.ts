import { LeaderboardTimeoutError } from "../leaderboard/client";
import { compareLeaderboardScore } from "../leaderboard/comparison";
import type { LeaderboardEntry } from "../leaderboard/contract";
import { COPY } from "./copy";

export type RoundResultsState = {
  kind: "loading" | "ranked" | "empty" | "outside" | "unavailable" | "custom";
  rank: string;
};

export type RoundResultsPublisher = (state: RoundResultsState) => void;
export type RoundResultsLoader = (
  limit: number,
) => Promise<{ entries: readonly LeaderboardEntry[] }>;

/** Owns the asynchronous Hall comparison shown on the round-results screen. */
export class RoundResultsController {
  private sequence = 0;
  private savedRank: number | null = null;

  constructor(
    private readonly load: RoundResultsLoader,
    private readonly limit = 50,
  ) {}

  async begin(score: number, publish: RoundResultsPublisher): Promise<void> {
    const sequence = ++this.sequence;
    this.savedRank = null;
    publish({
      kind: "loading",
      rank: "…",
    });

    try {
      const response = await this.loadWithRetry(sequence);
      if (!response || sequence !== this.sequence) return;
      const comparison = compareLeaderboardScore(score, response.entries, this.limit);
      if (this.savedRank !== null) {
        publish(this.savedState(this.savedRank));
        return;
      }
      if (comparison.kind === "empty") {
        publish({
          kind: "empty",
          rank: COPY.leaderboard.projected(1),
        });
        return;
      }
      if (comparison.kind === "outside") {
        publish({
          kind: "outside",
          rank: COPY.leaderboard.outside(comparison.limit),
        });
        return;
      }
      publish({
        kind: "ranked",
        rank: COPY.leaderboard.projected(comparison.projectedRank),
      });
    } catch {
      if (sequence !== this.sequence) return;
      if (this.savedRank !== null) {
        publish(this.savedState(this.savedRank));
        return;
      }
      publish({
        kind: "unavailable",
        rank: "—",
      });
    }
  }

  save(rank: number, publish: RoundResultsPublisher): void {
    this.savedRank = rank;
    publish(this.savedState(rank));
  }

  showCustom(publish: RoundResultsPublisher): void {
    this.reset();
    publish({
      kind: "custom",
      rank: COPY.leaderboard.practice,
    });
  }

  reset(): void {
    this.sequence += 1;
    this.savedRank = null;
  }

  private async loadWithRetry(
    sequence: number,
  ): Promise<{ entries: readonly LeaderboardEntry[] } | null> {
    try {
      return await this.load(this.limit);
    } catch (error) {
      if (!(error instanceof LeaderboardTimeoutError)) throw error;
      if (sequence !== this.sequence) return null;
      return this.load(this.limit);
    }
  }

  private savedState(rank: number): RoundResultsState {
    return { kind: "ranked", rank: COPY.leaderboard.rank(rank) };
  }
}
