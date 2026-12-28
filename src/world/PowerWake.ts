import { Color, MathUtils } from "three";
import type { ControllerState } from "../player/FirstPersonController";
import type { DungeonWorld } from "./DungeonWorld";
import type { HeroAura } from "./HeroAura";

const ease = MathUtils.smoothstep;
const ivory = new Color(0xffefc8);

function effect(
  hex: number,
  shape: "wing" | "thorn" | "drop" | "shard",
  clock?: (w: DungeonWorld) => number,
) {
  return { color: new Color(hex), shape, clock };
}

const signs = {
  mobility: effect(0xffd992, "wing", (w) => w.mobilityBoostRemaining),
  clarity: effect(0xffc16a, "shard", (w) => w.fogClearRemaining),
  "luminous-ward": effect(0xffcd55, "shard", (w) => w.luminousWardRemaining),
  "cull-brand": effect(0xd38fff, "thorn", (w) => w.cullBrandRemaining),
  "annihilation-pulse": effect(0xff8c39, "shard", (w) => w.annihilationPulseRemaining),
  "frenzy-curse": effect(0xff2831, "thorn", (w) => w.frenzyCurseRemaining),
  "gloom-curse": effect(0xa177ef, "drop", (w) => w.gloomCurseRemaining),
  "slow-curse": effect(0x98c56f, "drop", (w) => w.slowCurseRemaining),
  resolve: effect(0xff5047, "wing"),
  "phoenix-egg": effect(0xff6729, "wing"),
  map: effect(0xffcd67, "shard"),
};
type Sign = ReturnType<typeof effect>;
const timed = Object.values(signs).filter((s) => s.clock);

// A pickup and the last fragments of a previous effect can overlap.
// Both borrow the depth-tested aura geometry and its existing light slot.
export class PowerWake {
  private readonly previous = new Float32Array(timed.length);
  private readonly waves = [
    { time: 2, sign: signs.resolve, ending: false },
    { time: 2, sign: signs.resolve, ending: false },
  ];
  private next = 0;

  reset() {
    this.previous.fill(0);
    for (const wave of this.waves) wave.time = 2;
  }

  take(kind: string) {
    if (Object.hasOwn(signs, kind)) this.start(signs[kind as keyof typeof signs], false);
  }

  private start(sign: Sign, ending: boolean) {
    const wave = this.waves[this.next++ % 2]!;
    wave.time = 0;
    wave.sign = sign;
    wave.ending = ending;
  }

  update(aura: HeroAura, w: DungeonWorld, p: ControllerState, dt: number, reduced: boolean) {
    for (let i = 0; i < timed.length; i++) {
      const sign = timed[i]!;
      const left = sign.clock!(w);
      if (this.previous[i]! > 0 && left <= 0) this.start(sign, true);
      this.previous[i] = left;
      if (left <= 0 || reduced || sign === signs["luminous-ward"] || sign === signs.clarity)
        continue;
      // Stray motes carry the colour between taking and losing the power.
      // The brightest part of the view stays clear for approaching enemies.
      const x = Math.cos(p.lookYaw),
        z = -Math.sin(p.lookYaw);
      for (let j = 0; j < 6; j++) {
        const phase = left * (0.53 + j * 0.033) + j * 0.273 + i * 0.17;
        const side = j % 2 ? 1 : -1;
        const u = phase - Math.floor(phase);
        const rise = sign.shape !== "drop";
        const k = rise ? 1 - u : u;
        const drift = 0.79 + Math.sin(phase * 3.3 + j * 0.9) * 0.14;
        const distance = 1.03 + u * 0.33;
        const y =
          p.position.y - 0.56 * p.slideDepth + (Math.sin(p.lookPitch) - 0.57 + 0.65 * k) * distance;
        const h = 0.07 * Math.sin(u * Math.PI) * ease(left, 0, 0.62);
        const bend = side * h * (rise ? 0.56 : 0.12);
        const width = h * (sign.shape === "thorn" ? 0.15 : 0.19);
        aura.blade(
          p.position.x + (z + x * side * drift) * distance,
          y,
          p.position.z + (-x + z * side * drift) * distance,
          x * bend,
          rise ? -h : h,
          z * bend,
          x * width,
          0,
          z * width,
          sign.color,
          0.78,
        );
      }
    }
    for (const wave of this.waves) {
      if (wave.time >= 1) continue;
      wave.time += dt / (wave.ending ? 0.66 : 0.89);
      const t = wave.time;
      if (t >= 1) continue;
      const { sign, ending } = wave;
      const { color, shape } = sign;
      const hit = ease(t, 0, 0.14) * (1 - ease(t, 0.17, 0.81));
      aura.addLight(color, hit * (reduced ? 0.48 : ending ? 1.8 : 4.4));
      if (reduced) continue;
      const x = Math.cos(p.lookYaw),
        z = -Math.sin(p.lookYaw);
      const wing = shape === "wing",
        thorn = shape === "thorn",
        drop = shape === "drop";
      // Forked feathers gather inward. Barbs rake out from below.
      // Broken glass drifts down after the ward fails.
      for (let i = 0; i < (ending ? 18 : 26); i++) {
        const side = i % 2 ? 1 : -1;
        const n = Math.sin(i * 7.13 + Math.cos(i * 1.65));
        const q = (i % 13) / 12;
        const seed = Math.cos(9.13 * i + 3.65 * n);
        const heal = sign === signs.resolve;
        const f = (t - 0.075 * (n + 1) - 0.11 * q) / 0.72;
        if (f <= 0 || f >= 1) continue;
        const rise = 1 - (1 - f) ** 3;
        const fall = ending || drop;
        const curl = Math.sin(f * 4.6 + n) * 0.085;
        const advance = 0.74 + 0.43 * q + 0.21 * n + (ending ? 0.51 * f : 0.35 * (1 - rise));
        const lateral =
          side * advance * (0.39 + 0.39 * q + curl + (wing ? 0.32 * (1 - rise) : 0.23 * rise));
        const lift = fall
          ? 0.33 - 0.52 * q - 1.08 * f * f + 0.11 * seed
          : -0.64 + (0.61 + 0.26 * seed + 0.21 * n) * rise - 0.31 * f * f;
        const px = p.position.x + z * advance + x * lateral;
        const py = p.position.y - 0.56 * p.slideDepth + advance * (lift + Math.sin(p.lookPitch));
        const pz = p.position.z - x * advance + z * lateral;
        const size = ease(f, 0, 0.12) * (1 - ease(f, 0.42, 1)) * (0.74 + 0.34 * seed);
        const len = (thorn ? 0.23 : heal ? 0.078 : wing ? 0.154 : drop ? 0.104 : 0.088) * size;
        const bend =
          (thorn
            ? -0.77 + 0.44 * seed
            : wing
              ? 0.63 + 0.7 * seed - f * 1.2
              : Math.sin(i + f * 8) * 0.65) * side;
        const width = (drop ? 0.029 : heal ? 0.046 : 0.024) * size;
        const glow = (0.87 + n * 0.41) * (1 - f * f);
        const up = fall ? -1 : 1;
        aura.blade(
          px,
          py,
          pz,
          x * bend * len,
          up * len,
          z * bend * len,
          x * width,
          -up * width * bend,
          z * width,
          color,
          glow * 2.1,
        );
        if (i % 3 !== 0 && !heal && !drop) continue;
        aura.blade(
          px,
          py,
          pz,
          x * (heal || drop ? -bend : bend - 0.36 * side) * len * 0.57,
          up * len * (heal || drop ? -0.49 : 0.6),
          z * (heal || drop ? -bend : bend - 0.36 * side) * len * 0.57,
          x * width * 0.44,
          0,
          z * width * 0.44,
          thorn || drop || heal ? color : ivory,
          glow * 2.8,
        );
      }
    }
  }
}
