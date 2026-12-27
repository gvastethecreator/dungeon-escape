import { Vector2 } from "three";
import type { HurtState } from "../systems/HurtState";
import type { FirstPersonMotion } from "./FirstPersonMotion";

// HUD displacement in pixels at 1080p.
export class HeadMotion {
  private readonly offset = new Vector2();
  private hudX = 0;
  private hudY = 0;
  private readonly velocity = new Vector2();
  update(dt: number, motion: FirstPersonMotion, hurt: HurtState, shot: number, active: boolean) {
    const { offset, velocity } = this;
    if (!active || !motion.motionScale) {
      offset.set(0, 0);
      velocity.set(0, 0);
      return;
    }
    const hit = hurt.strength * Math.exp(-hurt.age * 17);
    const rush = motion.dashing || motion.sliding;
    const x = -motion.swayYaw * 153 + hurt.source.x * hit * 30;
    const y =
      -motion.swayPitch * 94 + motion.landingDip * 208 - (rush ? 8 : 0) - shot * 21 + hit * 13;
    for (let left = Math.min(dt, 0.08); left > 0; left -= 1 / 120) {
      const h = Math.min(1 / 120, left);
      velocity.x += ((x - offset.x) * 980 - velocity.x * 46) * h;
      velocity.y += ((y - offset.y) * 980 - velocity.y * 46) * h;
      offset.addScaledVector(velocity, h);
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
}
