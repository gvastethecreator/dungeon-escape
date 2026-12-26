import { MathUtils, Vector2 } from "three";
import type { DamageWashKind } from "./HazardFeel";

export type Contact = "claw" | "bite" | "bruise" | "slime" | "frost" | "spikes";
export function contactFor(voice: unknown): Contact {
  switch (voice) {
    case "ratling":
    case "spider":
    case "carrion":
      return "bite";
    case "ghost":
    case "white-eyed-shadow":
      return "frost";
    case "bone-slime":
      return "slime";
    case "husk":
    case "zombie-orc":
      return "bruise";
    default:
      return "claw";
  }
}

export const sat = (v: number) => MathUtils.clamp(v, 0, 1);
export const smooth = (x: number, a: number, b: number) => MathUtils.smoothstep(x, a, b);

/** Screen right and forward. Keep the bearing fixed on the glass as the player turns. */
export class HurtState {
  readonly source = new Vector2();
  contact: Contact = "claw";
  age = 10;
  strength = 0;
  fire = 0;
  toxin = 0;
  ice = 0;
  vital = 0;
  clock = 0;
  phase = 0;
  pulse = 0;
  cleanse = 1;
  breath = 0;
  tick = 0;
  muted = false;
  reduced = false;

  hit(kind: DamageWashKind, amount: number, voice: unknown, x: number, z: number, yaw: number) {
    if (kind !== "enemy" && kind !== "spikes") {
      this.tick = 1;
      return;
    }
    this.contact = kind === "spikes" ? "spikes" : contactFor(voice);
    this.age = 0;
    this.strength = 0.47 + 0.53 * sat((amount - 6) / 12);
    this.source
      .set(x * Math.cos(yaw) - z * Math.sin(yaw), -x * Math.sin(yaw) - z * Math.cos(yaw))
      .normalize();
  }

  get kick() {
    return this.reduced || this.age > 0.46
      ? 0
      : this.strength *
          Math.sin(Math.min(1, this.age / 0.072) * 1.57) *
          Math.exp(-this.age * 7) *
          1.65;
  }
  get visible() {
    return this.age < 2.5 || this.fire > 0 || this.toxin > 0 || this.ice > 0 || this.vital > 0;
  }

  step(
    dt: number,
    kind: DamageWashKind | null,
    critical: boolean,
    reduced: boolean,
    cue: (id: "air" | "breath" | "heart" | "frost") => void,
    residue = false,
  ) {
    this.reduced = reduced;
    this.clock += dt;
    this.age += dt;
    this.tick = sat(this.tick - dt * 2.6);
    const approach = (level: number, match: boolean, rise: number, tail: number) =>
      sat(level + dt * (match ? 1 / rise : -1 / tail));
    this.fire = approach(this.fire, kind === "fire", 0.32, 1.42);
    const poisoned = residue || kind === "toxin";
    if (!poisoned && this.muted) cue("air");
    this.muted = poisoned;
    this.toxin = approach(this.toxin, this.muted, 0.78, 0.85);
    if (kind === "ice" && !this.ice) cue("frost");
    this.ice = approach(this.ice, kind === "ice", 0.56, 0.61);
    this.vital = approach(this.vital, critical, 0.34, 0.67);
    this.cleanse = critical ? 0 : sat(this.cleanse + dt * 1.5);
    if (critical || this.muted) {
      this.phase -= dt;
      this.breath -= dt;
      if (this.phase <= 0) {
        this.phase = 1;
        if (critical) cue("heart");
      }
      if (this.breath <= 0) {
        this.breath = critical ? 3.3 : 2.65;
        cue("breath");
      }
      this.pulse = Math.max(
        sat(1 - Math.abs(this.phase - 0.92) * 9),
        0.64 * sat(1 - Math.abs(this.phase - 0.71) * 10),
      );
    } else this.pulse = this.breath = this.phase = 0;
  }
}
