import { LEADERBOARD_PORTRAIT_COUNT, portraitForIndex } from "../leaderboard/portraits";

/** Keeps avatar preview and keyboard/click navigation identical in both hosts. */
export class ProfileAvatarControl {
  private index = 0;

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly image: HTMLImageElement,
    onChange: (index: number) => void,
    signal?: AbortSignal,
  ) {
    const step = (direction: number) => {
      this.setIndex(this.index + direction);
      onChange(this.index);
    };
    button.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
    button.addEventListener("click", (event) => step(event.shiftKey ? -1 : 1), { signal });
    button.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        step(event.key === "ArrowLeft" ? -1 : 1);
      },
      { signal },
    );
  }

  setIndex(index: number): void {
    this.index =
      ((index % LEADERBOARD_PORTRAIT_COUNT) + LEADERBOARD_PORTRAIT_COUNT) %
      LEADERBOARD_PORTRAIT_COUNT;
    const portrait = portraitForIndex(this.index);
    this.image.src = portrait.src;
    this.image.alt = portrait.title;
    this.button.setAttribute(
      "aria-label",
      `Change avatar, ${portrait.title} (${this.index + 1} of ${LEADERBOARD_PORTRAIT_COUNT})`,
    );
    this.button.title = "Change avatar. Use Left and Right arrows, or Shift-click to go back.";
  }
}
