import { motionPreference } from "../game/MotionPreference";
import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { input } from "./Controls";
import { heart } from "./VitalsHud";
import { COPY } from "./copy";

const RESULT_DELAY_MS = 1950;

/** Keep the scene intact until the opaque result panel has faded over it. */
export class DeathScreen {
  private reveal: Animation | null = null;

  constructor(private readonly onFinish: () => void) {}

  get running(): boolean {
    return this.reveal !== null;
  }

  start(): void {
    input.setContext({ menuOpen: true, interactionInReach: false });
    elements.deathScreen.lang = mapLanguage;
    elements.deathScreen.querySelector("span")!.textContent = COPY.end.loseTitle.toUpperCase();
    elements.deathScreen.hidden = false;
    elements.deathScreen.append(elements.playVitals, elements.playLife);
    heart.finishLoss(0, motionPreference.matches);
    elements.endOverlay.inert = true;
    this.reveal = elements.endOverlay.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: RESULT_DELAY_MS,
      duration: 550,
      easing: "ease-in-out",
      fill: "backwards",
    });
    this.reveal.onfinish = this.finish;
    window.addEventListener("keydown", this.consume, true);
    window.addEventListener("pointerdown", this.consume, true);
  }

  private readonly consume = (event: KeyboardEvent | PointerEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skip();
  };

  step(delta: number): void {
    heart.finishLoss(delta, motionPreference.matches);
    input.update(delta);
    if (input.padButtonPressed) this.skip();
  }

  private skip(): void {
    const reveal = this.reveal;
    if (!reveal || Number(reveal.currentTime) < 350) return;
    // Skip the hold, keeping the current blend if the result is already coming in.
    reveal.currentTime = Math.max(Number(reveal.currentTime), RESULT_DELAY_MS);
    reveal.playbackRate = 4;
  }

  private readonly finish = () => {
    this.clear();
    this.onFinish();
  };

  clear(): void {
    if (!this.reveal) return;
    this.reveal.onfinish = null;
    this.reveal.cancel();
    this.reveal = null;
    elements.playHud.prepend(elements.playVitals, elements.playLife);
    elements.deathScreen.hidden = true;
    elements.endOverlay.inert = false;
    window.removeEventListener("keydown", this.consume, true);
    window.removeEventListener("pointerdown", this.consume, true);
  }
}
