import { revealHud } from "./VitalsHud";
import { elements } from "./AppElements";
import { COPY } from "./copy";
import { projectPickupFeedback } from "./PickupFeedback";

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

let objectiveBannerTimer: ReturnType<typeof setTimeout> | null = null;
let objectiveFadeTimer: ReturnType<typeof setTimeout> | null = null;

/** Cancel the running hold and fade. */
export function clearObjectiveBannerTimers(): void {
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
  fadeMs = 1400,
): void {
  clearObjectiveBannerTimers();
  const el = elements.playObjective;
  el.hidden = false;
  el.textContent = text;
  el.dataset.state = state;
  el.classList.remove("is-fading");
  el.classList.add("is-visible");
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

/** Short line under the crosshair for loot and keys. */
export function showPickupFeedback(
  label: string,
  flags: Parameters<typeof projectPickupFeedback>[0] = {},
): void {
  const feedback = projectPickupFeedback(flags);
  if (!feedback.keyId) revealHud(elements.playProgress);
  elements.pickupFeedbackText.textContent = label;
  elements.pickupFeedbackKicker.textContent = COPY.pickup[feedback.kickerKey];
  elements.pickupFeedback.dataset.kind = feedback.kind;
  if (feedback.keyId) elements.pickupFeedback.dataset.key = feedback.keyId;
  else delete elements.pickupFeedback.dataset.key;
  elements.pickupFeedback.classList.add("is-active");
  pickupFeedbackAnimation?.cancel();
  // Reduced motion keeps the text on screen for the same time, without the slide.
  const still = { transform: "translate(-50%, 0)" };
  const reducedFrames = [
    { opacity: 0, ...still, offset: 0 },
    { opacity: 1, ...still, offset: 0.1 },
    { opacity: 1, ...still, offset: 0.8 },
    { opacity: 0, ...still, offset: 1 },
  ];
  const slideFrames = [
    { opacity: 0, transform: "translate(-50%, 22px)", offset: 0 },
    { opacity: 1, transform: "translate(-50%, -4px)", offset: 0.12 },
    { opacity: 1, transform: "translate(-50%, 0)", offset: 0.22 },
    { opacity: 1, transform: "translate(-50%, -6px)", offset: 0.72 },
    { opacity: 0, transform: "translate(-50%, -18px)", offset: 1 },
  ];
  pickupFeedbackAnimation = elements.pickupFeedback.animate(
    REDUCED_MOTION.matches ? reducedFrames : slideFrames,
    {
      // Let the slowest key (iron, 1144 ms) clear the view before its name appears.
      delay: feedback.kind === "key" ? 1200 : 0,
      duration: 1200,
      easing: "steps(10, end)",
      fill: "both",
    },
  );
  pickupFeedbackAnimation.addEventListener(
    "finish",
    () => elements.pickupFeedback.classList.remove("is-active"),
    { once: true },
  );
  if (feedback.restoreResolve) {
    elements.playVitals.classList.remove("is-restored");
    void elements.playVitals.offsetWidth;
    elements.playVitals.classList.add("is-restored");
  }
}
