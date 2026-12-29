import type { InputFrame } from "../input";
import "../styles/name-pad.css";

let pad: HTMLElement | undefined;
let listeners: AbortController;
let cursor = 0;
let upper = true;

export function closeNamePad(): boolean {
  if (!pad) return false;
  listeners.abort();
  pad.remove();
  pad = undefined;
  return true;
}

// Keep native focus, selection and caret in the text field even with a controller.
export function openNamePad(field: HTMLInputElement) {
  const es = field.matches(":lang(es)");
  const grid = document.createElement("div");
  grid.className = "name-pad";
  cursor = 0;
  upper = true;
  for (const key of [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", "Aa", "␣", "⌫", "OK"]) {
    const cell = document.createElement("span");
    cell.textContent = key;
    grid.append(cell);
  }
  grid.children[0].classList.add("chosen");
  const hint = document.createElement("small");
  hint.textContent = es ? "A · Elegir    B · Cerrar" : "A · Select    B · Close";
  grid.append(hint);
  field.form!.append(grid);
  listeners = new AbortController();
  field.addEventListener("blur", closeNamePad, { signal: listeners.signal });
  field.addEventListener("keydown", closeNamePad, { signal: listeners.signal });
  pad = grid;
  return grid;
}

export function navigateNamePad(field: HTMLInputElement, menu: InputFrame["menu"]): boolean {
  const x = Number(menu.right.pressed) - Number(menu.left.pressed);
  const y = Number(menu.down.pressed) - Number(menu.up.pressed);
  if (!pad) {
    if (y) return false;
    openNamePad(field);
    return true;
  }
  if (!menu.accept.pressed) {
    pad.children[cursor].classList.remove("chosen");
    cursor = ((Math.floor(cursor / 10) + y + 4) % 4) * 10 + ((cursor + x + 10) % 10);
    pad.children[cursor].classList.add("chosen");
    return true;
  }
  if (cursor === 39) {
    closeNamePad();
    field.form?.requestSubmit();
  } else if (cursor === 36) {
    upper = !upper;
    for (let i = 0; i < 26; i++) {
      pad.children[i].textContent = String.fromCharCode((upper ? 65 : 97) + i);
    }
  } else {
    const start = field.selectionStart ?? 0;
    const end = field.selectionEnd ?? start;
    const del = cursor === 38;
    const value = del ? "" : cursor === 37 ? " " : pad.children[cursor].textContent;
    if (del || field.value.length - (end - start) < field.maxLength) {
      const last = Array.from(field.value.slice(0, start)).at(-1);
      field.setRangeText(
        value,
        del && start === end ? start - (last?.length ?? 0) : start,
        end,
        "end",
      );
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  return true;
}
