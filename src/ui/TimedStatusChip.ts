/**
 * Timed utility HUD chips (time freeze, ward, pulse).
 * One owner for active flag, whole-second countdown, ISO duration, and urgent threshold.
 */

import { motionPreference } from "../game/MotionPreference";

export const TIMED_STATUS_URGENT_SECONDS = 3;
export const TIMED_STATUS_ACTIVE_EPSILON = 0.0001;

export interface TimedStatusDisplay {
  active: boolean;
  seconds: number;
  /** Only the final ten seconds are printed beside the icon. */
  label: string;
  /** HTML `<time datetime>` value such as `PT13S`. Empty when inactive. */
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
  const rounded = Math.ceil(seconds);
  return {
    active: true,
    seconds,
    label: rounded <= 10 ? `${rounded}s` : "",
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
  /** Words after the seconds, for screen readers, in the language of the moment. */
  ariaRemaining: () => string;
}

/**
 * The icon drains independently of the text countdown.
 * Call `reset()` when a run ends or a map rebinds.
 */
export class TimedStatusChip {
  private peak = 0;
  private lastSecond = 0;
  private lastSpent = -1;
  private lastActive: boolean | null = null;
  private lastUrgent: boolean | null = null;

  constructor(private readonly ports: TimedStatusChipPorts) {}

  reset(): void {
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
      this.peak = 0;
      this.lastSecond = 0;
      this.lastSpent = -1;
      return;
    }
    this.peak = Math.max(this.peak, display.seconds);
    const spent = Math.round(78 * (1 - display.seconds / this.peak));
    if (spent !== this.lastSpent) {
      elements.root.dataset.spent = spent + "%";
      this.lastSpent = spent;
    }
    const second = Math.ceil(display.seconds);
    if (second === this.lastSecond) return;
    this.lastSecond = second;
    elements.value.textContent = display.label;
    if ("dateTime" in elements.value) {
      elements.value.dateTime = display.dateTime;
    } else {
      elements.value.setAttribute("datetime", display.dateTime);
    }
    elements.value.setAttribute("aria-label", `${second}s ${ariaRemaining()}`);
    // Each of the last seconds lands as a beat. The number itself never waits.
    if (display.urgent && !motionPreference.matches)
      elements.value.animate?.([{ scale: 1.35 }, { scale: 1 }], {
        duration: 240,
        easing: "ease-out",
      });
  }
}
