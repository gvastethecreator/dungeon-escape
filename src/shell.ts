import { audio } from "./audio/sessionAudio";
import { portraitForIndex, randomPortraitIndex } from "./leaderboard/portraits";
import { loadLeaderboard } from "./leaderboard/client";
import { renderWelcomeLeaderboard } from "./leaderboard/render";
import { hashSeed } from "./core/random";
import { canContinueLocalRun, readLocalRunSave } from "./game/LocalRunSave";
import { readMusicMuted, writeMusicMuted } from "./game/MusicMutePreference";
import { readPlayerProfile, savePlayerIdentity } from "./game/PlayerProfile";
import { normalizePlayerName } from "./leaderboard/contract";
import { applyWelcomeMusicToggle } from "./ui/WelcomeMusicToggle";
import { shouldLoadDungeonRuntime, shellDescent } from "./shellRoute";
import { getBiomeIdentity, isBiomeId } from "./systems/BiomeIdentity";
import { resolveDungeonMood } from "./systems/DungeonMood";
import { BiomeScreenParticles } from "./ui/BiomeScreenParticles";
import { setShellInteraction } from "./ui/ShellInteraction";
import { ProfileAvatarControl } from "./ui/ProfileAvatarControl";
import { bindDomInput } from "./input";
import { input } from "./ui/Controls";
import { startWelcomeInput } from "./ui/MenuInput";
import { renderBiomePicker } from "./ui/BiomePicker";

import { readUserSettings } from "./game/UserSettings";
import { closeThreshold, lightThreshold } from "./ui/Threshold";

if (import.meta.env.PROD) {
  const root = new URL("/assets/", location.origin).href;
  let requested = false;
  function requestReload() {
    if (requested) return;
    requested = true;
    document.exitPointerLock();
    const spanish = navigator.language.startsWith("es");
    const prompt = document.createElement("dialog");
    const message = document.createElement("p");
    message.textContent = spanish
      ? "Faltan archivos de esta versión. Recarga la página para seguir jugando."
      : "Some files for this version are missing. Reload the page to keep playing.";
    const reload = document.createElement("button");
    reload.textContent = spanish ? "Recargar" : "Reload";
    reload.onclick = () => location.reload();
    prompt.className = "reload-game";
    prompt.append(message, reload);
    prompt.addEventListener("cancel", (event) => event.preventDefault());
    document.body.append(prompt);
    prompt.showModal();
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
const profileAvatar = element<HTMLImageElement>("welcome-profile-avatar-image");
const profileBack = element<HTMLButtonElement>("welcome-profile-back");
const profileSubmit = element<HTMLButtonElement>("welcome-profile-submit");
const continueButton = element<HTMLButtonElement>("welcome-continue");
const boot = element<HTMLElement>("boot-screen");
const bootFill = element<HTMLElement>("boot-fill");
const bootStatus = element<HTMLElement>("boot-status");
const bootRetry = element<HTMLButtonElement>("boot-retry");
const status = element<HTMLElement>("welcome-status");
const particleCanvas = element<HTMLCanvasElement>("welcome-particles");
const particles = new BiomeScreenParticles(particleCanvas, "ancient", { seedSalt: 71 });
lightThreshold(welcome);
let runtimeStarted = false;
let musicMuted = readMusicMuted();
const shellEvents = new AbortController();
let avatarDraft = randomPortraitIndex();
const profileAvatarControl = new ProfileAvatarControl(
  element<HTMLButtonElement>("welcome-profile-avatar"),
  profileAvatar,
  (index) => {
    avatarDraft = index;
  },
  shellEvents.signal,
);

function readShellProfile(): { name: string; avatarIndex: number } | null {
  const profile = readPlayerProfile();
  return profile ? { name: profile.name, avatarIndex: profile.avatarIndex } : null;
}

function showHome(): void {
  welcomeHome.hidden = false;
  welcomeProfile.hidden = true;
  welcomeLeaderboard.hidden = false;
  welcomeContent.classList.add("is-ranked");
}

function showProfile(required: boolean): void {
  const profile = readShellProfile();
  if (profile) {
    profileName.value = profile.name;
    avatarDraft = profile.avatarIndex;
    profileAvatarControl.setIndex(avatarDraft);
  }
  profileStatus.textContent = "";
  profileName.removeAttribute("aria-invalid");
  welcomeHome.hidden = true;
  welcomeProfile.hidden = false;
  welcomeLeaderboard.hidden = false;
  welcomeContent.classList.add("is-ranked");
  profileBack.hidden = required;
  profileSubmit.textContent = required ? "START NEW GAME" : "SAVE CHANGES";
  window.requestAnimationFrame(() => profileName.focus());
}

async function refreshLeaderboard(): Promise<void> {
  if (leaderboardRetry.disabled) return;
  const retryHadFocus = document.activeElement === leaderboardRetry;
  leaderboardRetry.disabled = true;
  leaderboardList.setAttribute("aria-busy", "true");
  leaderboardStatus.textContent = "Reading records…";
  try {
    const response = await loadLeaderboard();
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: response.entries,
      playerBiomeStars: response.playerBiomeStars ?? {},
      onPlaySeed: (entry) => {
        void loadRuntime({ type: "leaderboard-seed", seed: entry.seed, biome: entry.biome });
      },
    });
    hallToggle.hidden = response.entries.length === 0;
    leaderboardRetry.hidden = true;
    if (
      retryHadFocus &&
      (document.activeElement === document.body || document.activeElement === leaderboardRetry)
    )
      (hallToggle.hidden ? leaderboardStatus : hallToggle).focus();
    leaderboardStatus.textContent = response.entries.length
      ? `${response.entries.length} record${response.entries.length === 1 ? "" : "s"} in the hall.`
      : "No escapes recorded yet.";
  } catch (error) {
    if (runtimeStarted) return;
    renderWelcomeLeaderboard({
      list: leaderboardList,
      entries: [],
      playerBiomeStars: {},
      onPlaySeed: () => undefined,
    });
    hallToggle.hidden = true;
    leaderboardStatus.textContent = "Leaderboard unavailable.";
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
  const profile = readShellProfile();
  if (profile) {
    avatarDraft = profile.avatarIndex;
    profileName.value = profile.name;
    element<HTMLElement>("welcome-player-name").textContent = profile.name;
    element<HTMLImageElement>("welcome-player-avatar").src = portraitForIndex(
      profile.avatarIndex,
    ).src;
    showHome();
  } else {
    showProfile(true);
  }
  profileAvatarControl.setIndex(avatarDraft);

  let savedMapNotice = "";
  const save = readLocalRunSave(undefined, (notice) => {
    savedMapNotice = notice;
  });
  const canContinue = canContinueLocalRun(save);
  continueButton.disabled = !canContinue;
  continueButton.classList.toggle("is-featured", canContinue);
  element("welcome-new").classList.toggle("is-featured", !canContinue);
  welcomeSave.hidden = !canContinue;
  if (canContinue && save) {
    const biomeId = save.resume?.campaignBiomeId?.trim().toLowerCase();
    const biomeLabel =
      biomeId && isBiomeId(biomeId)
        ? getBiomeIdentity(biomeId).label
        : resolveDungeonMood({ seedHash: hashSeed(save.state.seed) }, save.state.profile).label;
    element<HTMLElement>("welcome-save-title").textContent = biomeLabel;
    element<HTMLElement>("welcome-save-details").textContent =
      `Floor ${save.state.floor} · ${save.state.foundKeyIds.length}/4 keys`;
    element<HTMLElement>("welcome-save-meta").textContent = "";
    status.textContent = "";
  } else {
    element<HTMLElement>("welcome-save-title").textContent = "";
    element<HTMLElement>("welcome-save-details").textContent = "";
    element<HTMLElement>("welcome-save-meta").textContent = "";
    status.textContent = savedMapNotice;
  }
  const musicButton = element<HTMLButtonElement>("welcome-music-toggle");
  applyWelcomeMusicToggle(musicButton, musicMuted, musicMuted ? "Enable music" : "Disable music");
}

async function loadRuntime(intent?: Window["__DUNGEON_SHELL_INTENT__"]): Promise<void> {
  if (runtimeStarted) return;
  runtimeStarted = true;
  if (shellDescent(intent)) audio.setMusicTrack("descent");
  shellEvents.abort();
  if (shell) shell.dataset.runtimeState = "loading";
  if (shell) setShellInteraction(shell, "boot");
  window.__DUNGEON_SHELL_INTENT__ = intent;
  particles.destroy();
  welcome.hidden = true;
  boot.hidden = false;
  boot.classList.remove("is-done");
  boot.setAttribute("aria-busy", "true");
  bootFill.style.width = "12%";
  bootStatus.textContent =
    intent?.type === "descent" ? getBiomeIdentity(intent.biome).label : "Opening the gate";
  document.body.classList.add("is-booting");
  try {
    await import("./main");
  } catch (error) {
    closeThreshold();
    console.error("Dungeon runtime failed to load", error);
    bootStatus.textContent = "Runtime failed to load. Reload the game to try again.";
    boot.setAttribute("aria-busy", "false");
    bootRetry.hidden = false;
    bootRetry.focus();
  }
}

const picker = element("welcome-biome-picker");
const back = element("biome-picker-back");
function shellSound(cue: "metal" | "toggle" | "select" | "back") {
  const sound = new Audio("/assets/audio/dungeon/ui-" + cue + ".opus");
  const mix = readUserSettings();
  sound.volume = mix.audioMuted ? 0 : 0.38 * mix.effectsVolume;
  void sound.play().catch(() => undefined);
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
        const player = readPlayerProfile();
        if (player) {
          audio.setMusicTrack("biome-select");
          shellSound("select");

          // Warm the world modules while choosing a biome, without starting the engine.
          void import("./world/DungeonWorld").catch(() => undefined);
          void import("./undercroft/Undercroft").catch(() => undefined);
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
      }
      void loadRuntime({ type: "click", targetId: id });
    },
    { signal: shellEvents.signal },
  );
}

for (const id of ["welcome-new", "welcome-continue", "welcome-custom"]) bindRouteButton(id);
bootRetry.addEventListener("click", () => window.location.reload());
leaderboardRetry.addEventListener("click", () => void refreshLeaderboard(), {
  signal: shellEvents.signal,
});

element<HTMLButtonElement>("welcome-profile-edit").addEventListener(
  "click",
  () => {
    shellSound("metal");
    showProfile(false);
  },
  { signal: shellEvents.signal },
);
function cancelProfile(): void {
  if (runtimeStarted || profileBack.hidden) return;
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
      profileStatus.textContent = "Use 1–20 letters, numbers, spaces, or . _ ' -";
      profileName.setAttribute("aria-invalid", "true");
      shellSound("back");
      profileName.focus();
      return;
    }
    profileName.removeAttribute("aria-invalid");
    const currentProfile = readPlayerProfile();
    if (currentProfile) {
      const result = savePlayerIdentity(currentProfile, profileName.value, avatarDraft);
      if (!result.ok) {
        profileStatus.textContent =
          "This browser blocked saving. Check storage access and try again.";
        return;
      }
      shellSound("select");
      hydrateWelcome();
      status.textContent = "Player saved.";
      element<HTMLButtonElement>("welcome-profile-edit").focus();
      return;
    }
    void loadRuntime({
      type: "profile-submit",
      profileName: profileName.value,
      avatarIndex: avatarDraft,
    });
  },
  { signal: shellEvents.signal },
);

element<HTMLButtonElement>("welcome-hall-toggle").addEventListener(
  "click",
  () => {
    const hall = element<HTMLElement>("welcome-leaderboard");
    const expanded = hall.classList.toggle("is-expanded");
    audio.setMusicTrack(expanded ? "hall" : "menu");
    shellSound(expanded ? "metal" : "back");
    element<HTMLButtonElement>("welcome-hall-toggle").setAttribute(
      "aria-expanded",
      String(expanded),
    );
    const label = hallToggle.querySelector<HTMLElement>("span");
    const arrow = hallToggle.lastElementChild;
    if (label) label.textContent = expanded ? "Back" : "Hall of Escapes";
    if (arrow) arrow.textContent = expanded ? "↑" : "→";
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
    applyWelcomeMusicToggle(button, musicMuted, musicMuted ? "Enable music" : "Disable music");
  },
  { signal: shellEvents.signal },
);

if (shouldLoadDungeonRuntime(window.location.search)) {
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
  shellEvents.signal.addEventListener("abort", bindDomInput(element("scene"), input));
  shellEvents.signal.addEventListener("abort", startWelcomeInput(welcome));
  void refreshLeaderboard();
  shell?.classList.add("is-welcome");
  shell?.setAttribute("data-runtime-state", "deferred");
  welcome.hidden = false;
  if (shell) setShellInteraction(shell, "welcome");
  particles.setActive(true);
  // Fetch after the first paint. The renderer and image loaders each wait
  // for idle time and stop when the shell hands off to the game.
  window.requestAnimationFrame(() => {
    if (runtimeStarted || document.hidden) return;
    void import("./systems/WelcomeGraphics")
      .then(({ prepareWelcomeGraphics }) =>
        prepareWelcomeGraphics(element<HTMLCanvasElement>("scene"), shellEvents.signal),
      )
      .catch(() => undefined);
  });
  document.body.classList.remove("is-booting");
  boot.hidden = true;
  boot.setAttribute("aria-busy", "false");
  window.requestAnimationFrame(() =>
    (continueButton.disabled ? element<HTMLButtonElement>("welcome-new") : continueButton).focus(),
  );
}
