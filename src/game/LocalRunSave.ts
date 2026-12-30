import { START_HEARTS, HEART, HALF_HEART, validHeartCount } from "./Hearts";
import type { DungeonDomainState } from "../domain/bridge";
import { ANNIHILATION_PULSE_DURATION_SECONDS } from "./AnnihilationPulse";
import { CULL_BRAND_DURATION_SECONDS } from "./CullBrand";
import { SHOTGUN_PUMP_SECONDS, SHOTGUN_SHELLS } from "./Shotgun";
import { LUMINOUS_WARD_DURATION_SECONDS } from "./LuminousWard";
import { FOG_CLEAR_DURATION_SECONDS } from "./FogClear";
import { TORCH_SECONDS } from "./HandTorch";
import { ITEM_RULES, validItems, type ItemProgress } from "./ItemRules";
import { FRENZY_CURSE_DURATION_SECONDS } from "./FrenzyCurse";
import { GLOOM_CURSE_DURATION_SECONDS } from "./GloomCurse";
import { MIRROR_CURSE_DURATION_SECONDS } from "./MirrorCurse";
import { MOBILITY_BOOST_DURATION_SECONDS } from "./MobilityBoost";
import { PHOENIX_MAX_CHARGES } from "./PhoenixEgg";
import { isRunSource, type RunSource } from "./RunSource";
import { SLOW_CURSE_DURATION_SECONDS } from "./SlowCurse";
import { SPIN_CURSE_DURATION_SECONDS } from "./SpinCurse";
import { TIME_FREEZE_DURATION_SECONDS } from "./TimeFreeze";
import { KEY_ORDER, type KeyId } from "../ui/copy";

export const LOCAL_RUN_SAVE_KEY = "blackflag.dungeon.run.v1";
export const LOCAL_RUN_SAVE_VERSION = 9 as const;
/** Only the map in progress when upgrading from per-floor hearts. */
export type LegacyMap = "started" | "heart-taken";
export type CustomMapKind = "procedural" | "undercroft";

/** Player + clock fields that domain session sync does not carry. */
export interface LocalRunResumeState {
  /** Campaign totals at entry and creatures defeated on this map before a reload. */
  mapProgress?: {
    startSeconds: number;
    startDistance: number;
    defeated: number;
    /** A reload from the results screen must not award this biome again. */
    biomeCleared?: boolean;
    /** Re-crossing a restored gate must not insert a second score. */
    hallRunId?: string;
    legacyMap?: LegacyMap;
  };
  /** Quest stopwatch when the save was written. */
  runSeconds: number;
  /** Difficulty director clock (HUD run timer / enemy pressure). */
  difficultyElapsed: number;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    distanceTravelled: number;
  };
  /** Grid cells already revealed on the minimap (`"x,y"`). */
  visitedCells: string[];
  timeFreezeRemaining: number;
  luminousWardRemaining: number;
  /** Active annihilation pulse time; omitted in saves written before the item existed. */
  annihilationPulseRemaining?: number;
  /** Full-floor fog reveal from the map pickup. */
  mapRevealed?: boolean;
  /** Active speed/stamina/floor-trap immunity time. */
  mobilityBoostRemaining?: number;
  /** Temporary fog-clear window remaining. */
  fogClearRemaining?: number;
  /** Timed cursed slowdown remaining. */
  slowCurseRemaining?: number;
  /** Timed enemy frenzy remaining. */
  frenzyCurseRemaining?: number;
  /** Timed gloom/darkness remaining. */
  gloomCurseRemaining?: number;
  /** Sticky floor swarm pressure after the swarm curse chest. */
  swarmCurseActive?: boolean;
  /** Cull brand window remaining while a charge is held. */
  cullBrandRemaining?: number;
  /** Reserve and stable floor identities. Absent on runs saved before supplies. */
  items?: ItemProgress;
  /** Equipped shotgun shells remaining. */
  shotgunShells?: number;
  /** Incendiary shells loaded at the front of the tube. */
  shotgunFireShells?: number;
  /** Pump delay remaining while the shotgun is equipped. */
  shotgunPumpRemaining?: number;
  handTorchRemaining?: number;
  /** Timed look+move invert curse remaining. */
  mirrorCurseRemaining?: number;
  /** Timed yaw-bias curse remaining. */
  spinCurseRemaining?: number;
  /** Armed phoenix charges (0 or 1). */
  phoenixCharges?: number;
  /** Active zero-based floor in a deterministic campaign floor set. */
  activeFloor?: number;
  /** Root seed used to regenerate the active map. */
  campaignRootSeed?: string;
  /** Biome identity needed to regenerate the same campaign floor count. */
  campaignBiomeId?: string;
  /** Optional per-key find offsets in run seconds. */
  perKeySeconds?: Partial<Record<KeyId, number>>;
}

export interface LocalRunSave {
  version: typeof LOCAL_RUN_SAVE_VERSION;
  savedAt: number;
  state: DungeonDomainState;
  /** Optional until the first runtime checkpoint. */
  resume?: LocalRunResumeState;
  /**
   * Campaign runs may rank. Custom runs never do.
   */
  runSource?: RunSource;
  /** A seed rebuilds a procedural map. An Undercroft map travels with the save. */
  customMapKind?: CustomMapKind;
  /** Exported Undercroft map. */
  customMap?: string;
}

type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const NUMBER_FIELDS = [
  "floor",
  "mapped",
  "threat",
  "roomTarget",
  "loopRate",
  "decorDensity",
  "mapWidth",
  "mapHeight",
  "minRoomSize",
  "maxRoomSize",
  "corridorRadius",
  "roomPadding",
  "enemyDensity",
  "lightLevel",
  "exploredCells",
  "resolve",
] as const satisfies readonly (keyof DungeonDomainState)[];

// Reject corrupt/exploit-sized payloads without imposing a gameplay duration policy.
const MAX_RESUME_SECONDS = 1_000_000_000;
const MAX_RESUME_DISTANCE_M = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isDungeonDomainState(value: unknown): value is DungeonDomainState {
  if (!isRecord(value)) return false;
  for (const key of NUMBER_FIELDS) {
    if (typeof value[key] !== "number" || !Number.isFinite(value[key])) return false;
  }
  if (typeof value.seed !== "string" || !value.seed.trim()) return false;
  if (typeof value.room !== "string" || typeof value.profile !== "string") return false;
  if (typeof value.engineMode !== "string" || typeof value.topologySignature !== "string")
    return false;
  if (typeof value.exitReached !== "boolean") return false;
  if (typeof value.gateOpen !== "boolean") return false;
  if (value.runMode !== "playing" && value.runMode !== "dead" && value.runMode !== "won")
    return false;
  if (!Array.isArray(value.foundKeyIds)) return false;
  const validKeys = new Set<KeyId>(KEY_ORDER);
  if (!value.foundKeyIds.every((id) => typeof id === "string" && validKeys.has(id as KeyId)))
    return false;
  const found = new Set(value.foundKeyIds);
  if (found.size !== value.foundKeyIds.length || value.gateOpen !== (found.size === validKeys.size))
    return false;
  if (value.exitReached !== (value.runMode === "won") || (value.exitReached && !value.gateOpen))
    return false;
  const resolve = value.resolve;
  const maxHearts = value.maxHearts === undefined ? START_HEARTS : value.maxHearts;
  if (
    !validHeartCount(maxHearts) ||
    typeof resolve !== "number" ||
    resolve < 0 ||
    resolve > maxHearts * HEART
  )
    return false;
  if (value.maxHearts !== undefined && resolve % HALF_HEART !== 0) return false;
  return true;
}

function isLocalRunResumeState(value: unknown, torchLimit: number): value is LocalRunResumeState {
  if (!isRecord(value)) return false;
  if (
    !isFiniteNumber(value.runSeconds) ||
    value.runSeconds < 0 ||
    value.runSeconds > MAX_RESUME_SECONDS
  )
    return false;
  if (
    !isFiniteNumber(value.difficultyElapsed) ||
    value.difficultyElapsed < 0 ||
    value.difficultyElapsed > MAX_RESUME_SECONDS
  )
    return false;
  if (
    !isFiniteNumber(value.timeFreezeRemaining) ||
    value.timeFreezeRemaining < 0 ||
    value.timeFreezeRemaining > TIME_FREEZE_DURATION_SECONDS
  )
    return false;
  if (
    !isFiniteNumber(value.luminousWardRemaining) ||
    value.luminousWardRemaining < 0 ||
    value.luminousWardRemaining > LUMINOUS_WARD_DURATION_SECONDS
  )
    return false;
  if (
    value.annihilationPulseRemaining !== undefined &&
    (!isFiniteNumber(value.annihilationPulseRemaining) ||
      value.annihilationPulseRemaining < 0 ||
      value.annihilationPulseRemaining > ANNIHILATION_PULSE_DURATION_SECONDS)
  )
    return false;
  if (
    value.activeFloor !== undefined &&
    (!Number.isInteger(value.activeFloor) ||
      (value.activeFloor as number) < 0 ||
      (value.activeFloor as number) > 3)
  )
    return false;
  if (
    value.campaignRootSeed !== undefined &&
    (typeof value.campaignRootSeed !== "string" || !value.campaignRootSeed.trim())
  )
    return false;
  if (
    value.campaignBiomeId !== undefined &&
    (typeof value.campaignBiomeId !== "string" || !value.campaignBiomeId.trim())
  )
    return false;
  if (value.mapRevealed !== undefined && typeof value.mapRevealed !== "boolean") return false;
  if (
    value.mobilityBoostRemaining !== undefined &&
    (!isFiniteNumber(value.mobilityBoostRemaining) ||
      value.mobilityBoostRemaining < 0 ||
      value.mobilityBoostRemaining > MOBILITY_BOOST_DURATION_SECONDS)
  )
    return false;
  if (
    value.fogClearRemaining !== undefined &&
    (!isFiniteNumber(value.fogClearRemaining) ||
      value.fogClearRemaining < 0 ||
      value.fogClearRemaining > FOG_CLEAR_DURATION_SECONDS)
  )
    return false;
  if (
    value.slowCurseRemaining !== undefined &&
    (!isFiniteNumber(value.slowCurseRemaining) ||
      value.slowCurseRemaining < 0 ||
      value.slowCurseRemaining > SLOW_CURSE_DURATION_SECONDS)
  )
    return false;
  if (
    value.frenzyCurseRemaining !== undefined &&
    (!isFiniteNumber(value.frenzyCurseRemaining) ||
      value.frenzyCurseRemaining < 0 ||
      value.frenzyCurseRemaining > FRENZY_CURSE_DURATION_SECONDS)
  )
    return false;
  if (
    value.gloomCurseRemaining !== undefined &&
    (!isFiniteNumber(value.gloomCurseRemaining) ||
      value.gloomCurseRemaining < 0 ||
      value.gloomCurseRemaining > GLOOM_CURSE_DURATION_SECONDS)
  )
    return false;
  if (value.swarmCurseActive !== undefined && typeof value.swarmCurseActive !== "boolean")
    return false;
  if (
    value.cullBrandRemaining !== undefined &&
    (!isFiniteNumber(value.cullBrandRemaining) ||
      value.cullBrandRemaining < 0 ||
      value.cullBrandRemaining > CULL_BRAND_DURATION_SECONDS)
  )
    return false;
  if (
    value.shotgunShells !== undefined &&
    (!Number.isInteger(value.shotgunShells) ||
      (value.shotgunShells as number) < 0 ||
      (value.shotgunShells as number) > SHOTGUN_SHELLS)
  )
    return false;
  if (
    value.shotgunFireShells !== undefined &&
    (!Number.isInteger(value.shotgunFireShells) ||
      (value.shotgunFireShells as number) < 0 ||
      (value.shotgunFireShells as number) > ITEM_RULES.fireShellLimit ||
      (value.shotgunFireShells as number) >
        (typeof value.shotgunShells === "number" ? value.shotgunShells : 0))
  )
    return false;
  if (
    value.handTorchRemaining !== undefined &&
    (!isFiniteNumber(value.handTorchRemaining) ||
      value.handTorchRemaining < 0 ||
      value.handTorchRemaining > torchLimit)
  )
    return false;
  if (
    value.shotgunPumpRemaining !== undefined &&
    (!isFiniteNumber(value.shotgunPumpRemaining) ||
      value.shotgunPumpRemaining < 0 ||
      value.shotgunPumpRemaining > SHOTGUN_PUMP_SECONDS)
  )
    return false;
  if (
    value.mirrorCurseRemaining !== undefined &&
    (!isFiniteNumber(value.mirrorCurseRemaining) ||
      value.mirrorCurseRemaining < 0 ||
      value.mirrorCurseRemaining > MIRROR_CURSE_DURATION_SECONDS)
  )
    return false;
  if (
    value.spinCurseRemaining !== undefined &&
    (!isFiniteNumber(value.spinCurseRemaining) ||
      value.spinCurseRemaining < 0 ||
      value.spinCurseRemaining > SPIN_CURSE_DURATION_SECONDS)
  )
    return false;
  if (
    value.phoenixCharges !== undefined &&
    (!Number.isInteger(value.phoenixCharges) ||
      (value.phoenixCharges as number) < 0 ||
      (value.phoenixCharges as number) > PHOENIX_MAX_CHARGES)
  )
    return false;
  if (!Array.isArray(value.visitedCells)) return false;
  if (!value.visitedCells.every((cell) => typeof cell === "string" && /^-?\d+,-?\d+$/.test(cell))) {
    return false;
  }
  if (value.items !== undefined && !validItems(value.items)) return false;
  if (
    (typeof value.shotgunFireShells === "number" ? value.shotgunFireShells : 0) +
      (value.items?.fireSpare ?? 0) >
    ITEM_RULES.fireShellLimit
  )
    return false;
  if (!isRecord(value.player)) return false;
  const player = value.player;
  const x = player.x;
  const y = player.y;
  const z = player.z;
  const yaw = player.yaw;
  const pitch = player.pitch;
  const distanceTravelled = player.distanceTravelled;
  if (
    !isFiniteNumber(x) ||
    !isFiniteNumber(y) ||
    !isFiniteNumber(z) ||
    !isFiniteNumber(yaw) ||
    !isFiniteNumber(pitch) ||
    !isFiniteNumber(distanceTravelled)
  ) {
    return false;
  }
  if ([x, y, z].some((coordinate) => Math.abs(coordinate) > 1_000_000)) return false;
  if (Math.abs(yaw) > 1_000_000 || Math.abs(pitch) > 1_000_000) return false;
  if (distanceTravelled < 0 || distanceTravelled > MAX_RESUME_DISTANCE_M) return false;
  if (value.mapProgress !== undefined) {
    if (!isRecord(value.mapProgress)) return false;
    const { startSeconds, startDistance, defeated, biomeCleared, hallRunId } = value.mapProgress;
    if (
      hallRunId !== undefined &&
      (typeof hallRunId !== "string" || !/^[\w-]{8,80}$/.test(hallRunId))
    )
      return false;
    const { legacyMap } = value.mapProgress;
    if (legacyMap !== undefined && legacyMap !== "started" && legacyMap !== "heart-taken")
      return false;
    if (biomeCleared !== undefined && typeof biomeCleared !== "boolean") return false;
    if (!isFiniteNumber(startSeconds) || startSeconds < 0 || startSeconds > value.runSeconds)
      return false;
    if (!isFiniteNumber(startDistance) || startDistance < 0 || startDistance > distanceTravelled)
      return false;
    if (!isFiniteNumber(defeated) || !Number.isSafeInteger(defeated) || defeated < 0) return false;
  }
  if (value.perKeySeconds !== undefined) {
    if (!isRecord(value.perKeySeconds)) return false;
    const validKeys = new Set<KeyId>(KEY_ORDER);
    for (const [id, seconds] of Object.entries(value.perKeySeconds)) {
      if (!validKeys.has(id as KeyId)) return false;
      if (!isFiniteNumber(seconds) || seconds < 0 || seconds > MAX_RESUME_SECONDS) return false;
    }
  }
  return true;
}

export function readLocalRunSave(
  storage?: StoragePort,
  onObsolete?: (notice: string) => void,
): LocalRunSave | null {
  try {
    const raw = (storage ?? localStorage).getItem(LOCAL_RUN_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || typeof parsed.savedAt !== "number") return null;
    if (!Number.isFinite(parsed.savedAt)) return null;
    const knownMapKind =
      parsed.customMapKind === undefined ||
      parsed.customMapKind === "procedural" ||
      parsed.customMapKind === "undercroft";
    const legacyTorch = parsed.version === 7;
    const legacyMap = legacyTorch || parsed.version === 8;
    if ((!legacyMap && parsed.version !== LOCAL_RUN_SAVE_VERSION) || !knownMapKind) {
      if (
        typeof parsed.version === "number" &&
        [1, 2, 3, 4, 5, 6, 7, 8, LOCAL_RUN_SAVE_VERSION].includes(parsed.version)
      ) {
        clearLocalRunSave(storage);
        onObsolete?.(
          "Maps have changed. Your old run was removed. Your profile and settings are safe.",
        );
      }
      return null;
    }
    if (!isDungeonDomainState(parsed.state)) return null;
    const resume =
      parsed.resume === undefined
        ? undefined
        : isLocalRunResumeState(parsed.resume, legacyTorch ? 240 : TORCH_SECONDS)
          ? parsed.resume
          : null;
    if (resume === null) return null;
    const runSource = isRunSource(parsed.runSource) ? parsed.runSource : undefined;
    const customMapKind =
      parsed.customMapKind === "procedural" || parsed.customMapKind === "undercroft"
        ? parsed.customMapKind
        : undefined;
    if (legacyMap && resume) {
      // Old saves tracked pickups by floor. Keep this fact across later floor
      // swaps, which replace the collected list. New flasks reuse the old IDs.
      resume.mapProgress ??= { startSeconds: 0, startDistance: 0, defeated: 0 };
      resume.mapProgress.legacyMap = resume.items?.collected.some((id) =>
        /^floor:\d+:pickup:abandoned-heart:0$/.test(id),
      )
        ? "heart-taken"
        : "started";
    }
    // A v7 clock can be the free starting light even below 30 seconds.
    // Validate the whole old save before replacing that clock exactly once.
    if (legacyTorch) {
      if (resume) resume.handTorchRemaining = 0;
      writeLocalRunSave(
        parsed.state,
        storage,
        parsed.savedAt,
        resume,
        runSource,
        customMapKind,
        typeof parsed.customMap === "string" ? parsed.customMap : undefined,
      );
    }
    return {
      version: LOCAL_RUN_SAVE_VERSION,
      savedAt: parsed.savedAt,
      state: parsed.state,
      resume,
      ...(runSource ? { runSource } : {}),
      ...(customMapKind ? { customMapKind } : {}),
      ...(customMapKind === "undercroft" && typeof parsed.customMap === "string"
        ? { customMap: parsed.customMap }
        : {}),
    };
  } catch {
    return null;
  }
}

export function writeLocalRunSave(
  state: DungeonDomainState,
  storage?: StoragePort,
  savedAt = Date.now(),
  resume?: LocalRunResumeState,
  runSource?: RunSource,
  customMapKind?: CustomMapKind,
  customMap?: string,
): boolean {
  try {
    const save: LocalRunSave = {
      version: LOCAL_RUN_SAVE_VERSION,
      savedAt,
      state,
      ...(resume ? { resume } : {}),
      ...(runSource ? { runSource } : {}),
      ...(runSource === "custom" && customMapKind ? { customMapKind } : {}),
      ...(runSource === "custom" && customMap ? { customMap } : {}),
    };
    (storage ?? localStorage).setItem(LOCAL_RUN_SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** An unspecified source represents a campaign run. */
export function runSourceFromLocalSave(save: LocalRunSave | null): RunSource {
  return save?.runSource === "custom" ? "custom" : "campaign";
}

export function clearLocalRunSave(storage?: StoragePort): void {
  try {
    (storage ?? localStorage).removeItem(LOCAL_RUN_SAVE_KEY);
  } catch {
    // Private storage modes may reject writes; no user action depends on clear.
  }
}

export function canContinueLocalRun(save: LocalRunSave | null): save is LocalRunSave {
  if (!save || !canContinueDomainRun(save.state)) return false;
  if (save.runSource === "custom")
    return save.customMapKind === "procedural" || save.customMap !== undefined;
  return true;
}

export function canContinueCampaign(save: LocalRunSave | null): save is LocalRunSave {
  return canContinueLocalRun(save) && save.runSource !== "custom";
}

export function canContinueDomainRun(
  state: DungeonDomainState | null,
): state is DungeonDomainState {
  return Boolean(state && state.runMode === "playing" && !state.exitReached);
}
