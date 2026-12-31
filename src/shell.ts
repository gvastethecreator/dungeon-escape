import "./ui/TypeScale";
import { offerReload, watchLoading } from "./ui/LoadRecovery";
import { bindSettingsPages, mountSettings } from "./ui/SettingsPages";
import { menuCorridor } from "./world/MenuCorridor";
import { audio } from "./audio/sessionAudio";
import { bindScoreRetry } from "./leaderboard/pending";
import { loadLeaderboard } from "./leaderboard/client";
import { focusHall, renderWelcomeLeaderboard, toggleHall } from "./leaderboard/render";
import { canContinueCampaign, readLocalRunSave } from "./game/LocalRunSave";
import { loadCampaignPlayer } from "./game/PlayerProfile";
import { bindPlayerName } from "./ui/PlayerName";
import { confirmReplace } from "./ui/LeaveRun";
import { bindMenuLanguage, showMenuNotice } from "./ui/MenuLanguage";
import { shouldLoadDungeonRuntime, shellDescent } from "./shellRoute";
import { COPY } from "./ui/copy";
import { mapLanguage } from "./systems/BiomeIdentity";
import { setShellInteraction } from "./ui/ShellInteraction";
import { bindDomInput } from "./input";
import { input } from "./ui/Controls";
import { startWelcomeInput } from "./ui/MenuInput";
import { renderBiomePicker } from "./ui/BiomePicker";
import { installUiSurfaceGuard } from "./ui/UiSurfaceGuard";

import { turnScreen } from "./ui/Motion";
import { closeThreshold, lightThreshold } from "./ui/Threshold";

if (import.meta.env.PROD) {
  const root = new URL("/assets/", location.origin).href;
  function requestReload() {
    if (!document.getElementById("boot-screen")?.dataset.loadingMaps) offerReload("files");
  }
  window.addEventListener("vite:preloadError", requestReload);
  // Covers CSS, detached images, model loaders and audio fetches. Some hosts
  // return the HTML entry page for paths that no longer exist.
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      if (!entry.name.startsWith(root)) continue;
      const html = "contentType" in entry && entry.contentType === "text/html";
      if (entry.responseStatus >= 400 || html) requestReload();
    }
  }).observe({ type: "resource", buffered: true });
}

function element<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!(value instanceof HTMLElement)) throw new Error(`Missing shell element #${id}.`);
  return value as T;
}

const shell = document.querySelector<HTMLElement>(".app-shell");
const welcome = element<HTMLElement>("welcome-screen");
const welcomeContent = element<HTMLElement>("welcome-content");
const welcomeHome = element<HTMLElement>("welcome-home");
const welcomeProfile = element<HTMLElement>("welcome-profile");
const welcomeLeaderboard = element<HTMLElement>("welcome-leaderboard");
const leaderboardList = element<HTMLOListElement>("leaderboard-list");
const leaderboardStatus = element<HTMLElement>("leaderboard-status");
const leaderboardRetry = element<HTMLButtonElement>("leaderboard-retry");
const hallToggle = element<HTMLButtonElement>("welcome-hall-toggle");
const profileBack = element<HTMLButtonElement>("welcome-profile-back");
const picker = element("welcome-biome-picker");
const continueButton = element<HTMLButtonElement>("welcome-continue");
const boot = element<HTMLElement>("boot-screen");
const bootFill = element<HTMLElement>("boot-fill");
const bootStatus = element<HTMLElement>("boot-status");
const bootRetry = element<HTMLButtonElement>("boot-retry");
const status = element<HTMLElement>("welcome-status");
installUiSurfaceGuard();
lightThreshold(welcome);
bindMenuLanguage(welcome);
let runtimeStarted = false;
/** Names the open step in the load report of F1. The player only sees a bar. */
let stage = "";
const shellEvents = new AbortController();
bindSettingsPages();
function showHome(): void {
  const wasProfileOpen = !welcomeProfile.hidden;
  turnScreen([welcomeProfile, picker], welcomeHome, "back", () => {
    welcomeHome.hidden = false;
    welcomeProfile.hidden = true;
    picker.hidden = true;
  });
  welcomeLeaderboard.hidden = false;
  welcomeContent.classList.add("is-ranked");
  if (!wasProfileOpen) {
    mountSettings(false);
    return;
  }
  const animations = welcomeProfile.getAnimations();
  if (!animations.length) {
    mountSettings(false);
    return;
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (welcomeProfile.hidden) mountSettings(false);
  });
}

function showProfile(): void {
  turnScreen([welcomeHome], welcomeProfile, "deeper", () => {
    welcomeHome.hidden = true;
    welcomeProfile.hidden = false;
    welcomeLeaderboard.hidden = false;
    welcomeContent.classList.add("is-ranked");
    mountSettings(true);
  });
}

async function refreshLeaderboard(): Promise<void> {
  if (leaderboardRetry.disabled) return;
  const retryHadFocus = document.activeElement === leaderboardRetry;
  leaderboardRetry.disabled = true;
  leaderboardList.setAttribute("aria-busy", "true");
  leaderboardStatus.textContent = "";
  try {
    const response = await loadLeaderboard();
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: response.entries,
      playerBiomeStars: response.playerBiomeStars ?? {},
      onPlaySeed: (entry) => {
        confirmReplace(
          () =>
            void loadRuntime({ type: "leaderboard-seed", seed: entry.seed, biome: entry.biome }),
        );
      },
    });
    leaderboardRetry.hidden = true;
    leaderboardStatus.textContent = response.entries.length ? "" : COPY.leaderboard.empty;
  } catch (error) {
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: [],
      playerBiomeStars: {},
      onPlaySeed: () => undefined,
    });
    leaderboardStatus.textContent = COPY.leaderboard.unavailable;
    leaderboardRetry.hidden = false;
    console.warn("Leaderboard could not be loaded", error);
  } finally {
    if (!runtimeStarted) {
      leaderboardRetry.disabled = false;
      leaderboardList.setAttribute("aria-busy", "false");
      if (retryHadFocus) focusHall(welcomeLeaderboard);
    }
  }
}

function hydrateWelcome(): void {
  showHome();

  showMenuNotice(status);
  const save = readLocalRunSave(undefined, () => showMenuNotice(status, "runLost"));
  continueButton.hidden = !canContinueCampaign(save);
}

async function loadRuntime(intent?: Window["__DUNGEON_SHELL_INTENT__"]): Promise<void> {
  if (runtimeStarted) return;
  runtimeStarted = true;
  const entering = shellDescent(intent);
  // F1 transfers the already visible menu to the runtime. Keep its worker
  // and canvas alive instead of showing a second boot and an empty backdrop.
  const keepMenu =
    import.meta.env.DUNGEON_DEBUG && window.__openDungeonTools && !welcome.hidden && boot.hidden;
  if (entering) {
    audio.setMusicTrack("descent");
    menuCorridor.setPace("loading");
  } else if (!keepMenu) menuCorridor.dispose();
  shellEvents.abort();
  if (shell) shell.dataset.runtimeState = "loading";
  if (shell) setShellInteraction(shell, "boot");
  window.__DUNGEON_SHELL_INTENT__ = intent;
  if (!keepMenu) welcome.hidden = true;
  boot.hidden = !!intent || !!keepMenu;
  boot.classList.remove("is-done");
  boot.setAttribute("aria-busy", "true");
  bootFill.style.width = "12%";
  bootStatus.textContent = "";
  if (!intent && !keepMenu) document.body.classList.add("is-booting");
  const loading = watchLoading(() => "engine");
  try {
    await import("./main");
  } catch (error) {
    closeThreshold();
    console.error("Dungeon runtime failed to load", error);
    if (entering) {
      // A failed module import stays rejected for this document. Start a
      // fresh menu with the same persisted save and no pending intent.
      window.location.reload();
      return;
    }
    boot.hidden = false;
    bootStatus.textContent = COPY.load.failed;
    bootRetry.textContent = COPY.load.retry;
    boot.setAttribute("aria-busy", "false");
    bootRetry.hidden = false;
    bootRetry.focus();
  } finally {
    loading.finish();
  }
}

const back = element("biome-picker-back");
function shellSound(cue: "metal" | "toggle" | "select" | "back") {
  const cues = { metal: "metal", toggle: "uiToggle", select: "uiSelect", back: "uiBack" } as const;
  audio.play(cues[cue]);
}
back.addEventListener(
  "click",
  () => {
    shellSound("back");
    audio.setMusicTrack("menu");
    showHome();
    element("welcome-new").focus();
  },
  { signal: shellEvents.signal },
);
const newGame = bindPlayerName(
  loadCampaignPlayer,
  () => void refreshLeaderboard(),
  shellEvents.signal,
);
function bindRouteButton(id: string): void {
  element<HTMLButtonElement>(id).addEventListener(
    "click",
    (event) => {
      if (runtimeStarted || welcomeHome.hidden) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (id === "welcome-new") {
        newGame(() => {
          const player = loadCampaignPlayer();
          audio.setMusicTrack("biome-select");
          shellSound("select");

          const grid = element("biome-picker-grid");
          turnScreen([welcomeHome], picker, "deeper", () => {
            renderBiomePicker(grid, player, (biome) => {
              shellSound("select");
              void loadRuntime({ type: "descent", biome });
            });
            welcomeHome.hidden = true;
            welcomeLeaderboard.hidden = true;
            picker.hidden = false;
          });
          grid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
        });
        return;
      }
      void loadRuntime({ type: "click", targetId: id });
    },
    { signal: shellEvents.signal },
  );
}

for (const id of ["welcome-new", "welcome-continue"]) bindRouteButton(id);
bootRetry.dataset.ready = "true";
bootRetry.hidden = true;
bootRetry.onclick = () => window.location.reload();
welcome.addEventListener("menulanguage", () => void refreshLeaderboard(), {
  signal: shellEvents.signal,
});
leaderboardRetry.addEventListener("click", () => void refreshLeaderboard(), {
  signal: shellEvents.signal,
});

element<HTMLButtonElement>("welcome-profile-edit").addEventListener(
  "click",
  () => {
    shellSound("metal");
    showProfile();
  },
  { signal: shellEvents.signal },
);
function cancelProfile(): void {
  if (runtimeStarted) return;
  shellSound("back");
  showHome();
  element<HTMLButtonElement>("welcome-profile-edit").focus();
}
profileBack.addEventListener("click", cancelProfile, { signal: shellEvents.signal });
element<HTMLButtonElement>("welcome-hall-toggle").addEventListener(
  "click",
  () => {
    const hall = element<HTMLElement>("welcome-leaderboard");
    const expanded = toggleHall(hall, hallToggle);
    audio.setMusicTrack(expanded ? "hall" : "menu");
    shellSound(expanded ? "metal" : "back");
  },
  { signal: shellEvents.signal },
);
let waitingForSheets = () => "";
if (import.meta.env.DUNGEON_DEBUG) {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code !== "F1") return;
      e.preventDefault();
      window.__openDungeonTools = true;
      // A key press during the boot fade must not interrupt openHall before
      // the shell registers its cleanup listeners and releases the worker.
      if (boot.hidden) void loadRuntime();
    },
    { signal: shellEvents.signal },
  );
}
if (
  shouldLoadDungeonRuntime(window.location.search) ||
  (import.meta.env.DUNGEON_DEBUG && new URLSearchParams(location.search).has("tools"))
) {
  void loadRuntime();
} else {
  audio.setPaused(true);
  audio.setMusicTrack("menu");
  const unlockMenu = () => {
    if (!audio.isUnlocked) void audio.unlock();
  };
  for (const event of ["pointerdown", "keydown", "click"]) {
    window.addEventListener(event, unlockMenu, { capture: true, signal: shellEvents.signal });
  }
  hydrateWelcome();
  bindScoreRetry(element<HTMLButtonElement>("score-retry"), refreshLeaderboard);
  const loading = watchLoading(() => waitingForSheets() || stage);
  void openHall(loading.progress)
    .finally(loading.finish)
    .catch((error) => {
      console.error("Map preparation failed", error);
      bootStatus.textContent = COPY.load.failed;
      bootRetry.textContent = COPY.load.retry;
      bootRetry.hidden = false;
      boot.setAttribute("aria-busy", "false");
      bootRetry.focus();
    });
}

async function openHall(progress: () => void) {
  if (shell) setShellInteraction(shell, "boot");
  boot.dataset.loadingMaps = "true";
  boot.setAttribute(
    "aria-label",
    mapLanguage === "es" ? "Cargando Dungeon Escape" : "Loading Dungeon Escape",
  );
  bootFill.style.width = "0%";
  const first = menuCorridor.lastPlayed;
  let passage: Promise<boolean> | undefined;
  let fontsReady = false;
  await Promise.all([
    import("./systems/WelcomeGraphics").then((graphics) => {
      waitingForSheets = graphics.waitingForSheets;
      return graphics.prepareWelcomeGraphics(first, shellEvents.signal, (id, n, total) => {
        progress();
        // Start the corridor worker once the map files are cached. Its
        // first frame and the play renderer can warm up in parallel.
        if (id === "lights") {
          menuCorridor.mount();
          passage = menuCorridor.setBiome(first);
        }
        bootFill.style.width = (100 * n) / total + "%";
        if (id === "passage" && !fontsReady) waitingForSheets = () => (fontsReady ? "" : "fonts");
        stage = id;
      });
    }),
    document.fonts.ready.then(() => {
      fontsReady = true;
    }),
  ]);
  if (!(await passage)) throw new Error("Corridor unavailable");
  audio.prepareOutput();
  bootFill.style.width = "100%";
  void refreshLeaderboard();
  shell?.classList.add("is-welcome");
  shell?.setAttribute("data-runtime-state", "deferred");
  welcome.hidden = false;
  document.body.classList.remove("is-booting");
  boot.setAttribute("aria-busy", "false");
  await Promise.allSettled(bootFill.getAnimations().map((effect) => effect.finished));
  boot.classList.add("is-done");
  await Promise.allSettled(boot.getAnimations().map((effect) => effect.finished));
  boot.hidden = true;
  delete boot.dataset.loadingMaps;
  shellEvents.signal.addEventListener("abort", bindDomInput(element("scene"), input));
  shellEvents.signal.addEventListener("abort", startWelcomeInput(welcome));
  if (shell) setShellInteraction(shell, "welcome");
  if (import.meta.env.DUNGEON_DEBUG && window.__openDungeonTools) return loadRuntime();
  window.requestAnimationFrame(() =>
    (continueButton.hidden ? element<HTMLButtonElement>("welcome-new") : continueButton).focus(),
  );
}
