import { mapLanguage } from "../systems/BiomeIdentity";

type Problem = "files" | "graphics" | "stalled" | "floor";
const reasons = {
  floor: ["No se pudo cargar el siguiente piso.", "The next floor could not load."],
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

const reportKey = "dungeon.load-log";
const recoveryKey = "dungeon.load-retry";
const watches = new Set<() => void>();

// Real work may span many frames without a change to the stage label.
export function noteLoadBatch() {
  Array.from(watches).at(-1)?.();
}
let history = "";
try {
  history = sessionStorage.getItem(reportKey) ?? "";
} catch {
  /* Storage is optional. */
}

export function loadReport() {
  return history || (mapLanguage === "es" ? "Sin cargas lentas" : "No slow loads");
}

export function recordLoad(detail: string) {
  history = [...history.split("\n").filter(Boolean), new Date().toISOString() + " " + detail]
    .slice(-24)
    .join("\n");
  try {
    sessionStorage.setItem(reportKey, history);
  } catch {
    /* Still available in F1. */
  }
}

// Give a slow load time to advance. Never issue a second scene build on a
// partially populated world. Limit automatic recovery to one reload per stall.
export function watchLoading(stage: () => string, context = "") {
  let previous = "",
    visible = 0,
    last = performance.now(),
    advanced = last,
    announced = false;
  const status = document.createElement("div");
  const progress = () => {
    advanced = performance.now();
  };
  watches.add(progress);
  status.className = "loading-delay";
  status.setAttribute("role", "status");
  const visibility = () => {
    advanced = last = performance.now();
  };
  document.addEventListener("visibilitychange", visibility);
  const timer = window.setInterval(() => {
    if (document.hidden) return;
    const now = performance.now(),
      elapsed = now - last;
    last = now;
    // A nested scene load owns the message and recovery while the engine imports.
    if (Array.from(watches).at(-1) !== progress) {
      status.remove();
      advanced = now;
      previous = "";
      return;
    }
    visible += elapsed;
    const current = stage();
    if (current !== previous) advanced = now;
    if (visible >= 8000 && (!announced || current !== previous)) {
      announced = true;
      status.textContent = (mapLanguage === "es" ? "Esperando · " : "Waiting · ") + current;
      if (!status.isConnected) document.body.append(status);
      recordLoad(context + " " + Math.round(visible) + " ms · " + current);
    }
    previous = current;
    if (!announced || now - advanced < 16000) return;
    clearInterval(timer);
    recordLoad(
      context +
        " " +
        Math.round(visible) +
        " ms · " +
        current +
        " · " +
        (mapLanguage === "es" ? "sin avance" : "stalled"),
    );
    try {
      if (Date.now() - Number(sessionStorage.getItem(recoveryKey)) > 90000) {
        sessionStorage.setItem(recoveryKey, String(Date.now()));
        window.stop();
        location.reload();
        return;
      }
    } catch {
      /* Without a persistent loop guard, offer a manual retry. */
    }
    offerReload("stalled");
  }, 250);
  return {
    progress,
    finish() {
      clearInterval(timer);
      watches.delete(progress);
      document.removeEventListener("visibilitychange", visibility);
      status.remove();
      if (announced)
        recordLoad(
          context +
            " " +
            Math.round(visible) +
            " ms · " +
            (mapLanguage === "es" ? "fin" : "finished"),
        );

      if (notice?.dataset.issue === "stalled") {
        notice.close();
        notice.remove();
        notice = undefined;
      }
    },
  };
}
