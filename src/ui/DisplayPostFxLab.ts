/**
 * The CRT switch and its developer lab: presets, sliders, the copied configuration and
 * the rule that drops the effect when frames are slow. Opening the lab pauses the game,
 * so the page owns that part (`setOpen`).
 */
import { mapLanguage } from "../systems/BiomeIdentity";
import { stepAdaptiveCrt } from "../systems/AdaptiveCrtPolicy";
import {
  DEFAULT_DISPLAY_POST_FX_TUNING,
  displayPostFxPreset,
  normalizeDisplayPostFxTuning,
  readDisplayPostFxTuning,
  writeDisplayPostFxTuning,
  type DisplayPostFxTuning,
} from "../systems/DisplayPostFxTuning";
import type { PovPostFx } from "../systems/PovPostFx";
import { elements } from "./AppElements";
import { COPY } from "./copy";
import { setToggleValue } from "./toggleValue";

const DISPLAY_TUNING_FIELDS = [
  "halation",
  "persistence",
  "scanlines",
  "phosphorMask",
  "brightness",
  "curvatureScale",
  "grainScale",
] as const satisfies readonly (keyof DisplayPostFxTuning)[];
type DisplayTuningField = (typeof DISPLAY_TUNING_FIELDS)[number];

function isDisplayTuningField(value: string | undefined): value is DisplayTuningField {
  return DISPLAY_TUNING_FIELDS.includes(value as DisplayTuningField);
}

function displayTuningLabel(field: DisplayTuningField, value: number): string {
  return field === "brightness" || field === "curvatureScale" || field === "grainScale"
    ? `${value.toFixed(2)}×`
    : `${Math.round(value * 100)}%`;
}

export interface DisplayPostFxLabPorts {
  povPost: Pick<PovPostFx, "setCrtEnabled" | "setDisplayTuning">;
  renderer: {
    readonly info: {
      readonly memory: { readonly programs?: number };
      readonly programs?: readonly unknown[] | null;
    };
  };
  devTools: boolean;
  crtEnabled: boolean;
  crtDefault: boolean;
  manualOverride: boolean;
  crtDisableMs: number;
  setOpen: (open: boolean) => void;
  saveCrtEnabled: (enabled: boolean) => void;
  setStatus: (text: string) => void;
  playTick: () => void;
}

export function createDisplayPostFxLab(ports: DisplayPostFxLabPorts) {
  const { povPost, devTools } = ports;
  let tuning: DisplayPostFxTuning = devTools
    ? readDisplayPostFxTuning()
    : { ...DEFAULT_DISPLAY_POST_FX_TUNING };
  let crtEnabled = ports.crtEnabled;
  /** When frame time stays above budget, drop CRT without fighting a manual toggle. */
  let autoDisabled = false;
  let manualOverride = ports.manualOverride;
  let lastReadoutAt = 0;

  function syncCrtToggleUi(): void {
    elements.shell.classList.toggle("crt-off", !crtEnabled);
    setToggleValue(elements.crtToggle, crtEnabled, COPY.hud.crtOn, COPY.hud.crtOff);
    elements.crtToggle.title =
      mapLanguage === "es"
        ? crtEnabled
          ? "Desactivar CRT"
          : "Activar CRT"
        : crtEnabled
          ? "Turn CRT off"
          : "Turn CRT on";
  }

  function currentDisplayPostFxConfig(): string {
    return JSON.stringify(
      {
        crtEnabled,
        tuning,
      },
      null,
      2,
    );
  }

  function persistDisplayPostFxTuning(): void {
    if (devTools) writeDisplayPostFxTuning(tuning);
  }

  function syncDisplayPostFxLabUi(presetId = "custom"): void {
    elements.displayPostFxPreset.value = presetId;
    for (const input of elements.displayTuningInputs) {
      const field = input.dataset.displayTuning;
      if (!isDisplayTuningField(field)) continue;
      input.value = String(Math.round(tuning[field] * 100));
    }
    for (const output of elements.displayTuningOutputs) {
      const field = output.dataset.displayTuningOutput;
      if (!isDisplayTuningField(field)) continue;
      output.value = displayTuningLabel(field, tuning[field]);
    }
    elements.displayPostFxConfig.value = currentDisplayPostFxConfig();
    povPost.setDisplayTuning(tuning);
  }

  function markDisplayPostFxCustom(): void {
    if (devTools) {
      elements.displayPostFxPreset.value = "custom";
      elements.displayPostFxConfig.value = currentDisplayPostFxConfig();
    }
  }

  function applyDisplayPostFxPreset(presetId: string): void {
    if (!devTools) return;
    const preset = displayPostFxPreset(presetId);
    if (!preset) return;
    tuning = { ...preset.tuning };
    if (!crtEnabled) {
      crtEnabled = true;
      manualOverride = true;
      autoDisabled = false;
      povPost.setCrtEnabled(true);
      syncCrtToggleUi();
    }
    persistDisplayPostFxTuning();
    syncDisplayPostFxLabUi(preset.id);
    ports.setStatus(`${preset.label} applied.`);
  }

  /**
   * Drops the CRT when the frame budget is missed (Firefox especially). The manual switch
   * wins, so the player can force it back on.
   */
  function stepAdaptive(frameMs: number): void {
    const previousCrtEnabled = crtEnabled;
    const nextCrt = stepAdaptiveCrt(
      { enabled: crtEnabled, autoDisabled: autoDisabled },
      {
        frameMs,
        disableMs: ports.crtDisableMs,
        manualOverride: manualOverride,
        enableByDefault: ports.crtDefault,
      },
    );
    crtEnabled = nextCrt.enabled;
    autoDisabled = nextCrt.autoDisabled;
    // Match pre-extraction host: only push presentation when enabled flips.
    // Recover-to-off clears the latch without a redundant CRT toggle sync.
    if (crtEnabled !== previousCrtEnabled) {
      povPost.setCrtEnabled(crtEnabled);
      syncCrtToggleUi();
    }
  }

  function syncReadout(now: number, frameMs: number, calls: number): void {
    if (devTools && elements.displayPostFxLab.open && now - lastReadoutAt > 240) {
      elements.displayDebugFrame.value = `${frameMs.toFixed(1)}ms`;
      elements.displayDebugCalls.value = String(calls);
      elements.displayDebugPrograms.value = String(
        ports.renderer.info.memory.programs ?? ports.renderer.info.programs?.length ?? 0,
      );
      lastReadoutAt = now;
    }
  }

  // Apply the capability default before the first paint.
  povPost.setCrtEnabled(crtEnabled);
  elements.welcomeScreen.addEventListener("menulanguage", syncCrtToggleUi);
  syncCrtToggleUi();
  syncDisplayPostFxLabUi();

  elements.crtToggle.addEventListener("click", () => {
    crtEnabled = !crtEnabled;
    manualOverride = true;
    autoDisabled = false;
    povPost.setCrtEnabled(crtEnabled);
    syncCrtToggleUi();
    markDisplayPostFxCustom();
    ports.saveCrtEnabled(crtEnabled);
    ports.setStatus(crtEnabled ? "CRT on." : "CRT off.");
  });

  elements.displayPostFxLaunch.addEventListener("click", () => ports.setOpen(true));
  elements.displayPostFxSummary.addEventListener("click", (event) => {
    event.preventDefault();
    ports.setOpen(!elements.displayPostFxLab.open);
  });
  elements.displayPostFxPreset.addEventListener("change", () => {
    applyDisplayPostFxPreset(elements.displayPostFxPreset.value);
  });
  for (const input of elements.displayTuningInputs) {
    input.addEventListener("input", () => {
      if (!devTools) return;
      const field = input.dataset.displayTuning;
      if (!isDisplayTuningField(field)) return;
      tuning = normalizeDisplayPostFxTuning({
        ...tuning,
        [field]: Number(input.value) / 100,
      });
      syncDisplayPostFxLabUi();
    });
    input.addEventListener("change", () => {
      if (!devTools) return;
      persistDisplayPostFxTuning();
      ports.playTick();
    });
  }
  elements.displayPostFxCopy.addEventListener("click", async () => {
    if (!devTools) return;
    const config = currentDisplayPostFxConfig();
    elements.displayPostFxConfig.value = config;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(config);
      ports.setStatus("CRT configuration copied.");
    } catch {
      elements.displayPostFxConfig.focus();
      elements.displayPostFxConfig.select();
      ports.setStatus("Copy failed. Select the CRT configuration manually.");
    }
  });
  elements.displayPostFxReset.addEventListener("click", () => {
    applyDisplayPostFxPreset("balanced");
  });

  return {
    restoreCrt() {
      manualOverride = false;
      autoDisabled = false;
      crtEnabled = ports.crtDefault;
      povPost.setCrtEnabled(crtEnabled);
      syncCrtToggleUi();
    },
    get crtEnabled(): boolean {
      return crtEnabled;
    },
    sync: syncDisplayPostFxLabUi,
    stepAdaptive,
    syncReadout,
  };
}
