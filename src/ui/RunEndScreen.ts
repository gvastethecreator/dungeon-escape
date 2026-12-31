/**
 * The end of a run: the result screen, the score for the Hall and the next biome. The
 * page owns the run; this module reads it through `run` and writes only the profile.
 */
import { recordMapBest } from "../game/MapBest";
import type { GameAudio, MusicTrack } from "../audio/GameAudio";
import type { DungeonData } from "../dungeon/types";
import { isBiomeUnlocked, type PlayerProfile } from "../game/PlayerProfile";
import type { PlayRuntimeSnapshot, PlayRuntimeState } from "../game/PlayRuntime";
import { isLeaderboardEligible, type RunSource } from "../game/RunSource";
import { loadLeaderboard } from "../leaderboard/client";
import { computeLeaderboardScore } from "../leaderboard/contract";
import { queueEscape } from "../leaderboard/pending";
import { DeathScreen } from "./DeathScreen";
import { createEscapeScore } from "./EscapeScore";
import type { FirstPersonController } from "../player/FirstPersonController";
import { campaignMapLabel } from "../systems/BiomeUi";
import { nextBiomeId } from "../systems/BiomeCampaign";
import { getBiomeIdentity, mapLanguage } from "../systems/BiomeIdentity";
import { biomeScreenArtSrc } from "../systems/BiomeScreenArt";
import { type DungeonMood, type DungeonMoodId } from "../systems/DungeonMood";
import { elements } from "./AppElements";
import { BiomeScreenParticles } from "./BiomeScreenParticles";
import { COPY, formatTime } from "./copy";
import { enterPieces, leavePieces, say, turnPane } from "./Motion";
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
  profile: { readonly current: PlayerProfile };
  setMusicBed: (track: MusicTrack | null) => void;
  setActiveBiomeMusic: () => void;
  canEnablePlayController: () => boolean;
  recordPlayerRunCompleted: () => void;
  playCue: (cue: "mode") => void;
}

export function createRunEndScreen(ports: RunEndScreenPorts) {
  const { audio, controller, playRuntime, run, profile } = ports;
  const endScreenParticles = new BiomeScreenParticles(elements.endParticles, "ancient", {
    density: 0.9,
    seedSalt: 43,
  });
  const roundResults = new RoundResultsController((limit) => loadLeaderboard(limit));
  const scoreForm = createEscapeScore(profile);
  const endCard = elements.endOverlay.querySelector<HTMLElement>(".end-card")!;

  function escape(seconds: number, distance: number) {
    return {
      runId: run.hallRunId,
      durationMs: Math.max(1_000, Math.round(seconds * 1000)),
      distanceM: Math.max(0, Math.round(distance)),
      stonesFound: playRuntime.state().quest.keysFound,
      biome: run.mood ? getBiomeIdentity(run.mood.id).scoreKey : "Unknown",
      seed: run.dungeon?.floor?.rootSeed ?? run.dungeon?.seed ?? "Unknown",
      difficultyValue: run.difficulty,
      roomCount: run.dungeon?.stats.roomCount ?? 28,
      runSource: "campaign" as const,
    };
  }

  function showMapScore(seconds: number, distance: number, next: HTMLButtonElement) {
    if (ports.practice || !isLeaderboardEligible(run.source)) {
      scoreForm.close();
      return () => true;
    }
    if (!ports.visualQa && run.mood) recordMapBest(run.mood.id, seconds);
    return scoreForm.show(escape(seconds, distance), next);
  }

  function renderEndLeaderboardComparison(state: RoundResultsState): void {
    elements.endLeaderboardComparison.dataset.state = state.kind;
    elements.endLeaderboardRank.textContent = state.rank;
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
    elements.endResults.after(elements.endLeaderboardForm);
    scoreForm.show(result, elements.newDungeon, (entry) => {
      roundResults.save(entry.rank, renderEndLeaderboardComparison);
    });
  }

  /** The next map, once this one opened it. */
  function showEndNextBiome(): void {
    const moodId = run.forcedMoodId ?? run.mood?.id;
    const next = moodId && run.source === "campaign" ? nextBiomeId(moodId) : null;
    const open = !!next && isBiomeUnlocked(profile.current, next);
    elements.endNextBiome.hidden = elements.endNextBiome.disabled = !open;
    elements.endNextBiome.dataset.biomeId = open ? next : "";
    elements.endNextBiome.textContent = COPY.end.next;
  }

  function revealDetails(open: boolean) {
    elements.endResults.hidden = !open;
    elements.endDetails.setAttribute("aria-expanded", String(open));
    say(elements.endDetails, COPY.end.details + (open ? " −" : " +"));
  }
  elements.endDetails.addEventListener("click", () => {
    const open = elements.endResults.hasAttribute("hidden");
    const all = (selector: string) => [...endCard.querySelectorAll<HTMLElement>(selector)];
    const stay = all(
      "#end-title, .end-scoreboard > div, #end-details, .end-leaderboard-form, .end-actions button",
    );
    const parts = all("#end-results");
    turnPane(endCard, open ? "deeper" : "back", parts, () => revealDetails(open), stay);
  });

  const death = new DeathScreen(() => {
    controller.releasePointerLock();
    focusEndAction();
  });

  function closeEndOverlay(): void {
    death.clear();
    endScreenParticles.setActive(false);
    elements.endOverlay.removeAttribute("aria-busy");
    if (!elements.endOverlay.hidden) leavePieces([endCard], "back");
    elements.endOverlay.hidden = true;
    // Late replies are ignored. The card keeps its layout while its pieces leave, and
    // every way of showing it again sets the form and the next run.
    elements.endLeaderboardForm.onsubmit = null;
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
    const escaped = mode === "won" && run.source === "campaign" && endingBiomeId === "inferno";
    elements.endOverlay.toggleAttribute("data-escaped", escaped);
    if (mode === "won" && elements.endArt.dataset.biomeId !== endingBiomeId) prepareVictory();
    elements.endOverlay.dataset.end = mode;
    elements.endDetails.hidden = mode !== "won";
    revealDetails(false);
    const opening = elements.endOverlay.hidden;
    elements.endOverlay.hidden = false;
    endScreenParticles.setBiome(endingBiomeId);
    endScreenParticles.setActive(mode === "won" && !escaped);
    if (mode === "won") {
      audio.play("win");
      ports.setMusicBed("win");
      elements.endTitle.textContent = COPY.end.winTitle;
      const result = playRuntime.snapshot();
      const player = controller.getState();
      elements.endTime.textContent = formatTime(result.runSeconds);
      elements.endDistance.textContent = `${Math.round(player.distanceTravelled)} m`;
      const biome =
        activeMood && run.source === "campaign"
          ? campaignMapLabel(activeMood.id, profile.current)
          : (activeMood?.label ?? "Unknown");
      const seed = run.dungeon?.seed ?? "Unknown";
      elements.endBiome.textContent = biome;
      elements.endSeed.textContent = seed;
      showEndNextBiome();
      if (run.source === "custom") {
        elements.retry.hidden = false;
        elements.retry.textContent = COPY.end.replay;
        elements.newDungeon.textContent = COPY.end.editor;
      } else {
        elements.retry.hidden = true;
        elements.newDungeon.textContent = COPY.end.newRun;
      }
      prepareLeaderboardSubmission(result.runSeconds, player.distanceTravelled);
    } else {
      audio.play("lose");
      elements.endTitle.textContent = COPY.end.loseTitle;
      scoreForm.close();
      elements.endNextBiome.hidden = true;
      elements.retry.textContent = COPY.end.retry;
      elements.retry.hidden = false;
      elements.newDungeon.textContent = COPY.end.newDungeon;
    }
    // A fresh death fades the finished result in over the scene.
    // Otherwise the pieces wait for the ground to cover the run.
    if (opening && !freshDeath) enterPieces([endCard], "deeper", 80);
    if (freshDeath) death.start();
    else window.requestAnimationFrame(focusEndAction);
  }

  function focusEndAction(): void {
    if (elements.endOverlay.hidden || death.running) return;
    if (elements.shell.dataset.mode === "dead" || run.source === "custom") elements.retry.focus();
    else if (!elements.endNextBiome.hidden && !elements.endNextBiome.disabled)
      elements.endNextBiome.focus();
    else elements.newDungeon.focus();
  }

  return {
    death,
    prepareVictory,
    queueFinalScore(seconds: number, distance: number) {
      const { name, autoSubmitScores } = profile.current;
      if (autoSubmitScores) queueEscape({ ...escape(seconds, distance), playerName: name });
    },
    showDeath: () => showEndOverlay("dead", true),
    closeEndOverlay,
    showEndOverlay,
    focusEndAction,
    showMapScore,
  };
}
