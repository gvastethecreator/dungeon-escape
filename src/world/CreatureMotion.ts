import { MathUtils } from "three";
import type { CreatureReaction } from "./PowerReactions";

const ease = MathUtils.smoothstep;

// Secondary motion of the illustrated body. Keep the simulation's root, strike
// tick and vault clearance independent of the visible shoulder and footwork.
export class CreatureMotion {
  roll = 0;
  pitch = 0;
  lift = 0;
  width = 1;
  height = 1;
  x = 0;
  z = 0;
  private walking = 0;
  private pounce = 0;
  private brace = 0;
  private focus = 0;

  advance(fx: CreatureReaction, elapsed: number, dt: number, distance: number) {
    const a = fx.actor;
    const kind = a.kind;
    const spider = kind === "spider";
    const slime = kind === "bone-slime";
    const low = spider || kind === "carrion" || kind === "carrion-stalker" || kind === "ratling";
    const flying = kind === "imp" || kind === "ghost";
    const heavy = kind === "zombie-orc" || kind === "husk" || !!a.pursuer;
    const strength = (fx.reduced ? 0.22 : 1) * (0.91 + 0.15 * fx.variation);
    const beat = elapsed * (0.88 + fx.variation * 0.24);
    const cycle = beat * (heavy ? 2.7 : low ? 5 : 3.6) + a.phase;
    const breath = Math.sin(cycle) * 0.78 + Math.sin(cycle * 1.65) * 0.22;
    const step = ((a.stepPhase ?? 0) * Math.PI) / 3;
    const strike = 1 - a.attackPulse;
    const active = !fx.turn.age && !a.defeated;
    const follow = 1 - Math.exp(-dt * 21);
    const alert = a.hunt?.notice ? 1 : 0;
    this.focus += (alert - this.focus) * (alert ? follow : 1 - Math.exp(-dt * 9));
    this.walking += ((a.moving ? 1 : 0) - this.walking) * follow;

    // Some attacks begin at contact, others have a long approach tell.
    // Ease both into the first two attack poses and release on pose three.
    const draw = ease(strike, 0, 0.27) * (1 - ease(strike, 0.29, 0.48));
    const hit = ease(strike, 0.3, 0.49) * (1 - ease(strike, 0.56, 0.93));
    const recoil = ease(strike, 0.55, 0.76) * (1 - ease(strike, 0.76, 1));
    const gather = a.hunt?.gather ?? 0;
    this.brace += (gather - this.brace) * follow;
    const pressure = Math.max(draw, this.brace) * (1 - hit);
    const weight = active ? strength : 0;
    // At arm's length a deep crouch puts both small hunters below the lens.
    // The ratling rears on its hind feet while the spider loads its legs.
    const close =
      (spider || kind === "ratling") && a.attackPulse > 0 ? 1 - ease(distance, 1, 1.65) : 0;
    const rear = spider ? 0 : close * draw;
    const walk = this.walking * (1 - Math.max(pressure, hit));
    const stride = Math.sin(step) * walk;
    const foot = (1 - Math.cos(step * (slime ? 1 : 2))) * 0.5 * walk;
    const inhale = breath * (slime ? 0.085 : low ? 0.045 : 0.023) * (1 - walk);
    const reveal = ease(a.spawnReveal, 0.25, 0.82);
    const rise = reveal * (1 - ease(a.spawnReveal, 0.82, 1));
    const crouch = (1 - reveal) * 0.35 - rise * 0.08;
    const compress =
      crouch +
      (slime ? 0.29 : low ? 0.22 : 0.125) * pressure +
      (slime ? 0.17 : low ? 0.08 : 0.047) * (walk - foot + recoil);
    const stretch =
      inhale +
      (low ? 0.135 : 0.075) * this.focus +
      0.36 * rear +
      hit * (slime ? 0.23 : low ? 0.13 : 0.055);
    const bend = weight * (stretch - compress - fx.squat * 0.62);
    this.height = 1 + bend;
    this.width = 1 - (slime ? 0.66 : 0.36) * bend + weight * hit * 0.085;

    // Alternate planted shoulders. The reach is forward along the attack,
    // with a stronger downward follow-through for the axe and the husk.
    const sway = Math.sin(cycle * 0.61) * (flying ? 0.072 : 0.022);
    const slash = (heavy ? 0.16 : low ? 0.074 : 0.12) * (pressure - hit - 0.37 * recoil);
    this.roll =
      weight *
      (sway +
        (low ? 0.036 : 0.055) * stride +
        fx.sign * (slash + this.focus * 0.065 - crouch * 0.28));
    const hover =
      kind === "imp"
        ? 0.085 * Math.sin(beat * 14 + a.phase)
        : flying
          ? 0.13 * breath
          : kind === "white-eyed-shadow"
            ? 0.064 * breath
            : 0;
    const bound = spider ? 0.31 : low ? 0.14 : slime ? 0.09 : 0;
    let leap = weight * bound * ease(strike, 0.29, 0.46) * (1 - ease(strike, 0.46, 0.71));
    if (active && close > 0) {
      // Spring as the windup starts so the face clears the lower edge before
      // contact. The spider stays airborne a little longer than the ratling.
      const t = Math.min(1, strike / (spider ? 0.96 : 0.86));
      // Keep the attack readable even when secondary motion is damped.
      const apex = (spider ? 0.98 : 0.75) * (fx.reduced ? 0.9 : 1);
      leap = MathUtils.lerp(leap, 4 * t * (1 - t) * apex, close);
    }
    this.pounce += ((a.hunt?.pounce ?? 0) - this.pounce) * follow;
    this.lift =
      Math.max(leap, weight * this.pounce) +
      weight * (hover + foot * (low ? 0.034 : slime ? 0.048 : 0.016) - (flying ? 0.14 * hit : 0));

    const reach =
      weight * (hit * ease(distance, 0.93, 1.52) * (low ? 0.26 : 0.18) - pressure * 0.095);
    // Feet stay planted for a standing strike. Only a leap or a dive
    // carries the whole body (and its contact shadow) off the mark.
    const planted = !low && !slime && !flying;
    this.pitch = planted ? reach * 1.46 : 0;
    this.x = planted ? 0 : Math.sin(a.yaw) * reach;
    this.z = planted ? 0 : Math.cos(a.yaw) * reach;
  }
}
