/**
 * Maps a Play step to presentation events. PlayRuntime still owns step order.
 * The host applies audio, HUD trauma, and banners without putting that chain
 * inside the renderer loop body.
 */

import { projectPlayStepDamage, type PlayStepDamageInput } from "../systems/PlayStepEffects";
import type { DamageWashKind } from "../systems/HazardFeel";
import type { RunSessionEffects, SessionWorldUpdate } from "./RunSession";

/** Phoenix owns the whole rescue. Its spent charge is already zero on this frame. */
export function shouldStartDeathScreen(effects: RunSessionEffects): boolean {
  return effects.endOverlay === "dead" && !effects.phoenixRevive;
}

export interface PlayStepPresentationPickup {
  readonly kind: NonNullable<SessionWorldUpdate["collectedPickupKind"]>;
  readonly keyId?: NonNullable<RunSessionEffects["pickup"]>["keyId"];
  readonly abandonedHeart?: boolean;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
}

export interface PlayStepPresentationUpdate {
  readonly collectedPickup: PlayStepPresentationPickup | null;
  readonly earlierPickups?: readonly PlayStepPresentationPickup[];
  readonly gateCharged?: boolean;
  readonly annihilationPulse: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
    readonly hits: number;
  } | null;
  readonly cullBrandKill: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
  } | null;
  readonly shotgunFire: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
    readonly hits: number;
    readonly pump: boolean;
    readonly fireShell?: boolean;
  } | null;
  readonly shotgunDryFire: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
  } | null;
  readonly doorSound: {
    readonly kind: "open" | "close";
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
  } | null;
  readonly chestBite?: boolean;
  readonly chestSound: {
    readonly rewardKind?: PlayStepPresentationPickup["kind"];
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
  } | null;
  readonly damage: number;
  readonly surfaceEffect: PlayStepDamageInput["surface"];
  readonly damageSource: {
    readonly position: { readonly x: number; readonly y: number; readonly z: number };
    readonly voice: unknown;
  } | null;
  readonly knockback: { readonly x: number; readonly z: number } | null;
}

export interface PlayStepPresentationEffects {
  readonly status?: string;
  readonly playPickup?: boolean;
  readonly pickup?: RunSessionEffects["pickup"] | null;
  readonly phoenixRevive?: boolean;
  readonly phoenixCharges?: number;
  readonly playEnemyHit?: boolean;
  readonly flash?: "event" | "damage";
}

export type PlayStepPresentationEvent =
  | { readonly kind: "status"; readonly text: string }
  | {
      readonly kind: "pickup";
      readonly pickup: PlayStepPresentationPickup;
      readonly feedback?: NonNullable<RunSessionEffects["pickup"]>;
    }
  | { readonly kind: "gate" }
  | {
      readonly kind: "annihilation-pulse";
      readonly position: { readonly x: number; readonly y: number; readonly z: number };
      readonly hits: number;
    }
  | {
      readonly kind: "cull-brand";
      readonly position: { readonly x: number; readonly y: number; readonly z: number };
    }
  | {
      readonly kind: "shotgun-fire";
      readonly position: { readonly x: number; readonly y: number; readonly z: number };
      readonly hits: number;
      readonly pump: boolean;
      readonly fireShell?: boolean;
    }
  | {
      readonly kind: "shotgun-dry";
      readonly position: { readonly x: number; readonly y: number; readonly z: number };
    }
  | { readonly kind: "phoenix-revive" }
  | { readonly kind: "phoenix-charges"; readonly charges: number }
  | {
      readonly kind: "enemy-hit";
      readonly knockback: { readonly x: number; readonly z: number } | null;
      readonly enemyDamage: number;
      readonly surface: PlayStepPresentationUpdate["surfaceEffect"];
      readonly hasAttacker: boolean;
      readonly attacker: PlayStepPresentationUpdate["damageSource"];
    }
  | {
      readonly kind: "door";
      readonly sound: NonNullable<PlayStepPresentationUpdate["doorSound"]>;
    }
  | {
      readonly kind: "chest";
      readonly reward: boolean;
      readonly position: { readonly x: number; readonly y: number; readonly z: number };
    }
  | { readonly kind: "flash"; readonly flash: "event" | "damage" };

export function collectPlayStepPresentation(
  worldUpdate: PlayStepPresentationUpdate,
  effects: PlayStepPresentationEffects,
  out: PlayStepPresentationEvent[] = [],
): PlayStepPresentationEvent[] {
  const events = out;
  events.length = 0;
  if (effects.status) events.push({ kind: "status", text: effects.status });
  if (worldUpdate.earlierPickups) {
    for (const pickup of worldUpdate.earlierPickups) events.push({ kind: "pickup", pickup });
  }
  if (effects.playPickup && effects.pickup && worldUpdate.collectedPickup) {
    events.push({
      kind: "pickup",
      pickup: worldUpdate.collectedPickup,
      feedback: effects.pickup,
    });
  }
  if (worldUpdate.gateCharged) events.push({ kind: "gate" });
  if (worldUpdate.annihilationPulse) {
    events.push({
      kind: "annihilation-pulse",
      position: worldUpdate.annihilationPulse.position,
      hits: worldUpdate.annihilationPulse.hits,
    });
  }
  if (worldUpdate.cullBrandKill) {
    events.push({
      kind: "cull-brand",
      position: worldUpdate.cullBrandKill.position,
    });
  }
  if (worldUpdate.shotgunFire) {
    events.push({
      kind: "shotgun-fire",
      position: worldUpdate.shotgunFire.position,
      hits: worldUpdate.shotgunFire.hits,
      pump: worldUpdate.shotgunFire.pump,
      ...(worldUpdate.shotgunFire.fireShell ? { fireShell: true } : {}),
    });
  }
  if (worldUpdate.shotgunDryFire) {
    events.push({
      kind: "shotgun-dry",
      position: worldUpdate.shotgunDryFire.position,
    });
  }
  if (effects.phoenixRevive) events.push({ kind: "phoenix-revive" });
  else if (effects.phoenixCharges !== undefined) {
    events.push({ kind: "phoenix-charges", charges: effects.phoenixCharges });
  }
  if (effects.playEnemyHit) {
    events.push({
      kind: "enemy-hit",
      knockback: worldUpdate.knockback,
      enemyDamage: Math.max(0, worldUpdate.damage - worldUpdate.surfaceEffect.damage),
      surface: worldUpdate.surfaceEffect,
      hasAttacker: Boolean(worldUpdate.damageSource),
      attacker: worldUpdate.damageSource,
    });
  }
  if (worldUpdate.doorSound) events.push({ kind: "door", sound: worldUpdate.doorSound });
  if (worldUpdate.chestSound) {
    events.push({
      kind: "chest",
      position: worldUpdate.chestSound.position,
      reward: !worldUpdate.chestBite && !worldUpdate.chestSound.rewardKind?.endsWith("-curse"),
    });
  }
  if (effects.flash && !effects.playEnemyHit) events.push({ kind: "flash", flash: effects.flash });
  return events;
}

export interface PlayStepPresentationHost {
  setStatus(text: string): void;
  playPickup(pickup: PlayStepPresentationPickup): void;
  breakPickup(kind: "resolve" | "annihilation-pulse" | "shell-box"): void;
  playGate(): void;
  showPickupFeedback(label: string, pickup: NonNullable<RunSessionEffects["pickup"]>): void;
  playAnnihilationPulse(position: { x: number; y: number; z: number }): void;
  playCullBrandKill(position: { x: number; y: number; z: number }): void;
  playShotgunFire(
    position: { x: number; y: number; z: number },
    pump: boolean,
    fireShell?: boolean,
  ): void;
  playShotgunDry(position: { x: number; y: number; z: number }): void;
  kickShotgun(fireShell?: boolean): void;
  confirmShotHit(hits: number): void;
  applyPhoenixRevive(): void;
  setPhoenixCharges(charges: number): void;
  syncPhoenixHud(charges: number): void;
  addHitTrauma(amount: number): void;
  flash(kind?: "event" | "damage"): void;
  playDoor(kind: "open" | "close", position: { x: number; y: number; z: number }): void;
  playChest(position: { x: number; y: number; z: number }, reward: boolean): void;
  playEnemyHit(position: { x: number; y: number; z: number }, voice: unknown): void;
  triggerDamageFeedback(
    knockback: { x: number; z: number } | null,
    washKind: DamageWashKind,
    amount: number,
    attacker: PlayStepPresentationUpdate["damageSource"],
  ): void;
  updateResolve(): void;
}

export function applyPlayStepPresentation(
  events: readonly PlayStepPresentationEvent[],
  host: PlayStepPresentationHost,
): void {
  for (const event of events) {
    switch (event.kind) {
      case "status":
        host.setStatus(event.text);
        break;
      case "pickup": {
        const { pickup, feedback } = event;
        const { kind } = pickup;
        // The bell breaks on release. Later rings and the Phoenix share its field.
        if (
          (kind === "resolve" && !pickup.abandonedHeart) ||
          kind === "annihilation-pulse" ||
          kind === "shell-box"
        )
          host.breakPickup(kind);
        host.playPickup(feedback?.keyId ? { ...pickup, keyId: feedback.keyId } : pickup);
        if (feedback) host.showPickupFeedback(feedback.label, feedback);
        break;
      }
      case "gate":
        host.playGate();
        break;
      case "annihilation-pulse":
        host.playAnnihilationPulse(event.position);
        if (event.hits > 0) {
          host.addHitTrauma(Math.min(0.72, 0.18 + event.hits * 0.03));
          host.flash("event");
        }
        break;
      case "cull-brand":
        host.playCullBrandKill(event.position);
        host.addHitTrauma(0.42);
        host.flash("event");
        break;
      case "shotgun-fire":
        host.kickShotgun(event.fireShell);
        host.playShotgunFire(event.position, event.pump, event.fireShell);
        if (event.hits > 0) {
          host.confirmShotHit(event.hits);
        }
        break;
      case "shotgun-dry":
        host.playShotgunDry(event.position);
        break;
      case "phoenix-revive":
        host.applyPhoenixRevive();
        host.setPhoenixCharges(0);
        host.syncPhoenixHud(0);
        host.updateResolve();
        break;
      case "phoenix-charges":
        host.setPhoenixCharges(event.charges);
        host.syncPhoenixHud(event.charges);
        break;
      case "enemy-hit": {
        const damageIntent = projectPlayStepDamage({
          enemyDamage: event.enemyDamage,
          surface: event.surface,
          hasAttacker: event.hasAttacker,
        });
        host.triggerDamageFeedback(
          event.knockback,
          damageIntent.washKind,
          damageIntent.totalDamage,
          event.attacker,
        );
        if (damageIntent.useAttackerAudio && event.attacker) {
          host.playEnemyHit(event.attacker.position, event.attacker.voice);
        }
        break;
      }
      case "door":
        host.playDoor(event.sound.kind, event.sound.position);
        break;
      case "chest":
        host.playChest(event.position, event.reward);
        break;
      case "flash":
        host.flash(event.flash);
        break;
    }
  }
}
