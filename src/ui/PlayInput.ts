import { actionNames, movementAction } from "../input/actionNames";
import { bindDomInput, type InputFrame, type Shortcut, type TouchAction } from "../input";
import { controls, input } from "./Controls";
import { navigateMenu, wrapMenuTab } from "./MenuInput";
import type { GameAudio } from "../audio/GameAudio";
import { elements } from "./AppElements";
import type { PauseSession } from "./PauseSession";

type Mode = "editor" | "debug" | "play";

export interface PlayInputPorts {
  audio: Pick<GameAudio, "unlock" | "setPaused">;
  pause: PauseSession;
  /** Live view of the page. */
  session: {
    readonly welcomeOpen: boolean;
    readonly engineMode: string;
    readonly mapExpanded: boolean;
    readonly playable: boolean;
    readonly rebuilding: boolean;
  };
  devTools: boolean;
  closeEditorToolDrawers: () => boolean;
  toggleMap: (expanded?: boolean) => void;
  restartCurrentMap: () => void;
  rebuild: () => void;
  setEngineMode: (mode: Mode) => void;
}

export function bindPlayInput(ports: PlayInputPorts) {
  const { audio, pause, session } = ports;

  function shortcut(action: Shortcut): boolean {
    if (session.welcomeOpen || session.rebuilding) return false;
    const playing = session.engineMode === "play";
    switch (action) {
      case "escape":
        return !playing && ports.closeEditorToolDrawers();
      case "lab":
        if (!playing || !ports.devTools || pause.open) return false;
        pause.setDisplayLabOpen(!elements.displayPostFxLab.open);
        break;
      case "restart":
        if (!playing) ports.rebuild();
        else if (pause.open) ports.restartCurrentMap();
        else return false;
        break;
      default:
        if (!ports.devTools) return false;
        ports.setEngineMode(action);
    }
    return true;
  }

  function back(): void {
    if (elements.displayPostFxLab.open) {
      pause.setDisplayLabOpen(false);
    } else if (!elements.endOverlay.hidden) {
      elements.endHome.click();
    } else if (pause.open) {
      if (ports.closeEditorToolDrawers()) return;
      if (pause.openedByPointerUnlock) return;
      if (elements.shell.dataset.pausePane === "settings") {
        const advanced = elements.optionsCard.querySelector<HTMLButtonElement>(
          '#control-settings:not([hidden]) #control-advanced[aria-expanded="true"]',
        );
        if (advanced) {
          advanced.click();
          advanced.focus();
        } else pause.setPane("menu");
      } else pause.resume();
    } else if (session.mapExpanded) {
      ports.toggleMap(false);
    } else if (session.playable) {
      pause.setOpen(true, "escape");
    }
  }

  function activeMenu() {
    return elements.displayPostFxLab.open
      ? elements.displayPostFxLab
      : pause.open
        ? elements.optionsCard
        : !elements.endOverlay.hidden
          ? elements.endOverlay
          : null;
  }
  function wrapTab(event: KeyboardEvent) {
    const menu = activeMenu();
    if (menu) wrapMenuTab(event, menu);
  }
  document.addEventListener("keydown", wrapTab);
  let lastDevice: InputFrame["activeDevice"] | undefined;
  let lastPad = "";
  let lastProfile = controls.read().profile;
  function update(delta: number): InputFrame | null {
    const menuOpen = !session.playable;
    if (menuOpen !== input.menuOpen) {
      input.setContext({ menuOpen, interactionInReach: false });
    }
    const frame = input.update(delta);
    if (
      frame.activeDevice !== lastDevice ||
      frame.gamepadId !== lastPad ||
      controls.read().profile !== lastProfile
    ) {
      lastDevice = frame.activeDevice;
      lastPad = frame.gamepadId;
      lastProfile = controls.read().profile;
      syncControlLabels(session.mapExpanded);
    }
    if (session.rebuilding) {
      if (padWasConnected && !frame.gamepadConnected) {
        pause.padActive = false;
        pauseAfterRebuild = true;
      }
      padWasConnected = frame.gamepadConnected;
      return null;
    }
    if (input.usingPad && !pause.padActive) {
      pause.padActive = true;
      if (session.playable) audio.setPaused(false);
    }
    if (!frame.gamepadConnected) pause.padActive = false;
    if (frame.actions.pause.pressed && padWasConnected && !frame.gamepadConnected) {
      ports.toggleMap(false);
      pause.setOpen(true);
    } else if (frame.menu.back.pressed || frame.actions.pause.pressed) {
      back();
    } else if (menuOpen) {
      const root = activeMenu();
      if (root) navigateMenu(root, frame.menu);
    } else if (frame.actions.map.pressed) ports.toggleMap();
    padWasConnected = frame.gamepadConnected;
    return menuOpen || !session.playable ? null : frame;
  }
  let padWasConnected = false;
  let pauseAfterRebuild = false;

  function activateInteractionPrompt(): void {
    void audio.unlock();
    pause.touchActive = true;
    audio.setPaused(false);
    input.setTouch("interact", true);
    input.setTouch("interact", false);
  }
  elements.interactionPrompt.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    activateInteractionPrompt();
  });
  elements.interactionPrompt.addEventListener("click", (event) => {
    if (event.detail === 0) activateInteractionPrompt();
  });

  elements.touchButtons.forEach((button) => {
    const action = button.dataset.move as TouchAction | undefined;
    if (!action) return;
    const release = (): void => input.setTouch(action, false);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      void audio.unlock();
      pause.touchActive = true;
      audio.setPaused(false);
      if (event.isTrusted) button.setPointerCapture(event.pointerId);
      input.setTouch(action, true);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });
  elements.touchPause.addEventListener("click", () => pause.pauseTouch());
  const loseFocus = () => {
    if (session.rebuilding) pauseAfterRebuild = true;
    else if (session.playable) pause.setOpen(true);
  };
  window.addEventListener("blur", loseFocus);
  const unbind = bindDomInput(elements.scene, input, shortcut);
  return {
    update,
    finishRebuild() {
      if (pauseAfterRebuild && session.playable) pause.setOpen(true);
      pauseAfterRebuild = false;
    },
    dispose() {
      unbind();
      document.removeEventListener("keydown", wrapTab);
      window.removeEventListener("blur", loseFocus);
    },
  };
}

export function syncControlLabels(mapExpanded: boolean): void {
  const action = actionNames[movementAction];
  const movement = document.getElementById("movement-name")!;
  movement.textContent =
    controls.actionLabel("run") +
    " " +
    actionNames.run +
    " · " +
    controls.actionLabel(movementAction)?.replaceAll(" / ", "/") +
    " " +
    action;
  const description = `${controls.actionLabel("dash")} · Hold to crouch · Dash and slide share a charge`;
  elements.dashMeter.setAttribute("aria-label", description);
  elements.dashMeter.title = description;
  document.querySelector<HTMLElement>(".touch-look [data-move=dash]")!.textContent =
    actionNames.dash;
  const map = controls.actionLabel("map")!;
  elements.mapToggle.textContent = map;
  elements.mapToggle.title = (mapExpanded ? "Shrink map (" : "Expand map (") + map + ")";
  const key = elements.interactionPrompt.querySelector(".interaction-prompt__fine");
  if (key) key.textContent = controls.actionLabel("interact")!.split(" / ")[0];
  for (const button of [elements.optionsResume, elements.optionsSettingsBack]) {
    const hint = button.querySelector("kbd");
    if (hint) hint.textContent = controls.menuLabel("back");
  }
  const restart = elements.optionsRestart.querySelector("kbd");
  if (restart) restart.hidden = input.usingPad;
}
