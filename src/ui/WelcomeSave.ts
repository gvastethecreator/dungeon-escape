/** The saved run on the welcome screen: biome, floor, time played and age of the save. */
import { hashSeed } from "../core/random";
import type { DungeonDomainState } from "../domain/bridge";
import { getBiomeIdentity, isBiomeId } from "../systems/BiomeIdentity";
import { resolveDungeonMood } from "../systems/DungeonMood";
import { elements } from "./AppElements";

export type ContinuePresentation = {
  readonly runSeconds?: number;
  readonly savedAt?: number;
  readonly biomeId?: string;
};

/** Prefer resume biome; otherwise resolve the same seed/profile look as generation. */
function continueBiomeLabel(
  state: DungeonDomainState,
  presentation: ContinuePresentation = {},
): string {
  const fromResume = presentation.biomeId?.trim().toLowerCase();
  const id =
    fromResume && isBiomeId(fromResume)
      ? fromResume
      : resolveDungeonMood({ seedHash: hashSeed(state.seed) }, state.profile).id;
  elements.welcomeSaveTitle.dataset.biomeId = id;
  return getBiomeIdentity(id).label;
}

function continueDurationLabel(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return `${minutes} min played`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return `${hours}h ${String(remaining).padStart(2, "0")}m played`;
}

function saveAgeLabel(savedAt: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - savedAt) / 60_000));
  if (minutes < 1) return "Last save just now";
  if (minutes < 60) return `Last save ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `Last save ${hours}h ago`;
}

export function syncWelcomeSaveSummary(
  state: DungeonDomainState | null,
  presentation: ContinuePresentation = {},
): void {
  elements.welcomeSave.hidden = state === null;
  if (!state) {
    elements.welcomeSaveTitle.textContent = "";
    elements.welcomeSaveDetails.textContent = "";
    elements.welcomeSaveMeta.textContent = "";
    return;
  }
  elements.welcomeSaveTitle.textContent = continueBiomeLabel(state, presentation);
  const progress = `${state.foundKeyIds.length} / 4 keys`;
  elements.welcomeSaveDetails.textContent = `Floor ${Math.max(1, state.floor)} · ${
    presentation.runSeconds === undefined
      ? progress
      : continueDurationLabel(presentation.runSeconds)
  }`;
  elements.welcomeSaveMeta.textContent = presentation.savedAt
    ? saveAgeLabel(presentation.savedAt)
    : `Campaign descent · ${progress}`;
}
