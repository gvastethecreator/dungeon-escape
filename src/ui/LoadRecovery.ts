import { mapLanguage } from "../systems/BiomeIdentity";

type Problem = "files" | "graphics" | "stalled";
const reasons = {
  files: ["Faltan archivos del juego.", "Some game files are missing."],
  graphics: ["Se perdió la conexión con la tarjeta gráfica.", "The graphics device disconnected."],
  stalled: [
    "La carga tarda demasiado. Podés esperar o volver a intentar.",
    "Loading is taking too long. You can wait or try again.",
  ],
};

let notice: HTMLDialogElement | undefined;
export function offerReload(problem: Problem) {
  if (notice && problem === "stalled") return;
  if (document.pointerLockElement) document.exitPointerLock();
  const spanish = mapLanguage === "es";
  const prompt = notice ?? document.createElement("dialog");
  const message = document.createElement("p");
  message.textContent = reasons[problem][spanish ? 0 : 1];
  const reload = document.createElement("button");
  reload.textContent = spanish ? "Volver a intentar" : "Try again";
  reload.onclick = () => {
    window.stop();
    location.reload();
  };
  prompt.className = "reload-game";
  prompt.dataset.issue = problem;
  prompt.replaceChildren(message, reload);
  if (!notice) {
    prompt.addEventListener("cancel", (event) => event.preventDefault());
    document.body.append(prompt);
    prompt.showModal();
    notice = prompt;
  }
}

// Never start a second scene build against a half-initialized GPU. Offer a
// clean reload and let a slow, healthy load finish if the player waits.
export function watchLoading() {
  let timer = 0;
  function progress() {
    clearTimeout(timer);
    if (!document.hidden) timer = window.setTimeout(() => offerReload("stalled"), 30_000);
  }
  document.addEventListener("visibilitychange", progress);
  progress();
  return {
    progress,
    finish() {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", progress);
      if (notice?.dataset.issue === "stalled") {
        notice.close();
        notice.remove();
        notice = undefined;
      }
    },
  };
}
