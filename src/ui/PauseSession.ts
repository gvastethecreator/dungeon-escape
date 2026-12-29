/**
 * Pause and resume: the pause panel, the pointer lock that opens it, the touch session
 * and the CRT lab, which also stops the game.
 */
import type { GameAudio } from "../audio/GameAudio";
import type { FirstPersonController } from "../player/FirstPersonController";
import { input } from "./Controls";
import { elements } from "./AppElements";
import { mountSettings } from "./SettingsPages";
import { enterPieces, leavePieces, say, turnPane } from "./Motion";
import { COPY } from "./copy";

export interface PauseSessionPorts {
  audio: Pick<GameAudio, "setPaused" | "setPauseMusic" | "unlock">;
  controller: Pick<
    FirstPersonController,
    "getState" | "releasePointerLock" | "requestPointerLock" | "setEnabled"
  >;
  devTools: boolean;
  /** Live view of the run. */
  run: {
    readonly engineMode: string;
    readonly playing: boolean;
    /** Biome name over the panel title. */
    readonly kicker: string;
  };
  ledger: () => string;
  canEnablePlayController: () => boolean;
  syncDisplayLab: () => void;
  setStatus: (text: string) => void;
}

export class PauseSession {
  /** The pause panel is on screen. */
  open = false;
  touchActive = false;
  padActive = false;

  get pointerFree(): boolean {
    return this.touchActive || this.padActive || input.getSettings().profile === "keyboard-only";
  }
  /**
   * Pointer-lock browsers can deliver `pointerlockchange` before the Escape
   * keydown. Keep that same Escape from immediately closing the panel again.
   */
  openedByPointerUnlock = false;
  /**
   * After RESUME / Escape-close, browsers often reject requestPointerLock when the
   * activation key was Escape (same key that exits lock). Do not reopen the pause
   * panel on that failed unlock; keep the scene click path as the retry.
   */
  suppressOnUnlock = false;
  private guardToken = 0;
  private resumeWithTouch = false;

  constructor(private readonly ports: PauseSessionPorts) {}

  onLockChange(locked: boolean, message: string): void {
    const { audio, run, setStatus } = this.ports;
    if (locked) this.padActive = false;
    const hasActivePlayInput = locked || this.pointerFree;
    audio.setPaused(
      !hasActivePlayInput ||
        run.engineMode !== "play" ||
        this.open ||
        elements.displayPostFxLab.open,
    );
    // ESC releases pointer lock → open options in play.
    // Pointer lock can fail on touch browsers. Keep an armed touch session in
    // play instead of reopening the pause panel over its controls.
    if (locked) {
      this.suppressOnUnlock = false;
      this.setOpen(false);
    } else if (
      !hasActivePlayInput &&
      !this.open &&
      run.engineMode === "play" &&
      run.playing &&
      !this.suppressOnUnlock
    ) {
      this.setOpen(true, "pointer-unlock");
    } else if (
      this.suppressOnUnlock &&
      run.engineMode === "play" &&
      !elements.displayPostFxLab.open
    ) {
      // Intentional resume failed to re-lock (common after Escape). Stay unpaused
      // in the options sense; click the scene to capture the pointer again.
      setStatus(COPY.status.pointerFailed);
    }
    if (!(this.suppressOnUnlock && !locked)) setStatus(message);
  }

  setPane(pane: "menu" | "settings", restoreFocus = true): void {
    const turn = () => {
      elements.shell.dataset.pausePane = pane;
      elements.optionsSettings.setAttribute("aria-expanded", String(pane === "settings"));
    };
    const { optionsCard: card, optionsTitle: title } = elements;
    if (restoreFocus && this.open && this.ports.run.engineMode === "play")
      turnPane(
        card,
        pane === "menu" ? "back" : "deeper",
        [
          ...card.querySelectorAll<HTMLElement>(
            ".options-kicker, .options-ledger, .pause-commands, #options-settings-back, #pause-settings",
          ),
        ],
        turn,
        [title],
      );
    else turn();
    if (this.ports.run.engineMode !== "play") return;
    if (pane === "settings") {
      say(title, COPY.pause.settings);
      if (restoreFocus)
        elements.optionsCard
          .querySelector<HTMLButtonElement>('[data-settings-page][aria-pressed="true"]')!
          .focus();
      return;
    }
    if (this.open) {
      say(title, COPY.pause.title);
      elements.optionsLedger.textContent = this.ports.ledger();
      elements.optionsKicker.textContent = this.ports.run.kicker;
    }
    if (restoreFocus && this.open) elements.optionsSettings.focus();
  }

  setOpen(open: boolean, source: "manual" | "pointer-unlock" | "escape" = "manual"): void {
    const { audio, controller, run } = this.ports;
    this.guardToken += 1;
    this.openedByPointerUnlock = false;
    if (run.engineMode !== "play") {
      // Creation/Debug always show the docked tools shell.
      mountSettings(false);
      this.open = false;
      this.suppressOnUnlock = false;
      this.setPane("menu", false);
      elements.shell.classList.remove("options-open");
      elements.optionsMenu.inert = false;
      elements.optionsMenu.hidden = false;
      elements.optionsCard.setAttribute("role", "region");
      elements.optionsCard.removeAttribute("aria-modal");
      elements.optionsTitle.textContent = run.engineMode === "debug" ? "Debug" : "Creation";
      return;
    }
    if (run.playing && this.open !== open) audio.setPauseMusic(open);
    if (this.open !== open && !open) leavePieces([elements.optionsCard], "deeper");
    const opening = open && !this.open;
    // The docked editor shares this host. Only animate an actual pause exit.
    elements.optionsMenu.classList.toggle("is-closing", this.open && !open);
    this.open = open;
    if (open !== input.menuOpen) input.setContext({ menuOpen: open, interactionInReach: false });
    if (open && elements.displayPostFxLab.open) this.setDisplayLabOpen(false, false);
    if (open) this.suppressOnUnlock = false;
    if (open && source === "pointer-unlock") {
      this.openedByPointerUnlock = true;
      const guardToken = this.guardToken;
      window.requestAnimationFrame(() => {
        if (this.guardToken === guardToken) this.openedByPointerUnlock = false;
      });
    }
    elements.shell.classList.toggle("options-open", open);
    elements.optionsMenu.inert = !open;
    elements.optionsMenu.hidden = !open;
    elements.optionsCard.setAttribute("role", "dialog");
    elements.optionsCard.setAttribute("aria-modal", "true");
    // Keep the outgoing buttons and title intact during the fade.
    if (open) {
      mountSettings(false);
      this.setPane("menu", false);
      if (opening) enterPieces([elements.optionsCard], "deeper");
      controller.setEnabled(false);
      controller.releasePointerLock();
      audio.setPaused(true);
      // The released pointer appears over the panel. Wait for it to move.
      document.documentElement.toggleAttribute("data-navigating", true);
      elements.optionsResume.focus();
    } else {
      // Pause and the CRT Lab can both leave the controller disabled. Re-arm it
      // before any caller attempts pointer lock; requestPointerLock intentionally
      // no-ops while disabled.
      controller.setEnabled(this.ports.canEnablePlayController());
      audio.setPaused(
        elements.displayPostFxLab.open || (!controller.getState().locked && !this.pointerFree),
      );
    }
  }

  setDisplayLabOpen(open: boolean, restoreFocus = true): void {
    const { audio, controller, devTools, run, setStatus } = this.ports;
    const nextOpen = devTools && run.engineMode === "play" && open;
    elements.displayPostFxLab.open = nextOpen;
    elements.shell.dataset.displayLabOpen = String(nextOpen);

    if (nextOpen) {
      if (this.open) this.setOpen(false);
      this.suppressOnUnlock = true;
      this.clearTouch();
      input.setContext({ menuOpen: true });
      controller.setEnabled(false);
      controller.releasePointerLock();
      audio.setPaused(true);
      this.ports.syncDisplayLab();
      window.requestAnimationFrame(() => elements.displayPostFxPreset.focus());
      setStatus("CRT Lab live · gameplay paused while tuning.");
      return;
    }

    controller.setEnabled(this.ports.canEnablePlayController());
    audio.setPaused(!controller.getState().locked && !this.pointerFree);
    if (restoreFocus) elements.scene.focus();
    if (restoreFocus && run.engineMode === "play" && !this.pointerFree) {
      // Closing from the Lab summary or keyboard is a user gesture, so resume
      // immediately where the browser permits it. Escape may still be rejected;
      // the enabled controller keeps the following scene click as a valid retry.
      controller.requestPointerLock();
      if (!controller.getState().locked) setStatus("CRT Lab closed. Click the scene to continue.");
    }
  }

  resume(): void {
    const { audio, controller, run } = this.ports;
    const useTouchControls = this.resumeWithTouch;
    this.resumeWithTouch = false;
    // Escape (and some browsers) refuse pointer lock on the same key that exits
    // lock. Suppress auto-pause-on-unlock so the panel stays closed; scene click
    // re-locks. Successful lock clears the flag in onLockChange.
    this.suppressOnUnlock = true;
    if (useTouchControls) this.touchActive = true;
    this.setOpen(false);
    elements.scene.focus();
    void audio.unlock();
    if (this.pointerFree) {
      this.suppressOnUnlock = false;
      return;
    }
    if (run.engineMode === "play" && run.playing) controller.requestPointerLock();
  }

  clearTouch(): void {
    input.releaseAll();
    this.touchActive = false;
  }

  /** The run stops or starts again: the next resume does not return to touch controls. */
  endTouch(): void {
    this.clearTouch();
    this.padActive = false;
    this.resumeWithTouch = false;
  }

  /** The pause button of the touch controls. */
  pauseTouch(): void {
    if (this.ports.run.engineMode !== "play" || !this.ports.run.playing) return;
    this.clearTouch();
    this.resumeWithTouch = true;
    this.setOpen(true);
  }
}
