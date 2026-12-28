import {
  TURN_ATLAS_SIZE,
  viewFromBearing,
  viewHeight,
  viewWidth,
  type TurnFrame,
} from "./AncientTurns";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import type { Vector4 } from "three";
import type { CreatureReaction } from "./PowerReactions";

// Keep a world-space heading through takeoff and contact. Pitch and bank
// belong to the billboard, not the collision body or the camera.
export class BodyTurn {
  pitch = 0;
  bank = 0;
  age = 0;
  recover = 0;
  private side = 0;
  private speed = 0;
  private lead = 0;

  advance(fx: CreatureReaction, dt: number, distance: number) {
    const a = fx.actor;
    const fire = fx.event === "fire" && fx.age >= 0 && fx.age < 0.78;
    const flying = !!a.air || !!a.stagger || fire;
    if (!flying && !this.recover) return 0;
    if (!flying) {
      this.age = this.lead = 0;
      this.recover = Math.max(0, this.recover - dt);
      const settle = this.recover ? Math.exp(-18 * dt) : 0;
      this.bank *= settle;
      this.pitch *= settle;
      return 0;
    }
    this.recover = 0.52;
    const takeoff = !this.age;
    if (takeoff) {
      if (fire) {
        const heading = a.bearing ?? a.yaw;
        const across = fx.dx * Math.cos(heading) - fx.dz * Math.sin(heading);
        this.side = Math.abs(across) > 0.1 ? Math.sign(across) : fx.sign;
        this.speed = ((fx.distance < 2 ? 21 : 16) * fx.weight) / Math.max(1, a.baseScale.y * 0.6);
      } else {
        this.side = Math.sign(a.spinRate ?? 0);
        this.speed = Math.abs(a.spinRate ?? 0);
      }
    }
    // A dash can carry the viewer past a shoulder in two frames. Front-load
    // the first view change and repay the angle while the body is rising.
    const dash = !fire && a.pushSource === "dash" && !fx.reduced;
    if (takeoff && dash && distance < 2.4) {
      const impulse = Math.min(0.49, this.speed * 0.026) * this.side;
      this.bank = impulse * 0.47;
      this.lead = impulse * Math.max(0, 1 - (this.speed * dt) / (Math.PI / 4));
    }
    this.age += dt;
    const rate = fire ? this.side * this.speed * Math.exp(-2.3 * this.age) : (a.spinRate ?? 0);
    const air = fire ? fx.offset.y : (a.air ?? 0);
    const force = Math.min(1, this.speed / 20);
    const lift = Math.min(1, air * 4);
    const lean = (fx.reduced ? 0.13 : 1) * force * lift;
    const fall = fire ? 5 * Math.cos(this.age * 4) : (a.airVelocity ?? 0);
    const ease = 1 - Math.exp(-23 * dt);
    this.bank += (this.side * lean * (0.77 + 0.29 * Math.sin(9 * this.age)) - this.bank) * ease;
    this.pitch += (lean * Math.max(-0.66, Math.min(0.75, 0.16 + fall * 0.15)) - this.pitch) * ease;
    let angle = rate * dt * (fx.reduced ? 0.14 : 1);
    if (this.lead) {
      if (takeoff) angle += this.lead;
      else {
        const repayment = this.lead * (1 - Math.exp(-12 * dt));
        this.lead -= repayment;
        angle -= repayment;
      }
    }
    return angle;
  }
}

// The seat disappears at death. Keep the struck animation sample and turn
// it as a unit until separation. After that each torn edge owns its pixels.
export class ThrownPose {
  private strip?: TurnFrame[];
  private pose = 0;
  private start = 0;
  private rate = 0;
  private view = 0;

  capture(actor: EnemyPresentationActor, rate: number) {
    this.strip = actor.castStrip;
    this.pose = (actor.castPose ?? 0) * 8;
    this.view = this.start = actor.turnFrame?.view ?? 0;
    this.rate = rate;
  }

  advance(t: number, uv: Vector4, scale: { width: number; height: number }) {
    if (!this.strip || !this.rate || t <= 0) return;
    const angle = (this.start * Math.PI) / 4 - (this.rate * (1 - Math.exp(-3 * t))) / 3;
    const view = viewFromBearing(angle, this.view);
    if (view === this.view) return;
    const before = this.strip[this.pose + this.view]!;
    const cell = this.strip[this.pose + view]!;
    this.view = view;
    scale.width *= viewWidth(cell) / viewWidth(before);
    scale.height *= viewHeight(cell) / viewHeight(before);
    const [w, h] = TURN_ATLAS_SIZE;
    uv.set(cell.x / w, 1 - (cell.y + cell.h) / h, cell.w / w, cell.h / h);
  }
}
