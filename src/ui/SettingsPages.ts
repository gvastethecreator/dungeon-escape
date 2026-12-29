import "../styles/settings.css";
import { audio, applyAudioSettings } from "../audio/sessionAudio";
import {
  DEFAULT_USER_SETTINGS,
  readUserSettings,
  writeUserSettings,
  type UserSettings,
} from "../game/UserSettings";
import { motionPreference } from "../game/MotionPreference";
import { DEFAULT_INPUT_SETTINGS, INPUT_PROFILES, type InputSettings } from "../input";
import { mapLanguage } from "../systems/BiomeIdentity";
import { controls } from "./Controls";
import { bindControlsTable } from "./Bindings";
import { setToggleValue } from "./toggleValue";
import { turnPane } from "./Motion";

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const slider = (id: string) => el(id) as HTMLInputElement;
let settings = readUserSettings();
type Apply = (next: UserSettings, old: UserSettings) => void;
let apply: Apply | undefined;
export function connectSettings(callback: Apply) {
  apply = callback;
}
function note(en: string, es: string) {
  el("preference-status").textContent = mapLanguage === "es" ? es : en;
}
function failed() {
  note("Could not save settings.", "No se pudieron guardar los ajustes.");
}
export function updateUserSettings(patch: Partial<UserSettings>) {
  const old = settings;
  settings = { ...settings, ...patch };
  if (!writeUserSettings(settings)) failed();
  apply?.(settings, old);
}
function adjustPage() {
  const root = document.documentElement;
  root.toggleAttribute("data-large", settings.largeText);
  root.toggleAttribute("data-contrast", settings.highContrast);
  root.style.setProperty("--brightness", String(settings.brightness / 100));
  root.toggleAttribute("data-lit", settings.brightness !== 100);
  motionPreference.set(settings.reducedMotion);
}
export function mountSettings(welcome: boolean) {
  const panel = el("pause-settings");
  if (welcome) {
    el("welcome-profile").append(panel);
    requestAnimationFrame(() =>
      panel.querySelector<HTMLButtonElement>('[data-settings-page][aria-pressed="true"]')?.focus(),
    );
  } else {
    el("options-settings-back").after(panel);
  }
}

export function bindSettingsPages() {
  const welcome = el("welcome-screen");
  const panel = el("pause-settings");
  const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>("[data-settings-page]"));
  const group = panel.querySelector(".control-profiles")!;
  function save(change: Partial<InputSettings>) {
    const ok = controls.write(change);
    if (!ok) failed();
    sync();
    welcome.dispatchEvent(new Event("inputsettings"));
    return ok;
  }
  const table = bindControlsTable(save);
  const profiles = INPUT_PROFILES.map((profile) => {
    const b = document.createElement("button");
    b.type = "button";
    b.onclick = () => {
      save({ profile });
      table();
    };
    group.append(b);
    return b;
  });
  const audioLevels = [
    ["master", "masterVolume", "master"],
    ["music", "musicVolume", "music"],
    ["effects", "effectsVolume", "sfx"],
    ["voice", "voiceVolume", "voice"],
    ["ambience", "ambienceVolume", "ambience"],
    ["interface", "interfaceVolume", "ui"],
  ] as const;
  let sample: (typeof audioLevels)[number] = audioLevels[0];
  function syncSample() {
    const [id, key] = sample;
    const label = document.querySelector('label[for="' + id + '-volume"] span')!.textContent;
    const muted = settings.audioMuted || (id === "music" && audio.isMusicMuted);
    const value = muted
      ? mapLanguage === "es"
        ? "Silenciado"
        : "Muted"
      : Math.round(settings[key] * 100) + "%";
    button("test-audio").textContent =
      (mapLanguage === "es" ? "Probar sonido" : "Test sound") + " · " + label + " · " + value;
  }
  const scales = [
    ["brightness", "brightness", 1],
    ["scale", "scale", 1],
    ["fov", "fov", 1],
    ["bodycam-lens", "bodycamLens", 100],
    ["camera-bob", "cameraMotion", 100],
    ["shake", "shake", 100],
  ] as const;
  const toggles = [
    ["mute-away", "muteAway"],
    ["texture-smoothing-toggle", "textureSmoothing"],
    ["detailed-light-toggle", "detailedLight"],
    ["key-camera-toggle", "keyCamera"],
    ["bodycam-toggle", "bodycam"],
    ["large", "largeText"],
    ["contrast", "highContrast"],
    ["reduce", "reducedMotion"],
  ] as const;
  const switches = [
    ["invert-y", "invertY"],
    ["rumble", "rumble"],
    ["toggle-run", "toggleRun"],
    ["toggle-crouch", "toggleCrouch"],
  ] as const;
  function sensitivity() {
    switch (controls.read().profile) {
      case "keyboard-only":
        return "keyboardSensitivity";
      case "trackpad":
        return "trackpadSensitivity";
      default:
        return "mouseSensitivity";
    }
  }
  function paint(id: string, value: number, suffix = "%") {
    const s = slider(id);
    s.value = String(Math.round(value));
    el(id + "-value").textContent = s.value + suffix;
    s.style.setProperty(
      "--level",
      (100 * (s.valueAsNumber - Number(s.min))) / (Number(s.max) - Number(s.min)) + "%",
    );
  }
  function sync() {
    const es = mapLanguage === "es";
    const input = controls.read();
    syncSample();
    for (const [id, key] of audioLevels) paint(id + "-volume", settings[key] * 100);
    for (const [id, key, factor] of scales)
      paint(id, settings[key] * factor, id === "fov" ? "°" : "%");
    for (const [id, key] of toggles) {
      const quality = key === "detailedLight";
      setToggleValue(button(id), settings[key], quality ? "HIGH" : "ON", quality ? "LOW" : "OFF");
    }
    for (const [id, key] of switches) {
      const mode = key === "toggleRun" || key === "toggleCrouch";
      setToggleValue(
        button(id),
        input[key],
        mode ? (es ? "Alternar" : "Toggle") : "ON",
        mode ? (es ? "Mantener" : "Hold") : "OFF",
      );
    }
    setToggleValue(button("audio-toggle"), !settings.audioMuted, "ON", "OFF");
    setToggleValue(button("music-toggle"), !audio.isMusicMuted, "ON", "OFF");
    const limit = settings.fps ? String(settings.fps) : es ? "Sin límite" : "Unlimited";
    setToggleValue(button("fps"), !!settings.fps, limit, limit);
    setToggleValue(button("fullscreen"), !!document.fullscreenElement, "ON", "OFF");
    setToggleValue(button("language"), true, es ? "Español" : "English", "");
    const labels = es
      ? ["Teclado y mouse", "Panel táctil", "Solo teclado", "Mando"]
      : ["Keyboard & mouse", "Trackpad", "Keyboard only", "Gamepad"];
    profiles.forEach((b, i) => {
      b.textContent = labels[i];
      b.setAttribute("aria-pressed", String(INPUT_PROFILES[i] === input.profile));
    });
    const key = sensitivity();
    el("look-sensitivity").closest("label")!.querySelector("span")!.textContent =
      key === "keyboardSensitivity"
        ? es
          ? "Giro con teclado"
          : "Keyboard turning"
        : key === "trackpadSensitivity"
          ? es
            ? "Sensibilidad del panel"
            : "Trackpad sensitivity"
          : es
            ? "Sensibilidad del mouse"
            : "Mouse sensitivity";
    paint("look-sensitivity", input[key] * 100);
    paint("pad-look", input.gamepadSensitivity * 100);
    paint("stick-dead-zone", input.stickDeadZone * 100);
  }
  function change(patch: Partial<UserSettings>) {
    updateUserSettings(patch);
    if (
      "brightness" in patch ||
      "largeText" in patch ||
      "highContrast" in patch ||
      "reducedMotion" in patch
    )
      adjustPage();
    sync();
  }
  function mix() {
    applyAudioSettings(settings);
  }
  for (const level of audioLevels) {
    const [id, key] = level;
    const s = slider(id + "-volume");
    s.onfocus = () => {
      sample = level;
      syncSample();
    };
    s.oninput = () => {
      sample = level;
      change({
        [key]: s.valueAsNumber / 100,
        ...(key === "voiceVolume" ? { playerLines: s.valueAsNumber > 0 } : {}),
      });
      mix();
    };
  }
  for (const [id, key, factor] of scales) {
    const s = slider(id);
    s.oninput = () => change({ [key]: s.valueAsNumber / factor });
  }
  for (const [id, key] of switches)
    button(id).onclick = () => {
      save({ [key]: !controls.read()[key] });
      table();
    };
  for (const [id, key] of toggles)
    button(id).onclick = () => {
      change({ [key]: !settings[key] });
      if (key === "muteAway") mix();
    };
  slider("look-sensitivity").oninput = () =>
    save({ [sensitivity()]: slider("look-sensitivity").valueAsNumber / 100 });
  slider("stick-dead-zone").oninput = () =>
    save({ stickDeadZone: slider("stick-dead-zone").valueAsNumber / 100 });
  slider("pad-look").oninput = () =>
    save({ gamepadSensitivity: slider("pad-look").valueAsNumber / 100 });
  button("audio-toggle").onclick = () => {
    change({ audioMuted: !settings.audioMuted });
    mix();
  };
  button("music-toggle").onclick = () => button("welcome-music-toggle").click();
  button("welcome-music-toggle").addEventListener("click", () => queueMicrotask(sync));

  button("language").onclick = () => button("menu-language").click();
  button("test-audio").onclick = () => void audio.preview(sample[2]);
  button("fps").onclick = () => {
    const limits = [0, 30, 60, 90, 120];
    change({ fps: limits[(limits.indexOf(settings.fps) + 1) % limits.length] });
  };

  async function fullscreen(on: boolean) {
    try {
      if (on) await document.documentElement.requestFullscreen();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      change({ fullscreen: false });
      note("Full screen unavailable.", "Pantalla completa no disponible.");
    }
  }
  button("fullscreen").onclick = () => void fullscreen(!document.fullscreenElement);
  document.addEventListener("fullscreenchange", () =>
    change({ fullscreen: !!document.fullscreenElement }),
  );
  if (settings.fullscreen) {
    const restore = () => {
      if (settings.fullscreen && !document.fullscreenElement) void fullscreen(true);
    };
    const gesture = new AbortController();
    for (const event of ["pointerdown", "keydown"])
      window.addEventListener(
        event,
        () => {
          gesture.abort();
          restore();
        },
        { signal: gesture.signal, capture: true },
      );
  }
  button("reset-settings").onclick = () => {
    if (audio.isMusicMuted) button("welcome-music-toggle").click();
    if (document.fullscreenElement) void fullscreen(false);
    const language = navigator.language.startsWith("es") ? "es" : "en";
    if (language !== mapLanguage) button("menu-language").click();
    note("Defaults restored.", "Ajustes originales restablecidos.");
    sample = audioLevels[0];
    save(DEFAULT_INPUT_SETTINGS);
    change(DEFAULT_USER_SETTINGS);
    mix();
    table();
  };
  tabs.forEach(
    (tab, i) =>
      (tab.onclick = () => {
        const active = tabs.findIndex((b) => b.getAttribute("aria-pressed") === "true");
        const page = (of: Element) => el(of.getAttribute("aria-controls")!);
        const turn = () => {
          for (const other of tabs) {
            other.setAttribute("aria-pressed", String(other === tab));
            page(other).hidden = other !== tab;
          }
          note("", "");
          if (tab.dataset.settingsPage === "bindings") table();
          sync();
        };
        if (i === active) turn();
        else turnPane(panel, i < active ? "previous" : "next", tabs.map(page), turn);
      }),
  );
  welcome.addEventListener("menulanguage", () => {
    sync();
    table();
  });
  for (const event of ["blur", "focus"]) window.addEventListener(event, mix);
  document.addEventListener("visibilitychange", mix);
  button("options-settings").addEventListener("click", sync);
  sync();
  adjustPage();
}
