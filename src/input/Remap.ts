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
      snapTurnRight: "snapTurnRight",
    };
  if (profile === "trackpad") return { ...keySlots, fire: "KeyG" };
  return keySlots;
}
// E is Interact in pointer profiles and a separate turn action in keyboard-only.
export function defaultCode(slot: string) {
  return slot === "snapTurnRight" ? "KeyE" : slot;
}
export const allowedKey =
  /^(Key[A-KM-Z]|Digit[04-9]|Space|ShiftLeft|CapsLock|Backquote|Minus|Equal|BracketLeft|BracketRight|Comma|Period|Slash|Semicolon|Quote|Backslash)$/;
// Validate every layout that uses this slot, including inactive layouts
// for shared keys such as reload. Disjoint actions may reuse a key.
export function bindingConflict(slots: Bindings, bindings: Bindings, slot: string, code: string) {
  const layouts = slot.startsWith("Pad")
    ? [slots]
    : [slots, keyboardSlots("keyboard-only"), keyboardSlots("trackpad")];
  for (const layout of layouts) {
    if (!Object.values(layout).includes(slot)) continue;
    for (const [action, other] of Object.entries(layout)) {
      if (other !== slot && (bindings[other] ?? defaultCode(other)) === code) return action;
    }
  }
  return undefined;
}
export function validBindings(value: unknown): Bindings {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, string> = {};
  for (const [slot, key] of Object.entries(value)) {
    if (typeof key !== "string" || defaultCode(slot) === key) continue;
    if (
      (allowedKey.test(defaultCode(slot)) && allowedKey.test(key)) ||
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
    .map((part) => (part === keyName(defaultCode(slot)) ? key : part))
    .join(" / ");
}
