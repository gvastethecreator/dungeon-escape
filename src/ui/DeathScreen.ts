import { mapLanguage } from "../systems/BiomeIdentity";
import { elements } from "./AppElements";
import { input } from "./Controls";
import { COPY } from "./copy";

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
    elements.endOverlay.inert = true;
    this.reveal = elements.endOverlay.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: 1950,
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
    input.update(delta);
    if (input.padButtonPressed) this.skip();
  }

  private skip(): void {
    if (Number(this.reveal?.currentTime) >= 350) this.finish();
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
    elements.deathScreen.hidden = true;
    elements.endOverlay.inert = false;
    window.removeEventListener("keydown", this.consume, true);
    window.removeEventListener("pointerdown", this.consume, true);
  }
}
