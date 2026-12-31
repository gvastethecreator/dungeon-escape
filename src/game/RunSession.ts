import { HEART, MAX_HEARTS, START_HEARTS, heartSteps } from "./Hearts";
import { RELICS, type Supply } from "./ItemRules";
import { keyLabel, type KeyId } from "../ui/copy";
import { hasPhoenixCharge, phoenixReviveResolve, tryConsumePhoenixCharge } from "./PhoenixEgg";
import { applyPickupSessionEffects } from "./PickupSessionEffects";
import type { QuestState } from "./QuestState";

export type RunMode = "playing" | "dead" | "won";

/** Subset of WorldUpdate needed for session rules (no Three). */
export interface SessionWorldUpdate {
  collectedPickupKind?:
    | "key"
    | "resolve"
    | "time-freeze"
    | "luminous-ward"
    | "annihilation-pulse"
    | "cull-brand"
    | Supply
    | "shotgun"
    | "phoenix-egg"
    | "map"
    | "mobility"
    | "clarity"
    | "hand-torch"
    | "swarm-curse"
    | "slow-curse"
    | "frenzy-curse"
    | "gloom-curse"
    | "mirror-curse"
    | "spin-curse"
    | null;
  /** Armed phoenix charges available before this damage resolves. */
  phoenixCharges?: number;
  collectedKeyId: KeyId | null;
  /** All IDs collected in one world update. Older adapters may omit this. */
  collectedKeyIds?: readonly KeyId[];
  keysFound: number;
  keysTotal: number;
  gateOpen: boolean;
  resolveGain: number;
  heartFound?: boolean;
  damage: number;
  reachedLockedExit: boolean;
  reachedOpenExit: boolean;
}

export interface RunSessionState {
  maxHearts: number;
  resolve: number;
  runMode: RunMode;
  exitReached: boolean;
}

export interface PersistedRunSession {
  maxHearts?: number;
  resolve: number;
  foundKeyIds: KeyId[];
  gateOpen: boolean;
  runMode: RunMode;
  exitReached: boolean;
  /** Active gameplay seconds at snapshot time; resume keeps this clock. */
  runSeconds?: number;
  /** Optional per-key find offsets (run seconds). */
  perKeySeconds?: Partial<Record<KeyId, number>>;
}

export interface RunSessionEffects {
  status?: string;
  pickup?: {
    label: string;
    restoreResolve?: boolean;
    heartFound?: boolean;
    keyId?: KeyId;
    timeFreeze?: boolean;
    luminousWard?: boolean;
    annihilationPulse?: boolean;
    cullBrand?: boolean;
    supply?: Supply;
    shotgun?: boolean;
    mapReveal?: boolean;
    mobilityBoost?: boolean;
    fogClear?: boolean;
    handTorch?: boolean;
    swarmCurse?: boolean;
    slowCurse?: boolean;
    frenzyCurse?: boolean;
    gloomCurse?: boolean;
    mirrorCurse?: boolean;
    spinCurse?: boolean;
    phoenixEgg?: boolean;
  };
  endOverlay?: "dead" | "won";
  flash?: "event" | "damage";
  damageHit?: boolean;
  playEnemyHit?: boolean;
  playPickup?: boolean;
  sessionChanged?: boolean;
  /** Lethal damage spent a phoenix charge; host should fire annihilation pulse. */
  phoenixRevive?: boolean;
  /** Remaining phoenix charges after this update (host syncs world). */
  phoenixCharges?: number;
  /** Prefer quest-derived progress for HUD / domain after key events. */
  questGateOpen?: boolean;
  questKeysFound?: number;
  questKeysTotal?: number;
}

export function createRunSession(resolve = 100): RunSessionState {
  return {
    resolve: Math.min(START_HEARTS * HEART, heartSteps(resolve)),
    maxHearts: START_HEARTS,
    runMode: "playing",
    exitReached: false,
  };
}

export function resetRunSession(session: RunSessionState, resolve = 100): void {
  session.maxHearts = START_HEARTS;
  session.resolve = Math.min(START_HEARTS * HEART, heartSteps(resolve));
  session.runMode = "playing";
  session.exitReached = false;
}

export function snapshotRunSession(
  session: RunSessionState,
  quest: QuestState,
  nowMs = performance.now(),
): PersistedRunSession {
  const questSnapshot = quest.snapshot(nowMs);
  return {
    resolve: session.resolve,
    maxHearts: session.maxHearts,
    foundKeyIds: questSnapshot.foundIds,
    gateOpen: questSnapshot.gateOpen,
    runMode: session.runMode,
    exitReached: session.exitReached,
    runSeconds: questSnapshot.runSeconds,
    perKeySeconds: questSnapshot.perKeySeconds,
  };
}

export function restoreRunSession(
  session: RunSessionState,
  quest: QuestState,
  persisted: PersistedRunSession,
  nowMs = performance.now(),
): void {
  session.maxHearts = persisted.maxHearts ?? START_HEARTS;
  session.resolve = Math.min(session.maxHearts * HEART, heartSteps(persisted.resolve));
  session.runMode = persisted.runMode;
  session.exitReached = persisted.exitReached;
  quest.restore(
    {
      foundIds: [...persisted.foundKeyIds],
      escaped: persisted.runMode === "won",
      running: persisted.runMode === "playing",
      runSeconds: Math.max(0, persisted.runSeconds ?? 0),
      perKeySeconds: persisted.perKeySeconds,
    },
    nowMs,
  );
}

export function applyHealing(
  session: RunSessionState,
  { resolveGain, heartFound }: Pick<SessionWorldUpdate, "resolveGain" | "heartFound">,
) {
  if (heartFound && session.maxHearts < MAX_HEARTS) session.maxHearts++;
  session.resolve = Math.min(session.maxHearts * HEART, session.resolve + heartSteps(resolveGain));
}

/**
 * Pure play-session reducer. Mutates session + quest; returns effects for the host.
 * Gate/key HUD authority after collect: quest (not world-only flags).
 */
export function applyWorldUpdate(
  session: RunSessionState,
  quest: QuestState,
  update: SessionWorldUpdate,
  nowMs = 0,
): RunSessionEffects {
  const effects: RunSessionEffects = {};
  if (session.runMode !== "playing") return effects;

  const keyIds =
    update.collectedKeyIds && update.collectedKeyIds.length > 0
      ? update.collectedKeyIds
      : update.collectedKeyId
        ? [update.collectedKeyId]
        : [];
  let lastCollectedKeyId: KeyId | null = null;
  for (const keyId of keyIds) {
    if (quest.collectKey(keyId, nowMs)) lastCollectedKeyId = keyId;
  }
  if (lastCollectedKeyId) {
    effects.questGateOpen = quest.gateOpen;
    effects.questKeysFound = quest.keysFound;
    effects.questKeysTotal = quest.totalKeys;
    effects.pickup = {
      label: keyLabel(lastCollectedKeyId),
      keyId: lastCollectedKeyId,
    };
    effects.playPickup = true;
    effects.flash = "event";
    effects.sessionChanged = true;
  }

  applyPickupSessionEffects(effects, update.collectedPickupKind);

  if (update.resolveGain > 0) {
    applyHealing(session, update);
    effects.pickup = {
      label: RELICS.resolve[0],
      restoreResolve: true,
      heartFound: update.heartFound,
    };
    effects.playPickup = true;
    effects.flash = "event";
    effects.sessionChanged = true;
  }

  if (update.damage > 0) {
    session.resolve = Math.max(0, session.resolve - heartSteps(update.damage));
    effects.damageHit = true;
    effects.playEnemyHit = true;
    effects.flash = "damage";
    effects.sessionChanged = true;
    if (session.resolve <= 0) {
      const phoenix = tryConsumePhoenixCharge(update.phoenixCharges ?? 0);
      if (phoenix.consumed) {
        session.resolve = phoenixReviveResolve();
        session.runMode = "playing";
        effects.phoenixRevive = true;
        effects.playEnemyHit = false;
        effects.phoenixCharges = phoenix.charges;
        effects.endOverlay = undefined;
        effects.flash = "event";
        effects.damageHit = false;
      } else {
        session.runMode = "dead";
        quest.stop();
        effects.endOverlay = "dead";
        effects.phoenixCharges = 0;
      }
    } else if (hasPhoenixCharge(update.phoenixCharges ?? 0)) {
      effects.phoenixCharges = update.phoenixCharges;
    }
  }

  const questGateOpen = quest.gateOpen;

  if (
    session.runMode === "playing" &&
    update.reachedOpenExit &&
    questGateOpen &&
    !session.exitReached
  ) {
    session.exitReached = true;
    session.runMode = "won";
    quest.markEscaped(nowMs);
    effects.endOverlay = "won";
    effects.sessionChanged = true;
  }

  return effects;
}
