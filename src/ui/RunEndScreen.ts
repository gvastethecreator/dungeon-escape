/**
 * The end of a run: the result screen, the score for the Hall and the next biome. The
 * page owns the run; this module reads it through `run` and writes only the profile.
 */
import type { GameAudio, MusicTrack } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import {
  completeCampaignBiome,
  isBiomeUnlocked,
  updatePlayerIdentity,
  writePlayerProfile,
  type PlayerProfile,
} from "../game/PlayerProfile";
import type { PlayRuntimeSnapshot, PlayRuntimeState } from "../game/PlayRuntime";
import { isLeaderboardEligible, type RunSource } from "../game/RunSource";
import { loadLeaderboard, submitLeaderboardEntry } from "../leaderboard/client";
import {
  computeLeaderboardScore,
  normalizePlayerName,
  type LeaderboardSubmissionInput,
} from "../leaderboard/contract";
import type { FirstPersonController } from "../player/FirstPersonController";
import { nextBiomeId } from "../systems/BiomeCampaign";
import type { BiomeId } from "../systems/BiomeIdentity";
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
  };
  profile: { current: PlayerProfile };
  setMusicBed: (track: MusicTrack | null) => void;
  setActiveBiomeMusic: () => void;
  canEnablePlayController: () => boolean;
  recordPlayerRunCompleted: () => void;
  syncPlayerProfileUi: () => void;
  renderBiomePicker: () => void;
  refreshLeaderboard: () => Promise<void>;
  setStatus: (text: string) => void;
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
  let pendingLeaderboardSubmission: Omit<LeaderboardSubmissionInput, "playerName"> | null = null;
  let leaderboardSubmissionPending = false;

  function createLeaderboardRunId(): string {
    const unique = crypto.randomUUID?.() ?? `${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
    return `run_${unique}`;
  }

  function renderEndLeaderboardComparison(state: RoundResultsState): void {
    elements.endLeaderboardComparison.dataset.state = state.kind;
    elements.endLeaderboardRank.textContent = state.rank;
    elements.endLeaderboardDelta.textContent = state.detail;
  }

  function prepareLeaderboardSubmission(
    runSeconds: number,
    distanceM: number,
    biome: string,
    seed: string,
    roomCount: number,
  ): void {
    const durationMs = Math.max(1_000, Math.round(runSeconds * 1000));
    const difficultyValue = run.difficulty;
    const score = computeLeaderboardScore({
      durationMs,
      difficultyValue,
      roomCount,
    });
    elements.endScore.textContent = score.toLocaleString("en-US");
    // Custom Run / Undercroft / Map Tools: show the local score, never open Hall submit.
    if (!isLeaderboardEligible(run.source)) {
      roundResults.showCustom(renderEndLeaderboardComparison);
      pendingLeaderboardSubmission = null;
      elements.endLeaderboardForm.hidden = true;
      elements.endLeaderboardNote.hidden = true;
      elements.endLeaderboardNote.textContent = "";
      return;
    }

    void roundResults.begin(score, renderEndLeaderboardComparison);

    pendingLeaderboardSubmission = {
      runId: createLeaderboardRunId(),
      durationMs,
      distanceM: Math.max(0, Math.round(distanceM)),
      stonesFound: playRuntime.state().quest.keysFound,
      biome,
      seed,
      difficultyValue,
      roomCount,
      runSource: "campaign",
    };
    elements.endLeaderboardNote.hidden = true;
    elements.endLeaderboardNote.textContent = "";
    elements.endLeaderboardForm.hidden = false;
    elements.leaderboardName.disabled = false;
    elements.leaderboardSubmit.disabled = false;
    elements.leaderboardSubmit.textContent = COPY.leaderboard.submit;
    elements.leaderboardSubmitStatus.textContent = "";
    elements.leaderboardName.value = profile.current.name;
    const hasSavedIdentity = !!profile.current.name;
    elements.leaderboardName.disabled = hasSavedIdentity;
    if (hasSavedIdentity) {
      elements.leaderboardSubmit.disabled = true;
      elements.leaderboardSubmit.textContent = COPY.leaderboard.saving;
      elements.leaderboardSubmitStatus.textContent = COPY.leaderboard.saving;
      queueMicrotask(() => void submitPreparedLeaderboardEntry());
    }
  }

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
      // Final campaign step: keep the save status and note the end of the ramp.
      if (!elements.leaderboardSubmitStatus.textContent.includes("Final biome")) {
        elements.leaderboardSubmitStatus.textContent = [
          elements.leaderboardSubmitStatus.textContent,
          COPY.end.finalBiomeSaved,
        ]
          .filter(Boolean)
          .join(" ");
      }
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
    if (campaignClearRecordedForRun || run.source !== "campaign") {
      return;
    }
    const nextProfile = completeCampaignBiome(profile.current, biomeId);
    if (nextProfile === profile.current) return;
    profile.current = nextProfile;
    campaignClearRecordedForRun = true;
    if (!writePlayerProfile(nextProfile)) {
      elements.leaderboardSubmitStatus.textContent =
        "Level cleared, but browser progress could not be saved.";
    }
    ports.syncPlayerProfileUi();
    ports.renderBiomePicker();
  }

  function resetCampaignClear(): void {
    campaignClearRecordedForRun = false;
  }

  function revealDetails(open: boolean) {
    elements.endResults.hidden = !open;
    elements.endDetails.setAttribute("aria-expanded", String(open));
    elements.endDetails.textContent = open ? "Run details −" : "Run details +";
  }
  elements.endDetails.addEventListener("click", () => {
    ports.playCue("mode");
    revealDetails(elements.endResults.hasAttribute("hidden"));
  });

  function closeEndOverlay(): void {
    endScreenParticles.setActive(false);
    elements.endOverlay.hidden = true;
    elements.endLeaderboardForm.hidden = true;
    elements.endLeaderboardNote.hidden = true;
    elements.endLeaderboardNote.textContent = "";
    hideEndNextBiome();
    pendingLeaderboardSubmission = null;
    leaderboardSubmissionPending = false;
    roundResults.reset();
    elements.shell.dataset.mode = run.engineMode === "play" ? "playing" : run.engineMode;
    controller.setEnabled(ports.canEnablePlayController());
    if (!run.welcomeOpen && run.engineMode === "play") ports.setActiveBiomeMusic();
  }

  function showEndOverlay(mode: "dead" | "won"): void {
    elements.shell.dataset.mode = mode;
    controller.setEnabled(false);
    controller.releasePointerLock();
    // A restored finished run remains useful context in editor/debug, but its
    // play-only ending must never cover the creation workspace.
    if (run.engineMode !== "play") {
      closeEndOverlay();
      return;
    }
    if (!ports.visualQa) ports.recordPlayerRunCompleted();
    const activeMood = run.mood;
    const endingBiomeId = activeMood?.id ?? "ancient";
    elements.endArt.src = biomeScreenArtSrc(endingBiomeId, "ending");
    elements.endArt.dataset.biomeId = endingBiomeId;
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
      prepareLeaderboardSubmission(
        result.runSeconds,
        player.distanceTravelled,
        biome,
        seed,
        run.dungeon?.stats.roomCount ?? 28,
      );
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
      elements.endLeaderboardForm.hidden = true;
      elements.endLeaderboardNote.hidden = true;
      elements.endLeaderboardNote.textContent = "";
      hideEndNextBiome();
      pendingLeaderboardSubmission = null;
      elements.retry.textContent = COPY.end.retry;
      elements.retry.hidden = false;
      elements.newDungeon.textContent = COPY.end.newDungeon;
    }
    window.requestAnimationFrame(focusEndAction);
  }

  function focusEndAction(): void {
    if (elements.endOverlay.hidden) return;
    if (elements.shell.dataset.mode === "dead" || run.source === "custom") elements.retry.focus();
    else if (!elements.endLeaderboardForm.hidden && !elements.leaderboardName.disabled)
      elements.leaderboardName.focus();
    else if (!elements.endLeaderboardForm.hidden && !elements.leaderboardSubmit.disabled)
      elements.leaderboardSubmit.focus();
    else if (!elements.endNextBiome.hidden && !elements.endNextBiome.disabled)
      elements.endNextBiome.focus();
    else elements.newDungeon.focus();
  }

  async function submitPreparedLeaderboardEntry(): Promise<void> {
    if (!isLeaderboardEligible(run.source)) {
      ports.setStatus(COPY.leaderboard.customExcluded);
      return;
    }
    if (!pendingLeaderboardSubmission || leaderboardSubmissionPending) return;
    const playerName = normalizePlayerName(elements.leaderboardName.value);
    if (!playerName) {
      elements.leaderboardSubmitStatus.textContent = `Use 1-20 letters, numbers, spaces or . _ ' -`;
      elements.leaderboardName.focus();
      return;
    }
    leaderboardSubmissionPending = true;
    elements.leaderboardSubmit.disabled = true;
    elements.leaderboardSubmit.textContent = COPY.leaderboard.saving;
    elements.leaderboardSubmitStatus.textContent = COPY.leaderboard.saving;
    try {
      const { entry } = await submitLeaderboardEntry({
        ...pendingLeaderboardSubmission,
        playerName,
      });
      const next = updatePlayerIdentity(profile.current, entry.playerName);
      if (next) {
        profile.current = next;
        writePlayerProfile(next);
        ports.syncPlayerProfileUi();
      }
      elements.leaderboardName.disabled = true;
      elements.leaderboardSubmit.textContent = "Saved";
      elements.leaderboardSubmitStatus.textContent = COPY.leaderboard.saved;
      roundResults.save(entry.rank, entry.score, renderEndLeaderboardComparison);
      // Keep progression UI in sync when an older restored win is submitted.
      revealEndNextBiomeAfterSave();
      void ports.refreshLeaderboard();
    } catch (error) {
      elements.leaderboardSubmit.disabled = false;
      elements.leaderboardSubmit.textContent = "Retry save";
      if (
        document.activeElement === elements.newDungeon ||
        document.activeElement === elements.endNextBiome
      )
        elements.leaderboardSubmit.focus();
      elements.leaderboardSubmitStatus.textContent =
        error instanceof Error ? error.message : COPY.leaderboard.unavailable;
    } finally {
      leaderboardSubmissionPending = false;
      // A disabled save button or name field drops keyboard focus to the body.
      if (!elements.endOverlay.hidden && document.activeElement === document.body) {
        if (elements.leaderboardSubmit.disabled) focusEndAction();
        else elements.leaderboardSubmit.focus();
      }
    }
  }

  elements.endLeaderboardForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitPreparedLeaderboardEntry();
  });

  return { closeEndOverlay, showEndOverlay, focusEndAction, resetCampaignClear };
}
