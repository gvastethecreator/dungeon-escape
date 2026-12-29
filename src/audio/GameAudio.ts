import type { GateRhythm } from "../world/GateRhythm";
import { GateVoice } from "./GateVoice";
/** Asset-backed dungeon mix. Sources live in public/assets/audio/dungeon. */

import { PlayerLines, shotgunLines, phoenixLines, mapLines, type Moment } from "./PlayerLines";
import { RoomReverb } from "./RoomReverb";
import type { AcousticMap } from "./AcousticMap";
import type { RoomSize } from "./RoomField";
import { BiomeScore } from "./BiomeScore";
import { biomeFloor, type FootstepSurface } from "./FootstepSurface";
import type { MusicTrack } from "./AudioMusicPolicy";
import { SHOTGUN_PELLET_TRAVEL_SECONDS, SHOTGUN_PUMP_SOUND_DELAY } from "../game/Shotgun";
import { PACE } from "../game/PaceTuning";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import { isSupply, type Supply } from "../game/ItemRules";
import {
  audioAssetCount,
  audioAssetForBiomeAccent,
  audioAssetForBiomeAmbience,
  audioAssetForCue,
  audioAssetForMusic,
  audioAssetForPickup,
  createAudioGroupLevels,
  creatureBank,
  CREATURE_VOICES,
  CREATURE_GAIN,
  THREAT_ATTACK_SPATIAL,
  SPOT_ANCHORS,
  resolveBiomeAudioKey,
  getAudioAsset,
  type AudioAssetId,
  type AudioCue,
  type AudioGroup,
  type CollectedPickupKind,
  type CreatureVoice,
} from "./AudioAssetCatalog";
import { CreatureTakeSelector, creatureToneForMood, type Action } from "./CreatureTakeSelector";
import { threatIntensityFromDistance } from "./AudioThreatPolicy";

export type { BiomeMusicTrack, BiomeGateMusicTrack, MusicTrack } from "./AudioMusicPolicy";
export { musicTrackForBiome, MUSIC_ASSET_IDS } from "./AudioMusicPolicy";
export { CREATURE_TONES, CREATURE_VOICES } from "./AudioAssetCatalog";
export type { AudioCue, AudioGroup, CreatureTone, CreatureVoice } from "./AudioAssetCatalog";
export { creatureToneForMood } from "./CreatureTakeSelector";
export { threatIntensityFromDistance } from "./AudioThreatPolicy";

export interface AudioPosition {
  x: number;
  y: number;
  z: number;
}

export interface AudioAnchor extends AudioPosition {
  id: string;
}

export interface EnemySound extends AudioAnchor {
  kind: "impact" | "warning" | "pain" | "death" | "sunlight";
  power?: "brand" | "ice" | "fire" | "blast";
  pursuing?: boolean;
  voice: CreatureVoice;
}

type TimedPower = Extract<
  Exclude<CollectedPickupKind, "swarm-curse">,
  | `${string}-curse`
  | "luminous-ward"
  | "annihilation-pulse"
  | "cull-brand"
  | "mobility"
  | "clarity"
  | "hand-torch"
>;

// Padded cuts keep Opus pre-echo outside the take.
interface Take {
  duration: number;
  offset: number;
  action?: Action;
  heavy?: boolean;
  rate?: number;
  pan?: number;
}

// Four 200 ms slots per material. Even beats plant the left boot.
const bootBank: Record<FootstepSurface, number> = {
  stone: 0,
  water: 1,
  ice: 2,
  metal: 3,
  sand: 4,
  moss: 5,
  carpet: 6,
};

interface Voice {
  warning?: boolean;
  startedAt: number;
  id: AudioAssetId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  point?: AudioPosition;
  owner?: string;
  panner?: PannerNode;
  balance?: StereoPannerNode;
  filter?: BiquadFilterNode;
  sweep?: BiquadFilterNode;
  dry?: GainNode;
  wet?: GainNode;
}

export interface EnemyAudioAnchor extends AudioAnchor {
  moving?: boolean;
  hunting?: boolean;
  voice: CreatureVoice;
  pursuing?: boolean;
}

export interface DungeonAudioFrame {
  drip?: AudioPosition;
  space?: AcousticMap;
  fires: AudioAnchor[];
  keys: AudioAnchor[];
  enemies: EnemyAudioAnchor[];
  gate: AudioAnchor | null;
  /** Active dungeon biome; drives creature tone skins. */
  moodId: string | null;
  /** Distinct uncollected cues on the active floor, in stable world order. */
  pickupKinds: CollectedPickupKind[];
}

export interface CollectedPickupAudio {
  kind: CollectedPickupKind;
  keyId?: "bone" | "iron" | "eye" | "crown";
  position: AudioPosition;
}

export interface AudioLoadDiagnostics {
  contextState: AudioContextState | "uninitialized";
  ready: boolean;
  currentAmbienceAsset: AudioAssetId | null;
  catalogAssets: number;
  requestedAssets: number;
  decodedAssets: number;
  decodedMilliseconds: number;
  downloadedBytes: number;
  residentBuffers: number;
  inflightAssets: number;
  queuedAssets: number;
  backgroundPrefetchActive: boolean;
}

function musicBed(track: MusicTrack): AudioAssetId {
  return audioAssetForMusic(track).replace(/-gate$/, "");
}

// Footfall spacing in world metres, playback rate (mass) and contact level.
const gait: Record<CreatureVoice, { length: number; rate: number; gain: number }> = {
  ratling: { length: 0.72, rate: 1.24, gain: 1.65 },
  goblin: { length: 0.69, rate: 1.15, gain: 1.48 },
  carrion: { length: 0.8, rate: 0.94, gain: 1.44 },
  ghost: { length: 1.12, rate: 0.82, gain: 0.68 },
  husk: { length: 0.87, rate: 0.9, gain: 1.56 },
  imp: { length: 0.57, rate: 1.38, gain: 1.17 },
  "zombie-orc": { length: 0.97, rate: 0.71, gain: 1.8 },
  spider: { length: 0.51, rate: 1.51, gain: 1.08 },
  "bone-slime": { length: 0.93, rate: 0.84, gain: 1.24 },
  "white-eyed-shadow": { length: 1.07, rate: 0.78, gain: 1.12 },
  "carrion-stalker": { length: 0.84, rate: 1.04, gain: 1.57 },
};

const MUSIC_FADE_SEC = 0.55;

const SILENT_GAIN = 0.0001;

const STARTUP_AUDIO_ASSETS: readonly AudioAssetId[] = [
  "ui-click",
  "ui-tick",
  "ui-hover",
  "ui-select",
  "ui-back",
  "ui-toggle",
  "ui-deny",
  "ui-metal",
];

const SUN_SOUNDS = ["sun-charge", "sun-fall", "sun-strike"] as const;

/**
 * Play-path sounds that must be resident before the first likely interaction.
 * They stay out of the blocking unlock set and enter the throttled route queue.
 */
const PLAY_AUDIO_PREFETCH_ASSETS: readonly AudioAssetId[] = [
  "player-boots",
  ...SUN_SOUNDS,
  "chest-open",
  "chest-reward",
  "dash",
  "jump",
  "wall-jump",
  "pursuer",
  "ice-tick",
  "ice-break",
  "step-water-a",
  "step-water-b",
  "land",
  "door-open",
  "door-close",
  "damage",
  "hurt-heart",
  "hurt-air",
  "hurt-breath",
  "hurt-fire",
  "hurt-toxin",
  "hurt-claw",
  "hurt-bite",
  "hurt-slime",
  "hurt-frost",
  "hurt-spikes",
  "enemy-growl",
  "enemy-attack",
  "torch-crackle",
];

const BACKGROUND_PREFETCH_YIELD_MS = 16;

function adjust(param: AudioParam, value: number, start: boolean, now: number): void {
  if (start) param.value = value;
  else param.setTargetAtTime(value, now, 0.045);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Minimal AudioParam surface used by the modern listener/panner pose path. */
interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): unknown;
}

/**
 * Listener pose API. Chrome/Edge/Safari expose AudioParam axes; Firefox still
 * only implements the legacy Cartesian helpers on AudioListener.
 */
export interface AudioListenerPoseTarget {
  positionX?: AudioParamLike;
  positionY?: AudioParamLike;
  positionZ?: AudioParamLike;
  forwardX?: AudioParamLike;
  forwardY?: AudioParamLike;
  forwardZ?: AudioParamLike;
  setPosition?(x: number, y: number, z: number): void;
  setOrientation?(
    forwardX: number,
    forwardY: number,
    forwardZ: number,
    upX: number,
    upY: number,
    upZ: number,
  ): void;
}

/** Panner pose API with the same modern/legacy split as AudioListener. */
export interface AudioPannerPoseTarget {
  positionX?: AudioParamLike;
  positionY?: AudioParamLike;
  positionZ?: AudioParamLike;
  setPosition?(x: number, y: number, z: number): void;
}

/**
 * Apply listener position + look direction without throwing on engines that
 * lack AudioParam axes (observed: Firefox 153 AudioListener has only
 * setPosition/setOrientation).
 */
export function applyAudioListenerPose(
  listener: AudioListenerPoseTarget,
  position: AudioPosition,
  forward: AudioPosition,
  now: number,
  up: AudioPosition = { x: 0, y: 1, z: 0 },
): "modern" | "legacy" | "none" {
  if (
    listener.positionX &&
    listener.positionY &&
    listener.positionZ &&
    listener.forwardX &&
    listener.forwardY &&
    listener.forwardZ
  ) {
    listener.positionX.setValueAtTime(position.x, now);
    listener.positionY.setValueAtTime(position.y, now);
    listener.positionZ.setValueAtTime(position.z, now);
    listener.forwardX.setValueAtTime(forward.x, now);
    listener.forwardY.setValueAtTime(forward.y, now);
    listener.forwardZ.setValueAtTime(forward.z, now);
    return "modern";
  }
  if (typeof listener.setPosition === "function") {
    listener.setPosition(position.x, position.y, position.z);
    if (typeof listener.setOrientation === "function") {
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
    return "legacy";
  }
  return "none";
}

/** Place a one-shot panner; prefer AudioParam axes, fall back to setPosition. */
export function applyPannerPosition(
  panner: AudioPannerPoseTarget,
  position: AudioPosition,
  now: number,
): "modern" | "legacy" | "none" {
  if (panner.positionX && panner.positionY && panner.positionZ) {
    panner.positionX.setValueAtTime(position.x, now);
    panner.positionY.setValueAtTime(position.y, now);
    panner.positionZ.setValueAtTime(position.z, now);
    return "modern";
  }
  if (typeof panner.setPosition === "function") {
    panner.setPosition(position.x, position.y, position.z);
    return "legacy";
  }
  return "none";
}

export function routeSpatialStereo(
  input: ChannelSplitterNode,
  output: ChannelMergerNode,
  reflected: boolean,
): void {
  input.connect(output, 0, reflected ? 1 : 0);
  input.connect(output, 1, reflected ? 0 : 1);
}

/**
 * Small mixer with asset loading, group gain, a limiter, and one-shot HRTF sources.
 * It owns sound presentation only; DungeonWorld remains the source of game state.
 */
export class GameAudio {
  private readonly playerLines = new PlayerLines();
  private speaking?: AudioBufferSourceNode;

  startPlayerRun() {
    this.stopLine();
    this.playerLines.startRun();
  }

  preparePlayerLines(shotgun: boolean, phoenix: boolean) {
    if (shotgun) void this.ensureAssets(shotgunLines);
    if (phoenix) void this.ensureAssets(phoenixLines);
  }

  private stopLine() {
    this.playerLines.cancel();
    this.interruptLine();
  }

  private interruptLine() {
    if (!this.speaking) return;
    this.playerLines.interrupted();
    this.speaking.stop();
    this.speaking = undefined;
  }

  private readonly startLine = (id: string) => {
    if (this.assetLoads.has(id)) return undefined;
    if (!this.buffers.has(id)) return false;
    this.speaking = this.playAsset(id, undefined, this.frame.moodId === "inferno" ? 1.5 : 1);
    return !!this.speaking;
  };

  finishKill(streak: number) {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    // Cut through the pump with a dry crack, then a heavy, descending body sound.
    const at = this.context.currentTime + 0.29;
    const crack = this.playAsset("land", undefined, 1.42, 0.25);
    if (crack) crack.playbackRate.value = 1.56;
    this.rescueTone(at, 276, 52, 0.61, 0.24);
    this.rescueTone(at, 1040, 296, 0.18, 0.095);
    if (streak > 1) {
      this.rescueTone(at + 0.16, 361, 87, 0.56, 0.37);
      this.rescueTone(at + 0.16, 1620, 1040, 0.13, 0.25);
    }
  }

  private readonly gateVoice = new GateVoice();

  private hasWarning(): boolean {
    for (const voice of this.voices) if (voice.warning) return true;
    return false;
  }

  syncGate(rhythm?: GateRhythm) {
    const ctx = this.context;
    const gate = this.frame.gate;
    if (
      !rhythm ||
      !gate ||
      !ctx ||
      ctx.state !== "running" ||
      this.paused ||
      this.muted ||
      this.away
    ) {
      this.gateVoice.stop();
      this.score?.duckForCue(false);
      return;
    }
    const inferno = this.score?.bed === "music-biome-inferno";
    const audible = rhythm.close || rhythm.beat;
    const warning = (inferno || !!audible) && this.hasWarning();
    if (inferno) {
      const voice = this.mix.voiceVolume > 0 && (!!this.speaking || rhythm.breath > 0.04);
      this.score?.duckForCue(warning || voice);
    }
    if (!audible) return this.gateVoice.stop();
    // Distance alone includes creatures behind masonry. Save the deep
    // attenuation for a warning, shot or spoken player line.
    const duck = !!(this.speaking || this.blastUntil || warning);
    this.gateVoice.update(
      rhythm,
      gate,
      ctx,
      this.buffers,
      this.spatialOutput(this.groups.get("voice")!),
      this.groups.get("sfx")!,
      duck ? 0.12 : 1 - 0.45 * this.threatIntensity,
    );
  }

  gateStop(position: AudioPosition) {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    const at = this.context.currentTime;
    const slam = this.playAsset("land", position, 2.1);
    if (slam) slam.playbackRate.value = 0.73;
    this.rescueTone(at, 162, 34, 0.87, 0.63);
    this.rescueTone(at, 814, 590, 0.23, 0.33);
    this.rescueTone(at + 0.127, 204, 50, 0.41, 0.27);
  }

  lastKey() {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    const at = this.context.currentTime;
    this.rescueTone(at, 58, 244, 0.44, 0.51);
    this.rescueTone(at + 0.28, 428, 137, 0.49, 0.46);
    this.rescueTone(at + 0.28, 1368, 1244, 0.12, 0.65);
  }

  completeMap() {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    const at = this.context.currentTime;
    this.rescueTone(at, 102, 47, 0.79, 0.42);
    this.rescueTone(at, 527, 502, 0.34, 0.61);
    this.rescueTone(at + 0.025, 1261, 1255, 0.16, 0.57);
  }

  fluidContact({
    position,
    wall,
    wood,
    hard,
  }: {
    position: AudioPosition;
    wall: boolean;
    wood: boolean;
    hard: boolean;
  }) {
    if (!this.context || this.muted || this.paused) return;
    // Solar spray can land nearly four metres from the victim. Give the wave
    // priority over generic splashes in the first two tiles of the sweep.
    for (const voice of this.voices) {
      if (
        voice.id === "sun-strike" &&
        voice.point &&
        this.context.currentTime - voice.startedAt < 0.4 &&
        Math.hypot(position.x - voice.point.x, position.z - voice.point.z) < 2 * WORLD_TILE_SIZE
      )
        return;
    }
    const id = hard ? "ice-tick" : "hurt-slime";
    if (this.buffers.has(id)) {
      const impact = this.playAsset(id, position, wall ? 0.71 : 0.44);
      if (impact) impact.playbackRate.value = hard ? 0.81 : 0.72;
    }
    if (wall && this.buffers.has("land")) {
      const thud = this.playAsset("land", position, 0.62, 0.012);
      if (thud) thud.playbackRate.value = wood ? 0.93 : 0.62;
    }
    if (!hard && this.buffers.has("step-water-b")) {
      const drip = this.playAsset("step-water-b", position, 0.44, wall ? 0.43 : 0.19);
      if (drip) drip.playbackRate.value = wall ? 1.23 : 0.79;
    }
  }

  shotgunKill(hits: number, big: boolean, last: boolean) {
    if (!this.context || this.muted || this.paused) return;
    if (hits) this.rescueTone(this.context.currentTime + 0.073, big ? 154 : 195, 54, 0.17, 0.105);
    this.playerLines.shotgun(this.context.currentTime, hits, big, last);
  }

  playerMoment(kind: Moment) {
    if (this.context) this.playerLines.moment(this.context.currentTime, kind);
  }

  pickupLine(kind: CollectedPickupKind | Supply, keys: number) {
    if (!this.context) return;
    // Leave room for the material layer on keys and the first shotgun pump.
    let delay = 0.55;
    if (kind === "key") delay = 0.78;
    else if (kind === "shotgun") delay = 1.17;
    else if (!isSupply(kind)) {
      const sound = this.buffers.get(audioAssetForPickup(kind));
      if (sound) delay = Math.max(delay, sound.duration / 0.955 + 0.05);
    }
    const line = this.playerLines.pickup(this.context.currentTime, kind, keys, delay);
    if (line && !this.buffers.has(line)) void this.ensureAsset(line);
  }

  syncPlayerLines(allowed: boolean, atExit = false, heavyHit = false) {
    if (!this.speaking && !this.playerLines.pendingLine) return;
    const ctx = this.context;
    if (!ctx || !allowed || this.muted || this.paused || !this.mix.voiceVolume) {
      this.stopLine();
      return;
    }
    const hit = heavyHit && !this.playerLines.waitingForBite;
    if (hit && !this.playerLines.pendingPickup) return this.stopLine();
    const warning = this.hasWarning();
    // Nearby idle creatures can be behind a wall. Hold new pickup lines for
    // close fights, but only a real warning or hit cuts a reaction in progress.
    if (this.speaking && (hit || warning)) this.interruptLine();
    if (this.speaking && this.playerLines.speakingPickup) return;
    const pickup = !this.speaking && this.playerLines.pendingPickup;
    let safe =
      !hit &&
      (this.playerLines.atGate ||
        (!atExit && (!this.frame.gate || this.distance(this.frame.gate) > 3.5)));
    for (const enemy of this.frame.enemies) {
      const distance = pickup
        ? enemy.pursuing || enemy.hunting
          ? 3.4
          : 2
        : enemy.pursuing
          ? 10
          : 7;
      if (this.distance(enemy) < distance) {
        safe = false;
        break;
      }
    }
    if (this.speaking) {
      if (!safe) this.interruptLine();
      return;
    }
    this.playerLines.tick(ctx.currentTime, safe, warning, this.startLine);
  }

  private readonly spatialOutputs = new Map<
    AudioNode,
    { input: ChannelSplitterNode; output: ChannelMergerNode }
  >();
  private reflected = false;

  // One stereo bus per destination, shared by all positional voices. Direct
  // UI, music and centred effects keep their existing routes.
  private spatialOutput(destination: AudioNode): ChannelSplitterNode {
    const current = this.spatialOutputs.get(destination);
    if (current) return current.input;
    const input = destination.context.createChannelSplitter(2);
    const output = destination.context.createChannelMerger(2);
    routeSpatialStereo(input, output, this.reflected);
    output.connect(destination);
    this.spatialOutputs.set(destination, { input, output });
    return input;
  }

  setSpatialReflection(reflected: boolean): void {
    if (reflected === this.reflected) return;
    this.reflected = reflected;
    for (const { input, output } of this.spatialOutputs.values()) {
      input.disconnect();
      routeSpatialStereo(input, output, reflected);
    }
  }

  private readonly voices = new Set<Voice>();
  private readonly walkers: EnemyAudioAnchor[] = [];
  private readonly strides = new Map<
    string,
    { x: number; z: number; meters: number; next: number; alternate: boolean }
  >();
  private readonly forward = { x: 0, z: -1 };
  private activeSpace?: AcousticMap;
  private room?: RoomReverb;
  private voiceRoom?: GainNode;
  private roomSize: RoomSize = "room";
  private duckUntil = 0;
  private sunPhase: "idle" | "charge" | "fall" = "idle";
  private blastUntil = 0;
  private firstPump?: { at: number; source?: AudioBufferSourceNode };

  private cancelFirstPump(): void {
    const pump = this.firstPump;
    if (pump && this.context && this.context.currentTime < pump.at) pump.source?.stop();
    this.firstPump = undefined;
  }

  private bankDecoder?: OfflineAudioContext;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private rescueMix?: { filter: BiquadFilterNode; level: GainNode };
  private readonly groups = new Map<AudioGroup, GainNode>();
  private readonly channelOutputs = new Map<AudioGroup, GainNode>();
  private previewSource?: AudioBufferSourceNode;
  private previewRequest = 0;
  private readonly groupLevels = createAudioGroupLevels();
  private readonly buffers = new Map<AudioAssetId, AudioBuffer>();
  private readonly assetLoads = new Map<AudioAssetId, Promise<boolean>>();
  private readonly pendingPlayback = new Map<
    AudioAssetId,
    { position?: AudioPosition; gainScale: number; delaySeconds: number; take?: Take }
  >();
  private readonly pendingPlaybackWaiters = new Set<AudioAssetId>();
  private readonly backgroundPrefetchQueue: AudioAssetId[] = [];
  private readonly queuedPrefetchAssets = new Set<AudioAssetId>();
  private backgroundPrefetchTimer: ReturnType<typeof setTimeout> | null = null;
  private backgroundPrefetchRunning = false;
  private activePrefetchAsset: AudioAssetId | null = null;
  private prefetchedRouteKey = "";
  private requestedAssets = 0;
  private decodedAssets = 0;
  private decodedMilliseconds = 0;
  private downloadedBytes = 0;
  private worldActive = false;
  private beyondGate?: AudioAssetId;
  private gateBed?: { source: AudioBufferSourceNode; gain: GainNode };
  private ambienceSource: AudioBufferSourceNode | null = null;
  private secondLayer: AudioBufferSourceNode | null = null;
  private loadingBed: string | null = null;
  private calmSeconds = 0;
  private hunted = false;
  private lastSpot = -1;

  private readonly hunters = new Set<string>();
  private ambienceGain: GainNode | null = null;
  private ambienceAssetId: AudioAssetId | null = null;
  private score: BiomeScore | null = null;
  private freezeSeconds = 0;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTrack: MusicTrack | null = null;
  private beforePause: MusicTrack | null = null;
  private deathStarted = 0;
  private musicStart = 0;
  private resumePhase = 0;
  private muted = false;
  private musicMuted = false;
  private musicVolume = 1;
  private mix = { masterVolume: 1, interfaceVolume: 1, voiceVolume: 1, ambienceVolume: 1 };
  private away = false;
  setMix(mix: typeof this.mix, away: boolean) {
    this.mix = mix;
    this.away = away;
    this.applyMix();
  }
  private effectsVolume = 1;
  private paused = true;
  private disposed = false;
  private threatIntensity = 0;
  private threatCooldown = 0;
  private torchTimer = 1.4;
  private biomeAccentTimer = 8;
  private stepVariant = 0;
  private bootBeat = 0;
  private footing?: Voice;
  private nextPlant = 0;

  private frame: DungeonAudioFrame = {
    fires: [],
    keys: [],
    enemies: [],
    gate: null,
    moodId: null,
    pickupKinds: [],
  };
  private listener: AudioPosition = { x: 0, y: 0, z: 0 };
  private readonly creatureTakes = new CreatureTakeSelector();

  get isUnlocked(): boolean {
    return this.context?.state === "running";
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicMuted(): boolean {
    return this.musicMuted;
  }

  get currentMusicVolume(): number {
    return this.musicVolume;
  }

  get currentEffectsVolume(): number {
    return this.effectsVolume;
  }

  get isReady(): boolean {
    return this.startupAssetIds().every((id) => this.buffers.has(id));
  }

  getLoadDiagnostics(): AudioLoadDiagnostics {
    return {
      contextState: this.context?.state ?? "uninitialized",
      ready: this.isReady,
      currentAmbienceAsset: this.ambienceAssetId,
      catalogAssets: audioAssetCount(),
      requestedAssets: this.requestedAssets,
      decodedAssets: this.decodedAssets,
      decodedMilliseconds: Number(this.decodedMilliseconds.toFixed(2)),
      downloadedBytes: this.downloadedBytes,
      residentBuffers: this.buffers.size,
      inflightAssets: this.assetLoads.size,
      queuedAssets: this.backgroundPrefetchQueue.length,
      backgroundPrefetchActive:
        this.backgroundPrefetchRunning || this.backgroundPrefetchTimer !== null,
    };
  }

  /** Open the device while the load cover is still up. Playback and asset
   * decoding still require the player's gesture. */
  prepareOutput(): void {
    if (this.disposed || this.context || typeof AudioContext === "undefined") return;
    try {
      void this.createGraph()
        .suspend()
        .catch(() => {});
    } catch {
      // Some browsers require a gesture even for construction. Unlock owns that case.
    }
  }

  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (!this.context) this.createGraph();
    const context = this.context;
    if (!context) return false;
    try {
      if (context.state !== "running") await context.resume();
    } catch (error) {
      console.warn(
        "[dungeon-audio] Audio unlock was rejected; it will retry on the next gesture.",
        error,
      );
      return false;
    }
    if (context.state !== "running") return false;
    await this.ensureAssets(this.startupAssetIds());
    if (context.state !== "running") return false;
    this.applyMix();
    if (this.worldActive) {
      this.prefetchActiveRoute();
      this.prepareRoom();
    }
    // Welcome/end may request a bed before the first unlock gesture resolves.
    if (this.musicTrack && !this.musicSource && !this.musicMuted) {
      this.startMusic(this.musicTrack);
    }
    this.syncBiomeSoundscape();
    return true;
  }

  // Route real samples through the channel faders after the gameplay pause gates.
  async preview(group: "master" | Exclude<AudioGroup, "threat">) {
    const request = ++this.previewRequest;
    this.previewSource?.stop();
    if (!(await this.unlock()) || request !== this.previewRequest) return;
    if (group === "music" && (!this.musicTrack || this.musicMuted)) return;
    const id =
      group === "music"
        ? musicBed(this.musicTrack!)
        : {
            master: "key-bone",
            sfx: "dash",
            ambience: "torch-crackle",
            voice: "player-line-33",
            ui: "ui-toggle",
          }[group];
    if (!(await this.ensureAsset(id)) || request !== this.previewRequest) return;
    const buffer = this.buffers.get(id);
    const destination = group === "master" ? this.master : this.channelOutputs.get(group);
    if (!buffer || !this.context || !destination) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    this.previewSource = source;
    source.buffer = buffer;
    const offset = group === "music" ? buffer.duration * 0.25 : 0;
    const duration = Math.min(2.5, buffer.duration - offset);
    const now = this.context.currentTime;
    const level = getAudioAsset(id).gain;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + Math.min(0.01, duration * 0.1));
    gain.gain.setValueAtTime(level, now + duration * 0.92);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(gain).connect(destination);
    source.onended = () => {
      if (this.previewSource === source) this.previewSource = undefined;
      source.disconnect();
      gain.disconnect();
    };
    source.start(now, offset, duration);
  }

  play(cue: AudioCue, position?: AudioPosition): void {
    if (cue === "step") {
      this.playFootstep("stone");
      return;
    }
    if (cue === "pickup") {
      this.playAsset("pickup-key");
      return;
    }
    this.playAsset(audioAssetForCue(cue), position);
  }

  playFootstep(surface: FootstepSurface, gainScale = 1): void {
    const alternate = this.stepVariant++ % 2 === 1;
    const floor = surface === "stone" ? biomeFloor(this.frame.moodId) : surface;
    const asset = `step-${floor}-${alternate ? "b" : "a"}`;
    this.playAsset(asset, undefined, gainScale);
  }

  /** Only controller contacts and scripted stair contacts enter the player bank.
   * Pickups, reloads and creatures can never change the lead foot. */
  plantBoot(
    surface: FootstepSurface,
    speed: number,
    weight: number,
    phase?: number,
    landing = false,
  ) {
    const ctx = this.context;
    if (!ctx || speed <= 0 || this.paused || this.muted) return;
    const beat = phase === undefined ? this.bootBeat + 1 : Math.floor(phase / Math.PI);
    this.bootBeat = beat;
    // A landing can fall just before the next stride crossing. Keep the landing.
    if (!landing && ctx.currentTime < this.nextPlant) return;
    if (this.footing) this.fade(this.footing);
    const effort = clamp(speed / PACE.moveSpeed, 0, 1.5);
    const right = beat % 2 === 1;
    const level = landing ? 1.1 + 0.48 * effort : weight * (0.55 + 0.45 * effort);
    const rate = landing ? 0.84 : 0.92 + 0.07 * effort + (right ? 0.017 : -0.017);
    const source = this.playAsset("player-boots", undefined, level, 0, {
      offset: (bootBank[surface] * 4 + (beat % 4)) * 0.2,
      duration: 0.18,
      rate,
      pan: landing ? 0 : right ? 0.105 : -0.105,
    });
    if (source) this.nextPlant = ctx.currentTime + 0.18 / rate;
  }

  syncFooting(grounded: boolean, sliding: boolean, slideStarted: boolean): void {
    if (this.footing && (!grounded || slideStarted || (!sliding && this.footing.id === "dash"))) {
      this.fade(this.footing);
      this.footing = undefined;
    }
    if (grounded && sliding && slideStarted)
      this.playAsset("dash", undefined, 0.78, 0, { offset: 0, duration: 0.46, rate: 1.24 });
  }

  playDoor(kind: "open" | "close", position: AudioPosition): void {
    this.playAsset(kind === "open" ? "door-open" : "door-close", position);
  }

  playChest(position: AudioPosition, reward: boolean): void {
    this.playAsset("chest-open", position);
    // The first audible chime is 149 ms into the take. It lands as the lid hits its stop.
    if (reward) this.playAsset("chest-reward", position, 1, 0.21);
  }

  playPickup(pickup: CollectedPickupAudio | null): void {
    if (!pickup) {
      this.play("pickup");
      return;
    }
    if (pickup.kind === "luminous-ward") void this.ensureAssets(SUN_SOUNDS);
    this.playAsset(audioAssetForPickup(pickup.kind), pickup.position);
    this.preparePlayerLines(pickup.kind === "shotgun", pickup.kind === "phoenix-egg");
    if (pickup.kind === "key" && pickup.keyId)
      this.playAsset(`key-${pickup.keyId}`, pickup.position);
    if (pickup.kind === "shotgun" && this.context && !this.paused && !this.muted) {
      this.cancelFirstPump();
      const context = this.context;
      const pump: { at: number; source?: AudioBufferSourceNode } = {
        at: context.currentTime + 0.39,
      };
      this.firstPump = pump;
      void this.ensureAsset("shotgun-pump").then((ready) => {
        if (ready && this.firstPump === pump && context.currentTime < pump.at)
          pump.source = this.playAsset(
            "shotgun-pump",
            undefined,
            0.92,
            pump.at - context.currentTime,
          );
      });
      void this.ensureAssets([
        "shotgun-fire",
        "shotgun-last",
        "shotgun-shell",
        "shotgun-dry",
        "step-carpet-a",
        "step-carpet-b",
      ]);
    }
  }

  private readonly sustained = new Set<TimedPower>();

  private torchSeconds = 0;

  syncPower(kind: TimedPower, seconds: number): void {
    if (kind === "hand-torch") {
      const last = this.torchSeconds;
      this.torchSeconds = seconds;
      if (seconds > 0 && seconds <= 6) this.torchTimer = 3;
      if (last > 5 && seconds <= 5 && seconds > 0) this.playAsset("torch-crackle", undefined, 0.76);
      if (last > 3.5 && seconds <= 3.5 && seconds > 0)
        this.playAsset("torch-crackle", undefined, 0.45);
      if (last > 1.45 && seconds <= 1.45 && seconds > 0)
        this.playAsset("torch-crackle", undefined, 0.25);
      if (last > 0 && last <= 1 && (!seconds || seconds > last))
        this.playAsset("release-hand-torch", undefined, 0.76);
      return;
    }
    if (seconds > (kind === "annihilation-pulse" ? 1.8 : 2)) {
      if (!this.sustained.has(kind)) {
        this.sustained.add(kind);
        void this.ensureAsset(`release-${kind}`);
      }
    } else if (this.sustained.has(kind)) {
      // Keep the expiry bell out of the descent and the evaporation.
      if (kind === "luminous-ward" && seconds > 0)
        for (const voice of this.voices) if (voice.id.startsWith("sun-")) return;
      this.sustained.delete(kind);
      if (seconds > 0) this.playAsset(`release-${kind}`, undefined, 0.76);
    }
  }

  syncFreeze(seconds: number): void {
    // Follow simulation time so pausing or renewing the power moves the cues.
    const last = this.freezeSeconds;
    this.freezeSeconds = seconds;
    if (last > 0 && seconds <= 0) this.playAsset("ice-break");
    else if ((last > 2 && seconds <= 2) || (last > 1 && seconds <= 1)) {
      this.playAsset("ice-tick", undefined, seconds <= 1 ? 1.15 : 1);
    }
  }

  playGate(position: AudioPosition | null): void {
    this.playAsset("gate-open", position ?? undefined);
  }

  playAnnihilationPulse(position: AudioPosition): void {
    this.playAsset("power-annihilation-pulse", position);
  }

  playCullBrandKill(position: AudioPosition): void {
    this.playAsset("power-cull-brand-kill", position);
  }

  playShotgunFire(
    position: AudioPosition,
    options: { pump?: boolean; last?: boolean; fireShell?: boolean } = {},
  ): void {
    this.cancelFirstPump();
    // Leave the low thump intact. Only pull back the report and action over a spoken line.
    const overLine = this.frame.moodId === "inferno" && this.speaking;
    this.playAsset("shotgun-fire", undefined, overLine ? 0.16 : 1);
    if (options.fireShell) {
      // One ignition per volley. The ground catches when the pellets arrive.
      const level = overLine ? 0.16 : 1;
      this.playAsset("hurt-fire", undefined, level, 0, { offset: 0, duration: 0.7, rate: 1.22 });
      this.playAsset(
        "release-hand-torch",
        {
          x: position.x + this.forward.x * 2.2,
          y: this.frame.space?.floorY ?? position.y - 1.3,
          z: position.z + this.forward.z * 2.2,
        },
        level * 2.3,
        SHOTGUN_PELLET_TRAVEL_SECONDS,
        { offset: 0, duration: 1.11, rate: 1.32 },
      );
    }
    if (this.context && !this.muted && !this.paused)
      this.rescueTone(this.context.currentTime, 112, 37, 0.27, 0.18);
    if (!options.pump) return;
    this.playAsset(
      options.last ? "shotgun-last" : "shotgun-pump",
      undefined,
      overLine ? 0.42 : 0.92,
      SHOTGUN_PUMP_SOUND_DELAY,
    );
    // Ejected to the right. Once it lands the hull stays in the world.
    this.playAsset(
      "shotgun-shell",
      {
        x: position.x - this.forward.z * 1.2,
        y: this.frame.space?.floorY ?? position.y - 1.3,
        z: position.z + this.forward.x * 1.2,
      },
      1,
      1.13,
    );
  }

  playReloadBeat(beat: "draw" | "align" | "seat") {
    if (beat === "draw") this.playFootstep("carpet", 1.1);
    else if (beat === "align") this.playAsset("shotgun-shell", undefined, 0.44);
    else this.playAsset("shotgun-dry", undefined, 0.82);
  }

  playShotgunBreak(): void {
    if (!this.context || this.muted || this.paused) return;
    const snap = this.playAsset("ice-break", undefined, 1.1);
    if (snap) snap.playbackRate.value = 0.76;
    this.rescueTone(this.context.currentTime + 0.017, 225, 57, 0.5, 0.132);
    const clatter = this.playAsset("shotgun-shell", undefined, 0.84, 0.07);
    // Leave the gate reward at 300 ms clear of both recorded tails.
    const at = this.context.currentTime;
    for (const voice of this.voices) {
      if (voice.source !== snap && voice.source !== clatter) continue;
      voice.gain.gain.setTargetAtTime(0, at + 0.139, 0.016);
      voice.source.stop(at + 0.219);
    }
  }

  playShotgunDry(_position: AudioPosition): void {
    this.playAsset("shotgun-dry");
  }

  pulse(strength: number) {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    const at = this.context.currentTime,
      gain = 0.013 + 0.14 * strength * strength;
    this.rescueTone(at, 95, 43, gain, 0.16);
    this.rescueTone(at + 0.17, 117, 55, gain * 0.59, 0.115);
  }

  // A short low thud leaves the identifying sound (lock, glass, shell) in front.
  impactAccent(power: number, streak: number) {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    const lift = Math.min(3, Math.max(0, streak - 1));
    this.rescueTone(this.context.currentTime, 125 + 24 * lift, 46 + 6 * lift, 0.23 * power, 0.14);
  }

  dodge() {
    const air = this.playAsset("dash", undefined, 0.47);
    if (air) air.playbackRate.value = 1.52;
  }

  charge(ready: boolean) {
    if (this.muted || this.paused || this.context?.state !== "running") return;
    if (!ready) this.playHurt("breath", 0.29);
    this.rescueTone(
      this.context.currentTime,
      ready ? 215 : 116,
      ready ? 295 : 48,
      ready ? 0.039 : 0.12,
      ready ? 0.12 : 0.16,
    );
  }

  private rescueTone(at: number, from: number, to: number, volume: number, duration: number) {
    const ctx = this.context;
    const bus = this.groups.get("sfx");
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.setValueAtTime(from, at).exponentialRampToValueAtTime(to, at + duration);
    env.gain
      .setValueAtTime(0, at)
      .linearRampToValueAtTime(volume, at + 0.014)
      .exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(env).connect(bus);
    osc.start(at);
    osc.stop(at + duration);
    return osc;
  }

  // Insert the muffled interval only on a rescue. User volume and pause
  // automation remain on their original buses.
  private endPhoenixMix() {
    const { master, limiter, rescueMix: mix } = this;
    if (!master || !limiter || !mix) return;
    master.disconnect(mix.filter);
    mix.filter.disconnect();
    mix.level.disconnect();
    master.connect(limiter);
    this.rescueMix = undefined;
  }

  beginPhoenixRescue(duration: number) {
    const { context: ctx, master, limiter } = this;
    if (!ctx || !master || !limiter || this.paused) return;
    const at = ctx.currentTime;
    this.endPhoenixMix();
    const filter = ctx.createBiquadFilter();
    const level = ctx.createGain();
    master.disconnect(limiter);
    master.connect(filter).connect(level).connect(limiter);
    this.rescueMix = { filter, level };
    filter.frequency
      .cancelScheduledValues(at)
      .setValueAtTime(19000, at)
      .exponentialRampToValueAtTime(370, at + 0.086);
    level.gain
      .cancelScheduledValues(at)
      .setValueAtTime(1, at)
      .linearRampToValueAtTime(0.57, at + 0.075)
      .setValueAtTime(0.57, at + duration - 0.19)
      .linearRampToValueAtTime(0.012, at + duration - 0.12);
    this.rescueTone(at + 0.071, 104, 41, 0.81, 0.22);
    if (duration > 0.5) this.rescueTone(at + 0.219, 79, 37, 0.54, 0.19);
  }

  playPhoenixRevive(_position: AudioPosition): void {
    const { context: ctx, rescueMix: mix, master, limiter } = this;
    if (ctx && mix && master && limiter) {
      const at = ctx.currentTime;
      mix.level.gain
        .cancelScheduledValues(at)
        .setValueAtTime(0.012, at)
        .linearRampToValueAtTime(1, at + 0.022);
      mix.filter.frequency
        .setValueAtTime(4400, at)
        .exponentialRampToValueAtTime(1480, at + 0.21)
        .exponentialRampToValueAtTime(19000, at + 2.91);
      this.rescueTone(at, 116, 31, 0.78, 0.68);
      const ring = this.rescueTone(at + 0.051, 2760, 2350, 0.031, 2.97);
      if (ring)
        ring.onended = () => {
          if (this.rescueMix === mix) this.endPhoenixMix();
        };
    }
    this.playAsset("power-phoenix-revive");
    if (this.context) this.playerLines.phoenix(this.context.currentTime);
  }

  /** Only the pause panel changes music. Losing pointer lock alone does not. */
  setPauseMusic(open: boolean): void {
    const track = this.musicTrack;
    if (open && track?.startsWith("biome-") && track !== "biome-select") {
      this.beforePause = track;
      if (this.context && this.musicSource?.buffer && this.score) {
        this.resumePhase =
          (this.context.currentTime - this.musicStart) % this.musicSource.buffer.duration;
      }
      this.setMusicTrack("pause");
    } else if (!open && track === "pause") {
      this.setMusicTrack(this.beforePause);
    }
  }

  get currentMusic(): MusicTrack | null {
    return this.musicTrack;
  }

  /**
   * Loop a soft scene bed. Safe before unlock (queues after assets load).
   * Music stays audible while the play mix is paused (welcome / end screens).
   * Track choice is kept while music is muted so unmute can resume the bed.
   */
  setMusicTrack(track: MusicTrack | null): void {
    if (this.disposed) return;
    if (this.musicTrack === track) return;
    if (track !== "pause") {
      if (track !== this.beforePause) this.resumePhase = 0;
      this.beforePause = null;
    }
    if (track === "lose") this.deathStarted = this.context?.currentTime ?? 0;
    this.musicTrack = track;
    const bed = track && musicBed(track);
    // A fading source retains its own buffer. Release the cache as soon as
    // we switch maps, including late arrivals from the previous score.
    for (const id of this.buffers.keys()) {
      if (getAudioAsset(id).group === "music" && !this.isCurrentMusic(id)) this.buffers.delete(id);
    }
    if (this.score?.bed === bed) {
      this.resumePhase = 0;
      this.updateScore();
      return;
    }
    if (!this.context || this.context.state !== "running") return;
    if (!track) {
      this.startMusic(null);
      return;
    }
    void this.ensureAsset(musicBed(track)).then((ready) => {
      if (!ready || this.disposed || this.musicTrack !== track) return;
      if (this.musicMuted) {
        // Keep selection only; unmute restarts the bed.
        this.startMusic(null);
        return;
      }
      this.startMusic(track);
    });
  }

  private isCurrentMusic(id: AudioAssetId): boolean {
    if (!this.musicTrack) return false;
    const bed = musicBed(this.musicTrack);
    return id === bed || id === bed + "-gate" || id === bed + "-near" || id === bed + "-chase";
  }

  setMusicMuted(muted: boolean): void {
    if (this.musicMuted === muted) return;
    this.musicMuted = muted;
    this.applyMix();
    if (!this.context || this.context.state !== "running") return;
    if (muted) {
      this.startMusic(null);
      return;
    }
    if (this.musicTrack && !this.musicSource) {
      const requestedTrack = this.musicTrack;
      void this.ensureAsset(musicBed(requestedTrack)).then(() => {
        if (this.disposed || this.musicMuted || !this.musicTrack || this.musicSource) return;
        this.startMusic(this.musicTrack);
      });
    }
  }

  toggleMusicMuted(): boolean {
    this.setMusicMuted(!this.musicMuted);
    return this.musicMuted;
  }

  private hearing?: BiquadFilterNode;
  private poisoned = false;

  setPoisoned(active: boolean) {
    if (!this.context || !this.hearing || active === this.poisoned) return;
    this.poisoned = active;
    this.hearing.frequency.setTargetAtTime(
      active ? 1650 : 22000,
      this.context.currentTime,
      active ? 0.16 : 0.09,
    );
  }

  playHurt(kind: "frost" | "heart" | "air" | "breath" | "fire" | "toxin" | "spikes", gain = 1) {
    this.playAsset("hurt-" + kind, undefined, gain);
  }

  /** Enemy attack stays at the attacker; damage feedback stays on the player. */
  playEnemyHit(
    position: AudioPosition | null = null,
    voice: CreatureVoice | null = null,
    contact = "bruise",
    strength = 1,
  ): void {
    const nearest = this.nearestEnemy();
    const resolved = voice ?? nearest?.voice ?? null;
    const attacker = position ?? nearest ?? undefined;
    if (resolved && attacker) {
      const owner = this.frame.enemies.find(
        (e) => e.voice === resolved && Math.hypot(e.x - attacker.x, e.z - attacker.z) < 0.45,
      );
      this.playTake(resolved, "attack", owner ?? attacker, owner?.pursuing);
    } else this.playAsset("enemy-attack", attacker);
    if (contact !== "bruise")
      this.playAsset("hurt-" + contact, position ?? nearest ?? undefined, 0.48 + 0.52 * strength);
    this.playAsset("damage", undefined, (contact === "bruise" ? 1 : 0.63) * strength);
  }

  setMuted(muted: boolean): void {
    if (muted) {
      this.stopLine();
      this.syncFooting(false, false, false);
    }
    this.muted = muted;
    this.room?.audible(!this.paused && !muted);
    this.applyMix();
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setGroupVolume(group: AudioGroup, value: number): void {
    this.groupLevels[group] = clamp(value, 0, 1);
    this.applyMix();
  }

  setMusicVolume(value: number): void {
    this.musicVolume = clamp(value, 0, 1);
    this.applyMix();
  }

  setEffectsVolume(value: number): void {
    this.effectsVolume = clamp(value, 0, 1);
    this.applyMix();
  }

  setPaused(paused: boolean): void {
    if (paused) {
      this.syncFooting(false, false, false);
      this.nextPlant = 0;
      this.stopLine();
      this.endPhoenixMix();
      for (const voice of this.voices) if (voice.id.startsWith("sun-")) this.fade(voice);
    } else if (this.paused) {
      this.previewRequest++;
      this.previewSource?.stop();
    }
    this.paused = paused;
    this.room?.audible(!paused && !this.muted);
    this.applyMix();
  }

  setListener(position: AudioPosition, forward: AudioPosition): void {
    this.forward.x = forward.x;
    this.forward.z = forward.z;
    this.listener.x = position.x;
    this.listener.y = position.y;
    this.listener.z = position.z;
    const context = this.context;
    if (!context) return;
    // Chrome/Edge/Safari expose AudioParam axes; Firefox only has the legacy
    // Cartesian helpers on AudioListener. Using the modern path there throws
    // every frame after unlock and aborts the rest of the render loop.
    applyAudioListenerPose(context.listener, position, forward, context.currentTime);
  }

  // Keep one destination recording beside the current route. It becomes
  // the main bed on entry, so crossing never downloads the same bank twice.
  prepareGate(mood: string | null) {
    this.stopGate();
    this.beyondGate = mood ? audioAssetForBiomeAmbience(mood) : undefined;
    this.prefetchedRouteKey = "";
  }

  hearGate(opening: number) {
    const id = this.beyondGate,
      context = this.context,
      gate = this.frame.gate;
    if (!id || !context || !gate || opening <= 0 || id === this.ambienceAssetId) return;
    const now = context.currentTime;
    if (!this.gateBed) {
      const buffer = this.buffers.get(id),
        bus = this.groups.get("ambience");
      if (!buffer || !bus) return;
      const source = context.createBufferSource(),
        gain = context.createGain(),
        pan = context.createPanner();
      source.buffer = buffer;
      source.loop = true;
      pan.refDistance = 2.4;
      applyPannerPosition(pan, gate, now);
      gain.gain.value = 0;
      source.connect(pan).connect(gain).connect(bus);
      source.start();
      this.gateBed = { source, gain };
    }
    this.gateBed.gain.gain.setTargetAtTime(getAudioAsset(id).gain * opening, now, 0.14);
  }

  private stopGate() {
    if (this.gateBed) {
      const { source, gain } = this.gateBed;
      const now = source.context.currentTime;
      gain.gain.setTargetAtTime(0, now, 0.11);
      source.stop(now + 0.55);
      source.onended = () => gain.disconnect();
      this.gateBed = undefined;
    }
    this.beyondGate = undefined;
  }

  stopWorldAmbience(entering = false): void {
    const arriving = entering ? this.gateBed : undefined;
    if (arriving) this.gateBed = undefined;
    this.stopGate();
    this.cancelFirstPump();
    this.sustained.clear();
    this.freezeSeconds = 0;
    this.worldActive = false;
    this.room?.audible(false);
    this.clearSoundscape();
    this.secondLayer?.stop();
    this.secondLayer = null;
    this.loadingBed = null;
    this.strides.clear();
    this.syncFooting(false, false, false);
    this.nextPlant = 0;
    for (const voice of this.voices)
      if (voice.point || voice.id.startsWith("sun-")) this.fade(voice);
    this.pendingPlayback.clear();
    this.duckUntil = 0;
    this.blastUntil = 0;
    this.sunPhase = "idle";
    this.applyMix();
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
      } catch {
        // Source already stopped.
      }
    }
    this.ambienceSource = null;
    this.ambienceGain?.disconnect();
    this.ambienceGain = null;
    this.ambienceAssetId = null;
    // Move the preview out of the old room's panner. The first sync of the
    // new room crossfades this same loop into its full two-layer soundscape.
    if (arriving) {
      arriving.source.disconnect();
      arriving.source.connect(arriving.gain);
      this.ambienceSource = arriving.source;
      this.ambienceGain = arriving.gain;
    }
  }

  syncWorld(frame: DungeonAudioFrame): void {
    if (this.activeSpace !== frame.space || this.frame.moodId !== frame.moodId) {
      this.clearSoundscape();
      for (const voice of this.voices) if (voice.point) this.fade(voice);
      this.strides.clear();
      this.sustained.clear();
      this.activeSpace = frame.space;
    }
    if (!this.worldActive) this.room?.audible(!this.paused && !this.muted);
    this.worldActive = true;
    this.frame = frame;
    this.prepareRoom();
    if (frame.drip && this.buffers.has("step-water-b")) {
      // Pitch the short wet transient above the much heavier footsteps.
      const drop = this.playAsset("step-water-b", frame.drip, 0.49);
      if (drop) drop.playbackRate.value = 2.3 + Math.random() * 0.42;
    }
    this.prefetchActiveRoute();
    this.syncSources();
    this.syncBiomeSoundscape();
  }

  /** Continuous enemy proximity. Calls remain safe before unlock. */
  setThreatDistance(distance: number | null): void {
    const intensity = threatIntensityFromDistance(distance);
    this.threatIntensity = intensity;
    this.updateScore();
  }

  /** Call once per frame in the active play loop. */
  tick(delta: number): void {
    if (!this.context || this.context.state !== "running" || this.muted || this.paused) return;
    if (this.blastUntil && this.context.currentTime >= this.blastUntil) {
      this.blastUntil = 0;
      this.applyMix();
    }
    if (this.duckUntil && this.context.currentTime >= this.duckUntil) {
      this.duckUntil = 0;
      this.applyMix();
    }
    this.threatCooldown = Math.max(0, this.threatCooldown - delta);
    this.torchTimer -= delta;
    if (this.torchTimer <= 0) {
      const fire = this.nearestAnchor(this.frame.fires, 18);
      if (fire) this.playAsset("torch-crackle", fire);
      this.torchTimer = 3.8 + Math.random() * 4.2;
    }
    if (this.worldActive) this.tickSoundscape(delta);
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusicImmediate();
    this.stopWorldAmbience();
    this.voiceRoom = undefined;
    this.room = undefined;
    this.bankDecoder = undefined;
    this.voices.clear();
    this.groups.clear();
    this.channelOutputs.clear();
    this.buffers.clear();
    this.assetLoads.clear();
    this.pendingPlayback.clear();
    this.pendingPlaybackWaiters.clear();
    if (this.backgroundPrefetchTimer !== null) clearTimeout(this.backgroundPrefetchTimer);
    this.backgroundPrefetchTimer = null;
    this.backgroundPrefetchQueue.length = 0;
    this.queuedPrefetchAssets.clear();
    this.activePrefetchAsset = null;
    void this.context?.close();
    this.context = null;
    this.spatialOutputs.clear();
    this.master = null;
    this.limiter = null;
    this.rescueMix = undefined;
  }

  private createGraph() {
    const context = new AudioContext();
    const master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    const hearing = context.createBiquadFilter();
    hearing.type = "lowpass";
    hearing.frequency.value = 22000;
    hearing.Q.value = -3;
    hearing.connect(master);
    this.hearing = hearing;
    master.gain.value = SILENT_GAIN;
    limiter.threshold.value = -12;
    limiter.knee.value = 16;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    for (const group of Object.keys(this.groupLevels) as AudioGroup[]) {
      const gain = context.createGain();
      gain.gain.value = this.outputLevel(group);
      gain.connect(group === "ambience" || group === "threat" ? hearing : master);
      this.channelOutputs.set(group, gain);
      if (group === "music" || group === "ui") this.groups.set(group, gain);
      else {
        const gate = context.createGain();
        gate.gain.value = 0;
        gate.connect(gain);
        this.groups.set(group, gate);
      }
    }
    // The compressor lets short, coincident wall and muzzle peaks through.
    // Keep unity gain below -8.4 dBFS and leave room for intersample peaks.
    const peaks = context.createWaveShaper();
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = (2 * i) / (curve.length - 1) - 1;
      const excess = Math.abs(x) - 0.38;
      curve[i] = excess <= 0 ? x : Math.sign(x) * (0.38 + 0.065 * Math.tanh(excess / 0.065));
    }
    peaks.curve = curve;
    master.connect(limiter).connect(peaks).connect(context.destination);
    this.context = context;
    this.master = master;
    this.limiter = limiter;
    return context;
  }

  private startupAssetIds(): readonly AudioAssetId[] {
    const assets: AudioAssetId[] = [
      audioAssetForBiomeAmbience(this.frame.moodId),
      ...STARTUP_AUDIO_ASSETS,
    ];
    if (this.musicTrack) assets.push(musicBed(this.musicTrack));
    return assets;
  }

  private prefetchActiveRoute(): void {
    const context = this.context;
    if (!context || context.state !== "running" || this.disposed) return;
    const tone = creatureToneForMood(this.frame.moodId);
    let voiceMask = 0;
    for (const enemy of this.frame.enemies) {
      const index = CREATURE_VOICES.indexOf(enemy.voice);
      if (index >= 0) voiceMask |= 1 << index;
    }
    const ambience = audioAssetForBiomeAmbience(this.frame.moodId);
    const pickupRoute = this.frame.pickupKinds.join(",");
    const routeKey = `${ambience}:${tone}:${voiceMask}:${pickupRoute}`;
    if (routeKey === this.prefetchedRouteKey) return;
    const orderedEnemies = [...this.frame.enemies].sort((left, right) => {
      const leftDistance =
        (left.x - this.listener.x) ** 2 +
        (left.y - this.listener.y) ** 2 +
        (left.z - this.listener.z) ** 2;
      const rightDistance =
        (right.x - this.listener.x) ** 2 +
        (right.y - this.listener.y) ** 2 +
        (right.z - this.listener.z) ** 2;
      return leftDistance - rightDistance || left.voice.localeCompare(right.voice);
    });
    const voices = [...new Set(orderedEnemies.map((enemy) => enemy.voice))];
    this.prefetchedRouteKey = routeKey;
    for (const id of this.buffers.keys()) if (!this.onCurrentMap(id)) this.buffers.delete(id);
    const ids: AudioAssetId[] = [
      `step-${biomeFloor(this.frame.moodId)}-a`,
      `step-${biomeFloor(this.frame.moodId)}-b`,
      ...PLAY_AUDIO_PREFETCH_ASSETS,
      ...this.frame.pickupKinds.map(audioAssetForPickup),
      audioAssetForPickup("hand-torch"),
      "release-hand-torch",
      ...this.frame.keys.map((key) => key.id),
    ];
    const biome = resolveBiomeAudioKey(this.frame.moodId);
    ids.push(...SPOT_ANCHORS.map((_, i) => `${biome}-spot${i}`));
    if (voices.length)
      ids.unshift(...voices.map((voice) => creatureBank(voice, tone)), "pursuer-chain");
    if (this.frame.moodId) ids.push("gate-open");
    if (this.beyondGate) ids.push(this.beyondGate);
    if (this.frame.pickupKinds.includes("shotgun"))
      ids.push("shotgun-pump", "shotgun-fire", ...shotgunLines);
    if (this.frame.pickupKinds.includes("phoenix-egg")) ids.push(...phoenixLines);
    ids.push(...mapLines);
    this.replaceBackgroundPrefetch(ids);
  }

  private replaceBackgroundPrefetch(ids: readonly AudioAssetId[]): void {
    this.backgroundPrefetchQueue.length = 0;
    this.queuedPrefetchAssets.clear();
    for (const id of ids) {
      if (
        this.buffers.has(id) ||
        this.assetLoads.has(id) ||
        id === this.activePrefetchAsset ||
        this.queuedPrefetchAssets.has(id)
      ) {
        continue;
      }
      this.backgroundPrefetchQueue.push(id);
      this.queuedPrefetchAssets.add(id);
    }
    this.scheduleBackgroundPrefetch();
  }

  private scheduleBackgroundPrefetch(): void {
    if (
      this.disposed ||
      this.backgroundPrefetchRunning ||
      this.backgroundPrefetchTimer !== null ||
      this.backgroundPrefetchQueue.length === 0
    ) {
      return;
    }
    this.backgroundPrefetchTimer = setTimeout(() => {
      this.backgroundPrefetchTimer = null;
      void this.drainBackgroundPrefetch();
    }, 0);
  }

  private async drainBackgroundPrefetch(): Promise<void> {
    if (this.backgroundPrefetchRunning || this.disposed) return;
    this.backgroundPrefetchRunning = true;
    try {
      while (!this.disposed) {
        const id = this.backgroundPrefetchQueue.shift();
        if (!id) break;
        this.queuedPrefetchAssets.delete(id);
        this.activePrefetchAsset = id;
        await this.ensureAsset(id);
        this.activePrefetchAsset = null;
        if (this.backgroundPrefetchQueue.length > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, BACKGROUND_PREFETCH_YIELD_MS));
        }
      }
    } finally {
      this.activePrefetchAsset = null;
      this.backgroundPrefetchRunning = false;
      this.scheduleBackgroundPrefetch();
    }
  }

  private onCurrentMap(id: string): boolean {
    const { biome, group } = getAudioAsset(id);
    const current = resolveBiomeAudioKey(this.frame.moodId);
    if (biome && current === "inferno" && group === "threat")
      return CREATURE_VOICES.some((voice) => creatureBank(voice, "inferno") === id);
    return id === this.beyondGate || !biome || biome === current;
  }

  private async ensureAssets(ids: readonly AudioAssetId[]): Promise<void> {
    await Promise.all(ids.map((id) => this.ensureAsset(id)));
  }

  /** Failed or interrupted fetches leave no cache entry, so the next demand retries them. */
  private async ensureAsset(id: AudioAssetId): Promise<boolean> {
    if (this.buffers.has(id)) return true;
    const activeLoad = this.assetLoads.get(id);
    if (activeLoad) return activeLoad;
    const context = this.context;
    if (!context || this.disposed) return false;
    const asset = getAudioAsset(id);
    const load = (async (): Promise<boolean> => {
      this.requestedAssets += 1;
      try {
        const response = await fetch(`/assets/audio/dungeon/${asset.file}`);
        if (!response.ok) throw new Error(`${asset.file}: HTTP ${response.status}`);
        const encoded = await response.arrayBuffer();
        this.downloadedBytes += encoded.byteLength;
        const decodeStarted = performance.now();
        // Keep score layers phase-aligned and bound the decoded size of long mono banks.
        const decoder =
          (asset.group === "music" || (asset.biome && !id.includes("-spot"))) &&
          context.sampleRate > 22050
            ? (this.bankDecoder ??= new OfflineAudioContext(2, 1, 22050))
            : context;
        const decoded = await decoder.decodeAudioData(encoded);
        this.decodedMilliseconds += performance.now() - decodeStarted;
        this.decodedAssets += 1;
        if (this.disposed || !this.onCurrentMap(id)) return false;
        if (asset.group === "music" && !this.isCurrentMusic(id)) return false;
        this.buffers.set(id, decoded);
        return true;
      } catch (error) {
        console.warn(`[dungeon-audio] Failed to load ${asset.file}`, error);
        return false;
      }
    })();
    this.assetLoads.set(id, load);
    try {
      return await load;
    } finally {
      if (this.assetLoads.get(id) === load) this.assetLoads.delete(id);
    }
  }

  private syncBiomeSoundscape(): void {
    if (!this.worldActive) return;
    const context = this.context;
    if (!context || context.state !== "running" || this.disposed) return;
    const requested = audioAssetForBiomeAmbience(this.frame.moodId);
    if (requested === this.ambienceAssetId || requested === this.loadingBed) return;
    this.loadingBed = requested;
    const accent = audioAssetForBiomeAccent(this.frame.moodId);
    void this.ensureAssets([requested, accent]).then(() => {
      if (this.loadingBed !== requested) return;
      this.loadingBed = null;
      if (
        this.disposed ||
        !this.worldActive ||
        requested !== audioAssetForBiomeAmbience(this.frame.moodId)
      )
        return;
      const bed = this.buffers.get(requested);
      const layer = this.buffers.get(accent);
      if (!bed || layer === undefined) return;
      this.startAmbience(requested, bed, layer);
      this.biomeAccentTimer = 5 + Math.random() * 5;
    });
  }

  private startAmbience(assetId: AudioAssetId, buffer: AudioBuffer, layer: AudioBuffer): void {
    const context = this.context;
    const destination = this.groups.get("ambience");
    if (!context || !destination) return;
    const fadingLayer = this.secondLayer;
    this.secondLayer = null;
    const now = context.currentTime;
    const fadingSource = this.ambienceSource;
    const fadingGain = this.ambienceGain;
    if (fadingSource && fadingGain) {
      fadingGain.gain.cancelScheduledValues(now);
      fadingGain.gain.setValueAtTime(Math.max(SILENT_GAIN, fadingGain.gain.value), now);
      fadingGain.gain.linearRampToValueAtTime(SILENT_GAIN, now + MUSIC_FADE_SEC);
      globalThis.setTimeout(
        () => {
          try {
            fadingSource.stop();
            fadingLayer?.stop();
          } catch {
            // Source already stopped.
          }
          fadingSource.disconnect();
          fadingGain.disconnect();
        },
        MUSIC_FADE_SEC * 1000 + 40,
      );
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = SILENT_GAIN;
    gain.gain.setValueAtTime(SILENT_GAIN, now);
    const level = getAudioAsset(assetId).gain / Math.hypot(1, 0.68);
    gain.gain.linearRampToValueAtTime(level, now + MUSIC_FADE_SEC);
    source.connect(gain).connect(destination);
    if (this.room) {
      const diffuse = context.createGain();
      diffuse.gain.value = 0.16;
      gain.connect(diffuse).connect(this.room.send("ambience", this.outputLevel("ambience")));
    }
    source.start();

    const second = context.createBufferSource();
    second.buffer = layer;
    second.loop = true;
    const blend = context.createGain();
    blend.gain.value = 0.68;
    second.connect(blend).connect(gain);
    second.start();
    this.secondLayer = second;
    source.onended = () => {
      if (this.ambienceSource === source) {
        this.ambienceSource = null;
        this.ambienceGain = null;
        this.ambienceAssetId = null;
      }
    };
    this.ambienceSource = source;
    this.ambienceGain = gain;
    this.ambienceAssetId = assetId;
  }

  private clearSoundscape(): void {
    this.gateVoice.stop();
    this.pendingPlayback.forEach((pending, id) => {
      if (pending.position) this.pendingPlayback.delete(id);
    });
    this.hunters.clear();
    this.hunted = false;
    this.calmSeconds = 0;
    this.threatCooldown = 0;
    this.lastSpot = -1;
    this.applyMix();
  }

  private playTake(
    voice: CreatureVoice,
    action: Action,
    at: AudioPosition,
    heavy = false,
    scale = 1,
  ): void {
    const { bank, offset, duration } = this.creatureTakes.select(
      voice,
      action,
      creatureToneForMood(this.frame.moodId),
      Math.random(),
    );
    const attack = action === "attack";
    const gain = CREATURE_GAIN[voice];

    this.playAsset(bank, at, scale * (attack ? gain.attack / gain.voice : 1), 0, {
      offset,
      duration,
      action,
      heavy,
    });
    // Elite calls carry a second chest/air performance under the main take.
    if (heavy && action !== "move" && action !== "idle")
      this.playTake(voice, "idle", at, true, scale * 0.37);
  }

  private tickSoundscape(delta: number): void {
    const { moodId, enemies } = this.frame;
    const biome = resolveBiomeAudioKey(moodId);
    this.biomeAccentTimer -= delta;
    const hunting = enemies.some((e) => (e.hunting || e.pursuing) && this.distance(e) < 18);
    if (hunting !== this.hunted) {
      this.hunted = hunting;
      this.applyMix();
    }
    this.calmSeconds = hunting ? 0 : this.calmSeconds + delta;
    if (this.freezeSeconds <= 0) {
      for (const id of this.hunters)
        if (!enemies.some((e) => e.id === id && (e.hunting || e.pursuing))) this.hunters.delete(id);
      let newlyAware: EnemyAudioAnchor | undefined;
      for (const e of enemies) {
        if (!(e.hunting || e.pursuing) || this.hunters.has(e.id) || this.distance(e) > 15) continue;
        this.hunters.add(e.id);
        if (!newlyAware || this.distance(e) < this.distance(newlyAware)) newlyAware = e;
      }
      let actor = newlyAware;
      if (!actor && this.threatCooldown <= 0) {
        for (const enemy of enemies) {
          if (hunting && !enemy.hunting && !enemy.pursuing) continue;
          if (this.distance(enemy) < (actor ? this.distance(actor) : 12)) actor = enemy;
        }
      }
      if (actor) {
        const action = newlyAware ? "alert" : actor.hunting || actor.pursuing ? "hunt" : "idle";
        this.playTake(actor.voice, action, actor, actor.pursuing);
        this.threatCooldown =
          (action === "alert" ? 1.55 : action === "hunt" ? 2.7 : 5) + Math.random() * 1.9;
      }
    }
    if (this.biomeAccentTimer > 0) return;
    const interval = this.roomSize === "hall" ? 6 : this.roomSize === "corridor" ? 11 : 8;
    this.biomeAccentTimer = (interval + Math.random() * 8) * (hunting ? 1.6 : 1);
    const { fires, gate, space } = this.frame;
    const choices: { index: number; point: AudioPosition }[] = [];
    SPOT_ANCHORS.forEach((anchor, index) => {
      if (index === this.lastSpot || (anchor === "distant" && this.calmSeconds < 38)) return;
      let point: AudioPosition | null | undefined;
      if (anchor === "fire")
        point =
          biome === "backrooms"
            ? space?.masonry(this.listener, true, false)
            : index === 0 && space?.hearth && this.distance(space.hearth) < 10
              ? space.hearth
              : this.nearestAnchor(fires, 14);
      else if (anchor === "iron") {
        const iron = space?.hangingIron.filter((p) => this.distance(p) < 15);
        if (iron?.length) point = iron[Math.floor(Math.random() * iron.length)];
      } else if (anchor === "gate") point = gate && this.distance(gate) < 18 ? gate : null;
      else if (
        (anchor === "stone" && (biome === "sunken" || (biome === "molten" && index === 5))) ||
        (biome === "sunken" && anchor === "vent")
      )
        point = space?.nearestWater(this.listener);
      else point = space?.masonry(this.listener, anchor === "above", anchor === "distant");
      if (point) choices.push({ index, point });
    });
    const selected = choices[Math.floor(Math.random() * choices.length)];
    if (!selected) return;
    this.lastSpot = selected.index;
    this.playAsset(`${biome}-spot${selected.index}`, selected.point);
  }

  private updateScore(): void {
    this.score?.update(
      this.musicTrack?.endsWith("-gate") === true,
      this.frame.enemies.some((enemy) => enemy.pursuing),
      this.threatIntensity,
    );
  }

  private startMusic(track: MusicTrack | null): void {
    const context = this.context;
    const destination = this.groups.get("music");
    if (!context || !destination || this.disposed) return;
    const now = context.currentTime;

    if (this.musicSource && this.musicGain) {
      const score = this.score;
      this.score = null;
      const fading = this.musicSource;
      const fadingGain = this.musicGain;
      fadingGain.gain.cancelScheduledValues(now);
      fadingGain.gain.setValueAtTime(Math.max(SILENT_GAIN, fadingGain.gain.value), now);
      fadingGain.gain.linearRampToValueAtTime(SILENT_GAIN, now + MUSIC_FADE_SEC);
      globalThis.setTimeout(
        () => {
          try {
            fading.stop();
          } catch {
            // already stopped
          }
          score?.stop();
          fading.disconnect();
          fadingGain.disconnect();
        },
        MUSIC_FADE_SEC * 1000 + 40,
      );
      this.musicSource = null;
      this.musicGain = null;
    }

    if (!track) return;
    const assetId = musicBed(track);
    const buffer = this.buffers.get(assetId);
    if (!buffer) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    const target = getAudioAsset(assetId).gain;
    gain.gain.value = SILENT_GAIN;
    gain.gain.setValueAtTime(SILENT_GAIN, now);
    gain.gain.linearRampToValueAtTime(target, now + MUSIC_FADE_SEC);
    gain.connect(destination);
    this.musicStart = now - (track === "pause" ? 0 : this.resumePhase);
    if (assetId.startsWith("music-biome-") && track !== "biome-select") {
      this.score = new BiomeScore(assetId, context, gain, this.musicStart, async (id) => {
        await this.ensureAsset(id);
        return this.buffers.get(id);
      });
      this.updateScore();
    }
    source.connect(this.score?.exploration ?? gain);
    // Align the score impact at 2.71s with the end of the 2.5s dissolve.
    if (track === "lose") {
      source.loopStart = 8;
      const elapsed = now - this.deathStarted + 0.21;
      source.start(now, elapsed < 8 ? elapsed : 8 + ((elapsed - 8) % (buffer.duration - 8)));
    } else {
      source.start(now, now - this.musicStart);
      if (track !== "pause") this.resumePhase = 0;
    }
    source.onended = () => {
      if (this.musicSource === source) {
        this.musicSource = null;
        this.musicGain = null;
      }
    };
    this.musicSource = source;
    this.musicGain = gain;
  }

  private stopMusicImmediate(): void {
    this.score?.stop();
    this.score = null;
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // already stopped
      }
      this.musicSource.disconnect();
    }
    this.musicGain?.disconnect();
    this.musicSource = null;
    this.musicGain = null;
    this.musicTrack = null;
  }

  syncSun(phase: typeof this.sunPhase): void {
    if (this.sunPhase === phase) return;
    this.sunPhase = phase;
    // Follow simulation edges. A lost target can cancel either cue without a strike.
    for (const voice of this.voices)
      if (voice.id === "sun-charge" || voice.id === "sun-fall") this.fade(voice);
    this.applyMix();
    if (phase !== "idle") this.playAsset(phase === "charge" ? "sun-charge" : "sun-fall");
  }

  // Either cue can arrive first. Lift only the direct sear through the report
  // and pump, leaving the pressure transient, room and spoken lines alone.
  private revealSweep(sun: Voice, shot: Voice): void {
    if (!sun.sweep || shot.id !== "shotgun-fire" || shot.gain.gain.value < 0.2) return;
    const start = Math.max(sun.startedAt, shot.startedAt);
    if (start - sun.startedAt >= 0.34) return;
    const presence = sun.sweep.gain;
    presence.setValueAtTime(0, start);
    presence.linearRampToValueAtTime(10, start + 0.065);
    presence.setValueAtTime(10, sun.startedAt + 0.56);
    presence.linearRampToValueAtTime(0, sun.startedAt + 0.92);
  }

  private lastRupture = -Infinity;
  playEnemySound(sound: EnemySound): void {
    if (sound.power && this.context) {
      const now = this.context.currentTime;
      // Limit overlapping cries in a cascade. Leave room for the bell.
      if (now - this.lastRupture < 0.058 && sound.power !== "brand") return;
      this.lastRupture = now;
      const dry = sound.voice === "husk" || sound.voice === "imp";
      const spectral = sound.voice === "ghost" || sound.voice === "white-eyed-shadow";
      const ice = sound.power === "ice";
      const hot = sound.power === "fire";
      const tear = this.playAsset(
        ice
          ? "ice-break"
          : hot
            ? "torch-crackle"
            : spectral
              ? "dash"
              : dry
                ? "hurt-spikes"
                : "hurt-claw",
        sound,
        ice ? 0.91 : 0.55,
      );
      if (tear) tear.playbackRate.value = hot ? 1.61 : sound.power === "brand" ? 1.21 : 0.78;
      // The fluid system owns the later wall impact and drip.
      if (!spectral) this.playAsset("land", sound, 0.65, 0.027);
    }
    if (sound.kind === "sunlight") {
      // The wave stays on the stone after the victim disappears. Its hiss
      // replaces the ordinary death cry and must never follow a reused actor.
      this.playAsset("sun-strike", {
        x: sound.x,
        y: this.frame.space?.floorY ?? sound.y,
        z: sound.z,
      });
      return;
    }
    if (sound.kind === "warning") {
      this.playAsset("pursuer", sound);
      return;
    }
    if (sound.kind === "impact") {
      this.playAsset("land", sound, 0.8);
      return;
    }
    this.playTake(
      sound.voice,
      sound.kind === "death" ? "death" : "hurt",
      sound,
      sound.pursuing,
      0.52,
    );
  }

  private distance(p: AudioPosition): number {
    return Math.hypot(p.x - this.listener.x, p.y - this.listener.y, p.z - this.listener.z);
  }

  private syncSources(): void {
    const context = this.context;
    if (!context || context.state !== "running" || this.paused || this.muted) return;

    const water = this.frame.space?.nearestWater(this.listener);
    let flowing = false;
    for (const voice of this.voices) {
      if (!voice.point) continue;
      if (voice.id === "water-edge") {
        if (!water) {
          this.fade(voice);
          continue;
        }
        flowing = true;
        Object.assign(voice.point, water);
      } else if (voice.owner) {
        // Projection slots are pooled. A death can move a different enemy
        // into this slot before the sound (or even its decode) ends.
        for (const owner of this.frame.enemies) {
          if (owner.id !== voice.owner) continue;
          voice.point.x = owner.x;
          voice.point.y = owner.y;
          voice.point.z = owner.z;
          break;
        }
      }
      this.place(voice, false);
    }
    if (water && !flowing) {
      if (this.buffers.has("water-edge")) this.playAsset("water-edge", water);
      else void this.ensureAsset("water-edge");
    }
    // Only three stride tracks are audible. Keep a stable, bounded shortlist.
    const near = this.walkers;
    near.length = 0;
    for (const enemy of this.frame.enemies) {
      if (!enemy.moving) continue;
      const distance = this.distance(enemy);
      if (distance >= 12) continue;
      let i = near.length;
      while (i > 0 && distance < this.distance(near[i - 1]!)) {
        if (i < 3) near[i] = near[i - 1]!;
        i--;
      }
      if (i < 3) near[i] = enemy;
    }
    for (const id of this.strides.keys())
      if (near[0]?.id !== id && near[1]?.id !== id && near[2]?.id !== id) this.strides.delete(id);
    for (const enemy of near) {
      const stride = this.strides.get(enemy.id) ?? {
        x: enemy.x,
        z: enemy.z,
        meters: 0.39,
        next: 0,
        alternate: false,
      };
      const travel = Math.hypot(stride.x - enemy.x, stride.z - enemy.z);
      stride.x = enemy.x;
      stride.z = enemy.z;
      this.strides.set(enemy.id, stride);
      if (travel < 0.01 || travel > 2.5 || this.freezeSeconds > 0) continue;
      stride.meters += travel;
      const profile = gait[enemy.voice];
      const length = enemy.pursuing ? 0.89 : profile.length;
      if (stride.meters < length || stride.next > context.currentTime) continue;
      stride.next = context.currentTime + length * 0.34 + Math.random() * 0.055;
      stride.meters = 0;
      stride.alternate = !stride.alternate;
      const floor = this.frame.space?.waterAt(enemy) ? "water" : biomeFloor(this.frame.moodId);
      this.playAsset(
        `step-${floor}-${stride.alternate ? "a" : "b"}`,
        enemy,
        enemy.pursuing ? 1.86 : profile.gain,
      );
      this.playTake(enemy.voice, "move", enemy, enemy.pursuing, enemy.pursuing ? 0.36 : 0.21);
      if (enemy.pursuing && stride.alternate) this.playAsset("pursuer-chain", enemy);
    }
  }

  private fade(voice: Voice): void {
    this.voices.delete(voice);
    const now = voice.source.context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, 0.009);
    voice.source.stop(now + 0.045);
  }

  private prepareRoom(): void {
    const field = this.frame.space?.field;
    if (!field || !this.context || !this.master) return;
    field.measure(this.listener, this.frame.moodId);
    this.roomSize = field.size;
    if (!this.room) {
      this.room = new RoomReverb(this.context, this.spatialOutput(this.master));
      this.room.audible(!this.paused && !this.muted);
    }
    this.room.update(field);
  }

  /** Parallel return only. The caller keeps the line's existing dry route. */
  playerVoiceRoomSend(): GainNode | undefined {
    if (!this.context || !this.room || !this.worldActive) return;
    if (!this.voiceRoom) {
      this.voiceRoom = this.context.createGain();
      this.voiceRoom.gain.value = 0.075;
      this.voiceRoom.connect(this.room.send("voice", this.outputLevel("voice")));
    }
    return this.voiceRoom;
  }

  private place(voice: Voice, start: boolean): void {
    const { point, panner, filter, dry, wet } = voice;
    if (!point || !panner || !filter || !dry || !wet) return;
    const now = panner.context.currentTime;
    const space = this.frame.space;
    const wall = space?.obstruction(this.listener, point) ?? 0;
    const direction = space?.arrival ?? point;
    if (start || !panner.positionX) applyPannerPosition(panner, direction, now);
    else {
      panner.positionX.setTargetAtTime(direction.x, now, 0.042);
      panner.positionY.setTargetAtTime(direction.y, now, 0.042);
      panner.positionZ.setTargetAtTime(direction.z, now, 0.042);
    }
    const dx = direction.x - this.listener.x,
      dz = direction.z - this.listener.z;
    const rear = clamp(
      -(dx * this.forward.x + dz * this.forward.z) / Math.max(0.1, Math.hypot(dx, dz)),
      0,
      1,
    );
    const sourceDecay = space?.field.sourceDecay(point) ?? 0.85;
    const warning = voice.id === "pursuer";
    const far = clamp((this.distance(point) - 1.5) / 8, 0, 1);
    const cutoff =
      17500 * Math.pow(0.21, rear) * Math.pow(0.054, wall) * Math.min(1, 1.25 - 0.17 * sourceDecay);
    const level = (1 - 0.17 * rear) * (1 - wall * (warning ? 0.35 : 0.68));

    adjust(filter.frequency, Math.max(720, warning ? Math.max(1900, cutoff) : cutoff), start, now);
    adjust(dry.gain, level * (1 - far * (warning ? 0.18 : 0.53)), start, now);
    // Distance along the bend is already attenuated by the panner.
    const colour = clamp(0.45 + 0.72 * sourceDecay, 0.6, 1.75);
    const amount = voice.id === "pursuer-chain" || voice.id.startsWith("step-") ? 0.46 : 1;
    adjust(wet.gain, amount * colour * (0.14 + far * 0.47 + wall * 0.35), start, now);
  }

  private reserve(point: AudioPosition | undefined, priority: boolean): boolean {
    if (this.voices.size < 16) return true;
    let candidate: Voice | undefined;
    let farthest = priority || !point ? -1 : this.distance(point);
    for (const voice of this.voices) {
      if (voice.id === "pursuer" || voice.id.startsWith("sun-") || voice.source === this.speaking)
        continue;
      const distance = voice.point ? this.distance(voice.point) : 0;
      if (distance > farthest) {
        candidate = voice;
        farthest = distance;
      }
    }
    if (!candidate) return false;
    this.fade(candidate);
    return true;
  }

  playAsset(
    id: AudioAssetId,
    position?: AudioPosition,
    gainScale = 1,
    delaySeconds = 0,
    take?: Take,
  ): AudioBufferSourceNode | undefined {
    const context = this.context;
    const asset = getAudioAsset(id);
    const buffer = this.buffers.get(id);
    const destination = this.groups.get(asset.group);
    if (
      !context ||
      context.state !== "running" ||
      !destination ||
      this.muted ||
      (this.paused && asset.group !== "ui")
    ) {
      return;
    }
    if (!buffer) {
      // A late decode could play after cancellation or over the next phase.
      if (id.startsWith("sun-") || (take && !take.action)) {
        void this.ensureAsset(id);
        return;
      }
      this.pendingPlayback.set(id, {
        position: position ? { ...position } : undefined,
        gainScale,
        delaySeconds,
        take,
      });
      if (!this.pendingPlaybackWaiters.has(id)) {
        this.pendingPlaybackWaiters.add(id);
        void this.ensureAsset(id).then((loaded) => {
          const pending = this.pendingPlayback.get(id);
          this.pendingPlayback.delete(id);
          this.pendingPlaybackWaiters.delete(id);
          if (loaded && pending) {
            this.playAsset(
              id,
              pending.position,
              pending.gainScale,
              pending.delaySeconds,
              pending.take,
            );
          }
        });
      }
      return;
    }
    if (!this.reserve(position, id === "pursuer" || id === "sun-strike")) return;
    const call = take?.action === "alert" || take?.action === "hunt";
    if (id === "pursuer" || call) this.room?.duck();
    if (
      (id === "pursuer" ||
        id === "damage" ||
        id === "shotgun-fire" ||
        id === "gate-open" ||
        id === "pickup-key-v2" ||
        id === "sun-strike" ||
        id.startsWith("power-")) &&
      this.outputLevel(asset.group) > 0
    ) {
      if (id === "shotgun-fire") this.blastUntil = context.currentTime + 0.19;
      this.duckUntil = context.currentTime + 0.45;
      this.applyMix();
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = id === "water-edge";
    if (
      id.startsWith("hurt-") ||
      id === "ice-tick" ||
      id === "pursuer-chain" ||
      id === "torch-crackle" ||
      id.startsWith("door-") ||
      id.startsWith("ui-") ||
      id === "damage" ||
      id.startsWith("power-") ||
      (id.startsWith("pickup-") && !id.includes("shotgun") && !id.includes("key")) ||
      id.startsWith("enemy-") ||
      id.startsWith("step-") ||
      id === "jump" ||
      id === "land" ||
      id === "wall-jump" ||
      id === "dash" ||
      id === "shotgun-fire" ||
      id === "shotgun-pump"
    ) {
      source.playbackRate.value = 0.955 + Math.random() * 0.09;
    }
    if (position && id.startsWith("step-") && "voice" in position) {
      const actor = position as EnemyAudioAnchor;
      source.playbackRate.value *= actor.pursuing ? 0.73 : gait[actor.voice].rate;
    }
    if (take)
      source.playbackRate.value =
        take.rate ?? (take.heavy ? 0.88 : 1) * (0.98 + Math.random() * 0.04);
    gain.gain.value = asset.gain * gainScale;
    source.connect(gain);
    const when = context.currentTime + Math.max(0, delaySeconds);
    const voice: Voice = {
      startedAt: when,
      id,
      source,
      gain,
      // A close call can hold a new line. Let a pickup already in progress
      // finish over the growl. Attacks and the pursuer always take priority.
      warning:
        (call &&
          !(this.speaking && this.playerLines.speakingPickup) &&
          (!position || this.distance(position) < 5)) ||
        take?.action === "attack" ||
        id === "pursuer" ||
        id === "enemy-attack",
    };
    if (voice.warning) this.interruptLine();
    const room = this.worldActive && this.frame.space ? this.room : undefined;
    const field = this.frame.space?.field;
    const gun = id === "shotgun-fire";
    if (gun) {
      // Preserve the entire pressure transient, remove the recorded room
      // and the second mechanical noise well after the report.
      gain.gain.setValueAtTime(gain.gain.value, when + 0.135);
      gain.gain.linearRampToValueAtTime(0, when + 0.245);
      for (const active of this.voices) this.revealSweep(active, voice);
    }
    this.voices.add(voice);
    if (id === "player-boots" || (id === "dash" && take)) this.footing = voice;
    if (position) {
      const spatial =
        take?.action === "attack"
          ? THREAT_ATTACK_SPATIAL
          : (asset.spatial ?? { refDistance: 2.5, maxDistance: 14, rolloff: 0.9 });
      const panner = context.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = spatial.refDistance;
      panner.maxDistance = spatial.maxDistance;
      panner.rolloffFactor = spatial.rolloff;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      voice.point = { x: position.x, y: position.y, z: position.z };
      if ("id" in position && typeof position.id === "string" && position.id.startsWith("enemy-"))
        voice.owner = position.id;
      voice.panner = panner;
      voice.filter = context.createBiquadFilter();
      voice.filter.type = "lowpass";
      voice.filter.Q.value = -3;
      voice.dry = context.createGain();
      voice.wet = context.createGain();
      this.place(voice, true);
      gain.connect(voice.filter).connect(panner);
      panner.connect(voice.dry);
      if (id === "sun-strike") {
        voice.sweep = context.createBiquadFilter();
        voice.sweep.type = "highshelf";
        voice.sweep.frequency.value = 1400;
        for (const active of this.voices) this.revealSweep(voice, active);
        voice.dry.connect(voice.sweep).connect(this.spatialOutput(destination));
      } else voice.dry.connect(this.spatialOutput(destination));
      if (room)
        panner.connect(voice.wet).connect(room.send(asset.group, this.outputLevel(asset.group)));
    } else if (take?.pan !== undefined) {
      // The close boot already contains the strap and buckle. No long room return.
      voice.balance = context.createStereoPanner();
      voice.balance.pan.value = take.pan;
      gain.connect(voice.balance).connect(destination);
    } else {
      gain.connect(destination);
      // Keep first-person actions centred. Only their reflections spread.
      if (id.startsWith("player-line-")) {
        const send = this.playerVoiceRoomSend();
        if (send) gain.connect(send);
      } else if (
        room &&
        asset.group === "sfx" &&
        (id.startsWith("step-") ||
          id.startsWith("shotgun-") ||
          id === "land" ||
          id === "ice-break" ||
          id === "power-phoenix-revive" ||
          id === "gate-open")
      ) {
        voice.wet = context.createGain();
        voice.wet.gain.value = gun ? 0.62 : id === "land" ? 0.21 : 0.11;
        gain.connect(voice.wet).connect(room.send(asset.group, this.outputLevel(asset.group)));
      }
    }
    if (
      room &&
      field &&
      (gun ||
        id === "gate-open" ||
        id === "door-close" ||
        id === "land" ||
        id === "pursuer-chain" ||
        id.startsWith("step-") ||
        id === "power-annihilation-pulse" ||
        id === "power-phoenix-revive" ||
        id.startsWith("enemy-") ||
        call ||
        take?.action === "attack")
    ) {
      const light = id.startsWith("step-") || id === "pursuer-chain";
      const strength = light
        ? 0.14
        : gun
          ? 1
          : id === "land"
            ? 0.32
            : id === "door-close"
              ? 0.45
              : 0.76;
      const duration = gun
        ? 0.245
        : (take?.duration ?? buffer.duration) / source.playbackRate.value;
      room.bounce(
        field,
        voice.dry ?? gain,
        this.spatialOutput(destination),
        this.listener,
        position ?? this.listener,
        this.forward,
        gun,
        strength,
        duration + delaySeconds,
      );
    }
    if (gun) source.start(when, 0, 0.245 * source.playbackRate.value);
    else if (take) source.start(when, take.offset, take.duration);
    else source.start(when);
    source.onended = () => {
      if (this.speaking === source) this.speaking = undefined;
      if (this.footing === voice) this.footing = undefined;
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
      voice.filter?.disconnect();
      voice.sweep?.disconnect();
      voice.panner?.disconnect();
      voice.balance?.disconnect();
      voice.dry?.disconnect();
      voice.wet?.disconnect();
    };
    return source;
  }

  private nearestAnchor(
    anchors: readonly AudioAnchor[],
    maxDistance = Number.POSITIVE_INFINITY,
  ): AudioAnchor | null {
    let nearest: AudioAnchor | null = null;
    let bestDistanceSq = maxDistance * maxDistance;
    for (const anchor of anchors) {
      const dx = anchor.x - this.listener.x;
      const dy = anchor.y - this.listener.y;
      const dz = anchor.z - this.listener.z;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      if (distanceSq > bestDistanceSq) continue;
      nearest = anchor;
      bestDistanceSq = distanceSq;
    }
    return nearest;
  }

  private nearestEnemy(maxDistance = Number.POSITIVE_INFINITY): EnemyAudioAnchor | null {
    return this.nearestAnchor(this.frame.enemies, maxDistance) as EnemyAudioAnchor | null;
  }

  private get sunDuck(): number {
    if (this.paused || !this.effectsVolume || !this.groupLevels.sfx) return 1;
    if (this.sunPhase === "fall") return 0.18;
    return this.sunPhase === "charge" ? 0.48 : 1;
  }

  private applyMix(): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const now = context.currentTime;
    master.gain.setTargetAtTime(
      this.muted || this.away ? 0 : 0.76 * this.mix.masterVolume,
      now,
      0.03,
    );
    for (const [group, gain] of this.channelOutputs) {
      const gate = this.groups.get(group)!;
      if (gate !== gain) gate.gain.setTargetAtTime(this.paused ? 0 : 1, now, 0.12);
      const active = gate === gain || !this.paused;
      const level = group === "music" && this.musicMuted ? 0 : this.outputLevel(group);
      const bed = group === "music" || group === "ambience";
      const attack = this.blastDucks(group) || (bed && this.sunDuck < 1);
      gain.gain.setTargetAtTime(
        level,
        now,
        attack ? 0.009 : bed && active ? (this.duckUntil ? 0.045 : 0.31) : 0.12,
      );
      this.room?.level(group, active ? level : 0);
    }
  }

  private blastDucks(group: AudioGroup): boolean {
    // Repeated shots in Inferno keep the gentler cue dip on music instead of chopping the riff.
    return (
      this.blastUntil > 0 &&
      (group === "ambience" ||
        group === "threat" ||
        (group === "music" && this.score?.bed !== "music-biome-inferno"))
    );
  }

  private outputLevel(group: AudioGroup): number {
    const preference =
      group === "music"
        ? this.musicVolume
        : group === "ui"
          ? this.mix.interfaceVolume
          : group === "ambience"
            ? this.mix.ambienceVolume
            : group === "voice"
              ? this.mix.voiceVolume
              : this.effectsVolume;
    const bed = group === "music" || group === "ambience";
    const duck = this.blastDucks(group) ? 0.32 : this.duckUntil && bed ? 0.66 : 1;
    const attenuation = bed ? Math.min(this.sunDuck, duck) : duck;
    return (
      this.groupLevels[group] *
      preference *
      attenuation *
      (group === "ambience" && this.hunted ? 0.63 : 1)
    );
  }
}
