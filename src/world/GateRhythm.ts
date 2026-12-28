import { MathUtils } from "three";

const { smoothstep } = MathUtils;

// The gate, the veins and the mixer all read the same simulation clock.
// Short contractions push the current forward. It coasts between beats.
export class GateRhythm {
  beat = 0;
  age = 0;
  period = 0;
  second = 0;
  strength = 0;
  flow = 0;
  phrase = 0;
  syllables = 0;
  breath = 0;
  close = 0;
  keys = 0;
  private voiceAge = 0;
  private next = 0;

  advance(dt: number, distance: number, keys: number, open: boolean, charged: boolean) {
    this.keys = keys;
    this.close = open ? 0 : 1 - smoothstep(distance, 1.25, 7.6);
    if (!this.close) {
      this.next = 0;
      this.breath = 0;
      this.syllables = 0;
    } else if (dt > 0) {
      this.next -= dt;
      if (this.next <= 0) {
        this.phrase++;
        this.voiceAge = 0;
        this.syllables = 3 + Math.floor(Math.random() * 3) + Math.floor(keys / 2);
        this.next = 1.53 + (1 - this.close) * 2.4 + (1.95 - keys * 0.31) * Math.random();
      }
      this.voiceAge += dt;
      const duration = 0.55 + this.syllables * 0.136;
      this.breath =
        this.close *
        smoothstep(this.voiceAge, 0, 0.16) *
        (1 - smoothstep(this.voiceAge, 0.29, duration));
    }

    if (!charged) {
      this.beat = this.age = this.period = this.strength = this.flow = 0;
      return;
    }
    this.age += dt;
    if (this.age >= this.period) {
      this.age -= this.period;
      this.beat++;
      this.period = 0.84 + Math.random() * 0.25 - 0.12 * (1 - smoothstep(distance, 1, 12));
      this.second = 0.21 + Math.random() * 0.067;
    }
    const a = this.age;
    this.strength =
      smoothstep(a, 0, 0.055) * (1 - smoothstep(a, 0.055, 0.21)) +
      0.65 *
        smoothstep(a, this.second, this.second + 0.05) *
        (1 - smoothstep(a, this.second + 0.05, this.second + 0.29));
    this.flow =
      this.beat +
      (0.62 * a) / this.period +
      0.24 * smoothstep(a, 0, 0.23) +
      0.14 * smoothstep(a, this.second, this.second + 0.25);
  }
}
