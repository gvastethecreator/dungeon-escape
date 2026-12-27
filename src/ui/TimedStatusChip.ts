/**
 * Timed utility HUD chips (time freeze, ward, pulse).
 * One owner for active flag, 0.1s display latch, ISO duration, and urgent threshold.
 */

export const TIMED_STATUS_URGENT_SECONDS = 3;
export const TIMED_STATUS_ACTIVE_EPSILON = 0.0001;

export interface TimedStatusDisplay {
  active: boolean;
  seconds: number;
  /** Human label such as `12.3s`. Empty when inactive. */
  label: string;
  /** HTML `<time datetime>` value such as `PT12.3S`. Empty when inactive. */
  dateTime: string;
  urgent: boolean;
}

/** Format remaining seconds for a utility chip. */
export function formatTimedStatusSeconds(remaining: number): TimedStatusDisplay {
  const seconds = Math.max(0, Number.isFinite(remaining) ? remaining : 0);
  const active = seconds > TIMED_STATUS_ACTIVE_EPSILON;
  if (!active) {
    return { active: false, seconds: 0, label: "", dateTime: "", urgent: false };
  }
  const rounded = seconds.toFixed(1);
  return {
    active: true,
    seconds,
    label: `${rounded}s`,
    dateTime: `PT${rounded}S`,
    urgent: seconds <= TIMED_STATUS_URGENT_SECONDS,
  };
}

export interface TimedStatusChipElements {
  root: HTMLElement;
  value: HTMLElement & { dateTime?: string };
}

export interface TimedStatusChipPorts {
  elements: TimedStatusChipElements;
  /** Shell dataset key written as `"true"` / `"false"`. */
  shellDatasetKey: string;
  shell: HTMLElement;
  /** e.g. "time freeze remaining" → aria `${label} time freeze remaining`. */
  ariaRemaining: string;
}

/**
 * Latch that skips DOM writes when the 0.1s label is unchanged.
 * Call `reset()` when a run ends or a map rebinds.
 */
export class TimedStatusChip {
  private peak = 0;
  private lastLabel = "";
  private lastActive: boolean | null = null;
  private lastUrgent: boolean | null = null;

  constructor(private readonly ports: TimedStatusChipPorts) {}

  reset(): void {
    this.lastLabel = "";
    this.lastActive = null;
    this.lastUrgent = null;
    this.sync(0);
  }

  sync(remaining: number): void {
    const display = formatTimedStatusSeconds(remaining);
    const { elements, shell, shellDatasetKey, ariaRemaining } = this.ports;
    if (this.lastActive !== display.active) {
      this.lastActive = display.active;
      elements.root.hidden = !display.active;
      shell.dataset[shellDatasetKey] = display.active ? "true" : "false";
    }
    if (this.lastUrgent !== display.urgent) {
      this.lastUrgent = display.urgent;
      elements.root.toggleAttribute("data-urgent", display.urgent);
    }
    if (!display.active) {
      this.lastLabel = "";
      return;
    }
    if (display.label === this.lastLabel) return;
    this.peak = Math.max(this.lastLabel ? this.peak : 0, remaining);
    elements.root.dataset.spent = Math.round(78 * (1 - remaining / this.peak)) + "%";
    this.lastLabel = display.label;
    elements.value.textContent = display.label;
    if ("dateTime" in elements.value) {
      elements.value.dateTime = display.dateTime;
    } else {
      elements.value.setAttribute("datetime", display.dateTime);
    }
    elements.value.setAttribute("aria-label", `${display.label} ${ariaRemaining}`);
  }
}
