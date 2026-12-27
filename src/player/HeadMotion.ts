import { Color, MathUtils, Vector2, type PointLight, type Vector3Like } from "three";
import type { HurtState } from "../systems/HurtState";
import type { FirstPersonMotion, FirstPersonMotionInput } from "./FirstPersonMotion";

// Internal art review. No setting or persistent preference.
const SHOW_HOOD_BROW = false;

// Displacement in pixels at 1080p. The hem has a slower second response to
// air pressure, independent of the short impulses felt at the head.
export class HeadMotion {
  private readonly offset = new Vector2();
  private hudX = 0;
  private hudY = 0;
  private readonly velocity = new Vector2();
  private tension = 0;
  private pull = 0;
  private breath = 0;
  private readonly side = new Vector2();
  private readonly light = new Color();
  private readonly reflected = [new Color(0), new Color(0)];
  private readonly tint = ["", ""];

  private readonly brow?: HTMLElement;
  private fall = 0;
  private fallSpeed = 0;

  constructor(private readonly hood: HTMLElement) {
    if (SHOW_HOOD_BROW) this.brow = hood.appendChild(document.createElement("span"));
  }

  get browVisible() {
    return this.fall > 0;
  }

  update(
    dt: number,
    motion: FirstPersonMotion,
    player: FirstPersonMotionInput,
    hurt: HurtState,
    shot: number,
    threat: number | null,
    active: boolean,
    wide: boolean,
  ) {
    const { offset, velocity } = this;
    const still = !active || !motion.motionScale;
    if (still) {
      offset.set(0, 0);
      velocity.set(0, 0);
      this.tension = this.pull = 0;
      this.fall = this.fallSpeed = 0;
    } else {
      const hit = hurt.strength * Math.exp(-hurt.age * 17);
      const rush = motion.dashing || motion.sliding;
      const x = -motion.swayYaw * 153 + hurt.source.x * hit * 30;
      const y =
        -motion.swayPitch * 94 + motion.landingDip * 208 - (rush ? 8 : 0) - shot * 21 + hit * 13;
      const pressure = rush ? 1 : !motion.grounded ? 0.42 : motion.sprinting ? 0.43 : 0;
      const exposure = this.brow
        ? Math.max(motion.sprinting ? 0.89 : 0, MathUtils.smoothstep(player.lookPitch, 0.11, 0.54))
        : 0;
      // Substep the damped springs even when the game stalls for a frame.
      for (let left = Math.min(dt, 0.08); left > 0; left -= 1 / 120) {
        const h = Math.min(1 / 120, left);
        velocity.x += ((x - offset.x) * 980 - velocity.x * 46) * h;
        velocity.y += ((y - offset.y) * 980 - velocity.y * 46) * h;
        offset.addScaledVector(velocity, h);
        this.pull += ((pressure - this.tension) * 320 - 16 * this.pull) * h;
        this.tension += this.pull * h;
        if (this.brow) {
          this.fallSpeed += ((exposure - this.fall) * 320 - 31 * this.fallSpeed) * h;
          this.fall += this.fallSpeed * h;
        }
      }
      this.breath += dt * (1.84 + hurt.vital * 2.4 + hit * 4);
    }
    if (this.brow) {
      if (this.fall < 0.001 && this.fallSpeed <= 0) {
        this.fall = this.fallSpeed = 0;
        if (this.brow.style.transform) this.brow.style.transform = "";
      } else {
        const step = motion.sprinting ? Math.cos(motion.stridePhase * 2) * 3 : 0;
        const lift = MathUtils.clamp(offset.y * 0.45 + step + Math.sin(this.breath), -6, 1);
        const y = (76 + lift) * this.fall - 132;
        this.brow.style.transform = `translate3d(calc(-50% + ${vh(offset.x)}),${vh(y)},0)`;
      }
    }
    if (!wide) return;
    const stride = motion.stridePhase;
    const pace = motion.moving && motion.grounded ? (motion.sprinting ? 1 : 0.47) : 0;
    const breath = Math.sin(this.breath) + hurt.vital * 0.3 * Math.sin(this.breath * 2.4);
    const close =
      motion.slideDepth * 5.4 +
      Math.max(0, player.lookPitch) * 3 +
      (threat === null ? 0 : 3 * MathUtils.clamp(1 - threat / 4, 0, 1));
    for (let i = 0; i < 2; i++) {
      const panel = this.hood.children[i] as HTMLElement;
      const fold = panel.firstElementChild as HTMLElement;
      if (still) {
        if (panel.style.transform) {
          panel.style.transform = "";
          fold.style.transform = "";
        }
        continue;
      }
      // Anchor the lower cloth by the shoulder. The free lip swings past it
      // and changes how much of the underlying fold catches the light.
      const sign = i ? 1 : -1;
      const swing = pace * Math.sin(stride + sign * 0.25);
      const lift = pace * Math.cos(2 * stride + sign * 0.28);
      const drag = MathUtils.clamp(offset.x * 1.7 + swing * 5, -15, 15);
      const pressure = this.tension;
      const dx = sign * (pressure * 3 - close - breath) + drag * 0.12;
      const dy = Math.min(
        9,
        offset.y + 2.3 * breath + lift * 3 - pressure * 8 + Math.abs(player.lookPitch) * 6,
      );
      const lean = MathUtils.clamp(
        -drag * 0.041 - sign * (pressure * 0.23 + breath * 0.09),
        -0.57,
        0.57,
      );
      panel.style.transform = `translate3d(${vh(dx)},${vh(dy)},0) skewX(${lean.toFixed(3)}deg)`;

      // Open the pleat around the brow, 158px from the inner texture boundary.
      const pull = MathUtils.clamp(
        pressure * 0.12 + sign * drag * 0.009 + pace * 0.04,
        -0.14,
        0.21,
      );
      const stretch = 1 - pressure * 0.099 + sign * drag * 0.004 + lift * 0.015 + breath * 0.009;
      const drop = MathUtils.clamp(dy * 0.75 - pressure * 15 + swing * 3, -29, 3);
      fold.style.transform = `translate3d(${vh(sign * -158 * pull)},${vh(drop)},0) scale(${(1 + pull).toFixed(3)},${stretch.toFixed(3)})`;
    }
  }

  // Quantize after scaling to the screen. Cancel the HUD's CSS zoom so the
  // type moves by whole pixels without disturbing the heartbeat transform.
  moveHud(parts: readonly HTMLElement[], height: number, expanded: boolean) {
    const scale = expanded
      ? 0
      : (Math.min(0.38, 5.5 / Math.max(1, this.offset.length())) * height) / 1080;
    const x = Math.round(this.offset.x * scale);
    const y = Math.round(this.offset.y * scale);
    if (x === this.hudX && y === this.hudY) return;
    this.hudX = x;
    this.hudY = y;
    const shift =
      x || y ? `calc(${x}px / var(--relic-scale)) calc(${y}px / var(--relic-scale))` : "";
    for (const part of parts) part.style.translate = shift;
  }

  // Sample the receiving lights already selected for the player and room.
  // The alpha masks expose the roll and the ridges that face the light.
  illuminate(
    eye: Vector3Like,
    yaw: number,
    fill: PointLight,
    lamps: readonly PointLight[],
    dt: number,
  ) {
    this.side.set(Math.cos(yaw), -Math.sin(yaw));
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1;
      const c = this.light.setRGB(0, 0, 0);
      for (let j = -1; j < lamps.length; j++) {
        const lamp = j < 0 ? fill : lamps[j]!;
        if (!lamp.intensity) continue;
        const dx = lamp.position.x - eye.x,
          dz = lamp.position.z - eye.z;
        const d2 = lamp.position.distanceToSquared(eye);
        const side = ((dx * this.side.x + dz * this.side.y) * sign) / Math.sqrt(0.06 + d2);
        const weight = (lamp.intensity * (0.56 + 0.44 * side)) / (1 + d2);
        c.r += lamp.color.r * weight;
        c.g += lamp.color.g * weight;
        c.b += lamp.color.b * weight;
      }
      const lit = this.reflected[i]!.lerp(c, 1 - Math.exp(-dt * (fill.intensity > 30 ? 48 : 16)));
      const color = `rgb(${channel(lit.r)} ${channel(lit.g)} ${channel(lit.b)})`;
      if (this.tint[i] !== color) {
        this.tint[i] = color;
        this.brow?.style.setProperty(i ? "--right" : "--left", color);
        (this.hood.children[i] as HTMLElement).style.color = color;
      }
    }
  }
}

function vh(px: number) {
  return (px / 10.8).toFixed(3) + "dvh";
}

function channel(power: number) {
  return Math.round(15 * Math.sqrt(power / (power + 10))) * 6;
}
