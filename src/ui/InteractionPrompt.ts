import { Vector3, type PerspectiveCamera } from "three";
import type { WorldUpdate } from "../world/DungeonWorld";
import { COPY } from "./copy";

/** Project the selected object's foot. CSS clamps the whole button, including long labels. */
export class InteractionPrompt {
  private readonly point = new Vector3();
  private action: WorldUpdate["interactionPrompt"] = null;
  private x = NaN;
  private y = NaN;

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly label: HTMLSpanElement,
  ) {}

  sync(update: WorldUpdate | null, camera: PerspectiveCamera, height: number, mirror: boolean) {
    const action = update?.interactionPrompt;
    const anchor = update?.interactionAnchor;
    if (!action || !anchor) {
      if (!this.button.hidden) this.button.hidden = true;
      return;
    }
    if (action !== this.action) {
      this.action = action;
      const text = COPY.interaction[action];
      this.label.textContent = text;
      this.button.setAttribute("aria-label", text.toLowerCase());
    }

    const point = this.point.copy(anchor);
    if (action === "take-torch") point.y -= 0.22;
    if (action === "open-chest") {
      // The chest origin is on the floor at its centre. Aim at the nearer lip.
      const dx = camera.position.x - point.x;
      const dz = camera.position.z - point.z;
      const fraction = 0.36 / Math.max(0.36, Math.hypot(dx, dz));
      point.x += dx * fraction;
      point.z += dz * fraction;
    }
    point.applyMatrix4(camera.matrixWorldInverse);
    // Looking up at a nearby gate can put its foot behind the eye.
    point.z = Math.min(point.z, -camera.near);
    point.applyMatrix4(camera.projectionMatrix);
    const x = (mirror ? -1 : 1) * point.x * camera.aspect * height * 0.5;
    let y = -point.y * height * 0.5 + 4;
    // Keep a clear centre while aiming. Hysteresis stops bobbing across the boundary.
    const clearance = this.y === 20 ? 90 : 72;
    if (Math.abs(x) < height * 0.24 && y > -clearance && y < 20) y = 20;

    if (this.button.hidden || Math.abs(x - this.x) > 0.8) {
      this.x = Math.round(x);
      this.button.style.setProperty("--hint-x", this.x + "px");
    }
    if (this.button.hidden || Math.abs(y - this.y) > 0.8) {
      this.y = Math.round(y);
      this.button.style.setProperty("--hint-y", this.y + "px");
    }
    if (this.button.hidden) this.button.hidden = false;
  }
}
