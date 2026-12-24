/**
 * Turns one world step into feel: hit stop, camera kicks, shake, shaking light and
 * combat sound. All strengths come from FEEL in PaceTuning.ts.
 */
import type { CombatCue, GameAudio } from "../audio/GameAudio";
import { STRIKES, type StrikeId } from "../game/Arsenal";
import { FEEL } from "../game/PaceTuning";
import type { WorldUpdate } from "../world/DungeonWorld";
import type { ThreatCue } from "../world/FloorThreats";

export interface CombatFeedbackPorts {
  audio: Pick<GameAudio, "playStrike" | "playCombatCue">;
  addViewKick: (pitch: number, yaw?: number) => void;
  /** Jolt of the held weapon sprite, 0..1. */
  joltHands: (strength: number) => void;
  /** Raise camera trauma to at least this value. */
  shake: (trauma: number) => void;
  reducedMotion: () => boolean;
}

const HEAVY_STRIKES: ReadonlySet<StrikeId> = new Set<StrikeId>(["mace", "kick"]);
const CUE_SOUND: Readonly<Record<ThreatCue["kind"], CombatCue>> = {
  "bolt-throw": "bolt",
  "bolt-break": "bolt-break",
  "bolt-deflect": "deflect",
  "bolt-hit-enemy": "bolt-break",
  "rock-land": "rock",
};
/** A rock that lands inside this distance shakes the camera. */
const ROCK_SHAKE_DISTANCE = 6;

const jitter = (range: number): number => (Math.random() - 0.5) * range;

export class CombatFeedback {
  private hitStop = 0;
  private rumble = 0;
  /** 0..1 dip of the lantern after a rock lands. */
  private lightDip = 0;
  private urgency = 0;

  constructor(private readonly ports: CombatFeedbackPorts) {}

  /** World time for this frame. The world crawls in a hit stop; input and camera do not. */
  stepDelta(delta: number): number {
    const frozen = this.hitStop > 0;
    this.hitStop = Math.max(0, this.hitStop - delta);
    return frozen ? delta * FEEL.hitStopRate : delta;
  }

  reset(): void {
    this.hitStop = 0;
    this.rumble = 0;
    this.lightDip = 0;
    this.urgency = 0;
  }

  apply(update: WorldUpdate, delta: number): void {
    this.applyStrikes(update);
    this.applyThreats(update);
    this.applyCaveIn(update, delta);
    if (update.collectedStoneId) {
      this.freeze(FEEL.hitStop.heavy);
      this.ports.addViewKick(0.03);
    } else if (update.collectedPickup) {
      this.ports.addViewKick(0.014);
    }
  }

  /** Lantern strength while the dungeon shakes; 1 when it stands. */
  lightMultiplier(seconds: number): number {
    if (this.urgency <= 0) return 1;
    if (this.ports.reducedMotion()) return 1 - this.urgency * 0.12;
    const wave = Math.sin(seconds * 13.1) * Math.sin(seconds * 7.3 + 1.7);
    const tremble = Math.max(0, wave) * this.urgency * 0.3;
    return Math.max(0.35, 1 - tremble - this.lightDip * 0.4);
  }

  private applyStrikes(update: WorldUpdate): void {
    const { audio, addViewKick, joltHands, shake } = this.ports;
    const started = update.strikeStarted;
    if (started === "hand-cannon") {
      audio.playStrike("report");
      addViewKick(0.075, jitter(0.02));
      joltHands(0.5);
      shake(FEEL.trauma.gun);
    } else if (started === "crossbow") {
      audio.playStrike("twang");
      addViewKick(0.03);
    } else if (started) {
      audio.playStrike("whoosh", started === "fists" ? 0.6 : 1);
    }
    for (const strike of update.strikes) {
      if (strike.hits === 0) continue;
      const heavy = HEAVY_STRIKES.has(strike.strike);
      const weight = heavy ? "heavy" : "light";
      audio.playStrike(heavy ? "heavy" : "impact", strike.kills > 0 ? 1.15 : 1);
      this.freeze(FEEL.hitStop[weight] + strike.kills * FEEL.hitStop.perKill);
      shake(
        Math.min(
          FEEL.trauma.max,
          FEEL.trauma[weight] + (strike.hits - 1) * FEEL.trauma.perExtraHit,
        ),
      );
      if (!STRIKES[strike.strike].ranged) addViewKick(heavy ? -0.035 : -0.018, jitter(0.024));
      joltHands(heavy ? 1 : 0.6);
    }
    if (update.wallSlams > 0) {
      audio.playStrike("heavy", 0.75);
      shake(FEEL.trauma.wallSlam);
    }
  }

  private applyThreats(update: WorldUpdate): void {
    const { audio, shake } = this.ports;
    for (const cue of update.threatCues) {
      audio.playCombatCue(CUE_SOUND[cue.kind], 1 / (1 + cue.distance * 0.16));
      if (cue.kind === "bolt-deflect") {
        this.freeze(FEEL.hitStop.heavy);
        shake(FEEL.trauma.deflect);
        this.ports.addViewKick(-0.03, jitter(0.03));
      } else if (cue.kind === "rock-land") {
        const near = Math.max(0, 1 - cue.distance / ROCK_SHAKE_DISTANCE);
        shake(FEEL.trauma.rockNear * near);
        this.lightDip = Math.max(this.lightDip, near);
      }
    }
    const event = update.encounterEvent;
    if (event) audio.playCombatCue(event.kind);
  }

  /** Rumble beats come faster and harder as the clock runs out. */
  private applyCaveIn(update: WorldUpdate, delta: number): void {
    this.urgency = update.collapseUrgency;
    this.lightDip = Math.max(0, this.lightDip - delta * 2.6);
    if (this.urgency <= 0) {
      this.rumble = 0;
      return;
    }
    this.ports.shake(this.urgency * 0.12);
    this.rumble -= delta;
    if (this.rumble > 0 && !update.collapseHit) return;
    this.rumble = (6 - 4.8 * this.urgency) * (0.8 + Math.random() * 0.4);
    this.ports.audio.playStrike("heavy", 0.35 + this.urgency * 0.5);
    this.ports.addViewKick(jitter(0.03) * this.urgency, jitter(0.02));
    this.ports.shake(0.18 + this.urgency * 0.22);
    this.lightDip = Math.max(this.lightDip, 0.5 + this.urgency * 0.4);
  }

  private freeze(seconds: number): void {
    const share = this.ports.reducedMotion() ? 0.5 : 1;
    this.hitStop = Math.max(this.hitStop, Math.min(FEEL.hitStop.max, seconds) * share);
  }
}
