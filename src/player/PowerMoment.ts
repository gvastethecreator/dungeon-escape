import { CHEST_REVEAL_SECONDS } from "../world/ChestPresentation";
import { PLAYER_COMBAT_EYE_HEIGHT } from "./CombatPose";
import * as THREE from "three";
import { TIME_FREEZE_DURATION_SECONDS } from "../game/TimeFreeze";
import type { PovPostFx } from "../systems/PovPostFx";
import type { DungeonWorld, WorldUpdate } from "../world/DungeonWorld";
import { PowerCels } from "./PowerCels";

export class PowerMoment {
  private readonly cels?: PowerCels;
  private readonly anchor = new THREE.Vector3();
  private elapsed = 0;
  constructor(
    private readonly power: PovPostFx["power"],
    canvas: HTMLCanvasElement,
  ) {
    const look = new URLSearchParams(location.search).get("look");
    power.clock.z = look === "b" ? 2 : look === "c" ? 3 : 1;
    if (look === "b") this.cels = new PowerCels(canvas);
  }
  reset() {
    this.power.clock.x = this.power.clock.y = -1;
    this.power.relic.w = 0;
    this.cels?.paint(-1, -1, false);
  }
  revive(position: THREE.Vector3) {
    this.power.clock.y = 0;
    this.power.pyre.copy(position);
    this.power.pyre.y -= PLAYER_COMBAT_EYE_HEIGHT;
  }
  step(
    camera: THREE.PerspectiveCamera,
    world: DungeonWorld,
    update: WorldUpdate | null,
    delta: number,
    reduced: boolean,
  ) {
    const { relic, clock } = this.power;
    this.elapsed += delta;
    const pickup = update?.collectedPickup;
    if (pickup?.kind === "time-freeze") {
      const { x, y, z } = pickup.position;
      relic.set(x, y, z, 0);
    }
    if (world.timeFreezeRemaining > 0) {
      if (clock.x < 0 && pickup?.kind !== "time-freeze")
        relic.set(camera.position.x, camera.position.y, camera.position.z, 0);
      clock.x = TIME_FREEZE_DURATION_SECONDS - world.timeFreezeRemaining;
    } else if (clock.x >= 0) {
      clock.x = Math.max(TIME_FREEZE_DURATION_SECONDS, clock.x + delta);
      if (clock.x > TIME_FREEZE_DURATION_SECONDS + 0.65) clock.x = -1;
    }
    if (clock.y >= 0) {
      clock.y += delta;
      if (clock.y > 2.65) clock.y = -1;
    }
    clock.w = reduced ? 0 : 1;
    relic.w = 0;
    if (clock.x < 0) {
      let closest = 8;
      for (const chest of world.getActiveFloorRuntime()?.chests ?? []) {
        const reward = chest.reward;
        if (!reward.timeFreezeSignal || reward.collected) continue;
        reward.object.getWorldPosition(this.anchor);
        const distance = this.anchor.distanceTo(camera.position);
        if (distance >= closest) continue;
        closest = distance;
        const pulse = 0.72 + Math.cos(this.elapsed * 3.7) * 0.28;
        const charge = chest.opened
          ? 0.05 + Math.sin(Math.min(1, reward.revealTime / CHEST_REVEAL_SECONDS) * Math.PI) * 0.22
          : 0.02;
        relic.set(
          this.anchor.x,
          this.anchor.y,
          this.anchor.z,
          charge * pulse * Math.min(1, 8 - distance),
        );
      }
    }
    this.cels?.paint(clock.x, clock.y, reduced);
  }
}
