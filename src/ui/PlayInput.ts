/**
 * Keys and touch controls outside movement: pause, map, restart, modes and the prompt to
 * interact. Movement and look live in `FirstPersonController`.
 */
import type { GameAudio } from "../audio/GameAudio";
import type { FirstPersonController, PlayerAction } from "../player/FirstPersonController";
import { elements } from "./AppElements";
import { COPY } from "./copy";
import type { PauseSession } from "./PauseSession";

type Mode = "editor" | "debug" | "play";

export interface PlayInputPorts {
  audio: Pick<GameAudio, "unlock" | "setPaused">;
  controller: Pick<FirstPersonController, "getState" | "setVirtualAction">;
  pause: PauseSession;
  /** Live view of the page. */
  session: {
    readonly welcomeOpen: boolean;
    readonly engineMode: string;
    readonly mapExpanded: boolean;
  };
  devTools: boolean;
  closeEditorToolDrawers: () => boolean;
  toggleMap: (expanded?: boolean) => void;
  restartCurrentMap: () => void;
  rebuild: () => void;
  setEngineMode: (mode: Mode) => void;
  setStatus: (text: string) => void;
}

export function bindPlayInput(ports: PlayInputPorts): void {
  const { audio, controller, pause, session } = ports;

  function activateInteractionPrompt(): void {
    void audio.unlock();
    pause.touchActive = true;
    audio.setPaused(false);
    pause.interactQueued = true;
  }
  elements.interactionPrompt.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    activateInteractionPrompt();
  });
  elements.interactionPrompt.addEventListener("click", (event) => {
    if (event.detail === 0) activateInteractionPrompt();
  });

  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    // Escape always owns pause, including while a range input has focus.
    const isEscape = event.key === "Escape" || event.code === "Escape";
    if (
      !session.welcomeOpen &&
      isEscape &&
      session.engineMode !== "play" &&
      ports.closeEditorToolDrawers()
    ) {
      event.preventDefault();
      return;
    }
    if (!session.welcomeOpen && isEscape && session.engineMode === "play") {
      event.preventDefault();
      if (elements.displayPostFxLab.open) {
        pause.setDisplayLabOpen(false);
        return;
      }
      if (session.mapExpanded) {
        ports.toggleMap(false);
        return;
      }
      if (pause.open) {
        // Some browsers emit pointerlockchange before keydown for the same Escape.
        // The callback already opened the panel, so keep it open for this event.
        if (pause.openedByPointerUnlock) {
          pause.openedByPointerUnlock = false;
          return;
        }
        if (elements.shell.dataset.pausePane === "settings") {
          pause.setPane("menu");
          return;
        }
        pause.resume();
        // Escape often cannot re-lock; leave a clear click-to-continue cue.
        if (!controller.getState().locked && !pause.touchActive) {
          ports.setStatus(COPY.status.pointerFailed);
        }
      } else if (pause.suppressOnUnlock) {
        // Mid resume-pending (options closed, not locked): Escape re-opens pause.
        pause.suppressOnUnlock = false;
        pause.setOpen(true, "escape");
      } else {
        // Open immediately. Pointer-lock release is a follow-up concern and must
        // not decide whether the options panel is visible.
        pause.setOpen(true, "escape");
      }
      return;
    }
    if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select"))
      return;
    if (session.welcomeOpen) return;
    if (event.code === "KeyL" && session.engineMode === "play" && ports.devTools && !pause.open) {
      event.preventDefault();
      pause.setDisplayLabOpen(!elements.displayPostFxLab.open);
      return;
    }
    if (event.code === "KeyM") {
      event.preventDefault();
      ports.toggleMap();
    }
    if (event.code === "KeyR" && (session.engineMode !== "play" || pause.open)) {
      event.preventDefault();
      if (session.engineMode === "play" && pause.open) ports.restartCurrentMap();
      else ports.rebuild();
    }
    if (event.code === "Digit1") ports.setEngineMode("editor");
    if (event.code === "Digit2") ports.setEngineMode("debug");
    if (event.code === "Digit3") ports.setEngineMode("play");
  });

  elements.touchButtons.forEach((button) => {
    const action = button.dataset.move as PlayerAction | undefined;
    if (!action) return;
    const release = (): void => controller.setVirtualAction(action, false);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      void audio.unlock();
      pause.touchActive = true;
      audio.setPaused(false);
      button.setPointerCapture(event.pointerId);
      controller.setVirtualAction(action, true);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });
  elements.touchPause.addEventListener("click", () => pause.pauseTouch());
}
