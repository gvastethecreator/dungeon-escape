/**
 * The end of a run: the result screen, the score for the Hall and the next biome. The
 * page owns the run; this module reads it through `run` and writes only the profile.
 */
import { recordMapBest } from "../game/MapBest";
import type { GameAudio, MusicTrack } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import {
  completeCampaignBiome,
  isBiomeUnlocked,
  writePlayerProfile,
  type PlayerProfile,
} from "../game/PlayerProfile";
import type { PlayRuntimeSnapshot, PlayRuntimeState } from "../game/PlayRuntime";
import { isLeaderboardEligible, type RunSource } from "../game/RunSource";
import { loadLeaderboard } from "../leaderboard/client";
import { computeLeaderboardScore } from "../leaderboard/contract";
import { DeathScreen } from "./DeathScreen";
import { createEscapeScore } from "./EscapeScore";
import type { FirstPersonController } from "../player/FirstPersonController";
import { nextBiomeId } from "../systems/BiomeCampaign";
import { getBiomeIdentity, mapLanguage, type BiomeId } from "../systems/BiomeIdentity";
import { biomeScreenArtSrc } from "../systems/BiomeScreenArt";
import { getDungeonMood, type DungeonMood, type DungeonMoodId } from "../systems/DungeonMood";
import { elements } from "./AppElements";
import { BiomeScreenParticles } from "./BiomeScreenParticles";
import { COPY, formatTime } from "./copy";
import { RoundResultsController, type RoundResultsState } from "./RoundResultsController";

export interface RunEndScreenPorts {
  audio: Pick<GameAudio, "play">;
  controller: Pick<FirstPersonController, "setEnabled" | "releasePointerLock" | "getState">;
  playRuntime: { state(): Readonly<PlayRuntimeState>; snapshot(): PlayRuntimeSnapshot };
  visualQa: boolean;
  readonly practice?: boolean;
  /** Live view of the run. */
  run: {
    readonly dungeon: DungeonData | null;
    readonly mood: DungeonMood | null;
    readonly forcedMoodId: DungeonMoodId | null;
    readonly source: RunSource;
    readonly engineMode: string;
    readonly welcomeOpen: boolean;
    /** Enemy density 0..1, which the score uses. */
    readonly difficulty: number;
    readonly hallRunId: string;
  };
  profile: { current: PlayerProfile };
  setMusicBed: (track: MusicTrack | null) => void;
  setActiveBiomeMusic: () => void;
  canEnablePlayController: () => boolean;
  recordPlayerRunCompleted: () => void;
  syncPlayerProfileUi: () => void;
  renderBiomePicker: () => void;
  playCue: (cue: "mode") => void;
}

export function createRunEndScreen(ports: RunEndScreenPorts) {
  const { audio, controller, playRuntime, run, profile } = ports;
  const endScreenParticles = new BiomeScreenParticles(elements.endParticles, "ancient", {
    density: 0.9,
    seedSalt: 43,
  });
  const roundResults = new RoundResultsController((limit) => loadLeaderboard(limit));
  let campaignClearRecordedForRun = false;
  const scoreForm = createEscapeScore(profile, () => {
    ports.syncPlayerProfileUi();
    ports.renderBiomePicker();
  });

  function escape(seconds: number, distance: number) {
    return {
      runId: run.hallRunId,
      durationMs: Math.max(1_000, Math.round(seconds * 1000)),
      distanceM: Math.max(0, Math.round(distance)),
      stonesFound: playRuntime.state().quest.keysFound,
      biome: run.mood ? getBiomeIdentity(run.mood.id).scoreKey : "Unknown",
      seed: run.dungeon?.seed ?? "Unknown",
      difficultyValue: run.difficulty,
      roomCount: run.dungeon?.stats.roomCount ?? 28,
      runSource: "campaign" as const,
    };
  }

  function showMapScore(seconds: number, distance: number, next: HTMLButtonElement) {
    if (ports.practice || !isLeaderboardEligible(run.source)) return () => true;
    if (!ports.visualQa && run.mood) recordMapBest(run.mood.id, seconds);
    scoreForm.show(escape(seconds, distance), next);
    return scoreForm.leave;
  }

  function renderEndLeaderboardComparison(state: RoundResultsState): void {
    elements.endLeaderboardComparison.dataset.state = state.kind;
    elements.endLeaderboardRank.textContent = state.rank;
    elements.endLeaderboardDelta.textContent = state.detail;
  }

  function prepareLeaderboardSubmission(seconds: number, distance: number): void {
    const result = escape(seconds, distance);
    const score = computeLeaderboardScore(result);
    elements.endScore.textContent = score.toLocaleString(mapLanguage === "es" ? "es-AR" : "en-US");
    if (ports.practice || !isLeaderboardEligible(run.source)) {
      roundResults.showCustom(renderEndLeaderboardComparison);
      scoreForm.close();
      return;
    }
    void roundResults.begin(score, renderEndLeaderboardComparison);
    elements.endLeaderboardNote.after(elements.endLeaderboardForm);
    scoreForm.show(result, elements.newDungeon, (entry) => {
      roundResults.save(entry.rank, entry.score, renderEndLeaderboardComparison);
    });
  }

  // A player may reach the final map from an older unsigned checkpoint.
  elements.endOverlay.addEventListener(
    "click",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".end-actions button") &&
        !scoreForm.leave()
      ) {
        event.stopPropagation();
      }
    },
    true,
  );

  /** Next run stays in the layout: enabled only when a campaign biome remains. */
  function setEndNextBiomeDisabled(label = COPY.end.nextRun): void {
    elements.endNextBiome.hidden = false;
    elements.endNextBiome.disabled = true;
    elements.endNextBiome.dataset.biomeId = "";
    elements.endNextBiome.textContent = label;
    elements.endNextBiome.setAttribute("aria-disabled", "true");
  }

  function setEndNextBiomeEnabled(biomeId: string, label: string): void {
    elements.endNextBiome.hidden = false;
    elements.endNextBiome.disabled = false;
    elements.endNextBiome.dataset.biomeId = biomeId;
    elements.endNextBiome.textContent = COPY.end.nextBiome(label);
    elements.endNextBiome.setAttribute("aria-disabled", "false");
  }

  function hideEndNextBiome(): void {
    // Overlay closed: drop out of the action row entirely.
    elements.endNextBiome.hidden = true;
    elements.endNextBiome.disabled = true;
    elements.endNextBiome.dataset.biomeId = "";
    elements.endNextBiome.textContent = COPY.end.nextRun;
    elements.endNextBiome.setAttribute("aria-disabled", "true");
  }

  function revealEndNextBiomeAfterSave(): void {
    const moodId = run.forcedMoodId ?? run.mood?.id ?? null;
    if (!moodId) {
      setEndNextBiomeDisabled();
      return;
    }
    const nextId = nextBiomeId(moodId);
    if (!nextId) {
      setEndNextBiomeDisabled();
      elements.endLeaderboardNote.hidden = false;
      elements.endLeaderboardNote.textContent = COPY.end.finalBiomeSaved;
      return;
    }
    if (!isBiomeUnlocked(profile.current, nextId)) {
      setEndNextBiomeDisabled();
      return;
    }
    const label = getDungeonMood(nextId).label;
    setEndNextBiomeEnabled(nextId, label);
  }

  function recordCampaignClear(biomeId: BiomeId): void {
    if (ports.practice || campaignClearRecordedForRun || run.source !== "campaign") {
      return;
    }
    const nextProfile = completeCampaignBiome(profile.current, biomeId);
    if (nextProfile === profile.current) return;
    profile.current = nextProfile;
    campaignClearRecordedForRun = true;
    if (!nextProfile.name) writePlayerProfile(nextProfile);
    ports.syncPlayerProfileUi();
    ports.renderBiomePicker();
  }

  function resetCampaignClear(): void {
    campaignClearRecordedForRun = false;
  }

  function revealDetails(open: boolean) {
    elements.endResults.hidden = !open;
    elements.endDetails.setAttribute("aria-expanded", String(open));
    elements.endDetails.textContent =
      (mapLanguage === "es" ? "Detalles" : "Run details") + (open ? " −" : " +");
  }
  elements.endDetails.addEventListener("click", () => {
    revealDetails(elements.endResults.hasAttribute("hidden"));
  });

  const death = new DeathScreen(() => {
    controller.releasePointerLock();
    focusEndAction();
  });

  function closeEndOverlay(): void {
    death.clear();
    endScreenParticles.setActive(false);
    elements.endOverlay.hidden = true;
    scoreForm.close();
    elements.endLeaderboardNote.hidden = true;
    elements.endLeaderboardNote.textContent = "";
    hideEndNextBiome();
    roundResults.reset();
    elements.shell.dataset.mode = run.engineMode === "play" ? "playing" : run.engineMode;
    controller.setEnabled(ports.canEnablePlayController());
    if (!run.welcomeOpen && run.engineMode === "play") ports.setActiveBiomeMusic();
  }

  function prepareVictory() {
    const art = elements.endArt;
    const id = run.mood?.id ?? "ancient";
    if (art.dataset.biomeId !== id) {
      art.dataset.biomeId = id;
      art.src = biomeScreenArtSrc(id, "ending");
    }
    art.loading = "eager";
    void art.decode().catch(() => undefined);
  }

  function showEndOverlay(mode: "dead" | "won", freshDeath = false): void {
    elements.shell.dataset.mode = mode;
    elements.endHome.textContent = mapLanguage === "es" ? "Menú principal" : "Main menu";
    elements.endHome.title =
      mapLanguage === "es" ? "Volver al menú principal" : "Return to the main menu";
    controller.setEnabled(false);
    if (!freshDeath) controller.releasePointerLock();
    // A restored finished run remains useful context in editor/debug, but its
    // play-only ending must never cover the creation workspace.
    if (run.engineMode !== "play") {
      closeEndOverlay();
      return;
    }
    if (!ports.visualQa) ports.recordPlayerRunCompleted();
    const activeMood = run.mood;
    const endingBiomeId = activeMood?.id ?? "ancient";
    if (mode === "won" && elements.endArt.dataset.biomeId !== endingBiomeId) prepareVictory();
    elements.endOverlay.dataset.end = mode;
    elements.endDetails.hidden = mode !== "won";
    revealDetails(false);
    elements.endOverlay.hidden = false;
    endScreenParticles.setBiome(endingBiomeId);
    endScreenParticles.setActive(mode === "won");
    if (mode === "won") {
      audio.play("win");
      ports.setMusicBed("win");
      elements.endKicker.textContent = COPY.end.winKicker;
      elements.endTitle.textContent = COPY.end.winTitle;
      elements.endCopy.textContent = COPY.end.winLead;
      const result = playRuntime.snapshot();
      const quest = playRuntime.state().quest;
      const player = controller.getState();
      elements.endTime.textContent = formatTime(result.runSeconds);
      elements.endKeys.textContent = `${quest.keysFound} / ${quest.keysTotal}`;
      elements.endDistance.textContent = `${Math.round(player.distanceTravelled)} m`;
      const biome = activeMood?.label ?? "Unknown";
      const seed = run.dungeon?.seed ?? "Unknown";
      elements.endBiome.textContent = biome;
      elements.endSeed.textContent = seed;
      if (run.source === "custom") {
        hideEndNextBiome();
        elements.retry.hidden = false;
        elements.retry.textContent = COPY.end.replay;
        elements.newDungeon.textContent = COPY.end.editor;
      } else {
        recordCampaignClear(endingBiomeId as BiomeId);
        revealEndNextBiomeAfterSave();
        elements.retry.hidden = true;
        elements.newDungeon.textContent = COPY.end.next;
      }
      prepareLeaderboardSubmission(result.runSeconds, player.distanceTravelled);
    } else {
      audio.play("lose");
      elements.endKicker.textContent = COPY.end.loseKicker;
      elements.endTitle.textContent = COPY.end.loseTitle;
      const deathQuest = playRuntime.state().quest;
      elements.endCopy.textContent = COPY.end.loseProgress(
        deathQuest.keysFound,
        deathQuest.keysTotal,
        playRuntime.snapshot().runSeconds,
      );
      scoreForm.close();
      elements.endLeaderboardNote.hidden = true;
      elements.endLeaderboardNote.textContent = "";
      hideEndNextBiome();
      elements.retry.textContent = COPY.end.retry;
      elements.retry.hidden = false;
      elements.newDungeon.textContent = COPY.end.newDungeon;
    }
    if (freshDeath) death.start();
    else window.requestAnimationFrame(focusEndAction);
  }

  function focusEndAction(): void {
    if (elements.endOverlay.hidden || death.running) return;
    if (elements.shell.dataset.mode === "dead" || run.source === "custom") elements.retry.focus();
    else if (!elements.endLeaderboardForm.hidden && !elements.leaderboardName.disabled)
      elements.leaderboardName.focus();
    else if (!elements.endLeaderboardForm.hidden && !elements.leaderboardSubmit.disabled)
      elements.leaderboardSubmit.focus();
    else if (!elements.endNextBiome.hidden && !elements.endNextBiome.disabled)
      elements.endNextBiome.focus();
    else elements.newDungeon.focus();
  }

  return {
    death,
    prepareVictory,
    showDeath: () => showEndOverlay("dead", true),
    closeEndOverlay,
    showEndOverlay,
    focusEndAction,
    resetCampaignClear,
    showMapScore,
  };
}
