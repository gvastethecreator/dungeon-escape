import type { RoomSize } from "./AcousticMap";
import type { AudioGroup } from "./AudioAssetCatalog";

// One diffuse field per listener. The four short delay lines share a mono
// input. Each damped loop feeds only itself, with gain strictly below unity.
export class RoomReverb {
  private readonly sends = new Map<AudioGroup, GainNode>();
  private readonly lines: { seconds: number; feedback: GainNode; tone: BiquadFilterNode }[] = [];
  private readonly input: GainNode;
  private readonly output: GainNode;
  private profile = "";

  constructor(
    private readonly context: AudioContext,
    master: GainNode,
  ) {
    this.input = context.createGain();
    this.input.channelCountMode = "explicit";
    this.input.channelCount = 1;
    this.output = context.createGain();
    const stereo = context.createChannelMerger(2);
    stereo.connect(this.output).connect(master);
    // Scatter the early reflections before the loops, outside the feedback path.
    const early = context.createGain();
    early.gain.value = 0.76;
    this.input.connect(early);
    for (const [i, seconds] of [0.0037, 0.0073, 0.0113, 0.0179, 0.0211].entries()) {
      const tap = context.createDelay(0.025);
      tap.delayTime.value = seconds;
      const bounce = context.createGain();
      bounce.gain.value = [0.51, -0.44, 0.38, -0.27, 0.19][i]!;
      this.input.connect(tap).connect(bounce).connect(early);
    }
    [0.0233, 0.0311, 0.0379, 0.0437].forEach((seconds, i) => {
      const delay = context.createDelay(0.05);
      delay.delayTime.value = seconds;
      const tone = context.createBiquadFilter();
      tone.type = "lowpass";
      tone.Q.value = -4;
      const feedback = context.createGain();
      feedback.gain.value = 0;
      early.connect(delay).connect(tone);
      tone.connect(stereo, 0, i % 2);
      tone.connect(feedback).connect(delay);
      this.lines.push({ seconds, feedback, tone });
    });
  }

  send(group: AudioGroup, level: number): GainNode {
    let node = this.sends.get(group);
    if (!node) {
      node = this.context.createGain();
      node.gain.value = level;
      node.connect(this.input);
      this.sends.set(group, node);
    }
    return node;
  }

  level(group: AudioGroup, level: number): void {
    this.sends.get(group)?.gain.setTargetAtTime(level, this.context.currentTime, 0.04);
  }

  update(size: RoomSize, mood: string | null): void {
    const profile = size + ":" + mood;
    if (this.profile === profile) return;
    const smooth = this.profile ? 0.19 : 0.001;
    this.profile = profile;
    const soft = mood === "verdant" || mood === "fungal" || mood === "backrooms";
    const hard = mood === "iron" || mood === "frost" || mood === "obsidian";
    const decay =
      (size === "corridor" ? 0.41 : size === "hall" ? 1.69 : 0.96) *
      (soft ? 0.69 : hard ? 1.12 : 1);
    const frequency = soft ? 2550 : hard ? 7900 : mood === "sunken" ? 3800 : 5250;
    const now = this.context.currentTime;
    for (const { feedback, tone, seconds } of this.lines) {
      // A loop loses 60 dB in decay seconds, before material absorption.
      feedback.gain.setTargetAtTime(10 ** ((-3 * seconds) / decay), now, smooth);
      tone.frequency.setTargetAtTime(frequency, now, smooth);
    }
    this.output.gain.setTargetAtTime(
      size === "corridor" ? 0.27 : size === "hall" ? 0.34 : 0.32,
      now,
      smooth,
    );
  }
}
