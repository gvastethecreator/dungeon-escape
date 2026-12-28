import type { GameAudio } from "../audio/GameAudio";
import type { InputMapper } from "../input";
import type { WorldUpdate } from "../world/DungeonWorld";
import type { ControllerUpdate } from "./FirstPersonController";

/** One response at a time. Keep the strongest contact, never add camera kicks.
 * The hold is on the impact pose, so looking, walking and firing remain live. */
export class ActionFeedback {
  private strength = 0;
  private age = 0;
  private hold = 0;
  private direction = 0;
  private lift = false;
  private healing = false;
  private lid = 0;
  private chain = 0;
  private chainLeft = 0;
  private motor = 0;
  private busy = 0;
  private dodgeCooldown = 0;
  private shoveCooldown = 0;
  private hitStop = 0;
  dip = 0;
  bank = 0;
  light = 0;

  get heal() {
    return this.healing;
  }

  reset() {
    this.strength = this.dip = this.bank = this.light = this.lid = 0;
    this.shoveCooldown = this.dodgeCooldown = this.hitStop = 0;
    this.motor = this.busy = this.chain = this.chainLeft = 0;
  }

  impact(strength: number, stopSeconds = 0, side = 0, lift = false, heal = false) {
    if (strength < this.strength * Math.max(0, 1 - this.age * 6)) return;
    this.strength = Math.min(1, strength);
    this.age = 0;
    this.hold = Math.min(0.068, stopSeconds);
    this.direction = side;
    this.lift = lift;
    this.healing = heal;
    this.motor = Math.max(this.motor, this.strength);
  }

  // Only the existing shotgun confirmations and spike hits stop simulation.
  stop(seconds: number) {
    this.hitStop = Math.max(this.hitStop, Math.min(0.068, seconds));
  }

  consumeStop(dt: number, reduced: boolean) {
    if (reduced) this.hitStop = 0;
    const stopped = Math.min(dt, this.hitStop);
    this.hitStop -= stopped;
    return stopped;
  }

  shove(power: number) {
    if (this.shoveCooldown) return;
    this.shoveCooldown = 0.19;
    this.impact(power * 2, 0.028, -0.46);
  }

  footstep(weight: number) {
    if (!this.busy) this.motor = Math.max(this.motor, Math.min(0.14, weight * 0.079));
  }

  private reward(power: number, lift: boolean, count = 1, heal = false) {
    this.chain = Math.min(4, (this.chainLeft > 0 ? this.chain : 0) + count);
    this.chainLeft = 2.25;
    const peak = Math.min(1, power + (this.chain - 1) * 0.075);
    this.impact(peak, 0.054 * peak, 0, lift, heal);
  }

  resolve(event: WorldUpdate, move: ControllerUpdate, audio: GameAudio, closeShot: boolean) {
    if (event.damage || event.chestBite) {
      this.chainLeft = this.lid = this.motor = this.strength = 0;
      this.busy = 0.22;
      return;
    }
    if (event.chestSound) {
      this.impact(0.25, 0.015, -0.5);
      // The reward chime reaches its transient when the lid hits the stop.
      this.lid = 0.36;
    }
    if (move.jumped) this.impact(move.wallJumped ? 0.46 : 0.19, 0.012);
    if (move.landed) this.impact(0.34, 0.022);
    if (move.slideStarted || move.dashStarted) this.impact(0.5, 0.023, 0.45);
    if (event.nearMissSide !== undefined && !this.dodgeCooldown) {
      this.dodgeCooldown = 0.58;
      this.impact(0.46, 0.028, -event.nearMissSide);
      audio.dodge();
    }
    const shot = event.shotgunFire;
    const kills = shot?.hits || event.annihilationPulse?.hits || (event.cullBrandKill ? 1 : 0);
    if (kills) this.reward(shot && (closeShot || shot.bigKill) ? 0.94 : 0.78, false, kills);
    else if (shot) this.impact(0.66, 0.026);
    if (event.collectedKeyIds.length) this.reward(0.66 + event.keysFound * 0.035, true);
    else if (event.resolveGain) this.reward(0.61, true, 1, true);
    else if (event.collectedPickup) this.reward(0.37, true);
    if (event.gateCharged) this.impact(0.61, 0.034);
    if (event.gateDescent) this.impact(1, 0.063, 0, true);
  }

  advance(dt: number, reduced: boolean, pad: InputMapper, audio: GameAudio) {
    this.chainLeft = Math.max(0, this.chainLeft - dt);
    this.shoveCooldown = Math.max(0, this.shoveCooldown - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.busy = Math.max(0, this.busy - dt);
    if (this.lid > 0) {
      this.lid = Math.max(0, this.lid - dt);
      if (!this.lid) this.impact(0.56, 0.032, 0.55, true);
    }
    if (this.motor >= 0.5) audio.impactAccent(this.motor, this.chainLeft ? this.chain : 0);
    if (this.motor && !reduced && pad.usingPad) {
      const m = this.motor;
      const ms = 16 + 134 * m;
      pad.rumble(m, m * (1 - 0.28 * this.direction), ms);
      this.busy = ms / 1000;
    }
    this.motor = 0;
    const t = Math.max(0, this.age - this.hold);
    const speed = this.healing ? 0.62 : 1;
    const pulse = reduced || !this.strength ? 0 : this.strength * Math.exp(-t * 9 * speed);
    const spring = pulse && pulse * Math.cos(t * 23 * speed);
    this.dip = spring * (this.lift ? -1 : 1);
    this.bank = spring * this.direction;
    this.light = pulse;
    this.age += dt;
    if (this.age > 0.68) this.strength = 0;
  }
}
