import type { InputProfile, PlayerAction } from "./actions";
import { gamepadIsPlayStation } from "./gamepad";

export const keySlots = {
  forward: "KeyW",
  left: "KeyA",
  backward: "KeyS",
  right: "KeyD",
  jump: "Space",
  run: "ShiftLeft",
  slide: "KeyC",
  interact: "KeyE",
  reload: "KeyR",
  map: "KeyM",
};
export const padSlots = { jump: 0, slide: 1, interact: 2, reload: 3, run: 4, fire: 7, map: 8 };
export type Bindings = Readonly<Record<string, string>>;
export function keyboardSlots(profile: InputProfile): Bindings {
  if (profile === "keyboard-only")
    return {
      ...keySlots,
      interact: "KeyF",
      fire: "KeyG",
      snapTurnLeft: "KeyQ",
      snapTurnRight: "KeyE",
    };
  if (profile === "trackpad") return { ...keySlots, fire: "KeyG" };
  return keySlots;
}
export const allowedKey =
  /^(Key[A-KM-Z]|Digit[04-9]|Space|ShiftLeft|CapsLock|Backquote|Minus|Equal|BracketLeft|BracketRight|Comma|Period|Slash|Semicolon|Quote|Backslash)$/;
// Q, E, F and G change function across keyboard layouts. Reserve their
// inactive positions too, so switching profile never shadows another action.
export function bindingConflict(slots: Bindings, bindings: Bindings, slot: string, code: string) {
  const all = slot.startsWith("Pad")
    ? slots
    : { ...keyboardSlots("keyboard-only"), ...slots, keyboardInteract: "KeyF" };
  for (const [action, other] of Object.entries(all)) {
    if (other === slot) continue;
    const assigned = bindings[other] ?? other;
    if (assigned === code) return action === "keyboardInteract" ? "interact" : action;
  }
  return undefined;
}
export function validBindings(value: unknown): Bindings {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, string> = {};
  for (const [slot, key] of Object.entries(value)) {
    if (typeof key !== "string" || slot === key) continue;
    if (
      (allowedKey.test(slot) && allowedKey.test(key)) ||
      (/^Pad[0123478]$/.test(slot) && /^Pad([0-8]|1[1-5])$/.test(key))
    )
      result[slot] = key;
  }
  return result;
}
export function keyName(code: string, es = false, pad = "") {
  if (code.startsWith("Pad")) {
    const n = Number(code.slice(3));
    const symbols = gamepadIsPlayStation(pad)
      ? [
          "Cross",
          "Circle",
          "Square",
          "Triangle",
          "L1",
          "R1",
          "L2",
          "R2",
          "Share",
          "Options",
          "L3",
          "R3",
        ]
      : ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS"];
    return symbols[n] ?? ["↑", "↓", "←", "→"][n - 12];
  }
  if (code === "Space" && es) return "Espacio";
  if (code === "ShiftLeft") return "Shift";
  return code.replace(/^(Key|Digit)/, "");
}
export function mappedLabel(
  action: PlayerAction,
  label: string | null,
  profile: InputProfile,
  bindings: Bindings,
  pad: boolean,
  id: string,
) {
  if (!label) return label;
  if (action === "move" && !pad)
    return ["KeyW", "KeyA", "KeyS", "KeyD"].map((k) => keyName(bindings[k] ?? k)).join("");
  const name = action === "dash" ? "slide" : action;
  const slot = pad ? "Pad" + padSlots[name as keyof typeof padSlots] : keyboardSlots(profile)[name];
  if (!bindings[slot]) return label;
  const key = keyName(bindings[slot], false, id);
  if (pad) return name === "run" ? label.split(" / ")[0] + " / " + key : key;
  return label
    .split(" / ")
    .map((part) => (part === keyName(slot) ? key : part))
    .join(" / ");
}
