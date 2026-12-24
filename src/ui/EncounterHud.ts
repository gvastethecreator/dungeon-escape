import type { EncounterEvent, EncounterStatus } from "../game/EncounterDirector";
import { COPY } from "./copy";

export interface EncounterHudElements {
  root: HTMLElement;
  title: HTMLElement;
  detail: HTMLElement;
}

/** Name, wave and remaining enemies of the running set piece, plus its banners. */
export class EncounterHud {
  private key = "";

  constructor(
    private readonly elements: EncounterHudElements,
    private readonly showBanner: (text: string, holdMs: number) => void,
  ) {}

  announce(event: EncounterEvent | null): void {
    if (event?.kind === "arena-start") {
      this.showBanner(COPY.encounter.arenaStart(event.waves), 1800);
    } else if (event?.kind === "arena-clear") {
      this.showBanner(COPY.encounter.arenaClear, 2000);
    } else if (event?.kind === "ambush") {
      this.showBanner(COPY.encounter.ambush, 1600);
    }
  }

  sync(status: Readonly<EncounterStatus> | null): void {
    const key = status?.active
      ? `${status.kind}:${status.wave}/${status.waves}:${status.alive}`
      : "";
    if (key === this.key) return;
    this.key = key;
    this.elements.root.hidden = key === "";
    if (!status?.active) return;
    const { title, detail } = this.elements;
    title.textContent =
      status.kind === "arena"
        ? COPY.encounter.wave(status.wave, status.waves)
        : COPY.encounter.ambushLabel;
    detail.textContent = COPY.encounter.alive(status.alive);
  }
}
