export const FIRE_LOS_REFRESH_SECONDS = 0.12;
export const FIRE_LOS_MAX_STALE_SECONDS = 0.28;
export const FIRE_LOS_CHECK_BUDGET = 6;

export interface FireLosCandidate {
  cutoffDistance: number;
  losAge: number;
}

/** Selects a bounded set of due fire LOS checks without allocating per frame. */
export class FireLosScheduler {
  private readonly selected: number[] = [];

  select(
    fires: readonly FireLosCandidate[],
    distances: ArrayLike<number>,
    delta: number,
  ): readonly number[] {
    this.selected.length = 0;
    for (let index = 0; index < fires.length; index += 1) {
      const fire = fires[index];
      if (!fire || (distances[index] ?? Number.POSITIVE_INFINITY) > fire.cutoffDistance + 7)
        continue;
      fire.losAge += delta;
      if (fire.losAge < FIRE_LOS_REFRESH_SECONDS) continue;
      const distance = distances[index] ?? Number.POSITIVE_INFINITY;
      const isStale = fire.losAge >= FIRE_LOS_MAX_STALE_SECONDS;
      let insertAt = this.selected.length;
      for (let slot = 0; slot < this.selected.length; slot += 1) {
        const otherIndex = this.selected[slot]!;
        const other = fires[otherIndex]!;
        const otherIsStale = other.losAge >= FIRE_LOS_MAX_STALE_SECONDS;
        if (
          (isStale && !otherIsStale) ||
          (isStale === otherIsStale &&
            (isStale
              ? fire.losAge > other.losAge
              : distance < (distances[otherIndex] ?? Number.POSITIVE_INFINITY)))
        ) {
          insertAt = slot;
          break;
        }
      }
      if (insertAt >= FIRE_LOS_CHECK_BUDGET) continue;
      const last = Math.min(this.selected.length, FIRE_LOS_CHECK_BUDGET - 1);
      for (let slot = last; slot > insertAt; slot -= 1) {
        this.selected[slot] = this.selected[slot - 1]!;
      }
      this.selected[insertAt] = index;
    }
    for (const index of this.selected) fires[index]!.losAge = 0;
    return this.selected;
  }
}
