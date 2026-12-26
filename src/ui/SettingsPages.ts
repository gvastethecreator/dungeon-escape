import {
  INPUT_PROFILES,
  MENU_ACTIONS,
  PLAYER_ACTIONS,
  firstConnectedGamepad,
  menuActionLabel,
  playerActionLabel,
  type InputSettings,
  type InputProfile,
  type MenuAction,
  type PlayerAction,
} from "../input";
import { controls } from "./Controls";
import { setToggleValue } from "./toggleValue";

const profiles: Record<InputProfile, string> = {
  "keyboard-mouse": "Keyboard and mouse",
  trackpad: "Trackpad",
  "keyboard-only": "Keyboard only",
  gamepad: "Gamepad",
};
const actions: Record<PlayerAction | MenuAction, string> = {
  move: "Move",
  look: "Look",
  jump: "Jump / wall jump",
  run: "Run (hold)",
  slide: "Slide while running",
  dash: "Dash (movement direction)",
  interact: "Interact",
  fire: "Fire shotgun",
  snapTurnLeft: "Turn left 90°",
  snapTurnRight: "Turn right 90°",
  map: "Map",
  pause: "Pause",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  accept: "Select",
  back: "Back",
};

function showBindings<T extends PlayerAction | MenuAction>(
  list: HTMLElement,
  keys: readonly T[],
  binding: (action: T) => string | null,
) {
  list.replaceChildren();
  for (const key of keys) {
    const label = binding(key);
    if (!label) continue;
    const action = document.createElement("dt");
    const value = document.createElement("dd");
    action.textContent = actions[key];
    value.textContent = label;
    list.append(action, value);
  }
}

export function bindSettingsPages(
  syncSensitivity: () => void,
  setStatus: (message: string) => void,
) {
  const tabs = document.querySelectorAll<HTMLButtonElement>("[data-settings-page]");
  const profileGroup = document.querySelector<HTMLElement>(".control-profiles")!;
  const invert = document.querySelector<HTMLButtonElement>("#invert-y")!;
  const rumble = document.querySelector<HTMLButtonElement>("#rumble")!;
  const deadZone = document.querySelector<HTMLInputElement>("#stick-dead-zone")!;
  const deadZoneValue = document.querySelector<HTMLOutputElement>("#dead-zone-value")!;
  const playList = document.querySelector<HTMLElement>("#play-bindings")!;
  const menuList = document.querySelector<HTMLElement>("#menu-bindings")!;
  const buttons = INPUT_PROFILES.map((profile) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = profiles[profile];
    button.addEventListener("click", () => {
      save({ profile });
      syncProfile();
    });
    profileGroup.append(button);
    return button;
  });
  function save(change: Partial<InputSettings>) {
    if (!controls.write(change)) setStatus("Could not save settings.");
    syncValues();
  }
  function syncValues() {
    const settings = controls.read();
    setToggleValue(invert, settings.invertY, "ON", "OFF");
    setToggleValue(rumble, settings.rumble, "ON", "OFF");
    deadZone.value = String(Math.round(settings.stickDeadZone * 100));
    deadZoneValue.value = deadZone.value + "%";
  }
  function syncProfile() {
    const { profile } = controls.read();
    buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(INPUT_PROFILES[i] === profile)),
    );
    syncSensitivity();
    const pad = firstConnectedGamepad()?.id;
    showBindings(playList, PLAYER_ACTIONS, (action) =>
      playerActionLabel(action, profile, null, pad),
    );
    showBindings(menuList, MENU_ACTIONS, (action) => menuActionLabel(action, profile, null, pad));
  }
  invert.addEventListener("click", () => save({ invertY: !controls.read().invertY }));
  rumble.addEventListener("click", () => save({ rumble: !controls.read().rumble }));
  deadZone.addEventListener("input", () => save({ stickDeadZone: deadZone.valueAsNumber / 100 }));
  for (const tab of tabs)
    tab.addEventListener("click", () => {
      for (const other of tabs) {
        other.setAttribute("aria-pressed", String(other === tab));
        document.getElementById(other.getAttribute("aria-controls")!)!.hidden = other !== tab;
      }
      if (tab.dataset.settingsPage === "controls") syncProfile();
    });
  window.addEventListener("gamepadconnected", syncProfile);
  window.addEventListener("gamepaddisconnected", syncProfile);
  syncValues();
  syncProfile();
}
