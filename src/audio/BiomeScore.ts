import { getAudioAsset, type AudioAssetId } from "./AudioAssetCatalog";

const bpm: Record<string, number> = {
  ancient: 96,
  molten: 120,
  frost: 72,
  grim: 90,
  verdant: 108,
  ash: 84,
  iron: 120,
  obsidian: 108,
  sunken: 80,
  fungal: 120,
  backrooms: 90,
  inferno: 150,
};
// Balance the bed against the incoming part. Inferno carries the low riff in the bed.
const bedLevels: Partial<Record<AudioAssetId, Record<Exclude<State, "calm">, number>>> = {
  "music-biome-obsidian": { near: 0.81, chase: 0.57, gate: 0.64 },
  "music-biome-sunken": { near: 0.79, chase: 0.59, gate: 0.68 },
  "music-biome-fungal": { near: 0.85, chase: 0.6, gate: 0.63 },
  "music-biome-grim": { near: 0.84, chase: 0.58, gate: 0.63 },
  "music-biome-verdant": { near: 0.84, chase: 0.62, gate: 0.66 },
  "music-biome-ash": { near: 0.81, chase: 0.6, gate: 0.66 },
  "music-biome-iron": { near: 0.83, chase: 0.59, gate: 0.64 },
  "music-biome-ancient": { near: 0.77, chase: 0.55, gate: 0.63 },
  "music-biome-frost": { near: 0.73, chase: 0.56, gate: 0.64 },
  "music-biome-molten": { near: 0.8, chase: 0.61, gate: 0.68 },
  "music-biome-backrooms": { near: 0.78, chase: 0.56, gate: 0.63 },
  "music-biome-inferno": { near: 1.1, chase: 1.17, gate: 1.26 },
};
type State = "calm" | "near" | "chase" | "gate";

/** Share the exploration loop's clock and fade. Late decodes enter in phase. */
export class BiomeScore {
  private readonly beat: number;
  private state: State = "calm";
  private readonly parts = new Map<AudioAssetId, GainNode>();
  readonly exploration: GainNode;
  private readonly cueGain?: GainNode;
  private loadGate?: () => void;
  private ducked = false;
  private stopped = false;

  constructor(
    readonly bed: AudioAssetId,
    private readonly context: AudioContext,
    destination: GainNode,
    private readonly start: number,
    load: (id: AudioAssetId) => Promise<AudioBuffer | undefined>,
  ) {
    // Keep the combat mix below warnings and the gate without changing its beat or scene fade.
    if (bed === "music-biome-inferno") {
      this.cueGain = context.createGain();
      this.cueGain.connect(destination);
      destination = this.cueGain;
    }
    this.exploration = context.createGain();
    this.exploration.connect(destination);
    this.beat = 60 / bpm[bed.slice("music-biome-".length)]!;
    const startPart = (id: AudioAssetId) => {
      void load(id).then((buffer) => {
        if (!buffer || this.stopped) return;
        const source = context.createBufferSource();
        const level = context.createGain();
        level.gain.value = 0;
        source.loop = true;
        source.buffer = buffer;
        source.connect(level).connect(destination);
        const when = this.nextBeat();
        source.start(when, (when - start) % buffer.duration);
        this.parts.set(id, level);
        this.schedule(id, level, when);
        this.balance(when);
        source.onended = () => {
          source.disconnect();
          level.disconnect();
        };
        this.sources.push(source);
      });
    };
    startPart(bed + "-near");
    startPart(bed + "-chase");
    if (bed === "music-biome-inferno") this.loadGate = () => startPart(bed + "-gate");
    else startPart(bed + "-gate");
  }

  private readonly sources: AudioBufferSourceNode[] = [];

  duckForCue(active: boolean): void {
    if (!this.cueGain || active === this.ducked) return;
    this.ducked = active;
    this.cueGain.gain.setTargetAtTime(
      active ? 0.54 : 1,
      this.context.currentTime,
      active ? 0.023 : 0.22,
    );
  }

  update(gate: boolean, chasing: boolean, intensity: number): void {
    const near = intensity >= (this.state === "near" || this.state === "chase" ? 0.14 : 0.28);
    const next = gate ? "gate" : chasing ? "chase" : near ? "near" : "calm";
    if (next === this.state) return;
    this.state = next;
    if (gate && this.loadGate) {
      this.loadGate();
      this.loadGate = undefined;
    }
    const when = this.nextBeat();
    for (const [id, level] of this.parts) this.schedule(id, level, when);
    this.balance(when);
  }

  private balance(when: number): void {
    const levels = bedLevels[this.bed];
    if (!levels) return;
    const gain = this.exploration.gain;
    // A missing or late stem must never leave a hole in the base loop.
    const state = this.state;
    const active = state !== "calm" && this.parts.has(this.bed + "-" + state);
    gain.cancelScheduledValues(when);
    gain.setTargetAtTime(active ? levels[state] : 1, when, active ? 0.075 : 0.055);
  }

  private nextBeat(): number {
    return (
      this.start +
      Math.ceil((this.context.currentTime + 0.012 - this.start) / this.beat) * this.beat
    );
  }

  private schedule(id: AudioAssetId, level: GainNode, when: number): void {
    const active = id.endsWith("-near")
      ? this.state === "near" || this.state === "chase"
      : id.endsWith("-chase")
        ? this.state === "chase"
        : this.state === "gate";
    level.gain.cancelScheduledValues(when);
    level.gain.setTargetAtTime(active ? getAudioAsset(id).gain : 0, when, active ? 0.043 : 0.105);
  }

  stop(): void {
    this.stopped = true;
    this.cueGain?.disconnect();
    this.exploration.disconnect();
    for (const source of this.sources) source.stop();
  }
}
