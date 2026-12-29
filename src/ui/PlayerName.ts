import { savePlayerIdentity, type PlayerProfile } from "../game/PlayerProfile";
import { mapLanguage } from "../systems/BiomeIdentity";
import { input } from "./Controls";
import { COPY } from "./copy";
import { enterPieces, leavePieces } from "./Motion";
import { closeNamePad, openNamePad } from "./NamePad";

export const playerNameDialog = document.querySelector<HTMLDialogElement>("#player-name-dialog")!;
const form = playerNameDialog.querySelector("form")!;
const field = form.querySelector("input")!;
const status = form.querySelector<HTMLElement>("#welcome-profile-status")!;
const edit = document.querySelector<HTMLButtonElement>("#rename-player")!;
const greeting = document.querySelector<HTMLElement>("#welcome-greeting")!;

function showName({ name }: PlayerProfile) {
  greeting.hidden = !name;
  greeting.querySelector("bdi")!.textContent = name;
  edit.querySelector("bdi")!.textContent = name;
}

function clearError() {
  field.removeAttribute("aria-invalid");
  status.textContent = "";
}

export function cancelPlayerName(): boolean {
  if (!playerNameDialog.open) return false;
  closeNamePad();
  input.releaseAll();
  leavePieces([form], "back");
  playerNameDialog.close();
  return true;
}

/** The deferred menu hands these controls to the runtime when play starts. */
export function bindPlayerName(
  current: () => PlayerProfile,
  saved: (profile: PlayerProfile) => void,
  signal?: AbortSignal,
) {
  showName(current());
  // The second press on New Game can land on the dialog's hint and blur the field.
  playerNameDialog.addEventListener(
    "mousedown",
    (event) => {
      if (
        document.activeElement === field &&
        event.target instanceof Element &&
        !event.target.closest("input, button, label")
      )
        event.preventDefault();
    },
    { signal },
  );
  // Holding Enter must not submit the field or activate the newly focused map.
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        event.repeat &&
        event.key === "Enter" &&
        event.target instanceof Element &&
        event.target.closest("#player-name-dialog, #welcome-screen")
      )
        event.preventDefault();
    },
    { signal },
  );
  playerNameDialog.addEventListener(
    "cancel",
    (event) => {
      event.preventDefault();
      cancelPlayerName();
    },
    { signal },
  );
  let afterSave: (() => void) | undefined;
  function open(next?: () => void) {
    if (playerNameDialog.open) return;
    afterSave = next;
    const es = mapLanguage === "es";
    const profile = current();
    form.querySelector("h2")!.textContent = next
      ? es
        ? "¿Cómo te llamamos?"
        : "What should we call you?"
      : es
        ? "Editar nombre"
        : "Edit name";
    clearError();
    field.value = profile.name;
    input.releaseAll();
    playerNameDialog.showModal();
    // Its words wait for the backdrop to cover the ones behind.
    enterPieces([form], "deeper", 100);
    field.select();
    if (input.usingPad) openNamePad(field);
  }
  edit.addEventListener("click", () => open(), { signal });
  form.querySelector("#player-name-back")!.addEventListener("click", cancelPlayerName, { signal });
  field.addEventListener("input", clearError, { signal });
  form.addEventListener(
    "submit",
    (event) => {
      event.preventDefault();
      if (!playerNameDialog.open) return;
      const result = savePlayerIdentity(current(), field.value);
      if (!result.ok) {
        if (result.reason === "invalid-identity") field.setAttribute("aria-invalid", "true");
        status.textContent =
          result.reason === "invalid-identity" ? COPY.profile.invalid : COPY.profile.blocked;
        field.focus();
        return;
      }
      cancelPlayerName();
      showName(result.profile);
      saved(result.profile);
      afterSave?.();
    },
    { signal },
  );
  signal?.addEventListener("abort", cancelPlayerName);
  return function newGame(pickMap: () => void) {
    if (playerNameDialog.open) return;
    if (current().name) pickMap();
    else open(pickMap);
  };
}
