import { motionPreference } from "../game/MotionPreference";
import { elements } from "./AppElements";
import { COPY, lootName } from "./copy";
import { say } from "./Motion";
import { projectPickupFeedback } from "./PickupFeedback";

let arrival: Animation | undefined;
let objectiveBannerTimer: ReturnType<typeof setTimeout> | null = null;
let objectiveFadeTimer: ReturnType<typeof setTimeout> | null = null;

export function hideObjectiveBanner(): void {
  clearObjectiveBannerTimers();
  elements.playObjective.hidden = true;
  elements.playObjective.classList.remove("is-visible", "is-fading");
}

function clearObjectiveBannerTimers(): void {
  arrival?.cancel();
  clearHold();
}

function clearHold(): void {
  if (objectiveBannerTimer !== null) {
    clearTimeout(objectiveBannerTimer);
    objectiveBannerTimer = null;
  }
  if (objectiveFadeTimer !== null) {
    clearTimeout(objectiveFadeTimer);
    objectiveFadeTimer = null;
  }
}

/**
 * Show a centered objective line, hold, then fade out.
 * Used for run intro and gate-open beat.
 */
export function showObjectiveBanner(
  text: string,
  state: "hunt" | "gate" | "escaped" = "hunt",
  holdMs = 3200,
  fadeMs = 220,
): void {
  const visible = elements.playObjective.classList.contains("is-visible");
  if (visible) clearHold();
  else clearObjectiveBannerTimers();
  const el = elements.playObjective;
  el.hidden = false;
  if (visible) say(el, text);
  else el.textContent = text;
  el.dataset.state = state;
  el.classList.remove("is-fading");
  el.classList.add("is-visible");
  if (!visible)
    arrival = el.animate(
      [
        { opacity: 0, translate: motionPreference.matches ? "none" : "0 -6px" },
        { opacity: 1, translate: "none" },
      ],
      { duration: 180, easing: "ease-out" },
    );
  objectiveBannerTimer = setTimeout(() => {
    el.classList.add("is-fading");
    el.classList.remove("is-visible");
    objectiveFadeTimer = setTimeout(() => {
      el.hidden = true;
      el.classList.remove("is-fading");
      objectiveFadeTimer = null;
    }, fadeMs);
    objectiveBannerTimer = null;
  }, holdMs);
}

let pickupFeedbackAnimation: Animation | null = null;

/** Short line for loot and keys. */
export function showPickupFeedback(
  label: string,
  flags: Parameters<typeof projectPickupFeedback>[0] = {},
): void {
  const feedback = projectPickupFeedback(flags);
  const shown = elements.pickupFeedback.classList.contains("is-active");
  const write = shown ? say : (el: HTMLElement, text: string) => (el.textContent = text);
  write(elements.pickupFeedbackText, lootName(feedback.kind, label));
  write(elements.pickupFeedbackKicker, COPY.pickup[feedback.kickerKey]);
  elements.pickupFeedback.dataset.kind = feedback.kind;
  if (feedback.keyId) elements.pickupFeedback.dataset.key = feedback.keyId;
  else delete elements.pickupFeedback.dataset.key;
  // Extend a running hold. Reverse a departing fade from its current opacity.
  const progress = pickupFeedbackAnimation?.effect?.getComputedTiming().progress ?? 1;
  if (pickupFeedbackAnimation && progress <= 0.8) {
    if (progress > 0.1) pickupFeedbackAnimation.currentTime = 150;
    return;
  }
  elements.pickupFeedback.classList.add("is-active");
  pickupFeedbackAnimation?.cancel();
  // Reduced motion keeps the text on screen for the same time, without the slide.
  pickupFeedbackAnimation = elements.pickupFeedback.animate(
    [
      {
        opacity: (1 - progress) / 0.2,
        translate: motionPreference.matches || progress < 1 ? "none" : "0 6px",
      },
      { opacity: 1, translate: "none", offset: 0.1 },
      { opacity: 1, offset: 0.8 },
      { opacity: 0 },
    ],
    { duration: 1500, fill: "both" },
  );
  pickupFeedbackAnimation.addEventListener(
    "finish",
    (event) => {
      if (event.target === pickupFeedbackAnimation)
        elements.pickupFeedback.classList.remove("is-active");
    },
    { once: true },
  );
}
