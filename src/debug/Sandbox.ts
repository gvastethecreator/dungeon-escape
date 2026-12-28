import { SUPPLIES, ITEM_RULES } from "../game/ItemRules";
import {
  activateShotgun,
  createShotgunState,
  isShotgunEquipped,
  SHOTGUN_SHELLS,
} from "../game/Shotgun";
import { canOccupy } from "../dungeon/gridCollision";
import {
  applyPickupToRunPowers,
  equipHandTorchFromWall,
  type RunPowerPickupKind,
} from "../game/RunPowerRuntime";
import type { InputFrame } from "../input/actions";
import type { ControllerPose } from "../player/FirstPersonController";
import { ENEMY_ROSTER, type EnemyRosterKind } from "../world/EnemySpriteAtlas";
import { ResidentEnemyRuntimeOwner } from "../world/ResidentEnemyRuntime";
import { WORLD_TILE_SIZE } from "../world/WorldMetrics";
import type { Ports } from "./PlayTools";

export const items = [
  "time-freeze",
  "luminous-ward",
  "annihilation-pulse",
  "cull-brand",
  "shotgun",
  "phoenix-egg",
  "map",
  "mobility",
  "clarity",
  "swarm-curse",
  "slow-curse",
  "frenzy-curse",
  "gloom-curse",
  "mirror-curse",
  "spin-curse",
  "resolve",
  ...SUPPLIES,
] as const satisfies readonly (RunPowerPickupKind | "resolve")[];
export { ENEMY_ROSTER };
export const effects = [
  "enemy",
  "fire",
  "ice",
  "toxin",
  "spikes",
  "event",
  "damage",
  "shake",
  "transition",
  "death",
  "results",
] as const;
export type Effect = (typeof effects)[number];
export type Flight = "walk" | "fly" | "free";

export function limit(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) throw Error("×");
  return Math.min(max, Math.max(min, n));
}
export class Sandbox {
  readonly flags = { invincible: false, freeze: false, ignore: false };
  flight: Flight = "walk";
  private origin?: ControllerPose;
  view?: ControllerPose;
  constructor(private p: Ports) {}
  mode(mode: Flight) {
    const { controller, camera } = this.p;
    if (this.flight === mode) return;
    if (this.origin) {
      if (this.flight === "free" || !this.view || !controller.restorePose(this.view))
        controller.restorePose(this.origin);
    }
    this.flight = mode;
    if (mode === "walk") {
      this.origin = this.view = undefined;
      return;
    }
    const { position, lookYaw: yaw, lookPitch: pitch, distanceTravelled } = controller.getState();
    this.origin = { ...position, yaw, pitch, distanceTravelled };
    this.view = { ...position, yaw, pitch };
    camera.position.copy(position);
  }
  move(input: InputFrame | null, dt: number) {
    const v = this.view;
    if (!v) return;
    if (input) {
      v.yaw -= input.lookYaw;
      v.pitch = limit(v.pitch + input.lookPitch, -1.5, 1.5);
      const s = dt * this.p.controller.speedScale * (input.actions.run.held ? 16 : 6);
      const f = input.moveY * Math.cos(v.pitch);
      v.x += s * (Math.cos(v.yaw) * input.moveX - Math.sin(v.yaw) * f);
      v.z += s * (-Math.sin(v.yaw) * input.moveX - Math.cos(v.yaw) * f);
      v.y +=
        s *
        (Number(input.actions.jump.held) -
          Number(input.actions.slide.held) +
          Math.sin(v.pitch) * input.moveY);
    }
    if (this.flight === "fly") this.p.controller.position.set(v.x, v.y, v.z);
  }
  camera() {
    const v = this.view;
    if (!v) return;
    this.p.camera.position.set(v.x, v.y, v.z);
    this.p.camera.rotation.set(v.pitch, v.yaw, 0, "YXZ");
    this.p.camera.updateMatrixWorld();
  }
  torch(mode: "on" | "off" | "fresh") {
    const bag = this.p.world.powers;
    if (mode === "off") {
      bag.handTorchSeconds = 0;
      return;
    }
    Object.assign(bag.shotgun, createShotgunState(), { spare: bag.shotgun.spare });
    if (mode === "fresh") bag.handTorchSeconds = 0;
    if (!bag.handTorchSeconds) equipHandTorchFromWall(bag);
  }
  shells(n: number) {
    const gun = this.p.world.powers.shotgun;
    const total = Math.floor(limit(n, 0, SHOTGUN_SHELLS + ITEM_RULES.spareLimit));
    if (total && !isShotgunEquipped(gun)) activateShotgun(gun);
    gun.shells = Math.min(SHOTGUN_SHELLS, total);
    gun.spare = total - gun.shells;
    gun.load = gun.pumpSeconds = 0;
  }
  give(kind: (typeof items)[number]) {
    if (kind !== "resolve" && !applyPickupToRunPowers(this.p.world.powers, kind)) throw Error(kind);
    const { x, y, z } = this.p.controller.position;
    this.p.world.practicePickup = { kind, position: { x, y, z } };
  }
  kill() {
    const r = this.p.world.getActiveEnemyRuntime();
    if (r instanceof ResidentEnemyRuntimeOwner) {
      for (const actor of r.actors) r.defeat(actor);
      r.neighbours.build(r.actors);
    }
  }
  async spawn(
    kind: EnemyRosterKind,
    count: number,
    distance: number,
    restart: () => Promise<void>,
  ) {
    count = Math.floor(limit(count, 1, 60));
    distance = limit(distance, 0.5, 80);
    if (!ENEMY_ROSTER.includes(kind)) throw Error(kind);
    const runtime = () => {
      const rt = this.p.world.getActiveEnemyRuntime();
      if (!(rt instanceof ResidentEnemyRuntimeOwner)) throw Error("× map");
      return rt;
    };
    const available = (rt: ResidentEnemyRuntimeOwner) =>
      [...rt.reserveActors, ...rt.actors.filter((a) => a.defeated && !a.pursuer)].filter(
        (a) => a.kind === kind,
      );
    let r = runtime();
    if (available(r).length < count) {
      // Grow the requested species only during the normal covered GPU preparation.
      ResidentEnemyRuntimeOwner.practiceSeats = { kind, count };
      try {
        await restart();
      } finally {
        ResidentEnemyRuntimeOwner.practiceSeats = undefined;
      }
      r = runtime();
    }
    const { position, lookYaw } = this.p.controller.getState();
    const seats = available(r);
    let n = 0;
    for (let i = 0; i < 1800 && n < count; i++) {
      const offset = i % 32;
      const yaw = lookYaw + (Math.ceil(offset / 2) * (offset % 2 ? -1 : 1) * Math.PI) / 16;
      const radius = distance + Math.floor(i / 32) * 0.85;
      const at = { x: position.x - Math.sin(yaw) * radius, z: position.z - Math.cos(yaw) * radius };
      if (
        !canOccupy(r.dungeon, at, WORLD_TILE_SIZE, 0.44, undefined, r.colliders) ||
        r.actors.some(
          (a) => !a.defeated && Math.hypot(a.position.x - at.x, a.position.z - at.z) < 0.85,
        )
      )
        continue;
      const actor = seats[n];
      if (!actor) break;
      r.activateSeat(actor);
      actor.position.set(at.x, actor.baseY, at.z);
      actor.defeated = false;
      actor.hunt = undefined;
      actor.scaleX = actor.baseScale.x;
      actor.scaleY = actor.baseScale.y;
      actor.phaseVisibility = actor.spawnReveal = 1;
      actor.hitCooldown = 0.6;
      actor.batch.frustumCulled = actor.shadowBatch.frustumCulled = false;
      n++;
    }
    r.neighbours.build(r.actors);
    return n;
  }
}
