import type { InputDevice, InputProfile, MenuAction, PlayerAction } from "./actions";
import { gamepadIsPlayStation } from "./gamepad";

const KEYBOARD_MOUSE_LABELS: Record<PlayerAction, string | null> = {
  move: "WASD",
  look: "Mouse",
  jump: "Space / Right click",
  run: "Shift",
  slide: "C / Ctrl",
  dash: "Double tap to dash",
  interact: "E / Left click",
  fire: "Left click",
  snapTurnLeft: null,
  snapTurnRight: null,
  map: "M",
  pause: "Escape",
};

const TRACKPAD_LABELS: Record<PlayerAction, string | null> = {
  move: "WASD",
  look: "Trackpad / Left and right arrows",
  jump: "Space",
  run: "Shift",
  slide: "C / Ctrl",
  dash: "Double tap to dash",
  interact: "E / Tap",
  fire: "Click / G",
  snapTurnLeft: null,
  snapTurnRight: null,
  map: "M",
  pause: "Escape",
};

const KEYBOARD_ONLY_LABELS: Record<PlayerAction, string | null> = {
  move: "WASD",
  look: "Arrow keys",
  jump: "Space",
  run: "Shift",
  slide: "C / Ctrl",
  dash: "Double tap to dash",
  interact: "F / Enter",
  fire: "G",
  snapTurnLeft: "Q",
  snapTurnRight: "E",
  map: "M",
  pause: "Escape",
};

const KEYBOARD_MENU_LABELS: Record<MenuAction, string> = {
  up: "Up arrow / W",
  down: "Down arrow / S",
  left: "Left arrow / A",
  right: "Right arrow / D",
  accept: "Enter / Space",
  back: "Escape",
};

function keyboardLabels(profile: InputProfile): Record<PlayerAction, string | null> {
  if (profile === "trackpad") return TRACKPAD_LABELS;
  if (profile === "keyboard-only") return KEYBOARD_ONLY_LABELS;
  return KEYBOARD_MOUSE_LABELS;
}

export function usesGamepadLabels(
  profile: InputProfile,
  lastInputDevice: InputDevice | null,
): boolean {
  if (lastInputDevice !== null) return lastInputDevice === "gamepad";
  return profile === "gamepad";
}

export function gamepadPlayerActionLabel(action: PlayerAction, padId: string): string | null {
  const playStation = gamepadIsPlayStation(padId);
  switch (action) {
    case "move":
      return "Left stick";
    case "look":
      return "Right stick";
    case "jump":
      return playStation ? "Cross" : "A";
    case "run":
      return playStation ? "L3 / L1" : "LS / LB";
    case "slide":
      return playStation ? "Circle" : "B";
    case "dash":
      return playStation ? "Circle to dash" : "B to dash";
    case "interact":
      return playStation ? "Square" : "X";
    case "fire":
      return playStation ? "R2" : "RT";
    case "snapTurnLeft":
    case "snapTurnRight":
      return null;
    case "map":
      if (!playStation) return "View";
      return padId.toLowerCase().includes("dualsense") ? "Create" : "Share";
    case "pause":
      return playStation ? "Options" : "Menu";
  }
}

export function gamepadMenuActionLabel(action: MenuAction, padId: string): string {
  const playStation = gamepadIsPlayStation(padId);
  switch (action) {
    case "up":
      return "D-pad up / Left stick up";
    case "down":
      return "D-pad down / Left stick down";
    case "left":
      return "D-pad left / Left stick left";
    case "right":
      return "D-pad right / Left stick right";
    case "accept":
      return playStation ? "Cross" : "A";
    case "back":
      return playStation ? "Circle" : "B";
  }
}

export function playerActionLabel(
  action: PlayerAction,
  profile: InputProfile,
  lastInputDevice: InputDevice | null,
  padId = "",
): string | null {
  if (usesGamepadLabels(profile, lastInputDevice)) return gamepadPlayerActionLabel(action, padId);
  return keyboardLabels(profile)[action];
}

export function menuActionLabel(
  action: MenuAction,
  profile: InputProfile,
  lastInputDevice: InputDevice | null,
  padId = "",
): string {
  if (usesGamepadLabels(profile, lastInputDevice)) return gamepadMenuActionLabel(action, padId);
  return KEYBOARD_MENU_LABELS[action];
}
