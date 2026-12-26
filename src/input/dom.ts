import type { InputMapper, Shortcut } from "./InputMapper";
import type { InputGamepad } from "./gamepad";

export function firstConnectedGamepad(): InputGamepad | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  const pads = navigator.getGamepads();
  for (let index = 0; index < pads.length; index += 1) {
    const pad = pads[index];
    if (pad?.connected && pad.mapping === "standard") return pad as InputGamepad;
  }
  return null;
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!target) return false;
  const closest = (target as { closest?: unknown }).closest;
  if (typeof closest !== "function") return false;
  return Boolean(
    (closest as (selector: string) => unknown).call(
      target,
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
    ),
  );
}

export function shouldIgnoreKeyboardEvent(event: KeyboardEvent, playing = false): boolean {
  return (
    event.repeat ||
    (event.ctrlKey && !playing) ||
    event.altKey ||
    event.metaKey ||
    (event.code !== "Escape" && isTextEntryTarget(event.target))
  );
}

export function bindDomInput(
  target: HTMLElement,
  mapper: InputMapper,
  onShortcut?: (shortcut: Shortcut) => boolean,
): () => void {
  const playing = () => !!onShortcut && !mapper.menuOpen;
  // Browsers can reserve Ctrl+W even in fullscreen. Leave C available unconditionally.
  const keyboard = (
    navigator as Navigator & { keyboard?: { lock(keys: string[]): Promise<void>; unlock(): void } }
  ).keyboard;
  const syncLock = () => {
    if (!onShortcut || !keyboard) return;
    if (document.fullscreenElement) {
      void keyboard
        .lock(["ControlLeft", "ControlRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyR", "KeyC"])
        .catch(() => {
          /* Permission is optional. */
        });
    } else keyboard.unlock();
  };
  document.addEventListener("fullscreenchange", syncLock);
  syncLock();
  const keyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || (isTextEntryTarget(event.target) && event.code !== "Escape"))
      return;
    const control = playing() && event.ctrlKey;
    if (control) event.preventDefault();
    if (shouldIgnoreKeyboardEvent(event, playing())) return;
    if (control && /^(Key[RL]|Digit[123])$/.test(event.code)) return;
    if (mapper.keyDown(event.code, onShortcut, event.timeStamp)) event.preventDefault();
  };
  const keyUp = (event: KeyboardEvent): void => {
    if (mapper.keyUp(event.code, event.timeStamp)) event.preventDefault();
  };
  const mouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement === target) {
      mapper.pointerDelta(event.movementX, event.movementY);
    } else {
      mapper.notePointerInput();
    }
  };
  const pointerDown = (event: PointerEvent): void => {
    const locked = document.pointerLockElement === target;
    if (!locked) {
      mapper.notePointerInput();
      return;
    }
    if (mapper.pointerDown(event.button, event.buttons)) event.preventDefault();
  };
  const pointerUp = (event: PointerEvent): void => {
    if (event.type === "pointercancel") mapper.pointerUp(2);
    if (mapper.pointerUp(event.button)) event.preventDefault();
  };
  const contextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };
  const suspend = (): void => mapper.setSuspended(true);
  const resume = (): void => mapper.setSuspended(false);
  const visibilityChange = (): void => {
    mapper.setSuspended(document.hidden || !document.hasFocus());
  };

  document.addEventListener("keydown", keyDown);
  document.addEventListener("keyup", keyUp);
  document.addEventListener("mousemove", mouseMove);
  document.addEventListener("pointerdown", pointerDown, true);
  document.addEventListener("pointerup", pointerUp);
  document.addEventListener("pointercancel", pointerUp);
  target.addEventListener("contextmenu", contextMenu);
  window.addEventListener("blur", suspend);
  window.addEventListener("focus", resume);
  document.addEventListener("visibilitychange", visibilityChange);

  return () => {
    document.removeEventListener("fullscreenchange", syncLock);
    if (onShortcut) keyboard?.unlock();
    document.removeEventListener("keydown", keyDown);
    document.removeEventListener("keyup", keyUp);
    document.removeEventListener("mousemove", mouseMove);
    document.removeEventListener("pointerdown", pointerDown, true);
    document.removeEventListener("pointerup", pointerUp);
    document.removeEventListener("pointercancel", pointerUp);
    target.removeEventListener("contextmenu", contextMenu);
    window.removeEventListener("blur", suspend);
    window.removeEventListener("focus", resume);
    document.removeEventListener("visibilitychange", visibilityChange);
  };
}
