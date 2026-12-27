import { bindingName } from "../input/actionNames";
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
import { turnPanel } from "./Threshold";
import { controls } from "./Controls";
import { setToggleValue } from "./toggleValue";

const profiles: Record<InputProfile, string> = {
  "keyboard-mouse": "Keyboard and mouse",
  trackpad: "Trackpad",
  "keyboard-only": "Keyboard only",
  gamepad: "Gamepad",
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
    action.textContent = bindingName(key);
    for (const part of label.split(" / ")) {
      if (value.childNodes.length) value.append(" / ");
      const cap = document.createElement("kbd");
      cap.textContent = part;
      cap.classList.toggle("mouse", /mouse|click/i.test(part));
      value.append(cap);
    }
    const row = document.createElement("div");
    row.append(action, value);
    list.append(row);
  }
}

export function bindSettingsPages(
  syncSensitivity: () => void,
  setStatus: (message: string) => void,
) {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-settings-page]"));
  const advanced = document.querySelector<HTMLButtonElement>("#control-advanced")!;
  const tuning = document.querySelector<HTMLElement>("#control-tuning")!;
  advanced.addEventListener("click", () => {
    tuning.hidden = !tuning.hidden;
    advanced.setAttribute("aria-expanded", String(!tuning.hidden));
    if (!tuning.hidden) turnPanel(tuning);
  });
  const profileGroup = document.querySelector<HTMLElement>(".control-profiles")!;
  const invert = document.querySelector<HTMLButtonElement>("#invert-y")!;
  const rumble = document.querySelector<HTMLButtonElement>("#rumble")!;
  const deadZone = document.querySelector<HTMLInputElement>("#stick-dead-zone")!;
  const deadZoneValue = document.querySelector<HTMLOutputElement>("#dead-zone-value")!;
  const guideTitle = document.querySelector<HTMLElement>("#guide-profile")!;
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
  const sliders = document.querySelectorAll<HTMLInputElement>(".options-fx input[type=range]");
  function paint(slider: HTMLInputElement) {
    slider.style.setProperty(
      "--level",
      (100 * (slider.valueAsNumber - Number(slider.min))) /
        (Number(slider.max) - Number(slider.min)) +
        "%",
    );
  }
  for (const slider of sliders) slider.addEventListener("input", () => paint(slider));
  function syncLevels() {
    sliders.forEach(paint);
  }
  document.getElementById("options-settings")!.addEventListener("click", syncLevels);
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
    guideTitle.textContent = profiles[profile];
    playList.classList.toggle("pad", profile === "gamepad");
    menuList.classList.toggle("pad", profile === "gamepad");
    buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(INPUT_PROFILES[i] === profile)),
    );
    syncSensitivity();
    syncLevels();
    deadZone.closest("label")!.hidden = rumble.hidden = profile !== "gamepad";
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
      const active = tabs.findIndex((other) => other.getAttribute("aria-pressed") === "true");
      const next = tabs.indexOf(tab);
      if (next === active) return;
      for (const other of tabs) {
        other.setAttribute("aria-pressed", String(other === tab));
        document.getElementById(other.getAttribute("aria-controls")!)!.hidden = other !== tab;
      }
      if (tab.dataset.settingsPage === "controls" || tab.dataset.settingsPage === "guide")
        syncProfile();
      turnPanel(document.getElementById(tab.getAttribute("aria-controls")!)!, next < active);
    });
  window.addEventListener("gamepadconnected", syncProfile);
  window.addEventListener("gamepaddisconnected", syncProfile);
  syncValues();
  syncProfile();
}
