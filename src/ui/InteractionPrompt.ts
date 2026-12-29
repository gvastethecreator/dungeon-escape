import { Vector3, type PerspectiveCamera } from "three";
import { invertPovLensNdc } from "../systems/BodycamOptics";
import type { WorldUpdate } from "../world/DungeonWorld";
import { COPY } from "./copy";
import { say } from "./Motion";

/** Project the selected object's foot. CSS clamps the whole button, including long labels. */
export class InteractionPrompt {
  private readonly point = new Vector3();
  private readonly lensScratch = { x: 0, y: 0 };
  private action: WorldUpdate["interactionPrompt"] = null;
  private x = NaN;
  private y = NaN;

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly label: HTMLSpanElement,
  ) {}

  sync(
    update: WorldUpdate | null,
    camera: PerspectiveCamera,
    height: number,
    mirror: boolean,
    curvature = 0,
    panini = 0,
    barrel = 0,
  ) {
    const action = update?.interactionPrompt;
    const anchor = update?.interactionAnchor;
    if (!action || !anchor) {
      this.action = null;
      if (!this.button.hidden) this.button.hidden = true;
      return;
    }
    if (action !== this.action) {
      this.action = action;
      this.button.toggleAttribute("data-locked", action === "locked-gate");
      const text = COPY.interaction[action];
      say(this.label, text);
      this.button.setAttribute("aria-label", text.toLowerCase());
    }

    const point = this.point.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
    // Looking up at a nearby gate can put its foot behind the eye.
    point.z = Math.min(point.z, -camera.near);
    point.applyMatrix4(camera.projectionMatrix);
    const screen =
      panini > 0 || barrel > 0
        ? invertPovLensNdc(
            point.x,
            point.y,
            curvature,
            panini,
            barrel,
            camera.aspect,
            this.lensScratch,
          )
        : point;
    const x = (mirror ? -1 : 1) * screen.x * camera.aspect * height * 0.5;
    let y = -screen.y * height * 0.5 + 8;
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
