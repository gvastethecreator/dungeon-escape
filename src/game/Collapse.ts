/**
 * Escape pressure: binding the fourth stone starts a cave-in clock. Reach the
 * portal before it runs out; after that the ceiling hits for COLLAPSE_DAMAGE
 * every COLLAPSE_PULSE_SECONDS until the player escapes or dies.
 */

export const COLLAPSE_BASE_SECONDS = 75;
/** Extra time for each floor still between the player and the portal floor. */
export const COLLAPSE_SECONDS_PER_FLOOR = 30;
/** Campaign stacks hold at most four floors. */
export const COLLAPSE_MAX_SECONDS = COLLAPSE_BASE_SECONDS + COLLAPSE_SECONDS_PER_FLOOR * 3;
export const COLLAPSE_DAMAGE = 10;
export const COLLAPSE_PULSE_SECONDS = 1;
/** The rumble starts climbing over the last minute. */
const URGENCY_WINDOW_SECONDS = 60;
const URGENCY_FLOOR = 0.15;

export interface CollapseState {
  active: boolean;
  remaining: number;
  /** Cave-in time banked since the clock hit zero, spent in damage pulses. */
  overdue: number;
}

export function createCollapseState(): CollapseState {
  return { active: false, remaining: 0, overdue: 0 };
}

export function resetCollapse(state: CollapseState): void {
  state.active = false;
  state.remaining = 0;
  state.overdue = 0;
}

export function collapseSecondsFor(floorsToPortal: number): number {
  const floors = Number.isFinite(floorsToPortal) ? Math.floor(floorsToPortal) : 0;
  return COLLAPSE_BASE_SECONDS + COLLAPSE_SECONDS_PER_FLOOR * Math.min(3, Math.max(0, floors));
}

/** Start the clock once per run. Returns false when it is already running. */
export function startCollapse(state: CollapseState, floorsToPortal: number): boolean {
  if (state.active) return false;
  state.active = true;
  state.remaining = collapseSecondsFor(floorsToPortal);
  state.overdue = 0;
  return true;
}

/** Resume a saved clock; `undefined` means the portal had not opened yet. */
export function restoreCollapse(state: CollapseState, remaining: number | undefined): void {
  resetCollapse(state);
  if (remaining === undefined || !Number.isFinite(remaining)) return;
  state.active = true;
  state.remaining = Math.min(COLLAPSE_MAX_SECONDS, Math.max(0, remaining));
}

/** Advance the clock. Returns the cave-in damage dealt this tick. */
export function tickCollapse(state: CollapseState, delta: number): number {
  if (!state.active) return 0;
  const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
  if (state.remaining > 0) {
    const left = state.remaining - dt;
    state.remaining = Math.max(0, left);
    if (left > 0) return 0;
    // The first stone falls the moment the clock hits zero.
    state.overdue += COLLAPSE_PULSE_SECONDS - left;
  } else {
    state.overdue += dt;
  }
  let damage = 0;
  while (state.overdue >= COLLAPSE_PULSE_SECONDS) {
    state.overdue -= COLLAPSE_PULSE_SECONDS;
    damage += COLLAPSE_DAMAGE;
  }
  return damage;
}

/** 0 before the portal opens; a low rumble, climbing to 1 as the clock runs out. */
export function collapseUrgency(state: Readonly<CollapseState>): number {
  if (!state.active) return 0;
  return Math.max(URGENCY_FLOOR, 1 - state.remaining / URGENCY_WINDOW_SECONDS);
}
