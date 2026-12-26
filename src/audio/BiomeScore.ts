import { getAudioAsset, type AudioAssetId } from "./AudioAssetCatalog";

const bpm: Record<string, number> = {
  ancient: 96,
  molten: 112,
  frost: 72,
  grim: 90,
  verdant: 102,
  ash: 84,
  iron: 126,
  obsidian: 108,
  sunken: 78,
  fungal: 120,
  backrooms: 88,
};
type State = "calm" | "near" | "chase" | "gate";

/** Share the exploration loop's clock and fade. Late decodes enter in phase. */
export class BiomeScore {
  private readonly beat: number;
  private state: State = "calm";
  private readonly parts = new Map<AudioAssetId, GainNode>();
  private stopped = false;

  constructor(
    readonly bed: AudioAssetId,
    private readonly context: AudioContext,
    destination: GainNode,
    private readonly start: number,
    load: (id: AudioAssetId) => Promise<AudioBuffer | undefined>,
  ) {
    this.beat = 60 / bpm[bed.slice("music-biome-".length)]!;
    for (const id of [bed + "-near", bed + "-chase", bed + "-gate"]) {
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
        source.onended = () => {
          source.disconnect();
          level.disconnect();
        };
        this.sources.push(source);
      });
    }
  }

  private readonly sources: AudioBufferSourceNode[] = [];

  update(gate: boolean, chasing: boolean, intensity: number): void {
    const near = intensity >= (this.state === "near" || this.state === "chase" ? 0.14 : 0.28);
    const next = gate ? "gate" : chasing ? "chase" : near ? "near" : "calm";
    if (next === this.state) return;
    this.state = next;
    const when = this.nextBeat();
    for (const [id, level] of this.parts) this.schedule(id, level, when);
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
    for (const source of this.sources) source.stop();
  }
}
