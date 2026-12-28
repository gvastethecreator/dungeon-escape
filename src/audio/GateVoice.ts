import type { GateRhythm } from "../world/GateRhythm";
import type { AudioPosition } from "./GameAudio";

// Cut small, backwards grains out of the already decoded voice recordings.
// Never play a forward syllable, even if the player walks away mid-phrase.
function fragment(ctx: AudioContext, take: AudioBuffer) {
  const length = Math.floor(take.sampleRate * (0.126 + Math.random() * 0.066));
  const clip = ctx.createBuffer(1, length, take.sampleRate);
  const samples = take.getChannelData(0),
    out = clip.getChannelData(0);
  const end =
    length + Math.floor(samples.length * 0.14 + Math.random() * (samples.length * 0.48 - length));
  for (let i = 0; i < length; i++) out[i] = samples[end - i]!;
  return clip;
}

export class GateVoice {
  private last?: GateRhythm;
  private phrase = 0;
  private beat = 0;
  private readonly sources = new Map<AudioBufferSourceNode, GainNode>();
  private mouth?: GainNode;

  stop() {
    if (!this.last) return;
    for (const [source, env] of this.sources) {
      const now = source.context.currentTime;
      env.gain.cancelScheduledValues(now);
      env.gain.setTargetAtTime(0, now, 0.003);
      source.stop(now + 0.015);
    }
    this.sources.clear();
    this.mouth = undefined;
    this.last = undefined;
  }

  private play(
    ctx: AudioContext,
    output: AudioNode,
    buffer: AudioBuffer,
    delay: number,
    rate: number,
    gain: number,
    offset = 0,
    duration = buffer.duration - offset,
  ) {
    const source = ctx.createBufferSource(),
      env = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const t = ctx.currentTime + delay,
      span = duration / rate;
    env.gain
      .setValueAtTime(0, t)
      .linearRampToValueAtTime(gain, t + span * 0.16)
      .linearRampToValueAtTime(gain * 0.64, t + span * 0.57)
      .linearRampToValueAtTime(0, t + span);
    source.connect(env).connect(output);
    this.sources.set(source, env);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
      env.disconnect();
    };
    source.start(t, offset, duration);
  }

  update(
    rhythm: GateRhythm,
    gate: AudioPosition,
    ctx: AudioContext,
    samples: ReadonlyMap<string, AudioBuffer>,
    voice: AudioNode,
    effects: AudioNode,
    level: number,
  ) {
    if (this.last !== rhythm || (!rhythm.close && this.mouth)) {
      this.stop();
      this.last = rhythm;
      this.phrase = this.beat = 0;
    }
    const now = ctx.currentTime;

    if (rhythm.beat) {
      const heart = samples.get("hurt-heart");
      if (heart && rhythm.beat !== this.beat) {
        this.beat = rhythm.beat;
        if (rhythm.age < 0.14) {
          const gain = 0.3 * level;
          this.play(ctx, effects, heart, 0, 0.84, gain, 0, 0.16);
          this.play(
            ctx,
            effects,
            heart,
            Math.max(0, rhythm.second - rhythm.age),
            0.91,
            gain * 0.74,
            0.35,
            0.18,
          );
        }
      }
      return;
    }
    this.beat = 0;
    if (!rhythm.close) return;
    const power = rhythm.close * level * (0.79 + rhythm.keys * 0.085);
    this.mouth?.gain.setTargetAtTime(power, now, level < 0.5 ? 0.012 : 0.054);
    if (this.phrase === rhythm.phrase || !rhythm.breath) return;
    const breath = samples.get("hurt-breath");
    const first = samples.get("player-line-39"),
      second = samples.get("player-line-40");
    if (!breath || !first || !second) return;
    this.phrase = rhythm.phrase;
    if (!this.mouth) {
      const pan = ctx.createPanner(),
        filter = ctx.createBiquadFilter();
      pan.panningModel = "HRTF";
      pan.refDistance = 2.4;
      pan.rolloffFactor = 0.48;
      pan.positionX.value = gate.x;
      pan.positionY.value = gate.y;
      pan.positionZ.value = gate.z;
      filter.type = "lowpass";
      filter.frequency.value = 1850;
      this.mouth = ctx.createGain();
      this.mouth.gain.value = power;
      this.mouth.connect(filter).connect(pan).connect(voice);
    }
    this.play(ctx, this.mouth, breath, 0, 0.68 + Math.random() * 0.33, 0.32, 0.52, 0.72);
    let delay = 0.053;
    for (let i = 0; i < rhythm.syllables; i++) {
      const clip = fragment(ctx, Math.random() < 0.5 ? first : second);
      const rate = 0.5 + 0.05 * rhythm.keys + Math.random() * 0.31;
      this.play(ctx, this.mouth, clip, delay, rate, 0.75 + Math.random() * 0.44);
      delay += 0.113 + Math.random() * 0.062;
    }
  }
}
