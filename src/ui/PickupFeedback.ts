import type { Supply } from "../game/ItemRules";

/**
 * Pure projection of dataset.kind for the pickup line.
 * main.ts still owns DOM animation; this module owns flag priority.
 * Accepts the same flag shape as RunSessionEffects.pickup (label optional).
 */

export type PickupFeedbackKind =
  | "map"
  | "clarity"
  | "mobility"
  | "hand-torch"
  | "annihilation-pulse"
  | "cull-brand"
  | Supply
  | "shotgun"
  | "phoenix-egg"
  | "luminous-ward"
  | "time-freeze"
  | "swarm-curse"
  | "slow-curse"
  | "frenzy-curse"
  | "gloom-curse"
  | "mirror-curse"
  | "spin-curse"
  | "abandoned-heart"
  | "flask"
  | "key"
  | "notice";

export interface PickupFeedbackFlags {
  /** Optional body label; host may render it without feeding kind policy. */
  label?: string;
  mapReveal?: boolean;
  fogClear?: boolean;
  mobilityBoost?: boolean;
  handTorch?: boolean;
  annihilationPulse?: boolean;
  cullBrand?: boolean;
  supply?: Supply;
  shotgun?: boolean;
  phoenixEgg?: boolean;
  luminousWard?: boolean;
  timeFreeze?: boolean;
  swarmCurse?: boolean;
  slowCurse?: boolean;
  frenzyCurse?: boolean;
  gloomCurse?: boolean;
  mirrorCurse?: boolean;
  spinCurse?: boolean;
  restoreResolve?: boolean;
  heartFound?: boolean;
  keyId?: string;
}

export interface PickupFeedbackProjection {
  kind: PickupFeedbackKind;
  keyId?: string;
  /** True when the host should flash the vitals restore treatment. */
  restoreResolve: boolean;
}

/**
 * Resolve the feedback kind from the same priority order as the Play host.
 * Map and clarity win over combat relics; curses outrank generic notice; key wins next.
 */
export function projectPickupFeedback(flags: PickupFeedbackFlags = {}): PickupFeedbackProjection {
  const restoreResolve = Boolean(flags.restoreResolve);
  if (flags.mapReveal) {
    return { kind: "map", restoreResolve };
  }
  if (flags.fogClear) {
    return { kind: "clarity", restoreResolve };
  }
  if (flags.mobilityBoost) {
    return { kind: "mobility", restoreResolve };
  }
  if (flags.handTorch) {
    return { kind: "hand-torch", restoreResolve };
  }
  if (flags.annihilationPulse) {
    return { kind: "annihilation-pulse", restoreResolve };
  }
  if (flags.cullBrand) {
    return { kind: "cull-brand", restoreResolve };
  }
  if (flags.supply) return { kind: flags.supply, restoreResolve };
  if (flags.shotgun) {
    return { kind: "shotgun", restoreResolve };
  }
  if (flags.phoenixEgg) {
    return { kind: "phoenix-egg", restoreResolve };
  }
  if (flags.luminousWard) {
    return { kind: "luminous-ward", restoreResolve };
  }
  if (flags.timeFreeze) {
    return { kind: "time-freeze", restoreResolve };
  }
  if (flags.swarmCurse) {
    return { kind: "swarm-curse", restoreResolve };
  }
  if (flags.slowCurse) {
    return { kind: "slow-curse", restoreResolve };
  }
  if (flags.frenzyCurse) {
    return { kind: "frenzy-curse", restoreResolve };
  }
  if (flags.gloomCurse) {
    return { kind: "gloom-curse", restoreResolve };
  }
  if (flags.mirrorCurse) {
    return { kind: "mirror-curse", restoreResolve };
  }
  if (flags.spinCurse) {
    return { kind: "spin-curse", restoreResolve };
  }
  if (restoreResolve) {
    return {
      kind: flags.heartFound ? "abandoned-heart" : "flask",
      restoreResolve: true,
    };
  }
  if (flags.keyId) {
    return {
      kind: "key",
      keyId: flags.keyId,
      restoreResolve: false,
    };
  }
  return { kind: "notice", restoreResolve: false };
}
