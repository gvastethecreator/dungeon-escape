import type { RoomField } from "./RoomField";
import type { AudioGroup } from "./AudioAssetCatalog";
import type { AudioPosition } from "./GameAudio";

interface Reflection {
  delay: DelayNode;
  flutter: GainNode;
  level: GainNode;
  pan: StereoPannerNode;
  until: number;
}

// A short, decorrelated stereo diffuser seeds eight unequal delay lines.
// Reflecting their feedback vector about its mean preserves energy before
// material and travel losses. No impulse is rebuilt during a door crossing.
export class RoomReverb {
  private readonly sends = new Map<AudioGroup, GainNode>();
  private readonly lines: { seconds: number; feedback: GainNode; tone: BiquadFilterNode }[] = [];
  private readonly input: GainNode;
  private readonly output: GainNode;
  private readonly gate: GainNode;
  private readonly reflections: Reflection[] = [];
  private decay = 0;
  private levelTarget = 0;
  private brightness = 0;

  constructor(
    private readonly context: AudioContext,
    master: AudioNode,
  ) {
    this.input = context.createGain();
    this.input.channelCountMode = "explicit";
    this.input.channelCount = 1;
    this.output = context.createGain();
    this.gate = context.createGain();
    this.output.connect(this.gate).connect(master);
    const split = context.createChannelSplitter(2);
    const merge = context.createChannelMerger(2);
    merge.connect(this.output);
    const noise = context.createBuffer(
      2,
      Math.ceil(0.043 * context.sampleRate),
      context.sampleRate,
    );
    let seed = 901;
    for (let c = 0; c < 2; c++) {
      const samples = noise.getChannelData(c);
      for (let j = 0; j < samples.length; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        samples[j] =
          (seed / 2147483648 - 1) *
          Math.sqrt(6 / samples.length) *
          Math.sin((Math.PI * j) / samples.length);
      }
    }
    const diffuser = context.createConvolver();
    diffuser.normalize = false;
    diffuser.buffer = noise;
    this.input.connect(diffuser).connect(split);
    const sum = context.createGain();
    sum.gain.value = -2 / 8;
    const secondsList = [0.0179, 0.0217, 0.0263, 0.0301, 0.0337, 0.0371, 0.0419, 0.0467];
    secondsList.forEach((seconds, i) => {
      const delay = context.createDelay(0.055);
      delay.delayTime.value = seconds;
      const tone = context.createBiquadFilter();
      tone.type = "highshelf";
      tone.gain.value = -7;
      const feedback = context.createGain();
      feedback.gain.value = 0;
      split.connect(delay, i % 2);
      delay.connect(tone);
      tone.connect(merge, 0, i % 2);
      tone.connect(feedback);
      feedback.connect(delay);
      feedback.connect(sum);
      sum.connect(delay);
      this.lines.push({ seconds, feedback, tone });
    });
    // Four taps reserved for the muzzle, four shared by world impacts.
    for (let i = 0; i < 8; i++) {
      const delay = context.createDelay(0.2);
      delay.channelCountMode = "explicit";
      delay.channelCount = 1;
      const level = context.createGain(),
        pan = context.createStereoPanner();
      delay.connect(level).connect(pan);
      const flutter = context.createGain();
      flutter.gain.value = 0;
      delay.connect(flutter).connect(delay);
      this.reflections.push({ delay, level, pan, flutter, until: 0 });
    }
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

  audible(active: boolean): void {
    const t = this.context.currentTime;
    this.gate.gain.cancelScheduledValues(t);
    this.gate.gain.setTargetAtTime(active ? 1 : 0, t, 0.025);
  }

  duck(): void {
    const t = this.context.currentTime;
    this.gate.gain.cancelScheduledValues(t);
    this.gate.gain.setTargetAtTime(0.24, t, 0.014);
    this.gate.gain.setTargetAtTime(1, t + 0.46, 0.16);
  }

  update(field: RoomField): void {
    if (
      this.decay === field.decay &&
      this.levelTarget === field.wet &&
      this.brightness === field.brightness
    )
      return;
    const smooth = this.decay ? 0.14 : 0.001;
    this.decay = field.decay;
    this.levelTarget = field.wet;
    this.brightness = field.brightness;
    const now = this.context.currentTime;
    for (const line of this.lines) {
      // Include the diffuser's measured contribution to mid-band decay.
      line.feedback.gain.setTargetAtTime(
        10 ** ((-3.0711 * line.seconds) / field.decay),
        now,
        smooth,
      );
      line.tone.frequency.setTargetAtTime(field.brightness, now, smooth);
    }
    this.output.gain.setTargetAtTime(field.wet * 0.28, now, smooth);
  }

  bounce(
    field: RoomField,
    from: AudioNode,
    destination: AudioNode,
    listener: AudioPosition,
    source: AudioPosition,
    forward: { x: number; z: number },
    gun: boolean,
    strength: number,
    duration: number,
  ): void {
    const count = field.reflect(listener, source, forward);
    const now = this.context.currentTime;
    let n = 0;
    for (let i = gun ? 0 : 4; i < (gun ? 4 : 8) && n < count; i++) {
      if (strength < 0.2 && (n > 0 || i < 7)) continue;
      const slot = this.reflections[i]!;
      if (slot.until > now) continue;
      const e = field.echoes[n++]!;
      slot.delay.delayTime.value = e.delay;
      slot.flutter.gain.value = e.flutter;
      slot.level.gain.value = e.level * strength;
      slot.pan.pan.value = e.pan;
      slot.pan.disconnect();
      slot.pan.connect(destination);
      from.connect(slot.delay);
      slot.until = now + duration + e.delay * (e.flutter ? 3 : 1) + 0.02;
    }
  }
}
