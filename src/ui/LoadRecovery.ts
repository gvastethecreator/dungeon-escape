import { COPY } from "./copy";

type Problem = "files" | "graphics" | "stalled" | "floor";
const LINES = { files: "failed", floor: "failed", graphics: "stopped", stalled: "slow" } as const;

let notice: HTMLDialogElement | undefined;
export function offerReload(problem: Problem) {
  if (notice && problem === "stalled") return;
  if (document.pointerLockElement) document.exitPointerLock();
  const prompt = notice ?? document.createElement("dialog");
  const message = document.createElement("p");
  message.textContent = COPY.load[LINES[problem]];
  const reload = document.createElement("button");
  reload.textContent = COPY.load.retry;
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

export function currentLoadProgress() {
  return Array.from(watches).at(-1);
}

// Real work may span many frames without a change to the stage label.
export function noteLoadBatch() {
  currentLoadProgress()?.();
}

// Each compilation owns a fresh counter. Late completions from an earlier
// load must never extend the deadline of its replacement.
export function trackLoadProgress() {
  const progress = currentLoadProgress();
  if (!progress) return;
  let completed = 0;
  return ({ loaded }: ProgressEvent) => {
    if (loaded > completed) {
      completed = loaded;
      if (progress === currentLoadProgress()) progress();
    }
  };
}

let history = "";
try {
  history = sessionStorage.getItem(reportKey) ?? "";
} catch {
  /* Storage is optional. */
}

export function loadReport() {
  return history || "No slow loads";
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
  const progress = () => {
    advanced = performance.now();
  };
  watches.add(progress);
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
    if (currentLoadProgress() !== progress) {
      advanced = now;
      previous = "";
      return;
    }
    visible += elapsed;
    const current = stage();
    if (current !== previous) advanced = now;
    if (visible >= 8000 && (!announced || current !== previous)) {
      announced = true;
      recordLoad(context + " " + Math.round(visible) + " ms · " + current);
    }
    previous = current;
    if (!announced || now - advanced < 16000) return;
    clearInterval(timer);
    recordLoad(context + " " + Math.round(visible) + " ms · " + current + " · stalled");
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
      if (announced) recordLoad(context + " " + Math.round(visible) + " ms · finished");

      if (notice?.dataset.issue === "stalled") {
        notice.close();
        notice.remove();
        notice = undefined;
      }
    },
  };
}
