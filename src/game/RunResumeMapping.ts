import { ITEM_RULES, type ItemProgress } from "./ItemRules";
import type { KeyId } from "../ui/copy";
import type { FloorExplorationRestore, FloorExplorationSnapshot } from "./FloorExploration";
import type { LocalRunResumeState } from "./LocalRunSave";
import type { PersistedRunSession, PlayRuntimeProgress, PlayRuntimeSnapshot } from "./PlayRuntime";
import type { RunMode } from "./RunSession";

export interface RunSessionSource {
  readonly seed: string;
  readonly floor?: number;
  readonly resolve: number;
  readonly maxHearts?: number;
  readonly foundKeyIds: readonly KeyId[];
  readonly gateOpen: boolean;
  readonly runMode: RunMode;
  readonly exitReached: boolean;
}

export interface RunResumeCaptureInput {
  readonly mapProgress?: LocalRunResumeState["mapProgress"];
  readonly play: Pick<PlayRuntimeSnapshot, "runMode" | "runSeconds" | "perKeySeconds">;
  readonly player: {
    readonly position: Readonly<{ x: number; y: number; z: number }>;
    readonly lookYaw: number;
    readonly lookPitch: number;
    readonly distanceTravelled: number;
  };
  readonly world: {
    readonly difficultyElapsed: number;
    readonly timeFreezeRemaining: number;
    readonly luminousWardRemaining: number;
    readonly annihilationPulseRemaining: number;
    readonly mapRevealed: boolean;
    readonly mobilityBoostRemaining: number;
    readonly fogClearRemaining: number;
    readonly slowCurseRemaining: number;
    readonly frenzyCurseRemaining: number;
    readonly gloomCurseRemaining: number;
    readonly swarmCurseActive: boolean;
    readonly cullBrandRemaining: number;
    readonly items?: ItemProgress;
    readonly shotgunShells: number;
    readonly shotgunFireShells?: number;
    readonly shotgunPumpRemaining: number;
    readonly handTorchRemaining: number;
    readonly mirrorCurseRemaining: number;
    readonly spinCurseRemaining: number;
    readonly phoenixCharges: number;
  };
  readonly exploration: FloorExplorationSnapshot;
  readonly campaign: {
    readonly rootSeed?: string;
    readonly biomeId: string;
  };
}

export type ExplorationActivation =
  | { readonly kind: "start" }
  | { readonly kind: "restore"; readonly state: FloorExplorationRestore };

export interface RunResumeActivationPlan {
  readonly mapProgress?: LocalRunResumeState["mapProgress"];
  readonly persistedSession: PersistedRunSession;
  readonly runtimeProgress?: PlayRuntimeProgress;
  readonly distanceAtSpawn?: number;
  readonly playerPose?: Readonly<LocalRunResumeState["player"]>;
  readonly generation: Readonly<{
    seed: string;
    activeFloor: number;
    campaignBiomeId: string | null;
  }>;
  readonly exploration: ExplorationActivation;
}

function cloneKeySeconds(
  source: Readonly<Partial<Record<KeyId, number>>> | undefined,
): Partial<Record<KeyId, number>> | undefined {
  return source ? { ...source } : undefined;
}

function explorationRestore(resume: LocalRunResumeState): FloorExplorationRestore {
  return {
    activeFloor: resume.activeFloor,
    visitedCells: [...resume.visitedCells],
    mapRevealed: resume.mapRevealed,
  };
}

export function captureRunResume(input: RunResumeCaptureInput): LocalRunResumeState | undefined {
  if (input.play.runMode !== "playing") return undefined;
  return {
    mapProgress: input.mapProgress,
    runSeconds: input.play.runSeconds,
    difficultyElapsed: input.world.difficultyElapsed,
    player: {
      x: input.player.position.x,
      y: input.player.position.y,
      z: input.player.position.z,
      yaw: input.player.lookYaw,
      pitch: input.player.lookPitch,
      distanceTravelled: input.player.distanceTravelled,
    },
    visitedCells: [...input.exploration.visitedCells],
    timeFreezeRemaining: input.world.timeFreezeRemaining,
    luminousWardRemaining: input.world.luminousWardRemaining,
    annihilationPulseRemaining: input.world.annihilationPulseRemaining,
    mapRevealed: input.world.mapRevealed || input.exploration.mapRevealed,
    mobilityBoostRemaining: input.world.mobilityBoostRemaining,
    fogClearRemaining: input.world.fogClearRemaining,
    slowCurseRemaining: input.world.slowCurseRemaining,
    frenzyCurseRemaining: input.world.frenzyCurseRemaining,
    gloomCurseRemaining: input.world.gloomCurseRemaining,
    swarmCurseActive: input.world.swarmCurseActive,
    cullBrandRemaining: input.world.cullBrandRemaining,
    items: input.world.items,
    shotgunShells: input.world.shotgunShells,
    ...(input.world.shotgunFireShells ? { shotgunFireShells: input.world.shotgunFireShells } : {}),
    shotgunPumpRemaining: input.world.shotgunPumpRemaining,
    handTorchRemaining: input.world.handTorchRemaining,
    mirrorCurseRemaining: input.world.mirrorCurseRemaining,
    spinCurseRemaining: input.world.spinCurseRemaining,
    phoenixCharges: input.world.phoenixCharges,
    activeFloor: input.exploration.activeFloor,
    campaignRootSeed: input.campaign.rootSeed,
    campaignBiomeId: input.campaign.biomeId,
    perKeySeconds: cloneKeySeconds(input.play.perKeySeconds),
  };
}

export function planRunResumeRestore(
  domain: RunSessionSource,
  resume?: LocalRunResumeState,
): RunResumeActivationPlan {
  const persistedSession: PersistedRunSession = {
    resolve: domain.resolve,
    maxHearts: domain.maxHearts,
    foundKeyIds: [...domain.foundKeyIds],
    gateOpen: domain.gateOpen,
    runMode: domain.runMode,
    exitReached: domain.exitReached,
    runSeconds: resume?.runSeconds ?? 0,
    perKeySeconds: cloneKeySeconds(resume?.perKeySeconds),
  };
  const domainFloorIndex = Math.max(0, Math.floor(domain.floor ?? 1) - 1);
  const generation = {
    seed: resume?.campaignRootSeed?.trim() || domain.seed,
    activeFloor: resume?.activeFloor ?? domainFloorIndex,
    campaignBiomeId: resume?.campaignBiomeId ?? null,
  };
  if (!resume) {
    return { persistedSession, generation, exploration: { kind: "start" } };
  }
  return {
    mapProgress: resume.mapProgress,
    persistedSession,
    runtimeProgress: {
      legacyMap: resume.mapProgress?.legacyMap,
      progress: {
        difficultyElapsed: resume.difficultyElapsed,
        timeFreezeRemaining: resume.timeFreezeRemaining,
        luminousWardRemaining: resume.luminousWardRemaining,
        annihilationPulseRemaining: resume.annihilationPulseRemaining,
        mapRevealed: resume.mapRevealed,
        mobilityBoostRemaining: resume.mobilityBoostRemaining,
        fogClearRemaining: resume.fogClearRemaining,
        slowCurseRemaining: resume.slowCurseRemaining,
        frenzyCurseRemaining: resume.frenzyCurseRemaining,
        gloomCurseRemaining: resume.gloomCurseRemaining,
        swarmCurseActive: resume.swarmCurseActive,
        cullBrandRemaining: resume.cullBrandRemaining,
        items: resume.items,
        shotgunShells: resume.shotgunShells,
        shotgunFireShells: resume.shotgunFireShells,
        shotgunPumpRemaining: resume.shotgunPumpRemaining,
        handTorchRemaining: resume.handTorchRemaining,
        // The glass belongs to the uninterrupted view, including on floor handoff.
        mirrorCurseRemaining: 0,
        spinCurseRemaining: resume.spinCurseRemaining,
        phoenixCharges: resume.phoenixCharges,
      },
      player: { x: resume.player.x, z: resume.player.z },
    },
    playerPose: { ...resume.player },
    generation,
    exploration: { kind: "restore", state: explorationRestore(resume) },
  };
}

/**
 * Restore plan for crossing a gate into the next map. The run clock, resolve,
 * difficulty clock, reserves and timed powers continue; the objective starts
 * again at the next spawn with no keys and no per-floor reveal state.
 */
export function planGateDescentRestore(
  domain: RunSessionSource,
  resume: LocalRunResumeState,
  target: {
    readonly rootSeed: string;
    readonly activeFloor: number;
    readonly campaignBiomeId?: string | null;
  },
): RunResumeActivationPlan {
  const loadedFire = Math.min(resume.shotgunShells ?? 0, resume.shotgunFireShells ?? 0);
  const loadedOrdinary = Math.max(0, (resume.shotgunShells ?? 0) - loadedFire);
  const carriedFire = Math.min(
    ITEM_RULES.fireShellLimit,
    (resume.items?.fireSpare ?? 0) + loadedFire,
  );
  const resetResume: LocalRunResumeState = {
    ...resume,
    mapProgress: undefined,
    shotgunShells: 0,
    ...(resume.shotgunFireShells !== undefined ? { shotgunFireShells: 0 } : {}),
    shotgunPumpRemaining: 0,
    items: {
      spare: Math.min(ITEM_RULES.spareLimit, (resume.items?.spare ?? 0) + loadedOrdinary),
      ...(carriedFire > 0 ? { fireSpare: carriedFire } : {}),
      load: 0,
      seen: resume.items?.seen,
      bitten: [],
      collected: [],
    },
    activeFloor: target.activeFloor,
    campaignRootSeed: target.rootSeed,
    visitedCells: [],
    mapRevealed: false,
    swarmCurseActive: false,
    perKeySeconds: {},
  };
  if (target.campaignBiomeId) resetResume.campaignBiomeId = target.campaignBiomeId;
  else delete resetResume.campaignBiomeId;
  const plan = planRunResumeRestore(
    {
      ...domain,
      foundKeyIds: [],
      gateOpen: false,
      runMode: "playing",
      exitReached: false,
    },
    resetResume,
  );
  return {
    mapProgress: {
      startSeconds: resume.runSeconds,
      startDistance: resume.player.distanceTravelled,
      defeated: 0,
    },
    persistedSession: plan.persistedSession,
    distanceAtSpawn: resume.player.distanceTravelled,
    ...(plan.runtimeProgress ? { runtimeProgress: plan.runtimeProgress } : {}),
    generation: plan.generation,
    exploration: { kind: "start" },
  };
}
