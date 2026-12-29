import {
  firstConnectedGamepad,
  gamepadPlayerActionLabel,
  gamepadMenuActionLabel,
  standardButtonPressed,
} from "../input";
import {
  defaultCode,
  bindingConflict,
  allowedKey,
  keyboardSlots,
  keyName,
  padSlots,
} from "../input/Remap";
import { mapLanguage } from "../systems/BiomeIdentity";
import { controls, input } from "./Controls";
import { enterPieces } from "./Motion";

const names: Record<string, [string, string]> = {
  forward: ["Forward", "Avanzar"],
  backward: ["Backward", "Retroceder"],
  left: ["Left", "Izquierda"],
  right: ["Right", "Derecha"],
  move: ["Move", "Moverse"],
  look: ["Look", "Mirar"],
  jump: ["Jump / wall jump", "Saltar / salto en pared"],
  run: ["Run", "Correr"],
  slide: ["Crouch / slide", "Agacharse / deslizarse"],
  dash: ["Dash", "Impulso"],
  interact: ["Interact", "Interactuar"],
  fire: ["Fire", "Disparar"],
  reload: ["Reload shotgun", "Recargar escopeta"],
  map: ["Map", "Mapa"],
  pause: ["Pause", "Pausa"],
  snapTurnLeft: ["Turn left 90°", "Girar 90° a la izquierda"],
  snapTurnRight: ["Turn right 90°", "Girar 90° a la derecha"],
};

export function bindControlsTable(save: typeof controls.write) {
  const keys = document.querySelector<HTMLButtonElement>("#show-keys")!;
  const pad = document.querySelector<HTMLButtonElement>("#show-pad")!;
  const list = document.getElementById("play-bindings")!;
  const status = document.getElementById("binding-status")!;
  let gamepad = false;
  let cancel: (() => void) | undefined;
  function draw() {
    cancel?.();
    const es = mapLanguage === "es";
    const { profile, bindings, toggleCrouch } = controls.read();
    const id = firstConnectedGamepad()?.id ?? "";
    const slots: Record<string, string> = gamepad
      ? Object.fromEntries(Object.entries(padSlots).map(([a, n]) => [a, "Pad" + n]))
      : { ...keyboardSlots(profile) };
    const chosen = (slot: string) => bindings[slot] ?? defaultCode(slot);
    const label = (slot: string) => keyName(chosen(slot), es, id);
    keys.setAttribute("aria-pressed", String(!gamepad));
    pad.setAttribute("aria-pressed", String(gamepad));
    list.replaceChildren();
    const help = gamepad
      ? gamepadMenuActionLabel("accept", id) + " / " + gamepadMenuActionLabel("back", id)
      : "Enter / Esc";
    status.textContent =
      (es ? "Elegí una acción para cambiarla. Menús · " : "Select an action to rebind. Menus · ") +
      help;
    function row(name: string, value: string, slot?: string) {
      const entry = document.createElement(slot ? "button" : "div");
      const cap = document.createElement("kbd");
      entry.append(names[name][es ? 1 : 0], cap);
      cap.textContent = value;
      list.append(entry);
      if (!slot) return;
      entry.onclick = () => {
        cancel?.();
        const events = new AbortController();
        const signal = events.signal;
        let frame = 0;
        cancel = () => {
          events.abort();
          cancelAnimationFrame(frame);
          input.setSuspended(false);
          cancel = undefined;
          cap.textContent = value;
          entry.removeAttribute("data-capturing");
        };
        function stop(message: string) {
          cancel?.();
          status.textContent = message;
        }
        function accept(code: string) {
          const conflict = bindingConflict(slots, bindings, slot!, code);
          if (conflict) {
            stop((es ? "En uso · " : "Already assigned · ") + names[conflict][es ? 1 : 0]);
            return;
          }
          const ok = save({ bindings: { ...bindings, [slot!]: code } });
          cancel?.();
          draw();
          list.querySelectorAll("button")[Object.values(slots).indexOf(slot!)].focus();
          if (!ok) status.textContent = es ? "No se pudo guardar." : "Could not save.";
        }
        entry.setAttribute("data-capturing", "");
        cap.textContent = "…";
        input.setSuspended(true);
        status.textContent = gamepad
          ? es
            ? "Pulsá un botón. Menú cancela."
            : "Press a button. Menu cancels."
          : es
            ? "Pulsá una tecla. Esc cancela."
            : "Press a key. Esc cancels.";
        const abort = () => stop(es ? "Cancelado" : "Cancelled");
        window.addEventListener("blur", abort, { signal });
        window.addEventListener("pointerdown", abort, { signal, capture: true });
        window.addEventListener(
          "keydown",
          (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.repeat) return;
            if (e.code === "Escape") return abort();
            if (gamepad || !allowedKey.test(e.code))
              return stop(es ? "Tecla reservada" : "Reserved key");
            accept(e.code);
          },
          { signal, capture: true },
        );
        let released = false;
        function poll() {
          const device = firstConnectedGamepad();
          const index = device
            ? Array.from(device.buttons).findIndex((v, i) =>
                standardButtonPressed(v, i === 6 || i === 7),
              )
            : -1;
          if (index === -1) released = true;
          else if (released) {
            if (!gamepad || index === 9) return abort();
            if (index === 10 || index > 15) return stop(es ? "Botón reservado" : "Reserved button");
            return accept("Pad" + index);
          }
          frame = requestAnimationFrame(poll);
        }
        frame = requestAnimationFrame(poll);
      };
    }
    if (gamepad) {
      row("move", es ? "Palanca izq." : "Left stick");
      row("look", es ? "Palanca der." : "Right stick");
    }
    for (const [action, slot] of Object.entries(slots)) {
      let description = label(slot);
      if (gamepad && action === "run") description += " / " + keyName("Pad10", es, id);
      if (!gamepad && profile !== "keyboard-only" && action === "interact")
        description += es ? " / Clic izq." : " / Left click";
      if (!gamepad && (profile === "keyboard-mouse" || profile === "gamepad") && action === "jump")
        description += es ? " / Clic der." : " / Right click";
      if (!gamepad && action === "slide") description += " / Ctrl";
      row(action, description, slot);
    }
    if (!gamepad) {
      row(
        "look",
        profile === "keyboard-only"
          ? "← ↑ ↓ →"
          : profile === "trackpad"
            ? "Trackpad / ← →"
            : "Mouse",
      );
      if (!slots.fire) row("fire", es ? "Clic izquierdo" : "Left click");
    }
    row(
      "dash",
      (toggleCrouch ? (es ? "Doble toque" : "Double tap") : es ? "Toque" : "Tap") +
        " · " +
        label(slots.slide),
    );
    row("pause", gamepad ? gamepadPlayerActionLabel("pause", id)! : "Esc");
  }
  keys.onclick = () => {
    if (!gamepad) return;
    gamepad = false;
    draw();
    enterPieces([list], "previous");
  };
  pad.onclick = () => {
    if (gamepad) return;
    gamepad = true;
    draw();
    enterPieces([list], "next");
  };
  window.addEventListener("gamepadconnected", draw);
  window.addEventListener("gamepaddisconnected", draw);
  return draw;
}
