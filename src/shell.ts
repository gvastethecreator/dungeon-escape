import "./ui/TypeScale";
import { offerReload, watchLoading } from "./ui/LoadRecovery";
import { bindSettingsPages, mountSettings } from "./ui/SettingsPages";
import { menuCorridor } from "./world/MenuCorridor";
import { audio } from "./audio/sessionAudio";
import { bindScoreRetry } from "./leaderboard/pending";
import { loadLeaderboard } from "./leaderboard/client";
import { renderWelcomeLeaderboard, toggleHall } from "./leaderboard/render";
import { hashSeed } from "./core/random";
import { canContinueCampaign, readLocalRunSave } from "./game/LocalRunSave";
import { readMusicMuted, writeMusicMuted } from "./game/MusicMutePreference";
import { loadCampaignPlayer, savePlayerIdentity } from "./game/PlayerProfile";
import { normalizePlayerName } from "./leaderboard/contract";
import { bindMenuLanguage, showSaveDetails } from "./ui/MenuLanguage";
import { applyWelcomeMusicToggle } from "./ui/WelcomeMusicToggle";
import { shouldLoadDungeonRuntime, shellDescent } from "./shellRoute";
import { COPY } from "./ui/copy";
import { getBiomeIdentity, isBiomeId, mapLanguage } from "./systems/BiomeIdentity";
import { resolveDungeonMood } from "./systems/DungeonMood";
import { setShellInteraction } from "./ui/ShellInteraction";
import { bindDomInput } from "./input";
import { input } from "./ui/Controls";
import { startWelcomeInput } from "./ui/MenuInput";
import { renderBiomePicker } from "./ui/BiomePicker";
import { installUiSurfaceGuard } from "./ui/UiSurfaceGuard";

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
const welcomeSave = element<HTMLElement>("welcome-save");
const welcomeProfile = element<HTMLElement>("welcome-profile");
const welcomeLeaderboard = element<HTMLElement>("welcome-leaderboard");
const leaderboardList = element<HTMLOListElement>("leaderboard-list");
const leaderboardStatus = element<HTMLElement>("leaderboard-status");
const leaderboardRetry = element<HTMLButtonElement>("leaderboard-retry");
const hallToggle = element<HTMLButtonElement>("welcome-hall-toggle");
const welcomeProfileForm = element<HTMLFormElement>("welcome-profile-form");
const profileName = element<HTMLInputElement>("welcome-profile-name");
const profileStatus = element<HTMLElement>("welcome-profile-status");
const profileBack = element<HTMLButtonElement>("welcome-profile-back");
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
let musicMuted = readMusicMuted();
const shellEvents = new AbortController();
bindSettingsPages();
function showHome(): void {
  const wasProfileOpen = !welcomeProfile.hidden;
  welcomeHome.hidden = false;
  welcomeProfile.hidden = true;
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
  profileName.value = loadCampaignPlayer().name;
  profileStatus.textContent = "";
  profileName.removeAttribute("aria-invalid");
  welcomeHome.hidden = true;
  welcomeProfile.hidden = false;
  welcomeLeaderboard.hidden = false;
  welcomeContent.classList.add("is-ranked");
  mountSettings(true);
}

async function refreshLeaderboard(): Promise<void> {
  if (leaderboardRetry.disabled) return;
  const retryHadFocus = document.activeElement === leaderboardRetry;
  leaderboardRetry.disabled = true;
  leaderboardList.setAttribute("aria-busy", "true");
  leaderboardStatus.textContent = COPY.leaderboard.loading;
  try {
    const response = await loadLeaderboard();
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: response.entries,
      playerName: loadCampaignPlayer().name,
      playerBiomeStars: response.playerBiomeStars ?? {},
      onPlaySeed: (entry) => {
        void loadRuntime({ type: "leaderboard-seed", seed: entry.seed, biome: entry.biome });
      },
    });
    hallToggle.hidden = false;
    leaderboardRetry.hidden = true;
    if (
      retryHadFocus &&
      (document.activeElement === document.body || document.activeElement === leaderboardRetry)
    )
      (hallToggle.hidden ? leaderboardStatus : hallToggle).focus();
    leaderboardStatus.textContent = response.entries.length
      ? COPY.leaderboard.records(response.entries.length)
      : COPY.leaderboard.empty;
  } catch (error) {
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: [],
      playerBiomeStars: {},
      onPlaySeed: () => undefined,
    });
    hallToggle.hidden = true;
    leaderboardStatus.textContent = COPY.leaderboard.unavailable;
    leaderboardRetry.hidden = false;
    console.warn("Leaderboard could not be loaded", error);
  } finally {
    if (!runtimeStarted) {
      leaderboardRetry.disabled = false;
      leaderboardList.setAttribute("aria-busy", "false");
    }
  }
}

function hydrateWelcome(): void {
  const { name } = loadCampaignPlayer();
  welcomeProfileForm.hidden = !name;
  showHome();

  let savedMapNotice = "";
  const save = readLocalRunSave(undefined, (notice) => {
    savedMapNotice = notice;
  });
  const canContinue = canContinueCampaign(save);
  continueButton.disabled = !canContinue;
  continueButton.classList.toggle("is-featured", canContinue);
  element("welcome-new").classList.toggle("is-featured", !canContinue);
  welcomeSave.hidden = !canContinue;
  if (canContinue && save) {
    const biomeId = save.resume?.campaignBiomeId?.trim().toLowerCase();
    const id =
      biomeId && isBiomeId(biomeId)
        ? biomeId
        : resolveDungeonMood({ seedHash: hashSeed(save.state.seed) }, save.state.profile).id;
    const biomeLabel = getBiomeIdentity(id).label;
    element("welcome-save-title").dataset.biomeId = id;
    element<HTMLElement>("welcome-save-title").textContent = biomeLabel;
    showSaveDetails(
      element("welcome-save-details"),
      save.state.floor,
      save.state.foundKeyIds.length,
    );
    element<HTMLElement>("welcome-save-meta").textContent = "";
    status.textContent = "";
  } else {
    delete element("welcome-save-title").dataset.biomeId;
    element<HTMLElement>("welcome-save-title").textContent = "";
    element<HTMLElement>("welcome-save-details").textContent = "";
    element<HTMLElement>("welcome-save-meta").textContent = "";
    status.textContent = savedMapNotice;
  }
  const musicButton = element<HTMLButtonElement>("welcome-music-toggle");
  applyWelcomeMusicToggle(musicButton, musicMuted);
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
  bootStatus.textContent =
    intent?.type === "descent" ? getBiomeIdentity(intent.biome).label : "Opening the gate";
  if (!intent && !keepMenu) document.body.classList.add("is-booting");
  const loading = watchLoading(() => (mapLanguage === "es" ? "motor de juego" : "game engine"));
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
    bootStatus.textContent = "Runtime failed to load. Reload the game to try again.";
    boot.setAttribute("aria-busy", "false");
    bootRetry.hidden = false;
    bootRetry.focus();
  } finally {
    loading.finish();
  }
}

const picker = element("welcome-biome-picker");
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
    picker.hidden = true;
    showHome();
    element("welcome-new").focus();
  },
  { signal: shellEvents.signal },
);
function bindRouteButton(id: string): void {
  element<HTMLButtonElement>(id).addEventListener(
    "click",
    (event) => {
      if (runtimeStarted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (id === "welcome-new") {
        const player = loadCampaignPlayer();
        audio.setMusicTrack("biome-select");
        shellSound("select");

        const grid = element("biome-picker-grid");
        renderBiomePicker(grid, player, (biome) => {
          shellSound("select");
          void loadRuntime({ type: "descent", biome });
        });
        welcomeHome.hidden = true;
        welcomeLeaderboard.hidden = true;
        picker.hidden = false;
        grid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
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
profileName.addEventListener(
  "input",
  () => {
    profileName.removeAttribute("aria-invalid");
    profileStatus.textContent = "";
  },
  { signal: shellEvents.signal },
);
welcomeProfileForm.addEventListener(
  "submit",
  (event) => {
    if (runtimeStarted) return;
    event.preventDefault();
    if (!normalizePlayerName(profileName.value)) {
      profileStatus.textContent = COPY.profile.invalid;
      profileName.setAttribute("aria-invalid", "true");
      shellSound("back");
      profileName.focus();
      return;
    }
    profileName.removeAttribute("aria-invalid");
    const result = savePlayerIdentity(loadCampaignPlayer(), profileName.value);
    if (!result.ok) {
      profileStatus.textContent = COPY.profile.blocked;
      return;
    }
    shellSound("select");
    hydrateWelcome();
    void refreshLeaderboard();
    status.textContent = mapLanguage === "es" ? "Nombre guardado." : "Name saved.";
    element<HTMLButtonElement>("welcome-profile-edit").focus();
  },
  { signal: shellEvents.signal },
);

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
element<HTMLButtonElement>("welcome-music-toggle").addEventListener(
  "click",
  (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    shellSound("toggle");
    musicMuted = !musicMuted;
    audio.setMusicMuted(musicMuted);
    writeMusicMuted(musicMuted);
    applyWelcomeMusicToggle(button, musicMuted);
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
  const loading = watchLoading(
    () => waitingForSheets() || bootStatus.textContent || "Dungeon Escape",
  );
  void openHall(loading.progress)
    .finally(loading.finish)
    .catch((error) => {
      console.error("Map preparation failed", error);
      bootStatus.textContent =
        mapLanguage === "es" ? "No se pudieron cargar los mapas." : "Could not load the maps.";
      bootRetry.textContent = mapLanguage === "es" ? "Volver a intentar" : "Try again";
      bootRetry.hidden = false;
      boot.setAttribute("aria-busy", "false");
      bootRetry.focus();
    });
}

async function openHall(progress: () => void) {
  const spanish = mapLanguage === "es";
  if (shell) setShellInteraction(shell, "boot");
  boot.dataset.loadingMaps = "true";
  boot.setAttribute("aria-label", spanish ? "Cargando Dungeon Escape" : "Loading Dungeon Escape");
  bootStatus.textContent = spanish ? "Preparando los mapas…" : "Preparing the maps…";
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
        const step = isBiomeId(id)
          ? getBiomeIdentity(id).label
          : {
              scene: spanish ? "Trazando las salas" : "Building the halls",
              lights: spanish ? "Encendiendo las antorchas" : "Lighting the torches",
              surfaces: spanish ? "Puliendo el hierro" : "Polishing the iron",
              passage: spanish ? "Abriendo el pasillo" : "Opening the passage",
            }[id];
        if (id === "passage" && !fontsReady) {
          waitingForSheets = () => (fontsReady ? "" : spanish ? "tipografías" : "fonts");
        }
        bootStatus.textContent = n + 1 + " / " + total + "  ·  " + step;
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
    (continueButton.disabled ? element<HTMLButtonElement>("welcome-new") : continueButton).focus(),
  );
}
