import { MathUtils, Vector2 } from "three";
import type { DamageWashKind } from "./HazardFeel";
import type { EnemyKind } from "../world/EnemyArchetypes";

export type Contact =
  | "claw"
  | "bite"
  | "bruise"
  | "slime"
  | "frost"
  | "spikes"
  | "fire"
  | "toxin"
  | "ghost";
const wounds: Record<EnemyKind, Contact> = {
  carrion: "bite",
  ratling: "bite",
  goblin: "claw",
  "carrion-stalker": "claw",
  husk: "bruise",
  "zombie-orc": "bruise",
  "bone-slime": "slime",
  spider: "toxin",
  imp: "fire",
  ghost: "ghost",
  "white-eyed-shadow": "frost",
};

function woundFor(voice: unknown): Contact {
  return typeof voice === "string" && Object.hasOwn(wounds, voice)
    ? wounds[voice as EnemyKind]
    : "claw";
}

// The two spectral contacts share the cold sting in the audio bank.
export function contactFor(voice: unknown) {
  const wound = woundFor(voice);
  return wound === "ghost" ? "frost" : wound;
}

export const sat = (v: number) => MathUtils.clamp(v, 0, 1);
export const smooth = (x: number, a: number, b: number) => MathUtils.smoothstep(x, a, b);

export const MARK_LIFE = 1.32;

/** Screen right and forward. Keep the bearing fixed on the glass as the player turns. */
export class HitMark {
  readonly source = new Vector2();
  contact: Contact = "claw";
  age = 10;
  strength = 0;
  seed = 0;
}

function approach(level: number, match: boolean, rise: number, tail: number, dt: number) {
  return sat(level + dt * (match ? 1 / rise : -1 / tail));
}

export class HurtState extends HitMark {
  readonly previous = new HitMark();
  sprayAge = 2;
  spraySeed = 0;
  spray?: { dark: number; bright: number; mist: number };
  splash(matter: NonNullable<HurtState["spray"]>) {
    this.spray = matter;
    this.sprayAge = 0;
    this.spraySeed = (this.spraySeed + 149) & 4095;
  }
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
      this.tick = 0.42 + 0.58 * sat(amount / 8);
      if (voice == null) return;
    }
    const last = this.previous;
    last.source.copy(this.source);
    last.age = this.age;
    last.strength = this.strength;
    last.contact = this.contact;
    last.seed = this.seed;
    this.seed = (this.seed + 131) & 4095;
    this.contact = kind === "spikes" && voice == null ? "spikes" : woundFor(voice);
    this.age = 0;
    this.strength = 0.27 + 0.73 * sat(amount / 22);
    if (this.contact === "spikes") this.source.set(0, -1);
    else if (x === 0 && z === 0) this.source.set(0, 1);
    else
      this.source
        .set(x * Math.cos(yaw) - z * Math.sin(yaw), -x * Math.sin(yaw) - z * Math.cos(yaw))
        .normalize();
    if (this.contact === "bite")
      this.seed =
        (this.seed + Math.round(73 * this.clock + 311 * this.source.x + 19 * amount)) & 4095;
    if (last.source.dot(this.source) > 0.8) last.age = MARK_LIFE;
  }

  get kick() {
    if (this.reduced || this.age >= 0.38) return 0;
    const heavy = this.contact === "bruise" || this.contact === "spikes";
    const t = this.age / (heavy ? 0.38 : 0.29);
    if (t >= 1) return 0;
    // Snap away, counter-rotate a fraction, then return to the exact aim.
    const pulse = smooth(t, 0, 0.14) - 1.13 * smooth(t, 0.14, 0.63) + 0.13 * smooth(t, 0.63, 1);
    return pulse * this.strength * (heavy ? 1.08 : this.contact === "ghost" ? 0.74 : 1);
  }
  get visible() {
    return (
      (this.sprayAge < 0.91 && !this.reduced) ||
      this.age < MARK_LIFE ||
      this.fire > 0 ||
      this.toxin > 0 ||
      this.ice > 0 ||
      this.vital > 0
    );
  }

  step(
    dt: number,
    kind: DamageWashKind | null,
    critical: boolean,
    reduced: boolean,
    cue: (id: "air" | "breath" | "frost") => void,
    residue = false,
  ) {
    this.reduced = reduced;
    this.clock += dt;
    this.age += dt;
    this.sprayAge += dt;
    this.previous.age += dt;
    this.tick = sat(this.tick - dt * 2.6);
    this.fire = approach(this.fire, kind === "fire", 0.32, 1.42, dt);
    const poisoned = residue || kind === "toxin";
    if (!poisoned && this.muted) cue("air");
    this.muted = poisoned;
    this.toxin = approach(this.toxin, this.muted, 0.78, 0.85, dt);
    if (kind === "ice" && !this.ice) cue("frost");
    this.ice = approach(this.ice, kind === "ice", 0.56, 0.61, dt);
    this.vital = approach(this.vital, critical, 0.34, 0.67, dt);
    this.cleanse = critical ? 0 : sat(this.cleanse + dt * 1.5);
    if (critical || this.muted) {
      this.phase -= dt;
      this.breath -= dt;
      if (this.phase <= 0) this.phase = 1;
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
