import { waitForFrame } from "./ui/waitForFrame";
import * as THREE from "three";

import { GameAudio, musicTrackForBiome, type AudioCue, type MusicTrack } from "./audio/GameAudio";
import { footstepSurfaceAt } from "./audio/FootstepSurface";
import {
  resolveUiChangeCue,
  resolveUiClickCue,
  resolveUiHoverCue,
  resolveUiSoundTarget,
  type UiSoundTarget,
} from "./ui/UiSoundPolicy";
import { createAuthorityClient } from "./authority/client";
import {
  createDomainBridge,
  roomLabelForCell,
  type DomainBridge,
  type DungeonDomainState,
} from "./domain/bridge";
import { DEFAULT_DUNGEON_PARAMS, type DungeonParams } from "./domain/core";
import { generateDungeonBuildWithYield } from "./dungeon/DungeonGenerationEngine";
import type { DungeonFloorCampaign } from "./dungeon/generateDungeonFloors";
import { DUNGEON_PRESETS, type DungeonPresetId } from "./dungeon/presets";
import { setDungeonSpawn } from "./dungeon/generateDungeon";
import { parseForgeDungeonMessage, type ForgeDungeonIntakeValue } from "./dungeon/forgeIntake";
import type { DungeonData } from "./dungeon/types";
import { LazyDungeonEditorView } from "./editor/LazyDungeonEditorView";
import { EditorDebugTelemetry } from "./editor/EditorDebugTelemetry";
import { shouldRunGameRenderLoop } from "./editor/EditorRuntimePolicy";
import { type EngineMode, isEngineMode } from "./game/EngineMode";
import { MOBILITY_BOOST_FOOTSTEP_GAIN } from "./game/MobilityBoost";
import { GLOOM_CURSE_FOG_MULTIPLIER, GLOOM_CURSE_LANTERN_MULTIPLIER } from "./game/GloomCurse";
import { handTorchFogMultiplier, handTorchLanternMultiplier } from "./game/HandTorch";
import { createBrowserForgeFramePort, ForgeFrameClient } from "./forge/ForgeFrameClient";
import { projectLocomotionMods } from "./player/ControlModsProjection";
import {
  difficultyLabel,
  formatRunClock,
  type DifficultySnapshot,
} from "./game/DifficultyDirector";
import { isLocalDevToolsEnabled, readLocalDevToolsEnv } from "./game/LocalDevTools";
import { createLaunchHistory, parseLaunchConfiguration } from "./launch/LaunchConfiguration";
import { FirstPersonController } from "./player/FirstPersonController";
import { PLAYER_COMBAT_EYE_HEIGHT } from "./player/CombatPose";
import { activeFloorFromSupportY } from "./world/StoryMetrics";
import { AtmosphereSystem } from "./systems/AtmosphereSystem";
import {
  getDungeonMood,
  parseDungeonMoodId,
  resolveDungeonMood,
  type DungeonMoodId,
} from "./systems/DungeonMood";
import { LightingRig } from "./systems/LightingRig";
import { resolveExplorationFogMultiplier } from "./systems/ExplorationFog";
import { SceneTextureRegistry } from "./systems/SceneTextureRegistry";
import { resolveDungeonExposure } from "./systems/LightTuning";
import { PlayView } from "./player/PlayView";
import { snapshotArsenal, STRIKES, WEAPON_ORDER, type WeaponId } from "./game/Arsenal";
import { PovPostFx } from "./systems/PovPostFx";
import { computeCriticalHealthFeel } from "./systems/CriticalHealthFeel";
import {
  DungeonLoadTraceController,
  type DungeonLoadTerminal,
  type DungeonLoadTrace,
  type DungeonLoadTraceSnapshot,
} from "./systems/DungeonLoadTrace";
import { type DamageWashKind } from "./systems/HazardFeel";
import { RunHud } from "./ui/RunHud";
import { createSceneFade, waitMs } from "./ui/SceneFade";
import { FrameGapProfiler, type FrameGapSnapshot } from "./systems/FrameGapProfiler";
import type { BiomeEventSnapshot } from "./systems/BiomeEventDirector";
import {
  detectRenderCapabilities,
  recalibrateRenderCapabilitiesForBackend,
  detectRendererCompileCapabilities,
} from "./systems/RenderCapabilities";
import type { DungeonRenderer } from "./systems/DungeonRenderer";
import {
  createPlayRendererHandle,
  readPlayRendererBackendName,
  type PlayRendererHandle,
} from "./systems/PlayRendererFactory";
import { resolvePreferWebGpuWhenAuto, WEBGPU_FLIP_POLICY } from "./systems/WebGpuFlipPolicy";
import { collectVisibleRenderInventory } from "./systems/RenderInventory";
import { resolveRenderPixelRatio } from "./systems/RenderScale";
import { bootPlayShaderMode } from "./systems/PlayShaderBoot";
import { applyCreationParamsToForm, readCreationParams } from "./editor/CreationParamsAdapter";
import { readMusicMuted, writeMusicMuted } from "./game/MusicMutePreference";
import {
  applyPlayStepPresentation,
  collectPlayStepPresentation,
  type PlayStepPresentationEvent,
  type PlayStepPresentationHost,
} from "./game/PlayStepPresentation";
import { applyWelcomeMusicToggle } from "./ui/WelcomeMusicToggle";
import { setShellInteraction } from "./ui/ShellInteraction";
import { ProfileAvatarControl } from "./ui/ProfileAvatarControl";

/** Play renderer surface used by the host after backend selection. */
type PlayHostRenderer = DungeonRenderer & {
  backend?: { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } };
  outputColorSpace: string;
  toneMappingExposure: number;
  setPixelRatio(value: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  getPixelRatio(): number;
  shadowMap: { enabled: boolean; type: THREE.ShadowMapType };
  debug?: { checkShaderErrors: boolean };
  info: {
    autoReset: boolean;
    reset(): void;
    render: {
      calls: number;
      drawCalls?: number;
      triangles: number;
      points: number;
      lines: number;
      frame: number;
    };
    memory: { geometries: number; textures: number; programs?: number };
    programs: unknown[] | null;
  };
  properties?: { get(material: THREE.Material): unknown };
  renderLists?: {
    get(scene: THREE.Scene, cameraIndex: number): { opaque: unknown[]; transparent: unknown[] };
  };
  dispose(): void;
};
import { drawMinimap } from "./ui/drawMinimap";
import { COPY } from "./ui/copy";
import { BiomeScreenParticles } from "./ui/BiomeScreenParticles";
import { createMinimapDrawInvalidator, createMinimapLayoutScheduler } from "./ui/minimapLayout";
import { PlayRuntime } from "./game/PlayRuntime";
import { shouldAdoptHydratedSeed } from "./game/hydratePolicy";
import { mintCampaignSeed, nextCampaignSeed } from "./game/CampaignSeed";
import { nextProceduralSeed } from "./game/SeedFactory";
import { FloorExploration } from "./game/FloorExploration";
import { readUserSettings, writeUserSettings, type UserSettings } from "./game/UserSettings";
import { LocalRunSaveCoordinator } from "./game/LocalRunSaveCoordinator";
import {
  RunIntroDirector,
  type RunIntroRequest,
  type RunIntroResult,
  type RunIntroWarmup,
} from "./game/RunIntroDirector";
import {
  captureRunResume,
  planRunResumeRestore,
  type RunResumeActivationPlan,
} from "./game/RunResumeMapping";
import {
  canContinueDomainRun,
  canContinueLocalRun,
  readLocalRunSave,
  runSourceFromLocalSave,
  writeLocalRunSave,
  type LocalRunResumeState,
} from "./game/LocalRunSave";
import { runSourceForDungeon, type RunSource } from "./game/RunSource";
import {
  savePlayerIdentity,
  isBiomeUnlocked,
  markPlayerRunCompleted,
  readPlayerProfile,
  writePlayerProfile,
  type PlayerProfile,
} from "./game/PlayerProfile";
import { loadLeaderboard } from "./leaderboard/client";
import { renderWelcomeLeaderboard } from "./leaderboard/render";
import { createRunEndScreen } from "./ui/RunEndScreen";
import {
  normalizePlayerName,
  type LeaderboardEntry,
  type PlayerBiomeStars,
} from "./leaderboard/contract";
import {
  portraitForIndex,
  portraitIndexForName,
  randomPortraitIndex,
} from "./leaderboard/portraits";
import {
  biomeCampaignFloorCount,
  biomeCampaignParams,
  biomeDifficultyRank,
} from "./systems/BiomeCampaign";
import { listBiomeIdentities, type BiomeId } from "./systems/BiomeIdentity";
import { biomeScreenArtSrc, mainScreenBiomeForPlayer } from "./systems/BiomeScreenArt";
import { biomeHoverColor, biomeIconSrc } from "./systems/BiomeUi";
import { DungeonWorld, type WorldUpdate } from "./world/DungeonWorld";
import { FEEL } from "./game/PaceTuning";
import { CombatFeedback } from "./ui/CombatFeedback";
import { EncounterHud } from "./ui/EncounterHud";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./world/WorldMetrics";
import { createRendererInspector, type RendererDiagnostics } from "./debug/RendererInspector";
import { elements } from "./ui/AppElements";
import { createDisplayPostFxLab } from "./ui/DisplayPostFxLab";
import { PauseSession } from "./ui/PauseSession";
import { bindPlayInput } from "./ui/PlayInput";
import { syncWelcomeSaveSummary, type ContinuePresentation } from "./ui/WelcomeSave";
import { setToggleValue } from "./ui/toggleValue";
import { preloadImage, waitAnimationFrames } from "./ui/bootSteps";
import {
  clearObjectiveBannerTimers,
  showObjectiveBanner,
  showPickupFeedback,
} from "./ui/PlayBanners";
import { resetVitalsHud, showResolve, spawnOrbBloodSplash, updateStaminaHud } from "./ui/VitalsHud";
import "./styles.css";
import "./styles/editor.css";

const launchConfig = parseLaunchConfiguration(window.location.search);
const launchHistory = createLaunchHistory({
  currentHref: () => window.location.href,
  replaceHref: (href) => window.history.replaceState({}, "", href),
});

const forgeFrameClient = new ForgeFrameClient(
  createBrowserForgeFramePort({ frame: elements.forgeFrame }),
);

const welcomeScreenParticles = new BiomeScreenParticles(elements.welcomeParticles, "ancient", {
  density: 1,
  seedSalt: 17,
});

const TILE_SIZE = WORLD_TILE_SIZE;
const PLAYER_MOVE_SPEED = 5.4;
const PLAYER_SPRINT_MULT = 1.32;

// Local domain bridge keeps seed, floor, exploration, and engine mode coherent.
const urlSeed = launchConfig.seed ?? (elements.seed.value.trim() || COPY.hud.seedDefault);
elements.seed.value = urlSeed;
/** Map Tools + Server Runs only on local dev hosts — never on public deploy. */
const localDevTools = isLocalDevToolsEnabled(readLocalDevToolsEnv());
const authorityBaseUrl = localDevTools ? launchConfig.authorityBaseUrl : "";
const authority = createAuthorityClient({ baseUrl: authorityBaseUrl });
const domainBridge: DomainBridge = createDomainBridge({
  initialSeed: urlSeed,
  authority: authorityBaseUrl ? authority : null,
});
const floorExploration = new FloorExploration();
let campaignFloorSet: DungeonFloorCampaign | null = null;
let generationParams: DungeonParams = { ...DEFAULT_DUNGEON_PARAMS };

// The controls are authored beside the other display settings, then portalled
// into their own Play-only layer. Debug and Creation never own this surface.
elements.displayPostFxLayer.append(elements.displayPostFxLab);

function applyLocalDevToolsChrome(): void {
  elements.shell.dataset.localDevTools = localDevTools ? "true" : "false";
  elements.shell.dataset.displayLabOpen = "false";
  elements.recordPanel.hidden = !localDevTools;
  elements.recordPanel.setAttribute("aria-hidden", localDevTools ? "false" : "true");
  elements.displayPostFxLab.hidden = !localDevTools;
  elements.displayPostFxLab.setAttribute("aria-hidden", localDevTools ? "false" : "true");
  elements.displayPostFxLaunch.hidden = !localDevTools;
  if (!localDevTools) elements.recordPanel.open = false;
  if (!localDevTools) elements.displayPostFxLab.open = false;
}

/** Open Map Tools only when local developer chrome is enabled. */
function setMapToolsOpen(open: boolean): void {
  elements.recordPanel.open = localDevTools && open;
}

function closeEditorToolDrawers(): boolean {
  const hadOpenDrawer = elements.recordPanel.open;
  elements.recordPanel.open = false;
  return hadOpenDrawer;
}

applyLocalDevToolsChrome();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 120);
const renderPathCaps = detectRenderCapabilities({
  overrides: launchConfig.render,
});
let playRendererHandle: PlayRendererHandle;
try {
  playRendererHandle = await createPlayRendererHandle({
    canvas: elements.scene,
    preference: renderPathCaps.requestedRenderer,
    preferDefaultGpu: renderPathCaps.preferDefaultGpu,
    preferWebGpuWhenAuto: resolvePreferWebGpuWhenAuto(WEBGPU_FLIP_POLICY),
  });
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Failed to create the requested renderer.";
  console.error("[renderer-init]", message);
  elements.shell.dataset.rendererError = message;
  throw error;
}
const renderer = playRendererHandle.renderer as PlayHostRenderer;
const webGlRenderer =
  playRendererHandle.backend === "webgl" ? (playRendererHandle.raw as THREE.WebGLRenderer) : null;
const rendererInitDurationMs = playRendererHandle.initDurationMs;
const shaderProgramMode = playRendererHandle.shaderProgramMode;
const calibratedRenderPathCaps = recalibrateRenderCapabilitiesForBackend(
  renderPathCaps,
  playRendererHandle.backend,
);
await bootPlayShaderMode(shaderProgramMode);
console.info("[renderer-init]", {
  durationMs: Math.round(rendererInitDurationMs),
  requestedRenderer: calibratedRenderPathCaps.requestedRenderer,
  backend: playRendererHandle.backend,
  backendName: readPlayRendererBackendName(playRendererHandle),
  fellBack: playRendererHandle.fellBack,
  fallbackReason: playRendererHandle.fallbackReason,
  shaderProgramMode,
  capabilityPath: calibratedRenderPathCaps.telemetryPath,
  pixelRatioCap: calibratedRenderPathCaps.pixelRatioCap,
  adaptiveCrtDisableMs: calibratedRenderPathCaps.adaptiveCrtDisableMs,
});
if (typeof globalThis !== "undefined") {
  (globalThis as { __rendererInfo?: unknown }).__rendererInfo = {
    app: "play",
    requested: playRendererHandle.requested,
    backend: playRendererHandle.backend,
    backendName: readPlayRendererBackendName(playRendererHandle),
    fellBack: playRendererHandle.fellBack,
    fallbackReason: playRendererHandle.fallbackReason,
    isWebGpuRenderer: playRendererHandle.isWebGpuRenderer,
    shaderProgramMode,
    capabilityPath: calibratedRenderPathCaps.telemetryPath,
    resolvedBackend: calibratedRenderPathCaps.resolvedBackend,
    pixelRatioCap: calibratedRenderPathCaps.pixelRatioCap,
    adaptiveCrtDisableMs: calibratedRenderPathCaps.adaptiveCrtDisableMs,
    allowAsyncShaderWarmup: calibratedRenderPathCaps.allowAsyncShaderWarmup,
    webgpuFlip: WEBGPU_FLIP_POLICY,
  };
}
const renderCaps = {
  ...calibratedRenderPathCaps,
  ...(webGlRenderer
    ? detectRendererCompileCapabilities(webGlRenderer)
    : {
        hasCompileAsync: false,
        hasParallelShaderCompile: false,
        canCompileAsync: false,
      }),
  requestedRenderer: calibratedRenderPathCaps.requestedRenderer,
};
// Three.js recommends keeping shader diagnostics in development, but each
// program info-log read can serialize Chrome's shader compiler. The production
// runtime is covered by browser smokes, so avoid that cold-start stall there.
if (import.meta.env.PROD && renderer.debug) {
  renderer.debug.checkShaderErrors = false;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
// Soft shadows + many torch lights stutter on mid GPUs; keep maps off for play smoothness.
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setPixelRatio(resolveRenderPixelRatio(window.devicePixelRatio, renderCaps.pixelRatioCap));
// The CRT path draws the scene plus two full-screen passes. Keep renderer.info across all draws, then
// reset once per animation frame so diagnostics describe the real scene cost.
renderer.info.autoReset = false;

let userSettings: UserSettings = readUserSettings();
const textureRegistry = new SceneTextureRegistry(userSettings.textureSmoothing);
const lighting = new LightingRig(scene, camera);
const world = new DungeonWorld(scene, {
  tileSize: TILE_SIZE,
  wallHeight: WORLD_WALL_HEIGHT,
  textureRegistry,
});
const playRuntime = new PlayRuntime(world);
const dungeonLoadTraces = new DungeonLoadTraceController();
// Fog column shares WorldMetrics with the architecture stack.
const atmosphere = new AtmosphereSystem(scene, TILE_SIZE, WORLD_WALL_HEIGHT, textureRegistry);
const povPost = new PovPostFx({
  programMode: playRendererHandle.shaderProgramMode,
});
if (playRendererHandle.isWebGpuRenderer) {
  console.info("[renderer] WebGPU path: PovPostFx TSL RenderPipeline enabled.");
}
const displayLab = createDisplayPostFxLab({
  povPost,
  renderer,
  devTools: localDevTools,
  crtEnabled: userSettings.crtEnabled ?? renderCaps.enableCrtByDefault,
  crtDefault: renderCaps.enableCrtByDefault,
  crtDisableMs: renderCaps.adaptiveCrtDisableMs,
  setOpen: (open) => pause.setDisplayLabOpen(open),
  saveCrtEnabled: (crtEnabled) => updateUserSettings({ crtEnabled }),
  setStatus: (text) => setStatus(text),
  playTick: () => playCue("uiTick"),
});
const audio = new GameAudio();
audio.setMusicVolume(userSettings.musicVolume);
audio.setEffectsVolume(userSettings.effectsVolume);
if (userSettings.audioMuted) audio.setMuted(true);
const playerPosition = new THREE.Vector3();
const audioForward = new THREE.Vector3();
const aimScratch = { x: 0, y: 0, z: 0 };
const lanternForward = new THREE.Vector3();
// Cached once — reading matchMedia every frame is wasteful and some browsers do
// non-trivial work on each call. The live MediaQueryList keeps .matches current.
const REDUCED_MOTION_QUERY = window.matchMedia("(prefers-reduced-motion: reduce)");
const { isSceneFadeCovering, setSceneLoaderVisible, setIntroTheaterRevealed, setSceneFadeOpaque } =
  createSceneFade({
    moodId: resolveSceneLoaderMoodId,
    introActive: isRunIntroActive,
    reducedMotion: REDUCED_MOTION_QUERY,
  });
let dungeon: DungeonData | null = null;
let mapExpanded = false;
let lastMapDraw = 0;
const runHud = new RunHud({
  world,
  runSeconds: () => playRuntime.runSeconds(),
  onFogClearActive: (active) => atmosphere.setFogClearPulse(active ? 1 : 0),
});
/**
 * Cached minimap viewport (CSS size + clamped DPR). Refreshed on resize so the
 * per-frame drawMinimap call never triggers a getBoundingClientRect reflow even
 * when crossing cells rapidly. Initial values are placeholders; refreshed below.
 */
const minimapViewport = { width: 0, height: 0, pixelRatio: 1 };
const minimapDrawInvalidator = createMinimapDrawInvalidator();
const minimapLayout = createMinimapLayoutScheduler({
  measure: refreshMinimapViewport,
  draw: () => drawMap(true),
  requestFrame: window.requestAnimationFrame.bind(window),
  cancelFrame: window.cancelAnimationFrame.bind(window),
});
let smoothedFrameMs = 16.67;
const frameGapProfiler = new FrameGapProfiler();
if (typeof globalThis !== "undefined") {
  (globalThis as { __frameGapSnapshot?: () => FrameGapSnapshot }).__frameGapSnapshot = () =>
    frameGapProfiler.snapshot();
}
let profileWarmupUntil = Number.POSITIVE_INFINITY;
let profileSimulationActive = false;
let lastPerformancePublish = 0;
const lastRenderSnapshot = { calls: 0, triangles: 0, points: 0, lines: 0 };
const longTaskObserver =
  typeof PerformanceObserver === "function"
    ? new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          // PerformanceObserver delivery is asynchronous. Filter by the task's
          // own timestamp so load, pause, screenshots, and the active-session
          // warmup cannot leak into the in-game stutter sample.
          if (profileSimulationActive && entry.startTime >= profileWarmupUntil) {
            frameGapProfiler.recordLongTask(entry.duration);
          }
        }
      })
    : null;
try {
  longTaskObserver?.observe({ entryTypes: ["longtask"] });
} catch {
  // Long-task entries are optional. Frame-gap percentiles remain available.
}
let damageTimer = 0;
let engineMode: EngineMode = "editor";
let welcomeOpen = true;
const LAST_LEADERBOARD_NAME_KEY = "dungeon-escape:leaderboard-name";
let playerProfile: PlayerProfile | null = readPlayerProfile();
let profileAvatarDraft = playerProfile?.avatarIndex ?? 0;
const profileAvatarControl = new ProfileAvatarControl(
  elements.welcomeProfileAvatar,
  elements.welcomeProfileAvatarImage,
  (index) => {
    profileAvatarDraft = index;
    playCue("mode");
  },
);
let leaderboardLoadSequence = 0;
/**
 * Campaign (New Game / Hall seed / eligible continue) may rank.
 * Custom (Custom Run, Forge, Map Tools) never ranks.
 */
let runSource: RunSource = "campaign";
/** When set, NEW GAME forces this biome instead of seed-random mood. */
let forcedPlayMoodId: DungeonMoodId | null = null;
/** Aggregate stars from every saved escape (player → biome label → count). */
let playerBiomeStars: PlayerBiomeStars = {};
let welcomeArtSequence = 0;
let continueDomainState: DungeonDomainState | null = null;
let runHasStarted = false;
let renderWarmupReady = false;
let renderWarmupSequence = 0;
let rendererWarmupTrace: DungeonLoadTrace | undefined;
const runIntroLoadTraces = new WeakMap<RunIntroRequest, DungeonLoadTrace>();
let activeRunIntroTrace: DungeonLoadTrace | undefined;
let regenerateTimer = 0;
let currentThreatDistance: number | null = null;
let editorSurface: "runtime" | "forge" = "forge";
let forgeIntake: ForgeDungeonIntakeValue | null = null;
let forgePreviewDungeon: DungeonData | null = null;
let lastProceduralSeed = 0;
type EditorSurfaceState = "idle" | "loading" | "updating" | "ready" | "error";
const editorSurfaceStatus: Record<
  "runtime" | "forge",
  { message: string; state: EditorSurfaceState }
> = {
  runtime: { message: "MAP PREVIEW · WAITING", state: "idle" },
  forge: { message: "DUNGEON CREATION · LOADING", state: "loading" },
};

function renderEditorSurfaceStatus(): void {
  const status = editorSurfaceStatus[editorSurface];
  elements.editorWorkspace.dataset.editorSurface = editorSurface;
  elements.editorWorkspace.dataset.editorState = status.state;
  elements.forgeStatus.dataset.state = status.state;
  elements.forgeStatus.textContent = status.message;
  elements.forgeStatus.classList.toggle("is-ready", status.state === "ready");
}

function setEditorSurfaceStatus(
  surface: "runtime" | "forge",
  message: string,
  state: EditorSurfaceState,
): void {
  editorSurfaceStatus[surface] = { message, state };
  if (surface === editorSurface) renderEditorSurfaceStatus();
}

const controller = new FirstPersonController(camera, elements.scene, {
  tileSize: TILE_SIZE,
  moveSpeed: PLAYER_MOVE_SPEED,
  sprintMultiplier: PLAYER_SPRINT_MULT,
  mouseSensitivity: 0.00155,
  cameraMotion: 0.72,
  acceleration: FEEL.acceleration,
  deceleration: FEEL.deceleration,
  lookResponse: FEEL.lookResponse,
  ceilingHeight: WORLD_WALL_HEIGHT,
  jumpSpeed: 5.8,
  gravity: 17,
  onLockChange: (locked, message) => pause.onLockChange(locked, message),
});
const pause = new PauseSession({
  audio,
  controller,
  devTools: localDevTools,
  run: {
    get engineMode() {
      return engineMode;
    },
    get playing() {
      return playRuntime.state().runMode === "playing";
    },
    get kicker() {
      return dungeon ? resolveActiveMood(dungeon).label : COPY.pause.kicker;
    },
  },
  ledger: () => {
    const quest = playRuntime.state().quest;
    const clock = formatRunClock(Math.floor(playRuntime.runSeconds()));
    return COPY.pause.ledger(clock, quest.stonesFound, quest.stonesTotal);
  },
  canEnablePlayController,
  syncDisplayLab: () => displayLab.sync(),
  setStatus: (text) => setStatus(text),
});
controller.setLookFeelScale(userSettings.lookSensitivity);

const playView = new PlayView({
  camera,
  scene,
  maxSpeed: PLAYER_MOVE_SPEED * PLAYER_SPRINT_MULT,
  povPost,
});
const combatFeedback = new CombatFeedback({
  audio,
  addViewKick: (pitch, yaw) => controller.addViewKick(pitch, yaw),
  joltHands: (strength) => {
    if (!REDUCED_MOTION_QUERY.matches) playView.jolt(strength);
  },
  shake: (trauma) => playView.shake(trauma),
  reducedMotion: () => REDUCED_MOTION_QUERY.matches,
});
const encounterHud = new EncounterHud(
  {
    root: elements.encounterStatus,
    title: elements.encounterTitle,
    detail: elements.encounterDetail,
  },
  (text, holdMs) => showObjectiveBanner(text, "hunt", holdMs, 700),
);
function announceWeapon(id: WeaponId): void {
  showPickupFeedback(`${STRIKES[id].label} · ${WEAPON_ORDER.indexOf(id) + 1}`);
  localRunSave.schedule();
}

const editorView = new LazyDungeonEditorView(elements.editorMap, {
  onSelectSpawn: selectEditorSpawn,
});
const debugTelemetry = new EditorDebugTelemetry(
  {
    panel: elements.debugPanel,
    mode: elements.debugMode,
    loop: elements.debugLoop,
    draw: elements.debugDraw,
    cells: elements.debugCells,
    paints: elements.debugPaints,
    buffer: elements.debugBuffer,
    dpr: elements.debugDpr,
    floor: elements.debugFloor,
    rooms: elements.debugRooms,
    doors: elements.debugDoors,
    threats: elements.debugEnemies,
  },
  () => ({
    canvas: editorView.getDiagnostics(),
    loopRunning: getThreeLoopDiagnostics().running,
    floor: dungeon?.floor ? `${dungeon.floor.number}/${dungeon.floor.count}` : "1/1",
    rooms: dungeon?.stats.roomCount ?? 0,
    doors: Math.floor((dungeon?.topology?.doorways.length ?? 0) / 2),
    threats: `${world.stats.enemies}/${world.stats.enemies + world.stats.reserveEnemies}`,
  }),
);

/**
 * Player-facing status stays short. Tech telemetry (renderer ms, profile keys)
 * only surfaces when local developer chrome is on.
 */
function isPlayerFacingStatus(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  if (/renderer ready|warmup|preparing renderer|compile/i.test(text)) return false;
  if (/^profile\s+/i.test(text)) return false;
  if (/\bmood\b/i.test(text) && /collect four stones/i.test(text)) return false;
  if (/topology|draw calls|programs|long.?task/i.test(text)) return false;
  return true;
}

function setStatus(message: string, options: { forceDev?: boolean } = {}): void {
  if (options.forceDev && !localDevTools) return;
  if (!localDevTools && !isPlayerFacingStatus(message)) {
    if (import.meta.env.DEV) console.info("[status:dev]", message);
    return;
  }
  elements.status.textContent = message;
}

function currentDomainSave(): DungeonDomainState {
  const persisted = playRuntime.snapshot();
  return {
    ...domainBridge.getDungeon(),
    ...persisted,
    engineMode,
  };
}

function captureLocalRunResume(): LocalRunResumeState | undefined {
  if (!dungeon) return undefined;
  const player = controller.getState();
  const difficulty = world.getDifficultyState();
  const play = playRuntime.snapshot();
  floorExploration.setMapRevealed(world.isMapRevealed);
  const exploration = floorExploration.snapshot();
  return captureRunResume({
    play,
    player,
    world: {
      difficultyElapsed: difficulty.elapsedSeconds,
      timeFreezeRemaining: world.timeFreezeRemaining,
      luminousWardRemaining: world.luminousWardRemaining,
      annihilationPulseRemaining: world.annihilationPulseRemaining,
      mapRevealed: world.isMapRevealed,
      mobilityBoostRemaining: world.mobilityBoostRemaining,
      fogClearRemaining: world.fogClearRemaining,
      slowCurseRemaining: world.slowCurseRemaining,
      frenzyCurseRemaining: world.frenzyCurseRemaining,
      gloomCurseRemaining: world.gloomCurseRemaining,
      swarmCurseActive: world.isSwarmCurseActive,
      cullBrandRemaining: world.cullBrandRemaining,
      shotgunShells: world.shotgunShells,
      shotgunPumpRemaining: runHud.shotgunPumpRemaining,
      mirrorCurseRemaining: world.mirrorCurseRemaining,
      spinCurseRemaining: world.spinCurseRemaining,
      phoenixCharges: world.phoenixChargeCount,
      arsenal: snapshotArsenal(world.arsenal),
      collapseRemaining: world.collapseRemaining,
      clearedArenas: world.clearedArenas,
    },
    exploration,
    campaign: {
      rootSeed: dungeon.floor?.rootSeed,
      biomeId: resolveActiveMood(dungeon).id,
    },
  });
}

function applyRunResumePlan(plan: RunResumeActivationPlan, allowStart = true): void {
  if (!dungeon) return;
  if (plan.exploration.kind === "restore") {
    const restored = floorExploration.restore(dungeon, plan.exploration.state, dungeon.spawn);
    if (!restored.ok) floorExploration.start(dungeon, dungeon.spawn);
  } else if (allowStart) {
    floorExploration.start(dungeon, dungeon.spawn);
  }
  if (plan.playerPose) controller.restorePose(plan.playerPose);
  runHud.resetTimer();
}

function setRunSource(next: RunSource, hasForge = Boolean(dungeon?.forge)): void {
  runSource = runSourceForDungeon(next, hasForge);
  elements.shell.dataset.runSource = runSource;
}

function persistCurrentRun(): boolean {
  if (!dungeon) return false;
  return writeLocalRunSave(
    currentDomainSave(),
    localStorage,
    Date.now(),
    captureLocalRunResume(),
    runSource,
    runSource === "custom" ? (dungeon.forge ? "forge" : "procedural") : undefined,
  );
}

const localRunSave = new LocalRunSaveCoordinator({
  isActive: () => runHasStarted && !launchConfig.visualQa.enabled,
  persist: persistCurrentRun,
  onFailure: () => setStatus("Could not save this run locally. Continue may not be available."),
});

function flushLocalRunSaveWhenHidden(): void {
  if (document.visibilityState === "hidden") localRunSave.flush();
}

function setContinueCandidate(
  state: DungeonDomainState | null,
  status: string,
  presentation: ContinuePresentation = {},
): void {
  continueDomainState = canContinueDomainRun(state) ? state : null;
  elements.welcomeContinue.disabled = continueDomainState === null;
  elements.welcomeContinue.classList.toggle("is-featured", continueDomainState !== null);
  elements.welcomeNew.classList.toggle("is-featured", continueDomainState === null);
  syncWelcomeSaveSummary(continueDomainState, presentation);
  elements.welcomeStatus.textContent = status;
}

function setWelcomeTransitionBusy(busy: boolean, message?: string): void {
  if (busy) elements.welcomeScreen.setAttribute("aria-busy", "true");
  else elements.welcomeScreen.removeAttribute("aria-busy");
  elements.welcomeNew.disabled = busy;
  elements.welcomeCustom.disabled = busy;
  elements.welcomeContinue.disabled = busy || continueDomainState === null;
  elements.biomePickerBack.disabled = busy;
  if (message) elements.welcomeStatus.textContent = message;
}

function syncPlayerProfileUi(): void {
  if (!playerProfile) return;
  const portrait = portraitForIndex(playerProfile.avatarIndex);
  elements.welcomePlayerName.textContent = playerProfile.name;
  elements.welcomePlayerAvatar.src = portrait.src;
  elements.welcomePlayerAvatar.alt = "";
  profileAvatarControl.setIndex(playerProfile.avatarIndex);
}

function persistPlayerIdentity(nameInput: unknown, avatarIndex: number): boolean {
  const result = savePlayerIdentity(playerProfile, nameInput, avatarIndex);
  elements.welcomeProfileName.removeAttribute("aria-invalid");
  if (!result.ok) {
    const invalid = result.reason === "invalid-identity";
    if (invalid) elements.welcomeProfileName.setAttribute("aria-invalid", "true");
    elements.welcomeProfileStatus.textContent = invalid
      ? "Use 1–20 letters, numbers, spaces, or . _ ' -"
      : "This browser blocked saving. Check storage access and try again.";
    return false;
  }
  const nextProfile = result.profile;
  playerProfile = nextProfile;
  profileAvatarDraft = nextProfile.avatarIndex;
  try {
    localStorage.setItem(LAST_LEADERBOARD_NAME_KEY, nextProfile.name);
  } catch {
    // The profile write succeeded; this legacy key is optional.
  }
  syncPlayerProfileUi();
  syncWelcomeArt();
  renderBiomePicker();
  return true;
}

function syncWelcomeLeaderboardVisibility(): boolean {
  const visible = welcomeOpen;
  elements.welcomeLeaderboard.hidden = !visible;
  elements.welcomeContent.classList.toggle("is-ranked", visible);
  return visible;
}

function recordPlayerRunCompleted(): void {
  if (!playerProfile || playerProfile.hasCompletedRun) return;
  const completedProfile = markPlayerRunCompleted(playerProfile);
  playerProfile = completedProfile;
  writePlayerProfile(completedProfile);
}

function showPlayerProfileEditor(required = playerProfile === null): void {
  const legacyName = storedLeaderboardName() ?? "";
  const draftName = playerProfile?.name ?? legacyName;
  profileAvatarDraft =
    playerProfile?.avatarIndex ??
    (required
      ? randomPortraitIndex()
      : draftName
        ? portraitIndexForName(draftName)
        : profileAvatarDraft);
  elements.welcomeHome.hidden = true;
  elements.welcomeBiomePicker.hidden = true;
  elements.welcomeProfile.hidden = false;
  elements.welcomeProfileBack.hidden = required;
  elements.welcomeProfileSubmit.textContent = required ? "START NEW GAME" : "SAVE CHANGES";
  elements.welcomeProfileName.value = draftName;
  elements.welcomeProfileName.removeAttribute("aria-invalid");
  elements.welcomeProfileStatus.textContent = required
    ? "Your player and unlocked levels are saved in this browser."
    : "Name, avatar, and unlocked levels stay together.";
  profileAvatarControl.setIndex(profileAvatarDraft);
  syncWelcomeLeaderboardVisibility();
  window.requestAnimationFrame(() => elements.welcomeProfileName.focus());
}

function focusWelcomeEntry(): void {
  (playerProfile
    ? continueDomainState
      ? elements.welcomeContinue
      : elements.welcomeNew
    : elements.welcomeProfileName
  ).focus({
    preventScroll: true,
  });
}

function setWelcomeOpen(open: boolean): void {
  welcomeOpen = open;
  elements.welcomeScreen.hidden = !open;
  setShellInteraction(
    elements.shell,
    elements.bootScreen.hidden ? (open ? "welcome" : "runtime") : "boot",
  );
  welcomeScreenParticles.setActive(open);
  elements.shell.classList.toggle("is-welcome", open);
  if (open) {
    controller.releasePointerLock();
    audio.setPaused(true);
    showWelcomeHome();
    syncWelcomeMusic();
    void refreshLeaderboard();
    window.requestAnimationFrame(focusWelcomeEntry);
  } else {
    elements.scene.focus({ preventScroll: true });
    // Leave the menu bed: restore exploration/portal music if a run is live.
    if (playRuntime.state().runMode === "playing") setActiveBiomeMusic();
    else setMusicBed(null);
  }
  syncThreeRenderLoop();
}

function showWelcomeHome(): void {
  if (!playerProfile) {
    showPlayerProfileEditor(true);
    return;
  }
  syncPlayerProfileUi();
  elements.welcomeHome.hidden = false;
  elements.welcomeProfile.hidden = true;
  elements.welcomeBiomePicker.hidden = true;
  syncWelcomeLeaderboardVisibility();
  syncWelcomeMusic();
}

function storedLeaderboardName(): string | null {
  if (playerProfile) return playerProfile.name;
  try {
    return normalizePlayerName(localStorage.getItem(LAST_LEADERBOARD_NAME_KEY) ?? "");
  } catch {
    return null;
  }
}

function syncWelcomeArt(): void {
  const biomeId = mainScreenBiomeForPlayer(storedLeaderboardName(), playerBiomeStars);
  const src = biomeScreenArtSrc(biomeId, "main");
  if (
    elements.welcomeArt.dataset.biomeId === biomeId &&
    elements.welcomeArt.getAttribute("src") === src
  ) {
    welcomeScreenParticles.setBiome(biomeId);
    return;
  }
  const sequence = ++welcomeArtSequence;
  void preloadImage(src).then(() => {
    if (sequence !== welcomeArtSequence) return;
    elements.welcomeArt.src = src;
    elements.welcomeArt.dataset.biomeId = biomeId;
    welcomeScreenParticles.setBiome(biomeId);
  });
}

function showBiomePicker(): void {
  if (!playerProfile) {
    showPlayerProfileEditor(true);
    return;
  }
  renderBiomePicker();
  elements.welcomeHome.hidden = true;
  elements.welcomeProfile.hidden = true;
  elements.welcomeBiomePicker.hidden = false;
  syncWelcomeLeaderboardVisibility();
  syncWelcomeMusic();
  // Warm the Forge iframe while the player picks a biome so New Game does not
  // stall on a cold WebGL load under the black curtain.
  if (!launchConfig.skipRunIntro) {
    void forgeFrameClient.ensureLoaded({
      timeoutMs: 8_000,
      presentation: true,
    });
  }
  window.requestAnimationFrame(() => elements.biomePickerBack.focus());
}

function formatStarLabel(count: number): string {
  if (count <= 0) return "—";
  if (count <= 5) return "★".repeat(count);
  return `★ ${count}`;
}

function renderBiomePicker(): void {
  if (!playerProfile) return;
  const fragment = document.createDocumentFragment();
  for (const [rank, biome] of listBiomeIdentities().entries()) {
    const button = document.createElement("button");
    const icon = document.createElement("img");
    const label = document.createElement("span");
    const stars = document.createElement("span");
    const count = playerProfile.clears[biome.id] ?? 0;
    const unlocked = isBiomeUnlocked(playerProfile, biome.id);
    button.type = "button";
    button.className = "biome-picker-option";
    button.dataset.biomeId = biome.id;
    button.dataset.campaignRank = String(rank + 1);
    button.dataset.locked = String(!unlocked);
    button.disabled = !unlocked;
    button.style.setProperty("--biome-hover", biomeHoverColor(biome.id));
    icon.className = "biome-picker-option__icon";
    icon.src = biomeIconSrc(biome.id);
    icon.alt = "";
    icon.width = 32;
    icon.height = 32;
    icon.decoding = "async";
    icon.draggable = false;
    label.className = "biome-picker-option__name";
    stars.className =
      count > 0 ? "biome-picker-option__stars" : "biome-picker-option__stars is-empty";
    label.textContent = biome.label;
    stars.textContent = unlocked
      ? count > 0
        ? formatStarLabel(count)
        : `LEVEL ${String(rank + 1).padStart(2, "0")}`
      : "LOCKED";
    stars.title = unlocked
      ? count > 0
        ? `${count} clear${count === 1 ? "" : "s"}`
        : `Campaign level ${rank + 1}`
      : `Clear level ${rank} to unlock`;
    button.setAttribute(
      "aria-label",
      unlocked ? `${biome.label}, level ${rank + 1}` : `${biome.label}, locked`,
    );
    button.append(icon, label, stars);
    button.addEventListener("click", () => {
      startNewGameWithBiome(biome.id);
    });
    fragment.append(button);
  }
  elements.biomePickerGrid.replaceChildren(fragment);
}

function startNewGameWithBiome(biomeId: BiomeId): void {
  if (!playerProfile || !isBiomeUnlocked(playerProfile, biomeId)) return;
  if (elements.welcomeScreen.getAttribute("aria-busy") === "true") return;
  forcedPlayMoodId = biomeId;
  // Apply the campaign ramp without reading or painting editor controls.
  setGenerationParams(biomeCampaignParams(biomeId));
  const seed = nextCampaignSeed(launchConfig.visualQa, makeSeed);
  elements.seed.value = seed;
  setWelcomeTransitionBusy(true, COPY.status.preparingDungeon);
  void startPlayWithSeed(seed, {
    refreshProcedural: true,
    runSource: "campaign",
  }).then((result) => {
    setWelcomeTransitionBusy(false);
    if (result.kind !== "entered-play") return;
    setStatus(
      `Level ${biomeDifficultyRank(biomeId) + 1} · ${getDungeonMood(biomeId).label} · ${biomeCampaignFloorCount(biomeId)} floor${biomeCampaignFloorCount(biomeId) === 1 ? "" : "s"}.`,
    );
  });
}

/** Scene beds. Menu / end screens keep music while play SFX are paused. */
function setMusicBed(track: MusicTrack | null): void {
  audio.setMusicTrack(track);
}

function syncWelcomeMusic(): void {
  if (!welcomeOpen) return;
  if (!elements.welcomeBiomePicker.hidden) {
    setMusicBed("biome-select");
    return;
  }
  if (elements.welcomeLeaderboard.classList.contains("is-expanded")) {
    setMusicBed("hall");
    return;
  }
  setMusicBed("menu");
}

/** Exploration bed, or denser portal bed once all four stones are bound. */
function setActiveBiomeMusic(): void {
  if (!dungeon) {
    setMusicBed(null);
    return;
  }
  const portalOpen = playRuntime.state().quest.portalOpen;
  setMusicBed(musicTrackForBiome(resolveActiveMood(dungeon).id, { portalOpen }));
}

function readStoredMusicMuted(): boolean {
  return readMusicMuted();
}

function writeStoredMusicMuted(muted: boolean): void {
  writeMusicMuted(muted);
}

function syncMusicToggleUi(): void {
  const muted = audio.isMusicMuted;
  const title = muted ? "Enable music" : "Disable music";
  setToggleValue(elements.musicToggle, !muted, COPY.hud.musicOn, COPY.hud.musicOff);
  elements.musicToggle.title = title;

  applyWelcomeMusicToggle(elements.welcomeMusicToggle, muted, title);
}

function setMusicMutedPreference(muted: boolean, options: { playClick?: boolean } = {}): void {
  audio.setMusicMuted(muted);
  writeStoredMusicMuted(muted);
  syncMusicToggleUi();
  if (options.playClick !== false && !audio.isMuted) audio.play("uiToggle");
  setStatus(muted ? "Music off." : "Music on.");
}

function setRunIntroActive(active: boolean, statusText = ""): void {
  if (active) {
    elements.shell.dataset.runIntro = "true";
    elements.editorWorkspace.hidden = false;
    elements.editorWorkspace.setAttribute("aria-busy", "true");
    // Status is screen-reader only — the generation view is map-only, no chrome.
    elements.runIntroStatus.hidden = false;
    elements.runIntroStatus.textContent = statusText || COPY.status.forgingMap;
  } else {
    delete elements.shell.dataset.runIntro;
    elements.editorWorkspace.removeAttribute("aria-busy");
    elements.runIntroStatus.hidden = true;
    elements.runIntroStatus.textContent = "";
  }
}

function isRunIntroActive(): boolean {
  return elements.shell.dataset.runIntro === "true";
}

function setRunIntroStatus(statusText: string): void {
  if (!isRunIntroActive()) return;
  elements.runIntroStatus.hidden = false;
  elements.runIntroStatus.textContent = statusText;
}

/** True when a load cover is up so yielding cannot flash the unfinished scene. */
function isMapLoadCovered(): boolean {
  return (
    isSceneFadeCovering() ||
    isRunIntroActive() ||
    elements.welcomeScreen.getAttribute("aria-busy") === "true"
  );
}

/** Mood for the loading teaser: campaign pick, forced URL mood, or live dungeon. */
function resolveSceneLoaderMoodId(): string {
  if (forcedPlayMoodId) return forcedPlayMoodId;
  const forced = parseDungeonMoodId(launchConfig.mood);
  if (forced) return forced;
  if (dungeon) return resolveActiveMood(dungeon).id;
  return resolveIntroThemeKey();
}

function resolveIntroThemeKey(): string {
  if (forcedPlayMoodId) return forcedPlayMoodId;
  return launchConfig.mood || "ancient";
}

const runIntroDirector = new RunIntroDirector({
  prepare(request) {
    const trace = runIntroLoadTraces.get(request);
    activeRunIntroTrace = trace && dungeonLoadTraces.isActive(trace) ? trace : undefined;
    resetCampaignClear();
    elements.shell.dataset.runIntroInputGate = "true";
    void audio.unlock();
    if (request.runSource) setRunSource(request.runSource, false);
    elements.seed.value = request.seed;
    setWelcomeOpen(false);
    setWelcomeTransitionBusy(false);
    setMusicBed(null);
    controller.setEnabled(false);
    closeEndOverlay();
    pause.setOpen(false);
  },
  refreshProcedural() {
    // Never regenerate a cosmetic Forge layout while the map theater is about to
    // host the real play dungeon — that second build is a visible pop-in and a
    // wasted full scene rebuild on the critical New Game path.
    if (isRunIntroActive() || elements.shell.dataset.runIntroInputGate === "true") return;
    forgeFrameClient.setProceduralSeed(makeProceduralSeed());
  },
  fade(target, options, signal) {
    return setSceneFadeOpaque(target === "opaque", { ...options, signal });
  },
  clearLoader() {
    // Drop the spinner only. Keep the black fade ABOVE Forge until fade("clear")
    // so a leftover Creation/procedural map cannot flash before the host layout.
    setSceneLoaderVisible(false);
  },
  enterTheater() {
    if (engineMode === "play") {
      setEngineMode("editor", {
        hydrate: false,
        persist: false,
        loadEditor: false,
      });
    }
    setIntroTheaterRevealed(false);
    setRunIntroActive(true, COPY.status.forgingMap);
    setEditorSurface("forge");
    setMapToolsOpen(false);
    playCue("forge");
  },
  setTheaterStatus() {
    setRunIntroStatus(COPY.status.enteringDungeon);
  },
  leaveTheater() {
    setIntroTheaterRevealed(false);
    setRunIntroActive(false);
    forgeFrameClient.setVisible(false);
  },
  waitFrames(count, signal) {
    return waitAnimationFrames(count, signal);
  },
  waitDelay(durationMs, signal) {
    return waitMs(durationMs, signal);
  },
  async buildWorld(seed, signal) {
    if (signal.aborted) return { ok: false, message: "cancelled" };
    const trace = activeRunIntroTrace;
    if (!trace || !dungeonLoadTraces.isActive(trace)) {
      return { ok: false, message: "cancelled" };
    }
    try {
      await buildDungeon(seed, {}, trace);
      if (signal.aborted || !dungeonLoadTraces.isActive(trace)) {
        return { ok: false, message: "cancelled" };
      }
      if (!dungeon) return { ok: false, message: "Could not generate the dungeon." };
      return { ok: true, dungeon };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : "Could not generate the dungeon.",
      };
    }
  },
  async waitForWorldReady(timeoutMs, signal): Promise<RunIntroWarmup> {
    await waitForRendererWarmup(timeoutMs, signal);
    if (!signal.aborted && elements.shell.dataset.rendererReady === "error") {
      throw new Error("Could not prepare the dungeon renderer.");
    }
    return renderWarmupReady ? "ready" : "degraded";
  },
  startPresentation(presentation, options) {
    return forgeFrameClient.startPresentation({
      presentation,
      loadTimeoutMs: options.loadTimeoutMs,
      completionTimeoutMs: options.completionTimeoutMs,
      signal: options.signal,
    });
  },
  activatePlayMode() {
    setEngineMode("play", { hydrate: false, deferController: true });
  },
  async restorePlayInputAndFocus(signal) {
    setStatus(COPY.status.enterPlay);
    // rAF callbacks run before style/layout. Wait until the intro visibility
    // rule has been painted away before releasing input to the Play canvas.
    for (let frame = 0; frame < 8 && !signal.aborted; frame += 1) {
      await waitAnimationFrames(1, signal);
      if (getComputedStyle(elements.scene).visibility === "visible") break;
    }
    if (signal.aborted) return;
    delete elements.shell.dataset.runIntroInputGate;
    const inputEnabled = canEnablePlayController();
    controller.setEnabled(inputEnabled);
    const trace = activeRunIntroTrace;
    if (inputEnabled && trace && trace === rendererWarmupTrace) {
      markDungeonLoadInputReady(trace);
    }
    for (let attempt = 0; attempt < 4 && !signal.aborted; attempt += 1) {
      elements.scene.focus({ preventScroll: true });
      if (document.activeElement === elements.scene) return;
      await waitAnimationFrames(1, signal);
    }
  },
  recoverToWelcome(message) {
    finishDungeonLoadTrace(activeRunIntroTrace, "error", message ?? "Run intro recovery");
    delete elements.shell.dataset.runIntroInputGate;
    setIntroTheaterRevealed(false);
    setSceneLoaderVisible(false);
    setRunIntroActive(false);
    forgeFrameClient.setVisible(false);
    setWelcomeOpen(true);
    if (message) setStatus(message);
  },
  resetIntro(destination) {
    finishDungeonLoadTrace(
      activeRunIntroTrace,
      destination === "superseded" ? "superseded" : "error",
      `Run intro ${destination}`,
    );
    controller.setEnabled(false);
    if (destination !== "superseded") delete elements.shell.dataset.runIntroInputGate;
    setIntroTheaterRevealed(false);
    setSceneLoaderVisible(false);
    setRunIntroActive(false);
    forgeFrameClient.setVisible(false);
    void setSceneFadeOpaque(false, { instant: true, showLoader: false });
    if (destination === "cancelled") setWelcomeOpen(true);
  },
});

/**
 * Campaign New Game / Hall seed: build the real play map, show it isometrically
 * in Forge (same topology), then fade into first-person Play.
 */
function startPlayWithSeed(
  seed: string,
  options: { refreshProcedural?: boolean; runSource?: RunSource } = {},
): Promise<RunIntroResult> {
  const normalizedSeed = seed.trim() || makeSeed();
  const request: RunIntroRequest = {
    seed: normalizedSeed,
    runSource: options.runSource,
    themeKey: resolveIntroThemeKey(),
    refreshProcedural: options.refreshProcedural,
    skip: launchConfig.skipRunIntro,
    reducedMotion: REDUCED_MOTION_QUERY.matches,
  };
  const trace = openDungeonLoadTrace();
  runIntroLoadTraces.set(request, trace);
  return runIntroDirector.start(request).then((result) => {
    if (result.kind === "failed") {
      finishDungeonLoadTrace(trace, "error", result.message);
    } else if (result.kind === "cancelled") {
      finishDungeonLoadTrace(
        trace,
        result.reason === "superseded" ? "superseded" : "error",
        `Run intro ${result.reason}`,
      );
    }
    return result;
  });
}

const { closeEndOverlay, showEndOverlay, resetCampaignClear } = createRunEndScreen({
  audio,
  controller,
  playRuntime,
  visualQa: launchConfig.visualQa.enabled,
  nameStorageKey: LAST_LEADERBOARD_NAME_KEY,
  run: {
    get dungeon() {
      return dungeon;
    },
    get mood() {
      return dungeon ? resolveActiveMood(dungeon) : null;
    },
    get forcedMoodId() {
      return forcedPlayMoodId;
    },
    get source() {
      return runSource;
    },
    get engineMode() {
      return engineMode;
    },
    get welcomeOpen() {
      return welcomeOpen;
    },
    get difficulty() {
      return getEnemyDensity();
    },
  },
  profile: {
    get current() {
      return playerProfile;
    },
    set current(next) {
      playerProfile = next;
    },
  },
  storedName: storedLeaderboardName,
  setMusicBed,
  setActiveBiomeMusic,
  canEnablePlayController,
  recordPlayerRunCompleted,
  syncPlayerProfileUi,
  renderBiomePicker,
  refreshLeaderboard,
  setStatus,
  playCue,
});

function renderLeaderboard(entries: readonly LeaderboardEntry[]): void {
  renderWelcomeLeaderboard({
    list: elements.leaderboardList,
    entries,
    playerBiomeStars,
    onPlaySeed: (entry) => {
      forcedPlayMoodId =
        listBiomeIdentities().find((biomeIdentity) => biomeIdentity.label === entry.biome)?.id ??
        null;
      // Hall seeds are campaign attempts — still rank on escape.
      void startPlayWithSeed(entry.seed, { runSource: "campaign" });
    },
  });
}

async function refreshLeaderboard(): Promise<void> {
  const sequence = ++leaderboardLoadSequence;
  const retryHadFocus = document.activeElement === elements.leaderboardRetry;
  elements.leaderboardRetry.disabled = true;
  elements.leaderboardList.setAttribute("aria-busy", "true");
  elements.leaderboardStatus.textContent = COPY.leaderboard.loading;
  elements.welcomeLeaderboard.classList.remove("is-expanded");
  elements.welcomeHallToggle.hidden = true;
  elements.welcomeHallToggle.setAttribute("aria-expanded", "false");
  const hallToggleLabel = elements.welcomeHallToggle.firstElementChild;
  const hallToggleArrow = elements.welcomeHallToggle.lastElementChild;
  if (hallToggleLabel) hallToggleLabel.textContent = "VIEW HALL";
  if (hallToggleArrow) hallToggleArrow.textContent = "→";
  try {
    const response = await loadLeaderboard();
    if (sequence !== leaderboardLoadSequence) return;
    playerBiomeStars = response.playerBiomeStars ?? {};
    syncWelcomeArt();
    renderLeaderboard(response.entries);
    elements.welcomeHallToggle.hidden = response.entries.length <= 3;
    elements.leaderboardRetry.hidden = true;
    if (
      retryHadFocus &&
      (document.activeElement === document.body ||
        document.activeElement === elements.leaderboardRetry)
    ) {
      (elements.welcomeHallToggle.hidden
        ? elements.leaderboardStatus
        : elements.welcomeHallToggle
      ).focus();
    }
    if (!elements.welcomeBiomePicker.hidden) renderBiomePicker();
    elements.leaderboardStatus.textContent = response.entries.length
      ? `${response.entries.length} record${response.entries.length === 1 ? "" : "s"} in the hall.`
      : COPY.leaderboard.empty;
  } catch (error) {
    if (sequence !== leaderboardLoadSequence) return;
    playerBiomeStars = {};
    syncWelcomeArt();
    renderLeaderboard([]);
    elements.welcomeHallToggle.hidden = true;
    elements.leaderboardStatus.textContent = COPY.leaderboard.unavailable;
    elements.leaderboardRetry.hidden = false;
    console.warn("Leaderboard could not be loaded", error);
  } finally {
    if (sequence === leaderboardLoadSequence) {
      elements.leaderboardRetry.disabled = false;
      elements.leaderboardList.setAttribute("aria-busy", "false");
    }
  }
}

function canEnablePlayController(): boolean {
  return (
    elements.shell.dataset.runIntroInputGate !== "true" &&
    !welcomeOpen &&
    renderWarmupReady &&
    engineMode === "play" &&
    !pause.open &&
    !elements.displayPostFxLab.open &&
    playRuntime.state().runMode === "playing"
  );
}

function beginRendererWarmup(): number {
  rendererWarmupTrace = undefined;
  renderWarmupSequence += 1;
  renderWarmupReady = false;
  elements.shell.dataset.rendererReady = "false";
  controller.setEnabled(false);
  // A queued frame may be superseded before it starts. The replacement owns a
  // clean sentinel and the stale frame exits on its sequence guard.
  world.setPickupEffectsWarmupVisible(false);
  playView.setWarmupVisible(false);
  return renderWarmupSequence;
}

function isCurrentRendererWarmup(sequence: number, trace: DungeonLoadTrace | undefined): boolean {
  return sequence === renderWarmupSequence && rendererWarmupTrace === trace;
}

function markRendererWarmupReady(
  sequence: number,
  state: "true" | "error",
  readyMessage: string,
  detail?: string,
  readyMs?: number,
  trace?: DungeonLoadTrace,
): void {
  if (!isCurrentRendererWarmup(sequence, trace) || renderWarmupReady) return;
  renderWarmupReady = true;
  elements.shell.dataset.rendererReady = state;
  trace?.end("warmup");
  const inputEnabled = canEnablePlayController();
  controller.setEnabled(inputEnabled);
  if (state === "error") {
    finishDungeonLoadTrace(trace, "error", detail);
    console.error("Dungeon renderer warmup failed", detail);
    if (localDevTools) {
      setStatus(`${readyMessage} Renderer warmup failed: ${detail ?? "unknown error"}.`);
    } else if (engineMode === "play") {
      setStatus(COPY.status.enterPlay);
    } else {
      setStatus(readyMessage);
    }
    return;
  }
  if (inputEnabled) markDungeonLoadInputReady(trace);
  elements.shell.dataset.renderPath = renderCaps.telemetryPath;
  elements.shell.dataset.rendererBackend = playRendererHandle.backend;
  elements.shell.dataset.shaderProgramMode = shaderProgramMode;
  elements.shell.dataset.webgpuFlipCohort = WEBGPU_FLIP_POLICY.cohort;
  if (localDevTools && readyMs !== undefined) {
    setStatus(`${readyMessage} Renderer ready in ${readyMs}ms.`);
  } else if (engineMode === "play") {
    setStatus(COPY.status.enterPlay);
  } else {
    setStatus(readyMessage);
  }
}

function startRendererWarmup(
  sequence: number,
  readyMessage: string,
  trace?: DungeonLoadTrace,
): void {
  if (sequence !== renderWarmupSequence) {
    finishDungeonLoadTrace(trace, "superseded");
    return;
  }
  if (trace && !dungeonLoadTraces.isActive(trace)) return;
  rendererWarmupTrace = trace;
  if (trace && !trace.begin("warmup")) {
    finishDungeonLoadTrace(trace, "error", "Dungeon renderer warmup could not start.");
    return;
  }
  if (localDevTools) setStatus("Preparing renderer...");
  // Warm only the live graph. Forcing every dormant pickup effect into this
  // path made large resident stacks decode and upload unrelated variants before
  // the player could move.
  let warmupStarted = false;
  let warmupFallback = 0;
  const runWarmup = (): void => {
    if (warmupStarted) return;
    warmupStarted = true;
    window.clearTimeout(warmupFallback);
    void (async () => {
      if (!isCurrentRendererWarmup(sequence, trace)) {
        finishDungeonLoadTrace(trace, "superseded");
        return;
      }
      let warmupError: unknown = null;
      let warmupWorkMs = 0;
      try {
        // Finish resident batches before compiling. Intermediate door and torch
        // meshes use different shaders and must never reach the play renderer.
        world.flushDeferredFloorPresentation();
        world.prepareVisibleZone(camera.position);
        world.setPickupEffectsWarmupVisible(true);
        playView.setWarmupVisible(true);
        const drawStartedAt = performance.now();
        await lighting.bindEnvironment(renderer);
        if (
          (playRendererHandle.isWebGpuRenderer ||
            (renderCaps.canCompileAsync && renderCaps.allowAsyncShaderWarmup)) &&
          typeof renderer.compileAsync === "function"
        ) {
          await povPost.compileAsync(renderer, scene, camera);
        }
        if (!isCurrentRendererWarmup(sequence, trace)) return;
        povPost.warmup(renderer, scene, camera);
        warmupWorkMs += performance.now() - drawStartedAt;
      } catch (error) {
        warmupError = error;
      }
      if (!isCurrentRendererWarmup(sequence, trace)) return;
      try {
        world.setPickupEffectsWarmupVisible(false);
        playView.setWarmupVisible(false);
        if (warmupError === null) {
          // Submit a real frame without the extra warmup meshes. WebGPU may still
          // be compiling the first submission after render() returns.
          const frameStart = performance.now();
          povPost.render(renderer, scene, camera);
          await renderer.backend?.device?.queue.onSubmittedWorkDone();
          warmupWorkMs += performance.now() - frameStart;
          if (isCurrentRendererWarmup(sequence, trace)) trace?.markFirstUsableFrame();
        }
      } catch (error) {
        if (warmupError === null) warmupError = error;
      }

      if (!isCurrentRendererWarmup(sequence, trace) || renderWarmupReady) return;
      const roundedWarmupWorkMs = Math.round(warmupWorkMs);
      trace?.recordWarmupWorkMs(roundedWarmupWorkMs);
      if (warmupError !== null) {
        const detail = warmupError instanceof Error ? warmupError.message : "unknown error";
        markRendererWarmupReady(sequence, "error", readyMessage, detail, undefined, trace);
        return;
      }
      markRendererWarmupReady(
        sequence,
        "true",
        readyMessage,
        undefined,
        roundedWarmupWorkMs,
        trace,
      );
    })();
  };
  // Background tabs and software-rendered CI can delay rAF for several
  // seconds. Run the same guarded path from a short timer instead of falsely
  // declaring the renderer timed out while no work has started.
  warmupFallback = window.setTimeout(runWarmup, 250);
  window.requestAnimationFrame(runWarmup);
}

// Dirty-tracking for the quest HUD. syncQuestHud() runs every simulation frame;
// without this guard it rebuilds the full QuestSnapshot + toggles DOM classes even
// when no stone/portal state changed. We compare the cheap quest getters instead.

function syncQuestHud(): void {
  if (!runHud.syncQuest(playRuntime.state().quest)) return;
  // The fourth stone opened the portal: one banner, and a stronger music bed.
  setActiveBiomeMusic();
  const finalFloor = !dungeon?.floor || dungeon.floor.index === dungeon.floor.count - 1;
  showObjectiveBanner(
    finalFloor ? COPY.objective.openPortal : COPY.objective.portalBelow,
    "portal",
    3600,
    1500,
  );
}

function applyPersistedRunSession(plan: RunResumeActivationPlan): void {
  const state = playRuntime.restore(plan.persistedSession, plan.runtimeProgress);
  applyRunResumePlan(plan, false);
  if (plan.playerPose) syncDomainExplore();
  runHud.resetTimer();
  runHud.status.reset();
  runHud.syncStatus();
  runHud.syncTimer();
  controller.setSolidColliders(
    world.getSolidColliders(),
    world.getSupportHeightfields(),
    world.getSupportTreads(),
  );
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.relic = String(state.quest.portalOpen);
  elements.shell.dataset.stones = String(state.quest.stonesFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  runHud.resetQuest(state.quest.portalOpen);
  updateResolve();
  updateObjective();
  if (state.runMode === "playing") closeEndOverlay();
  else showEndOverlay(state.runMode);
}

let mapRebuildPending = false;

function cancelRunIntroBeforeDirectDungeonBuild(trace?: DungeonLoadTrace): boolean {
  if (trace || (!isRunIntroActive() && !activeRunIntroTrace)) return false;
  return runIntroDirector.cancel();
}

/**
 * End-overlay and pause-menu rebuilds swap the whole world.
 * Cover the swap with the scene fade + loader and hold it until the new
 * world's first frame is warm, so players never watch two layouts pop.
 */
async function rebuildDungeonCovered(build: () => void | Promise<unknown>): Promise<void> {
  if (mapRebuildPending) return;
  if (cancelRunIntroBeforeDirectDungeonBuild()) return;
  mapRebuildPending = true;
  controller.setEnabled(false);
  try {
    await setSceneFadeOpaque(true, { durationMs: 180 });
    await build();
    // The reveal waits for the new world's compiled first frame; otherwise the
    // old layout flashes through the fade and the new one pops in behind it.
    await waitForRendererWarmup(10_000);
  } catch (error) {
    console.error("Dungeon rebuild failed", error);
  } finally {
    try {
      await setSceneFadeOpaque(false, { durationMs: 240 });
    } finally {
      mapRebuildPending = false;
      controller.setEnabled(canEnablePlayController());
    }
  }
}

/** Rebuild the current seed from the pause menu (same as R while options open). */
function restartCurrentMap(): void {
  void audio.unlock();
  pause.endTouch();
  resetCampaignClear();
  void rebuildDungeonCovered(async () => {
    closeEndOverlay();
    pause.setOpen(false);
    await buildDungeon();
    setStatus(COPY.pause.restarted);
  });
}

/** Leave play and open the welcome screen without wiping the continue save. */
function returnToMainScreen(): void {
  runIntroDirector.cancel();
  void audio.unlock();
  pause.endTouch();
  closeEndOverlay();
  pause.setOpen(false);
  localRunSave.flush();
  const save = readLocalRunSave();
  if (canContinueLocalRun(save)) {
    setContinueCandidate(save.state, "Saved descent ready.", {
      runSeconds: save.resume?.runSeconds,
      savedAt: save.savedAt,
      biomeId:
        save.resume?.campaignBiomeId ??
        forcedPlayMoodId ??
        (dungeon ? resolveActiveMood(dungeon).id : undefined),
    });
  } else {
    setContinueCandidate(null, "");
  }
  syncWelcomeArt();
  setWelcomeOpen(true);
  setStatus(COPY.pause.returnedHome);
}

function getDecorDensity(): number {
  return generationParams.decorDensity / 100;
}
function getEnemyDensity(): number {
  return generationParams.enemyDensity / 100;
}
function syncDifficultyLabel(): void {
  const label = difficultyLabel(Number(elements.enemyDensity.value) / 100);
  elements.enemyDensityLabel.value = label;
  elements.enemyDensity.setAttribute("aria-valuetext", label.toLowerCase());
}
/**
 * Biome events (dustfall, whiteout, …) are environment pulses — falling grit,
 * weather, light loops — not player buffs. Drive world ceiling particles + mild
 * shell atmosphere; never surface a character-status chip next to ward / pulse.
 */
function syncBiomeEvent(snapshot?: BiomeEventSnapshot): void {
  const active = Boolean(snapshot?.active);
  // Keep the legacy chip permanently off.
  elements.biomeEventStatus.hidden = true;
  // Soft non-precipitation tints only (whiteout / light-loop). Fall events
  // (dustfall, cinderfall, spore-bloom, …) use AtmosphereSystem ceiling motes.
  elements.shell.dataset.biomeEvent = active && snapshot ? snapshot.id : "none";
  atmosphere.setEventPulse(active ? 1 : 0);
  if (!active || !snapshot) return;
  if (snapshot.started) {
    // Soft world notice only — no countdown state on the character HUD.
    setStatus(`${snapshot.label}.`);
    flash("event");
  }
}

function getLightLevel(): number {
  return generationParams.lightLevel / 100;
}
function formatCell(cell: { x: number; y: number }): string {
  return `${cell.x + 1}.${cell.y + 1}`;
}

function setGenerationParams(params: Readonly<DungeonParams>): DungeonParams {
  generationParams = { ...params };
  return generationParams;
}

function captureEditorParams(): DungeonParams {
  return setGenerationParams(readCreationParams(elements));
}

function syncCreationForm(params: Readonly<DungeonParams>): void {
  applyCreationParamsToForm(elements, params, { syncDifficultyLabel });
}

/** Resolve active mood: forced NEW GAME biome, URL, forge/profile, or seed. */
function resolveActiveMood(nextDungeon: DungeonData) {
  if (forcedPlayMoodId) return getDungeonMood(forcedPlayMoodId);
  const forced = parseDungeonMoodId(launchConfig.mood);
  if (forced) return getDungeonMood(forced);
  return resolveDungeonMood(nextDungeon, generationParams.profile);
}

function applyAtmosphereFromParams(): void {
  // Forge maps keep their authored decor while the run director owns enemy pacing.
  if (dungeon?.forge) {
    world.setDecorDensity(dungeon.forge.decorDensity);
  } else {
    world.setDecorDensity(getDecorDensity());
  }
  world.setEnemyDensity(getEnemyDensity());
  const moodBias = dungeon ? resolveActiveMood(dungeon).exposureBias : 0;
  renderer.toneMappingExposure = resolveDungeonExposure(getLightLevel(), moodBias);
}

function applyDungeonMood(nextDungeon: DungeonData): ReturnType<typeof resolveDungeonMood> {
  const mood = resolveActiveMood(nextDungeon);
  lighting.applyMood(mood);
  playView.setMood(mood);
  return mood;
}

function pushParamsToDomain(
  params: DungeonParams = generationParams,
  source = "Dungeon parameters rejected",
): boolean {
  const result = domainBridge.setParams(params);
  if (result.ok) return true;
  setStatus(`${source}: ${result.error.message}`);
  return false;
}

function applyDungeonDomainParams(state: DungeonDomainState): void {
  setGenerationParams({
    roomTarget: state.roomTarget,
    loopRate: state.loopRate,
    decorDensity: state.decorDensity,
    mapWidth: state.mapWidth,
    mapHeight: state.mapHeight,
    minRoomSize: state.minRoomSize,
    maxRoomSize: state.maxRoomSize,
    corridorRadius: state.corridorRadius,
    roomPadding: state.roomPadding,
    enemyDensity: state.enemyDensity,
    lightLevel: state.lightLevel,
    profile: state.profile,
  });
}

async function refreshRunSelect(): Promise<void> {
  if (!localDevTools) {
    elements.serverReadout.textContent = "Server: local tools off";
    return;
  }
  const online = await domainBridge.probeAuthority();
  elements.serverReadout.textContent = online
    ? COPY.status.serverProbe(domainBridge.getStatus().lastError ?? "ok")
    : COPY.status.serverOffline;
  if (!online) return;
  try {
    const list = await authority.listRuns();
    const boundRunId = domainBridge.getAuthorityRunId();
    if ((!boundRunId || boundRunId === list.activeRunId) && list.activeRunId) {
      domainBridge.bindAuthorityRun(list.activeRunId);
    }
    elements.runSelect.replaceChildren();
    for (const run of list.runs) {
      const opt = document.createElement("option");
      opt.value = run.id;
      opt.textContent = `${run.label} · ${run.seed} · ${run.id}`;
      if (run.id === list.activeRunId) opt.selected = true;
      elements.runSelect.append(opt);
    }
    elements.serverReadout.textContent = COPY.status.serverOnline(
      String(list.activeRunId),
      list.runs.length,
    );
  } catch (err) {
    elements.serverReadout.textContent = COPY.status.serverError(
      err instanceof Error ? err.message : String(err),
    );
  }
}

function playCue(cue: AudioCue): void {
  void audio.unlock().then(() => audio.play(cue));
}

/** The scene click can start pointer lock directly, so it must also unlock Web Audio. */
function unlockAudioFromGesture(): void {
  if (!audio.isUnlocked || !audio.isReady) void audio.unlock();
}

document.addEventListener("pointerdown", unlockAudioFromGesture, {
  capture: true,
});
document.addEventListener("keydown", unlockAudioFromGesture, { capture: true });
document.addEventListener("touchstart", unlockAudioFromGesture, {
  capture: true,
  passive: true,
});

let lastUiHoverAt = 0;
let lastUiHoverTarget: UiSoundTarget | null = null;
let lastUiClickAt = 0;

/** Light global UI SFX so menus, toggles, and pickers feel like a game shell. */
function wireInterfaceSounds(): void {
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) return;
      const target = resolveUiSoundTarget(event.target);
      if (!target || target.closest("#scene, .touch-controls")) return;
      const now = performance.now();
      if (now - lastUiClickAt < 40) return;
      lastUiClickAt = now;
      playCue(resolveUiClickCue(target));
    },
    true,
  );

  document.addEventListener(
    "pointerover",
    (event) => {
      const target = resolveUiSoundTarget(event.target);
      if (!target || target.closest("#scene, .touch-controls")) return;
      const cue = resolveUiHoverCue(target);
      if (!cue) return;
      if (lastUiHoverTarget === target) return;
      lastUiHoverTarget = target;
      const now = performance.now();
      if (now - lastUiHoverAt < 70) return;
      lastUiHoverAt = now;
      playCue(cue);
    },
    true,
  );

  document.addEventListener(
    "change",
    (event) => {
      const cue = resolveUiChangeCue(event.target);
      if (cue) playCue(cue);
    },
    true,
  );

  document.addEventListener(
    "input",
    (event) => {
      const cue = resolveUiChangeCue(event.target);
      if (cue !== "uiTick") return;
      const now = performance.now();
      if (now - lastUiClickAt < 55) return;
      lastUiClickAt = now;
      playCue(cue);
    },
    true,
  );
}

wireInterfaceSounds();

function flash(kind: "event" | "damage" = "event"): void {
  if (kind === "damage") {
    elements.shell.classList.remove("is-shaking");
    void elements.shell.offsetWidth;
    elements.shell.classList.add("is-shaking");
    window.setTimeout(() => elements.shell.classList.remove("is-shaking"), 210);
  }
  elements.eventFlash.classList.remove("is-active");
  void elements.eventFlash.offsetWidth;
  elements.eventFlash.classList.add("is-active");
}

const DAMAGE_WASH_SECONDS = 0.85;

function triggerDamageFeedback(
  knockback: { x: number; z: number } | null,
  washKind: DamageWashKind = "enemy",
): void {
  damageTimer = DAMAGE_WASH_SECONDS;
  // Fresh hits re-arm the trauma so multi-hits stay unstable for a few seconds.
  playView.shake(FEEL.trauma.hurt);
  if (washKind !== "enemy") playView.hazardHit();
  elements.damage.dataset.kind = washKind;
  elements.healthOrb.dataset.damageKind = washKind;
  elements.damage.classList.remove("is-hit");
  void elements.damage.offsetWidth;
  elements.damage.classList.add("is-hit");
  damageHitActive = true;
  spawnOrbBloodSplash();
  if (knockback) controller.applyKnockback(knockback.x, knockback.z);
  else controller.applyKnockback(0, 0);
}

function applyCameraSettings(): void {
  const sensitivity = 0.00034 + Number(elements.cameraSensitivity.value) * 0.0000062;
  const motion = Number(elements.cameraMotion.value) / 100;
  controller.setMouseSensitivity(sensitivity);
  controller.setCameraMotion(motion);
  elements.cameraSensitivityLabel.value = `${elements.cameraSensitivity.value}%`;
  elements.cameraMotionLabel.value = `${elements.cameraMotion.value}%`;
}

function updateResolve(): void {
  showResolve(playRuntime.state().resolve);
}

function updateObjective(): void {
  syncQuestHud();
}

function updateReadout(): void {
  if (!dungeon) return;
  const player = controller.getState();
  const floorLabel = dungeon.floor ? `floor ${dungeon.floor.number}/${dungeon.floor.count} / ` : "";
  elements.runStats.textContent = `${floorLabel}${dungeon.stats.roomCount} rooms / ${dungeon.stats.loopCount} loops / ${world.stats.enemies} presence`;
  elements.position.textContent = player.cell
    ? `CELL ${formatCell(player.cell)} / ${player.distanceTravelled.toFixed(0)} m`
    : "CELL —";
}

function drawMap(force = false): void {
  if (!dungeon) return;
  const player = controller.getState();
  const exploration = floorExploration.activeView();
  const features = world.getMinimapFeatures();
  if (
    !minimapDrawInvalidator.shouldDraw(
      player.cell,
      player.lookYaw,
      exploration.exploredCount,
      world.getMinimapFeatureRevision(),
      force,
    )
  ) {
    return;
  }
  drawMinimap(elements.minimap, dungeon, player.cell, {
    features,
    viewport: minimapViewport,
    explored: exploration.explored,
    playerYaw: player.lookYaw,
    staticLayerKey: exploration.exploredCount,
  });
}

let exploreFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingExploreRoom = "entrance";
let pendingExploreExtra: { threat?: number } = {};
let runTransitionPending = false;

function flushDomainExplore(allowDuringRunTransition = false): void {
  if (exploreFlushTimer) clearTimeout(exploreFlushTimer);
  exploreFlushTimer = null;
  if ((!allowDuringRunTransition && runTransitionPending) || !dungeon) return;
  const extra = pendingExploreExtra;
  pendingExploreExtra = {};
  const exploredCount = floorExploration.activeView().exploredCount;
  domainBridge.syncExplore({
    room: pendingExploreRoom,
    exploredCells: exploredCount,
    mapped: Math.max(1, Math.min(dungeon.stats.floorCount, exploredCount)),
    topologySignature: dungeon.topologySignature,
    threat: extra.threat,
  });
}

function syncDomainExplore(extra: { threat?: number } = {}): void {
  if (!dungeon || runTransitionPending) return;
  const player = controller.getState();
  const cell = player.cell ?? dungeon.spawn;
  const room = roomLabelForCell(dungeon.rooms, cell);
  pendingExploreRoom = room;
  pendingExploreExtra = { ...pendingExploreExtra, ...extra };

  if (exploreFlushTimer) return;
  exploreFlushTimer = setTimeout(() => flushDomainExplore(), 350);
}

async function beginAuthorityRunTransition(): Promise<boolean> {
  if (runTransitionPending) {
    setStatus("A run change is already in progress.");
    return false;
  }
  runTransitionPending = true;
  if (exploreFlushTimer) flushDomainExplore(true);
  const drained = await domainBridge.beginRunTransition();
  if (drained) return true;
  domainBridge.cancelRunTransition();
  runTransitionPending = false;
  setStatus("Run change blocked by an unsynced dungeon. Use PUSH TO SERVER, then retry.");
  return false;
}

function bindAuthorityRunTransition(runId: string): void {
  if (!domainBridge.completeRunTransition(runId)) {
    throw new Error(`Cannot bind dungeon run to server run ${runId}.`);
  }
}

/** Yield to the event loop, then paint one frame so the load cover stays alive. */
function yieldMapLoadFrame(): Promise<void> {
  return yieldToEventLoop().then(() => waitAnimationFrames(1));
}

function yieldToEventLoop(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof scheduler?.yield === "function") return scheduler.yield();
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function publishMapLoadTelemetry(metrics: {
  seed: string;
  clearToReadyMs: number;
  worldBuildMs: number;
  atmosphereMs: number;
  rooms: number;
  floorCells: number;
  props: number;
  geometries: number;
  textures: number;
  programs: number;
  residentFloorCount: number;
}): void {
  const dataset = elements.scene.dataset;
  dataset.mapLoadMs = String(Math.round(metrics.clearToReadyMs));
  dataset.mapLoadWorldMs = String(Math.round(metrics.worldBuildMs));
  dataset.mapLoadAtmosphereMs = String(Math.round(metrics.atmosphereMs));
  dataset.mapLoadRooms = String(metrics.rooms);
  dataset.mapLoadFloorCells = String(metrics.floorCells);
  dataset.mapLoadProps = String(metrics.props);
  dataset.mapLoadGeometries = String(metrics.geometries);
  dataset.mapLoadTextures = String(metrics.textures);
  dataset.mapLoadPrograms = String(metrics.programs);
  dataset.residentFloorCount = String(metrics.residentFloorCount);
  if (localDevTools || launchConfig.performanceAudit) {
    console.info("[map-load]", metrics);
  }
}

function publishDungeonLoadTrace(snapshot: DungeonLoadTraceSnapshot): void {
  const dataset = elements.scene.dataset;
  dataset.dungeonLoadId = snapshot.loadId;
  dataset.dungeonLoadState = snapshot.terminal;
  dataset.dungeonLoadTerminal = snapshot.terminal;
  dataset.dungeonLoadTrace = JSON.stringify(snapshot);
  if (snapshot.warmupWaitMs !== null) {
    dataset.warmupWaitMs = String(Math.round(snapshot.warmupWaitMs));
  } else {
    delete dataset.warmupWaitMs;
  }
  if (snapshot.warmupWorkMs !== null) {
    dataset.warmupWorkMs = String(Math.round(snapshot.warmupWorkMs));
  } else {
    delete dataset.warmupWorkMs;
  }
  console.info("[dungeon-load]", {
    ...snapshot,
    rendererInitMs: Math.round(rendererInitDurationMs),
    requestedRenderer: renderCaps.requestedRenderer,
    backend: playRendererHandle.backend,
    backendName: readPlayRendererBackendName(playRendererHandle),
  });
}

function clearRendererWarmupTrace(trace: DungeonLoadTrace): void {
  if (rendererWarmupTrace === trace) rendererWarmupTrace = undefined;
}

function clearActiveRunIntroTrace(trace: DungeonLoadTrace): void {
  if (activeRunIntroTrace === trace) activeRunIntroTrace = undefined;
}

function openDungeonLoadTrace(): DungeonLoadTrace {
  const previous = dungeonLoadTraces.active();
  const { trace, superseded } = dungeonLoadTraces.open();
  if (previous) {
    clearRendererWarmupTrace(previous);
    clearActiveRunIntroTrace(previous);
  }
  if (superseded) console.info("[dungeon-load]", superseded);
  const dataset = elements.scene.dataset;
  dataset.dungeonLoadId = trace.loadId;
  dataset.dungeonLoadState = "active";
  delete dataset.dungeonLoadTerminal;
  delete dataset.dungeonLoadTrace;
  return trace;
}

function finishDungeonLoadTrace(
  trace: DungeonLoadTrace | undefined,
  terminal: DungeonLoadTerminal,
  detail?: string,
): void {
  if (!trace) return;
  const snapshot = dungeonLoadTraces.finish(trace, terminal, detail);
  if (!snapshot) return;
  clearRendererWarmupTrace(trace);
  clearActiveRunIntroTrace(trace);
  publishDungeonLoadTrace(snapshot);
}

function markDungeonLoadInputReady(trace: DungeonLoadTrace | undefined): void {
  if (!trace) return;
  const snapshot = dungeonLoadTraces.complete(trace);
  if (!snapshot) return;
  clearRendererWarmupTrace(trace);
  clearActiveRunIntroTrace(trace);
  publishDungeonLoadTrace(snapshot);
}

function markCurrentRendererWarmupInputReady(): void {
  const trace = rendererWarmupTrace;
  if (trace) markDungeonLoadInputReady(trace);
}

function supersedeActiveDungeonLoadTrace(detail: string): void {
  const trace = dungeonLoadTraces.active();
  if (trace) finishDungeonLoadTrace(trace, "superseded", detail);
}

async function activateDungeon(
  nextDungeon: DungeonData,
  message: string,
  params: DungeonParams,
  options: {
    persistBuild?: boolean;
    restore?: RunResumeActivationPlan;
  } = {},
  trace?: DungeonLoadTrace,
): Promise<DungeonRuntimeState> {
  if (trace && !dungeonLoadTraces.isActive(trace)) return getRuntimeState();
  const persistBuild = options.persistBuild ?? true;
  if (persistBuild) {
    const captured = domainBridge.captureBuild({
      seed: nextDungeon.seed,
      topologySignature: nextDungeon.topologySignature,
      ...params,
    });
    if (!captured.ok) {
      const error = new Error(`Dungeon build rejected: ${captured.error.message}`);
      setStatus(error.message);
      throw error;
    }
  }
  // Parent covers (intro and rebuildDungeonCovered) own reveal.
  // Never self-own a cover-and-wait here: that deadlocked first-map loads when
  // the warmup rAF and the waiter both stalled behind the same fade.
  // Only re-show the spinner while a black cover is already up for a real build.
  if (isMapLoadCovered()) setSceneLoaderVisible(true);
  const warmupSequence = beginRendererWarmup();
  const loadStartedAt = performance.now();
  const yieldIfCovered = async (): Promise<void> => {
    if (isMapLoadCovered()) await yieldMapLoadFrame();
  };

  dungeon = nextDungeon;
  forgePreviewDungeon = nextDungeon.forge ? nextDungeon : null;
  // Forge maps never rank, even if the session started as campaign by mistake.
  setRunSource(runSource, Boolean(nextDungeon.forge));
  // Scene graph changed — force the next materials inventory to rescan.
  rendererInspector.invalidate();
  elements.seed.value = nextDungeon.seed;
  launchHistory.replace({ seed: nextDungeon.seed });
  if (!options.restore) floorExploration.start(nextDungeon, nextDungeon.spawn);
  const mood = applyDungeonMood(nextDungeon);
  applyAtmosphereFromParams();
  // Dispose previous world, optionally yield under an existing cover so GC can
  // reclaim, then build the next floor. No yield without a cover — that flashed
  // empty frames and could stall the first New Game path.
  const worldStartedAt = performance.now();
  const stack =
    campaignFloorSet && campaignFloorSet.count > 1 ? campaignFloorSet.allFloors() : undefined;
  let state = await playRuntime.loadWithYield(
    { dungeon, mood, stack, loadTrace: trace },
    yieldIfCovered,
  );
  if (trace && !dungeonLoadTraces.isActive(trace)) return getRuntimeState();
  const worldBuildMs = performance.now() - worldStartedAt;
  // Only re-upload textures whose sampling filters actually changed.
  trace?.begin("texturePolicy");
  try {
    textureRegistry.setSmoothing(userSettings.textureSmoothing);
  } finally {
    trace?.end("texturePolicy");
  }
  runHud.status.reset();
  syncBiomeEvent();
  controller.setSurfaceMovement(1, 1);
  controller.setControlMods({});
  runHud.clearHazard();
  elements.damage.dataset.kind = "enemy";
  elements.healthOrb.dataset.damageKind = "enemy";
  runHud.resetTimer();
  runHud.syncTimer();
  trace?.begin("atmosphere");
  const atmosphereStartedAt = performance.now();
  try {
    atmosphere.setDungeon(dungeon, mood);
  } finally {
    trace?.end("atmosphere");
  }
  const atmosphereMs = performance.now() - atmosphereStartedAt;
  await yieldIfCovered();
  if (trace && !dungeonLoadTraces.isActive(trace)) return getRuntimeState();
  controller.setDungeon(dungeon);
  controller.setBlockedCells([]);
  trace?.begin("colliderIndex");
  try {
    controller.setSolidColliders(
      world.getSolidColliders(),
      world.getSupportHeightfields(),
      world.getSupportTreads(),
    );
  } finally {
    trace?.end("colliderIndex");
  }
  if (options.restore) {
    applyRunResumePlan(options.restore);
    const restoredPlayer = controller.getState().position;
    state = playRuntime.restore(
      options.restore.persistedSession,
      options.restore.runtimeProgress
        ? {
            ...options.restore.runtimeProgress,
            player: { x: restoredPlayer.x, z: restoredPlayer.z },
          }
        : undefined,
    );
  }
  if (options.restore?.playerPose) syncDomainExplore();
  controller.setEnabled(canEnablePlayController());
  setEditorSurfaceStatus(
    "runtime",
    `PLAY MAP · FLOOR ${nextDungeon.floor?.number ?? 1}/${nextDungeon.floor?.count ?? 1} · ${nextDungeon.stats.roomCount} ROOMS · ${nextDungeon.stats.loopCount} LOOPS`,
    "ready",
  );
  elements.shell.dataset.ready = "true";
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.relic = String(state.quest.portalOpen);
  elements.shell.dataset.stones = String(state.quest.stonesFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  elements.editorCell.textContent = `SPAWN ${formatCell(dungeon.spawn)}`;
  damageTimer = 0;
  combatFeedback.reset();
  encounterHud.sync(null);
  resetVitalsHud();
  updateStaminaHud(1, false, false);
  playView.reset();
  runHud.resetQuest(state.quest.portalOpen);
  if (persistBuild) {
    domainBridge.setEngineMode(engineMode);
    syncDomainExplore();
  }
  if (state.runMode === "playing") closeEndOverlay();
  else showEndOverlay(state.runMode);
  updateResolve();
  runHud.syncStatus();
  updateObjective();
  // Intro objective: appears at run start, then fades so the scene stays clean.
  if (engineMode === "play" && state.runMode === "playing" && !state.quest.portalOpen) {
    showObjectiveBanner(COPY.objective.intro, "hunt", 3400, 1500);
  } else {
    clearObjectiveBannerTimers();
    elements.playObjective.hidden = true;
    elements.playObjective.classList.remove("is-visible", "is-fading");
  }
  updateReadout();
  toggleMap(mapExpanded);
  // Players never need profile/renderer telemetry in the pause strip.
  if (localDevTools) setStatus(message);
  else if (engineMode === "play") setStatus(COPY.status.enterPlay);
  else setStatus(message);
  publishMapLoadTelemetry({
    seed: nextDungeon.seed,
    clearToReadyMs: performance.now() - loadStartedAt,
    worldBuildMs,
    atmosphereMs,
    rooms: nextDungeon.stats.roomCount,
    floorCells: nextDungeon.stats.floorCount,
    props: world.stats.props,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.memory.programs ?? renderer.info.programs?.length ?? 0,
    residentFloorCount: campaignFloorSet?.count ?? nextDungeon.floor?.count ?? 1,
  });
  startRendererWarmup(warmupSequence, message, trace);
  if (persistBuild) {
    runHasStarted = true;
    domainBridge.syncSession(playRuntime.snapshot());
    localRunSave.schedule(0);
  }
  return getRuntimeState();
}

async function buildDungeon(
  seed = elements.seed.value,
  options: {
    persistBuild?: boolean;
    restore?: RunResumeActivationPlan;
    params?: Readonly<DungeonParams>;
    activeFloor?: number;
  } = {},
  trace?: DungeonLoadTrace,
): Promise<DungeonRuntimeState> {
  if (cancelRunIntroBeforeDirectDungeonBuild(trace)) return getRuntimeState();
  const loadTrace = trace ?? openDungeonLoadTrace();
  if (!dungeonLoadTraces.isActive(loadTrace)) return getRuntimeState();
  povPost.resetCrtHistory();
  const normalizedSeed = seed.trim() || makeSeed();
  try {
    const params = setGenerationParams(options.params ?? generationParams);
    const requestedCampaignMood =
      runSource === "campaign"
        ? (parseDungeonMoodId(options.restore?.generation.campaignBiomeId) ??
          forcedPlayMoodId ??
          parseDungeonMoodId(launchConfig.mood))
        : null;
    let generated: DungeonData;
    // Topology work does not clear the Three.js scene, so it can always yield.
    await yieldMapLoadFrame();
    loadTrace.begin("generation");
    try {
      const rootSeed = options.restore?.generation.seed ?? normalizedSeed;
      const activeFloor = Math.max(
        0,
        options.restore?.generation.activeFloor ?? options.activeFloor ?? 0,
      );
      if (runSource === "campaign" && requestedCampaignMood) {
        const floorCount = biomeCampaignFloorCount(requestedCampaignMood);
        const result = await generateDungeonBuildWithYield(
          {
            seed: rootSeed,
            params,
            floorCount,
            activeFloor,
          },
          yieldMapLoadFrame,
        );
        campaignFloorSet = result.floorSet;
        generated = result.dungeon;
      } else {
        const first = await generateDungeonBuildWithYield(
          { seed: rootSeed, params },
          yieldMapLoadFrame,
        );
        generated = first.dungeon;
        if (runSource === "campaign" && !generated.forge) {
          const moodId = resolveActiveMood(generated).id;
          const floorCount = biomeCampaignFloorCount(moodId);
          const result = await generateDungeonBuildWithYield(
            {
              seed: rootSeed,
              params,
              floorCount,
              activeFloor,
              initialFloor: generated,
            },
            yieldMapLoadFrame,
          );
          campaignFloorSet = result.floorSet;
          generated = result.dungeon;
        } else {
          campaignFloorSet = null;
        }
      }
    } finally {
      loadTrace.end("generation");
    }
    const mood = resolveActiveMood(generated);
    const statusMessage = localDevTools
      ? COPY.status.generation(params.profile, mood.label)
      : COPY.status.generationPlayer(mood.label);
    return await activateDungeon(generated, statusMessage, params, options, loadTrace);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate the dungeon.";
    finishDungeonLoadTrace(loadTrace, "error", message);
    setEditorSurfaceStatus("runtime", "PLAY MAP · GENERATION FAILED", "error");
    setStatus(message);
    throw error;
  }
}

function setEditorSurface(
  nextSurface: "runtime" | "forge",
  options: { loadEditor?: boolean } = {},
): void {
  editorSurface = nextSurface;
  renderEditorSurfaceStatus();
  elements.editorRuntimeSurface.hidden = nextSurface !== "runtime";
  elements.editorForgeSurface.hidden = nextSurface !== "forge";
  elements.editorViewButtons.forEach((button) => {
    const active = button.dataset.editorView === nextSurface;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  if (nextSurface === "forge" && engineMode !== "play") {
    void forgeFrameClient.ensureLoaded({
      presentation: isRunIntroActive(),
      timeoutMs: 8_000,
    });
  }
  const visible = nextSurface === "forge" && (engineMode === "editor" || isRunIntroActive());
  forgeFrameClient.setVisible(visible);
  if (
    nextSurface === "runtime" &&
    engineMode !== "play" &&
    options.loadEditor !== false &&
    Boolean(elements.shell.dataset.engineMode)
  ) {
    const editorDungeon = forgePreviewDungeon ?? dungeon;
    if (editorDungeon) editorView.setDungeon(editorDungeon, resolveActiveMood(editorDungeon));
    editorView.setDebug(engineMode === "debug");
    void editorView.ensureLoaded().then(() => editorView.redraw());
  }
}

function applyForgeDungeon(): void {
  if (!forgeIntake) return;
  void (async () => {
    if (!forgeIntake) return;
    const trace = openDungeonLoadTrace();
    try {
      const imported = forgePreviewDungeon ?? forgeIntake.dungeon;
      const { params } = forgeIntake;
      setGenerationParams(params);
      syncCreationForm(params);
      const mood = resolveActiveMood(imported);
      setRunSource("custom", true);
      await activateDungeon(
        imported,
        `${imported.forge?.name ?? "Dungeon Creation"} · ${mood.label} ready to play.`,
        params,
        {},
        trace,
      );
      setContinueCandidate(null, "Imported Forge maps are session-only.");
      setEngineMode("play");
      showPickupFeedback(COPY.status.forgeLoaded);
      playCue("forge");
      setStatus("Forge map ready. Continue is unavailable for imported maps.");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not load the Dungeon Creation map.";
      finishDungeonLoadTrace(trace, "error", message);
      setEditorSurfaceStatus("forge", message.toUpperCase(), "error");
      setStatus(message);
    }
  })();
}

function selectEditorSpawn(cell: { x: number; y: number }): void {
  if (!dungeon || engineMode !== "editor") return;
  if (forgePreviewDungeon && forgePreviewDungeon !== dungeon) {
    forgePreviewDungeon = setDungeonSpawn(forgePreviewDungeon, cell);
    const previewMood = resolveActiveMood(forgePreviewDungeon);
    editorView.setDungeon(forgePreviewDungeon, previewMood);
    editorView.setSpawn(cell);
    elements.editorCell.textContent = `SPAWN ${formatCell(cell)} · EXIT ${formatCell(
      forgePreviewDungeon.exit,
    )}`;
    elements.shell.dataset.spawn = `${cell.x},${cell.y}`;
    setStatus(`Generated-map spawn set to ${formatCell(cell)}.`);
    playCue("spawn");
    flash();
    return;
  }
  supersedeActiveDungeonLoadTrace("Editor spawn swap replaced the pending dungeon load.");
  const warmupSequence = beginRendererWarmup();
  dungeon = setDungeonSpawn(dungeon, cell);
  const mood = applyDungeonMood(dungeon);
  applyAtmosphereFromParams();
  const state = playRuntime.load({
    dungeon,
    mood,
    persisted: playRuntime.snapshot(),
  });
  textureRegistry.setSmoothing(userSettings.textureSmoothing);
  runHud.status.reset();
  runHud.resetTimer();
  atmosphere.setDungeon(dungeon, mood);
  controller.setDungeon(dungeon);
  controller.setBlockedCells([]);
  controller.setSolidColliders(
    world.getSolidColliders(),
    world.getSupportHeightfields(),
    world.getSupportTreads(),
  );
  editorView.setDungeon(dungeon, mood);
  editorView.setSpawn(cell);
  elements.editorCell.textContent = `SPAWN ${formatCell(cell)} · EXIT ${formatCell(dungeon.exit)}`;
  elements.shell.dataset.spawn = `${cell.x},${cell.y}`;
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.relic = String(state.quest.portalOpen);
  elements.shell.dataset.stones = String(state.quest.stonesFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  runHud.resetQuest(state.quest.portalOpen);
  closeEndOverlay();
  updateResolve();
  updateObjective();
  runHud.syncTimer();
  runHud.syncStatus();
  updateReadout();
  drawMap();
  setStatus(`Spawn set to ${formatCell(cell)}. Exit was recalculated.`);
  startRendererWarmup(warmupSequence, `Spawn set to ${formatCell(cell)}.`);
  playCue("spawn");
  flash();
}

function setEngineMode(
  nextMode: EngineMode,
  options: {
    hydrate?: boolean;
    persist?: boolean;
    deferController?: boolean;
    loadEditor?: boolean;
  } = {},
): void {
  const initialized = Boolean(elements.shell.dataset.engineMode);
  if (engineMode === nextMode && initialized) {
    if (nextMode !== "play" && options.loadEditor !== false) {
      syncCreationForm(generationParams);
      setEditorSurface(editorSurface);
    }
    return;
  }
  engineMode = nextMode;
  pause.setDisplayLabOpen(false, false);
  // Apply the play DPR cap immediately; waiting for browser resize caused the
  // game to keep the editor-resolution render target.
  resize();
  const external = nextMode !== "play";
  elements.shell.dataset.engineMode = nextMode;
  syncThreeRenderLoop();
  // Keep the URL state aligned with editor, debug, and play modes.
  launchHistory.replace({ mode: nextMode });
  if (options.persist !== false) domainBridge.setEngineMode(nextMode);
  if (nextMode === "play" && options.hydrate !== false && localDevTools) {
    void (async () => {
      const hydrated = await domainBridge.hydrateFromAuthority();
      if (!hydrated) {
        return;
      }
      const localSeed = elements.seed.value.trim();
      if (shouldAdoptHydratedSeed(Boolean(dungeon), hydrated.seed, localSeed)) {
        applyDungeonDomainParams(hydrated.state);
        elements.seed.value = hydrated.seed;
        const restore = planRunResumeRestore(hydrated.state);
        await buildDungeon(hydrated.seed, {
          persistBuild: false,
          restore,
        });
        setStatus(COPY.status.hydrate(hydrated.seed));
      } else if (dungeon && hydrated.seed === localSeed) {
        applyPersistedRunSession(planRunResumeRestore(hydrated.state));
        setStatus("Server session restored for this dungeon.");
      } else if (hydrated.seed && hydrated.seed !== localSeed && dungeon) {
        setStatus(`Server seed ${hydrated.seed} (local map kept). Use SYNC RUNS to adopt.`);
      } else {
        setStatus("Server online · dungeon domain ready.");
      }
    })();
  } else if (localDevTools) {
    void domainBridge.probeAuthority();
  }
  elements.modeButtons.forEach((button) => {
    const active = button.dataset.engineMode === nextMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  controller.releasePointerLock();
  if (!options.deferController) {
    const inputEnabled = canEnablePlayController();
    controller.setEnabled(inputEnabled);
    if (inputEnabled) markCurrentRendererWarmupInputReady();
  }
  elements.editorWorkspace.hidden = !external;
  elements.debugPanel.hidden = nextMode !== "debug";
  // Creation/Debug: Map Tools only when local developer chrome is on.
  if (external) closeEditorToolDrawers();
  else setMapToolsOpen(false);
  elements.editorTitle.textContent = nextMode === "debug" ? "Graph and cells" : "Generated map";
  elements.debugMode.textContent = nextMode.toUpperCase();
  debugTelemetry.setActive(nextMode === "debug");
  if (nextMode !== "play") {
    syncCreationForm(generationParams);
    const editorDungeon = forgePreviewDungeon ?? dungeon;
    if (editorDungeon) editorView.setDungeon(editorDungeon, resolveActiveMood(editorDungeon));
    editorView.setDebug(nextMode === "debug");
  }
  if (nextMode === "debug") setEditorSurface("runtime", { loadEditor: options.loadEditor });
  else setEditorSurface(editorSurface, { loadEditor: options.loadEditor });
  // Play starts with options closed (minimal HUD). Creation/Debug keep tools docked.
  if (nextMode === "play") pause.setOpen(false);
  else pause.setOpen(false); // forces docked tools visible via engine mode CSS
  const runtimeState = playRuntime.state();
  if (runtimeState.runMode === "playing") closeEndOverlay();
  else showEndOverlay(runtimeState.runMode);
  audio.setPaused(nextMode !== "play" || (!controller.getState().locked && !pause.touchActive));
  setStatus(
    nextMode === "play"
      ? COPY.status.enterPlay
      : nextMode === "editor"
        ? "Creation mode. Generate the map or set spawn."
        : "Debug mode. Graph, rooms, and telemetry visible.",
  );
  // Entering play mid-session: replay intro if the hunt is still open.
  if (
    nextMode === "play" &&
    dungeon &&
    runtimeState.quest.isRunning &&
    !runtimeState.quest.portalOpen
  ) {
    showObjectiveBanner(COPY.objective.intro, "hunt", 3400, 1500);
  } else if (nextMode !== "play") {
    clearObjectiveBannerTimers();
    elements.playObjective.hidden = true;
    elements.playObjective.classList.remove("is-visible", "is-fading");
  }
  if (initialized) playCue("mode");
  flash();
  scheduleMinimapLayout();
  if (nextMode !== "play" && options.loadEditor !== false && editorSurface === "runtime") {
    void editorView.ensureLoaded().then(() => editorView.redraw());
  }
}

function toggleMap(forceExpanded = !mapExpanded): void {
  mapExpanded = forceExpanded;
  elements.mapPanel.classList.toggle("is-expanded", mapExpanded);
  elements.mapToggle.setAttribute("aria-expanded", String(mapExpanded));
  elements.mapToggle.textContent = "M";
  elements.mapToggle.setAttribute("aria-label", mapExpanded ? "Shrink map" : "Expand map");
  elements.mapToggle.title = mapExpanded ? "Shrink map (M)" : "Expand map (M)";
  scheduleMinimapLayout();
}

function makeSeed(): string {
  return mintCampaignSeed();
}

function makeProceduralSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  lastProceduralSeed = nextProceduralSeed(values[0] ?? 0, lastProceduralSeed);
  return lastProceduralSeed;
}

function queueNewProceduralSeed(): void {
  forgeFrameClient.setProceduralSeed(makeProceduralSeed());
}

function refreshMinimapViewport(): void {
  // Measure once here instead of on every minimap redraw (which fires on each
  // cell change). Called from resize() and at boot.
  const bounds = elements.minimap.getBoundingClientRect();
  minimapViewport.width = bounds.width;
  minimapViewport.height = bounds.height;
  minimapViewport.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
}

function scheduleMinimapLayout(): void {
  minimapLayout.schedule();
}

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  // Play draws the scene plus a full-screen lens pass. Keep its buffer at 1x
  // so a first run does not silently retain the editor's higher DPR.
  const dprCap = engineMode === "play" ? (width <= 760 ? 0.85 : 1) : width <= 760 ? 0.92 : 1.25;
  const dpr = resolveRenderPixelRatio(window.devicePixelRatio, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  povPost.setSize(width, height, dpr);
  scheduleMinimapLayout();
  if (engineMode !== "play") editorView.redraw();
}

export interface DungeonRuntimeState {
  id: "black-flag-dungeon-engine";
  ready: boolean;
  seed?: string;
  topologySignature?: string;
  spawn?: { x: number; y: number };
  exit?: { x: number; y: number };
  stats?: Record<string, number>;
  player?: ReturnType<FirstPersonController["getState"]>;
  exitReached?: boolean;
  hasRelic?: boolean;
  stonesFound?: number;
  timeFreezeRemaining?: number;
  luminousWardRemaining?: number;
  annihilationPulseRemaining?: number;
  cullBrandRemaining?: number;
  shotgunShells?: number;
  mirrorCurseRemaining?: number;
  spinCurseRemaining?: number;
  resolve?: number;
  mode?: "playing" | "dead" | "won";
  engineMode?: EngineMode;
  audioMuted?: boolean;
  crtEnabled?: boolean;
  difficulty?: Readonly<DifficultySnapshot>;
  renderer?: RendererDiagnostics;
  domain?: ReturnType<DomainBridge["getDungeon"]>;
  domainProjection?: ReturnType<DomainBridge["project"]>;
}

const rendererInspector = createRendererInspector({
  scene,
  renderer,
  webGlRenderer,
  frame: lastRenderSnapshot,
  frameMs: () => smoothedFrameMs,
  frameGaps: frameGapProfiler,
  performanceAudit: launchConfig.performanceAudit,
});

function publishPerformanceDiagnostics(now: number): void {
  if (!launchConfig.performanceAudit && engineMode !== "debug") return;
  if (now - lastPerformancePublish < 1000) return;
  const gaps = frameGapProfiler.snapshot();
  const dataset = elements.scene.dataset;
  dataset.perfSamples = String(gaps.samples);
  dataset.perfP50 = gaps.p50.toFixed(2);
  dataset.perfP95 = gaps.p95.toFixed(2);
  dataset.perfP99 = gaps.p99.toFixed(2);
  dataset.perfMax = gaps.max.toFixed(2);
  dataset.perfOver25 = String(gaps.over25);
  dataset.perfOver33 = String(gaps.over33);
  dataset.perfOver50 = String(gaps.over50);
  dataset.perfLongTasks = String(gaps.longTasks);
  dataset.perfLongestTask = gaps.longestTask.toFixed(2);
  dataset.renderCalls = String(lastRenderSnapshot.calls);
  dataset.renderTriangles = String(lastRenderSnapshot.triangles);
  dataset.renderPoints = String(lastRenderSnapshot.points);
  dataset.renderLines = String(lastRenderSnapshot.lines);
  dataset.renderGeometries = String(renderer.info.memory.geometries);
  dataset.renderTextures = String(renderer.info.memory.textures);
  dataset.renderPrograms = String(
    renderer.info.memory.programs ?? renderer.info.programs?.length ?? 0,
  );
  dataset.renderDpr = renderer.getPixelRatio().toFixed(2);
  dataset.worldLights = String(world.stats.lights);
  dataset.residentFloorCount = String(campaignFloorSet?.count ?? dungeon?.floor?.count ?? 1);
  const inventoryLoadId = dataset.dungeonLoadId ?? "no-load";
  if (launchConfig.performanceAudit && dataset.renderInventoryLoadId !== inventoryLoadId) {
    dataset.renderInventory = JSON.stringify(collectVisibleRenderInventory(scene, camera));
    dataset.renderInventoryLoadId = inventoryLoadId;
  }
  lastPerformancePublish = now;
}

function getRuntimeState(): DungeonRuntimeState {
  if (!dungeon) {
    return {
      id: "black-flag-dungeon-engine",
      ready: false,
      renderer: rendererInspector.snapshot(),
      domain: domainBridge.getDungeon(),
      domainProjection: domainBridge.project(),
    };
  }
  const state = playRuntime.state();
  return {
    id: "black-flag-dungeon-engine",
    ready: renderWarmupReady,
    seed: dungeon.seed,
    topologySignature: dungeon.topologySignature,
    spawn: { ...dungeon.spawn },
    exit: { ...dungeon.exit },
    stats: { ...dungeon.stats, ...world.stats },
    player: controller.getState(),
    exitReached: state.exitReached,
    hasRelic: state.quest.portalOpen,
    stonesFound: state.quest.stonesFound,
    timeFreezeRemaining: Number(world.timeFreezeRemaining.toFixed(2)),
    luminousWardRemaining: Number(world.luminousWardRemaining.toFixed(2)),
    annihilationPulseRemaining: Number(world.annihilationPulseRemaining.toFixed(2)),
    cullBrandRemaining: Number(world.cullBrandRemaining.toFixed(2)),
    shotgunShells: world.shotgunShells,
    mirrorCurseRemaining: Number(world.mirrorCurseRemaining.toFixed(2)),
    spinCurseRemaining: Number(world.spinCurseRemaining.toFixed(2)),
    resolve: Number(state.resolve.toFixed(1)),
    mode: state.runMode,
    engineMode,
    audioMuted: audio.isMuted,
    crtEnabled: displayLab.crtEnabled,
    difficulty: { ...world.getDifficultyState() },
    renderer: rendererInspector.snapshot(),
    domain: domainBridge.getDungeon(),
    domainProjection: domainBridge.project(),
  };
}

elements.generationForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!localDevTools) {
    setStatus("Map tools are only available in local development.");
    return;
  }
  setRunSource("custom", false);
  const params = captureEditorParams();
  void rebuildDungeonCovered(async () => {
    await buildDungeon(elements.seed.value, { params });
    playCue("forge");
  });
});
function scheduleEditorRegeneration(): void {
  if (!localDevTools || engineMode === "play") return;
  void audio.unlock();
  window.clearTimeout(regenerateTimer);
  const params = setGenerationParams({
    ...generationParams,
    profile: "custom",
  });
  setEditorSurfaceStatus("runtime", "PLAY MAP · UPDATING", "updating");
  regenerateTimer = window.setTimeout(() => {
    elements.profileSelect.value = "custom";
    setRunSource("custom", false);
    void buildDungeon(elements.seed.value, { params }).then(() => {
      audio.play("forge");
    });
  }, 280);
}
function bindRange(
  input: HTMLInputElement,
  label: HTMLOutputElement,
  suffix = "",
  onInput?: () => void,
): void {
  input.addEventListener("input", () => {
    label.value = suffix ? `${input.value}${suffix}` : input.value;
    captureEditorParams();
    onInput?.();
    scheduleEditorRegeneration();
  });
}
bindRange(elements.roomCount, elements.roomCountLabel);
bindRange(elements.loopRate, elements.loopRateLabel, "%");
bindRange(elements.mapWidth, elements.mapWidthLabel);
bindRange(elements.mapHeight, elements.mapHeightLabel);
bindRange(elements.minRoom, elements.minRoomLabel);
bindRange(elements.maxRoom, elements.maxRoomLabel);
bindRange(elements.corridorRadius, elements.corridorLabel);
bindRange(elements.roomPadding, elements.paddingLabel);
bindRange(elements.decorDensity, elements.decorDensityLabel, "%", applyAtmosphereFromParams);
elements.enemyDensity.addEventListener("input", () => {
  captureEditorParams();
  syncDifficultyLabel();
  applyAtmosphereFromParams();
  scheduleEditorRegeneration();
});
bindRange(elements.lightLevel, elements.lightLevelLabel, "%", applyAtmosphereFromParams);
elements.profileSelect.addEventListener("change", () => {
  const id = elements.profileSelect.value as DungeonPresetId;
  if (id in DUNGEON_PRESETS) {
    const params = setGenerationParams(DUNGEON_PRESETS[id]);
    syncCreationForm(params);
    scheduleEditorRegeneration();
  } else {
    pushParamsToDomain(captureEditorParams());
  }
});
elements.presetButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (!localDevTools) return;
    const id = button.dataset.dungeonPreset as DungeonPresetId;
    const preset = DUNGEON_PRESETS[id];
    if (!preset) return;
    const params = setGenerationParams(preset);
    syncCreationForm(params);
    setRunSource("custom", false);
    void rebuildDungeonCovered(async () => {
      await buildDungeon(elements.seed.value, { params });
      playCue("forge");
      setStatus(`Preset ${id} applied and regenerated.`);
    });
  });
});
elements.cameraSensitivity.addEventListener("input", applyCameraSettings);
elements.cameraMotion.addEventListener("input", applyCameraSettings);
elements.reroll.addEventListener("click", () => {
  if (!localDevTools) return;
  elements.seed.value = makeSeed();
  setRunSource("custom", false);
  void rebuildDungeonCovered(async () => {
    await buildDungeon(elements.seed.value, { params: generationParams });
    playCue("forge");
  });
});
elements.pushServer.addEventListener("click", () => {
  if (!localDevTools) {
    setStatus("Map tools are only available in local development.");
    return;
  }
  if (!pushParamsToDomain(captureEditorParams())) return;
  const seeded = domainBridge.setSeed(elements.seed.value.trim() || "CAMPAIGN-17");
  if (!seeded.ok) {
    setStatus(`Server push rejected: ${seeded.error.message}`);
    return;
  }
  const reconciliationQueued = domainBridge.reconcileRemote();
  void domainBridge.probeAuthority().then((ok) => {
    setStatus(
      ok && reconciliationQueued
        ? "Server sync queued with the current dungeon snapshot."
        : ok
          ? COPY.status.pushOk
          : COPY.status.pushOffline,
    );
    void refreshRunSelect();
  });
});
elements.runRefresh.addEventListener("click", () => {
  if (!localDevTools) return;
  void refreshRunSelect();
});
elements.runNew.addEventListener("click", () => {
  void (async () => {
    if (!localDevTools) {
      setStatus("Server runs are only available in local development.");
      return;
    }
    const online = await domainBridge.probeAuthority();
    if (!online) {
      setStatus("Cannot create run: server offline.");
      return;
    }
    if (!(await beginAuthorityRunTransition())) return;
    const seed = elements.seed.value.trim() || makeSeed();
    try {
      const created = await authority.createRun({
        seed,
        label: `dungeon-${seed.slice(0, 12)}`,
      });
      bindAuthorityRunTransition(created.run.id);
      elements.seed.value = created.run.seed;
      await buildDungeon(created.run.seed);
      runTransitionPending = false;
      await refreshRunSelect();
      setStatus(`New run ${created.activeRunId}`);
      playCue("forge");
    } catch (error) {
      domainBridge.cancelRunTransition();
      runTransitionPending = false;
      setStatus(`Create run failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  })();
});
elements.runSelect.addEventListener("change", () => {
  const runId = elements.runSelect.value;
  if (!runId || !localDevTools) return;
  void (async () => {
    try {
      if (!(await beginAuthorityRunTransition())) return;
      const activated = await authority.activateRun(runId);
      bindAuthorityRunTransition(activated.run.id);
      const hydrated = await domainBridge.hydrateFromAuthority();
      if (hydrated) {
        const d = hydrated.state;
        applyDungeonDomainParams(d);
        elements.seed.value = hydrated.seed;
        await buildDungeon(hydrated.seed, {
          persistBuild: false,
          restore: planRunResumeRestore(d),
        });
        setStatus(`Active run ${runId} · seed ${hydrated.seed}`);
      } else {
        setStatus(`Active run ${runId}; dungeon hydrate did not complete.`);
      }
      runTransitionPending = false;
      await refreshRunSelect();
    } catch (err) {
      domainBridge.cancelRunTransition();
      runTransitionPending = false;
      setStatus(`Activate run failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  })();
});
elements.welcomeNew.addEventListener("click", () => {
  void audio.unlock();
  showBiomePicker();
});
elements.leaderboardRetry.addEventListener("click", () => {
  if (!elements.leaderboardRetry.disabled) void refreshLeaderboard();
});
elements.welcomeHallToggle.addEventListener("click", () => {
  const expanded = !elements.welcomeLeaderboard.classList.contains("is-expanded");
  elements.welcomeLeaderboard.classList.toggle("is-expanded", expanded);
  elements.welcomeHallToggle.setAttribute("aria-expanded", String(expanded));
  const label = elements.welcomeHallToggle.firstElementChild;
  const arrow = elements.welcomeHallToggle.lastElementChild;
  if (label) label.textContent = expanded ? "HIDE HALL" : "VIEW HALL";
  if (arrow) arrow.textContent = expanded ? "↑" : "→";
  syncWelcomeMusic();
});
elements.welcomeProfileEdit.addEventListener("click", () => {
  showPlayerProfileEditor(false);
});
elements.welcomeProfileBack.addEventListener("click", () => {
  showWelcomeHome();
  window.requestAnimationFrame(() => elements.welcomeProfileEdit.focus());
});
elements.welcomeProfileName.addEventListener("input", () => {
  elements.welcomeProfileName.removeAttribute("aria-invalid");
  elements.welcomeProfileStatus.textContent = "";
});
elements.welcomeProfile.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || elements.welcomeProfileBack.hidden) return;
  event.preventDefault();
  event.stopPropagation();
  showWelcomeHome();
  elements.welcomeProfileEdit.focus();
});
elements.welcomeProfileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const startingNewGame = playerProfile === null;
  if (!persistPlayerIdentity(elements.welcomeProfileName.value, profileAvatarDraft)) {
    elements.welcomeProfileName.focus();
    return;
  }
  if (startingNewGame) {
    void audio.unlock();
    showBiomePicker();
  } else {
    elements.welcomeProfileStatus.textContent = "Player saved.";
    showWelcomeHome();
    window.requestAnimationFrame(() => elements.welcomeProfileEdit.focus());
  }
});
elements.biomePickerBack.addEventListener("click", () => {
  showWelcomeHome();
  window.requestAnimationFrame(() => elements.welcomeNew.focus());
});
elements.welcomeContinue.addEventListener("click", () => {
  void (async () => {
    const save = readLocalRunSave();
    const validSave = canContinueLocalRun(save) ? save : null;
    const state = validSave?.state ?? continueDomainState;
    if (!state) return;

    void audio.unlock();
    setWelcomeTransitionBusy(true, COPY.status.restoringDungeon);
    await setSceneFadeOpaque(true, { instant: true, showLoader: true });
    // Two frames guarantee the busy cover is painted before generation work.
    await waitAnimationFrames(2);
    try {
      setRunSource(runSourceFromLocalSave(validSave), false);
      applyDungeonDomainParams(state);
      const restore = planRunResumeRestore(state, validSave?.resume);
      forcedPlayMoodId = parseDungeonMoodId(restore.generation.campaignBiomeId);
      elements.seed.value = restore.generation.seed;
      await buildDungeon(restore.generation.seed, {
        persistBuild: true,
        restore,
      });
      await waitForRendererWarmup(10_000);
      runHasStarted = true;
      setWelcomeTransitionBusy(false);
      setWelcomeOpen(false);
      setEngineMode("play", { hydrate: false });
      await setSceneFadeOpaque(false, { durationMs: 240 });
      localRunSave.schedule(0);
      setStatus(`Continued run · seed ${state.seed}. Click the scene to look.`);
    } catch (error) {
      console.warn("Could not restore saved dungeon", error);
      setWelcomeTransitionBusy(false, "Could not restore this run. Try again or start a new game.");
      await setSceneFadeOpaque(false, { instant: true });
    }
  })();
});
elements.welcomeCustom.addEventListener("click", () => {
  void (async () => {
    void audio.unlock();
    setWelcomeTransitionBusy(true, COPY.status.creatingCustomDungeon);
    await setSceneFadeOpaque(true, { instant: true, showLoader: true });
    // Keep feedback visible even when procedural generation takes more than one frame.
    await waitAnimationFrames(2);
    try {
      forcedPlayMoodId = null;
      setRunSource("custom", false);
      const freshSeed = makeSeed();
      queueNewProceduralSeed();
      elements.seed.value = freshSeed;
      await buildDungeon(freshSeed);
      setWelcomeTransitionBusy(false);
      setWelcomeOpen(false);
      setEngineMode("editor", { hydrate: false, loadEditor: false });
      setEditorSurface("forge");
      await setSceneFadeOpaque(false, { durationMs: 240 });
      setStatus("Custom run · practice only. Create a dungeon, then select PLAY.");
    } catch (error) {
      console.warn("Could not create custom dungeon", error);
      setWelcomeTransitionBusy(false, "Could not create a custom dungeon. Try again.");
      await setSceneFadeOpaque(false, { instant: true });
    }
  })();
});
elements.optionsResume.addEventListener("click", () => pause.resume());
elements.optionsSettings.addEventListener("click", () => {
  pause.setPane("settings");
});
elements.optionsSettingsBack.addEventListener("click", () => {
  pause.setPane("menu");
});
elements.optionsRestart.addEventListener("click", () => {
  restartCurrentMap();
});
elements.optionsHome.addEventListener("click", () => {
  returnToMainScreen();
});
elements.optionsMenu.querySelectorAll("[data-options-dismiss]").forEach((node) => {
  node.addEventListener("click", () => {
    if (engineMode === "play") pause.resume();
  });
});
elements.mapToggle.addEventListener("click", () => toggleMap());
elements.modeButtons.forEach((button) =>
  button.addEventListener("click", () => {
    const nextMode = button.dataset.engineMode;
    if (isEngineMode(nextMode)) setEngineMode(nextMode);
  }),
);
elements.editorViewButtons.forEach((button) =>
  button.addEventListener("click", () => {
    if (button.dataset.editorView === "forge") setEditorSurface("forge");
    else setEditorSurface("runtime");
  }),
);
elements.forgeApply.addEventListener("click", applyForgeDungeon);
forgeFrameClient.onLoaded(() => {
  if (forgeIntake) return;
  setEditorSurfaceStatus("forge", "DUNGEON CREATION · BUILDING", "loading");
});
forgeFrameClient.onTrustedMessage((data) => {
  const intake = parseForgeDungeonMessage(data);
  if (intake.kind === "ignored") return;
  if (intake.kind === "rejected") {
    forgeIntake = null;
    forgePreviewDungeon = null;
    elements.forgeApply.disabled = true;
    if (dungeon) editorView.setDungeon(dungeon, resolveActiveMood(dungeon));
    setEditorSurfaceStatus("forge", intake.error.message.toUpperCase(), "error");
    setEditorSurfaceStatus("runtime", "MAP PREVIEW · INVALID", "error");
    return;
  }
  try {
    const { dungeon: imported, params } = intake.value;
    forgeIntake = intake.value;
    forgePreviewDungeon = imported;
    const mood = resolveActiveMood(imported);
    editorView.setDungeon(imported, mood);
    const theme = (imported.forge?.themeKey ?? params.profile).toUpperCase();
    setEditorSurfaceStatus(
      "forge",
      `${(imported.forge?.name ?? "Dungeon Creation").toUpperCase()} · ${imported.stats.roomCount} ROOMS · ${theme}`,
      "ready",
    );
    setEditorSurfaceStatus(
      "runtime",
      `MAP PREVIEW · ${imported.stats.roomCount} ROOMS · ${imported.stats.loopCount} LOOPS`,
      "ready",
    );
    elements.forgeApply.disabled = false;
  } catch (error) {
    forgeIntake = null;
    forgePreviewDungeon = null;
    elements.forgeApply.disabled = true;
    if (dungeon) editorView.setDungeon(dungeon, resolveActiveMood(dungeon));
    const message =
      error instanceof Error ? error.message : "Dungeon Creation preview could not be validated.";
    setEditorSurfaceStatus("forge", message.toUpperCase(), "error");
    setEditorSurfaceStatus("runtime", "MAP PREVIEW · INVALID", "error");
  }
});

function updateUserSettings(patch: Partial<UserSettings>): void {
  userSettings = { ...userSettings, ...patch };
  if (!writeUserSettings(userSettings)) {
    setStatus("Could not save settings.");
  }
}

function syncVolumeControl(
  input: HTMLInputElement,
  output: HTMLOutputElement,
  value: number,
): void {
  const percent = Math.round(value * 100);
  input.value = String(percent);
  output.value = `${percent}%`;
}

function syncTextureSmoothingUi(): void {
  setToggleValue(elements.textureSmoothingToggle, userSettings.textureSmoothing, "ON", "OFF");
  elements.textureSmoothingToggle.title = userSettings.textureSmoothing
    ? "Use crisp texture filtering"
    : "Use smooth texture filtering";
}

function syncLookSensitivityUi(): void {
  const percent = Math.round(userSettings.lookSensitivity * 100);
  elements.lookSensitivity.value = String(percent);
  elements.lookSensitivityValue.value = `${percent}%`;
}

function applyLookSensitivityInput(): void {
  const lookSensitivity = Math.max(
    0.5,
    Math.min(1.5, Number(elements.lookSensitivity.value) / 100),
  );
  controller.setLookFeelScale(lookSensitivity);
  updateUserSettings({ lookSensitivity });
  syncLookSensitivityUi();
}

function applyVolumeInputs(): void {
  const musicVolume = Number(elements.musicVolume.value) / 100;
  const effectsVolume = Number(elements.effectsVolume.value) / 100;
  audio.setMusicVolume(musicVolume);
  audio.setEffectsVolume(effectsVolume);
  updateUserSettings({ musicVolume, effectsVolume });
  syncVolumeControl(elements.musicVolume, elements.musicVolumeValue, musicVolume);
  syncVolumeControl(elements.effectsVolume, elements.effectsVolumeValue, effectsVolume);
}

function syncAudioToggleUi(): void {
  const muted = audio.isMuted;
  setToggleValue(elements.audioToggle, !muted, COPY.hud.audioOn, COPY.hud.mute);
  elements.audioToggle.title = muted ? "Unmute all audio" : "Mute all audio";
}

elements.audioToggle.addEventListener("click", () => {
  void audio.unlock().then(() => {
    const muted = audio.toggleMuted();
    updateUserSettings({ audioMuted: muted });
    syncAudioToggleUi();
    setStatus(muted ? "Audio off." : "Audio on.");
  });
});
function onMusicToggleClick(): void {
  void audio.unlock().then(() => {
    // Skip the extra click — pointerdown handler already fired uiToggle.
    setMusicMutedPreference(!audio.isMusicMuted, { playClick: false });
  });
}
elements.musicToggle.addEventListener("click", onMusicToggleClick);
elements.welcomeMusicToggle.addEventListener("click", onMusicToggleClick);
elements.musicVolume.addEventListener("input", applyVolumeInputs);
elements.effectsVolume.addEventListener("input", applyVolumeInputs);
elements.lookSensitivity.addEventListener("input", applyLookSensitivityInput);
elements.effectsVolume.addEventListener("change", () => playCue("uiTick"));
elements.textureSmoothingToggle.addEventListener("click", () => {
  const textureSmoothing = !userSettings.textureSmoothing;
  updateUserSettings({ textureSmoothing });
  textureRegistry.setSmoothing(textureSmoothing);
  const textureCount = textureRegistry.diagnostics().registered;
  syncTextureSmoothingUi();
  setStatus(`Texture smoothing ${textureSmoothing ? "on" : "off"} · ${textureCount} textures.`);
});
syncAudioToggleUi();
syncVolumeControl(elements.musicVolume, elements.musicVolumeValue, userSettings.musicVolume);
syncVolumeControl(elements.effectsVolume, elements.effectsVolumeValue, userSettings.effectsVolume);
syncLookSensitivityUi();
syncTextureSmoothingUi();

elements.retry.addEventListener("click", () => {
  void rebuildDungeonCovered(() => buildDungeon());
});
elements.newDungeon.addEventListener("click", () => {
  elements.seed.value = makeSeed();
  void rebuildDungeonCovered(() => buildDungeon());
});
elements.endHome.addEventListener("click", () => {
  returnToMainScreen();
});
elements.endNextBiome.addEventListener("click", () => {
  if (elements.endNextBiome.disabled) return;
  const biomeId = parseDungeonMoodId(elements.endNextBiome.dataset.biomeId);
  if (!biomeId) return;
  startNewGameWithBiome(biomeId);
});
bindPlayInput({
  audio,
  controller,
  pause,
  session: {
    get welcomeOpen() {
      return welcomeOpen;
    },
    get engineMode() {
      return engineMode;
    },
    get mapExpanded() {
      return mapExpanded;
    },
  },
  devTools: localDevTools,
  closeEditorToolDrawers,
  toggleMap,
  restartCurrentMap,
  rebuild: () => void rebuildDungeonCovered(() => buildDungeon()),
  setEngineMode: (mode) => setEngineMode(mode),
  setStatus: (text) => setStatus(text),
});

const minimapResizeObserver = new ResizeObserver(() => scheduleMinimapLayout());
minimapResizeObserver.observe(elements.minimap);
window.addEventListener("resize", resize);

async function descendFloor(): Promise<DungeonRuntimeState> {
  const result = domainBridge.descend();
  if (!result.ok) {
    setStatus(result.error.message);
    return getRuntimeState();
  }
  const nextSeed = domainBridge.getDungeon().seed;
  elements.seed.value = nextSeed;
  return buildDungeon(nextSeed);
}

const api: DungeonEngineApi = {
  id: "black-flag-dungeon-engine",
  get ready() {
    return Boolean(dungeon) && renderWarmupReady;
  },
  getState: getRuntimeState,
  reset(seed?: string) {
    return buildDungeon(seed ?? elements.seed.value);
  },
  primaryAction() {
    pause.setOpen(false);
    controller.requestPointerLock();
    return getRuntimeState();
  },
  toggleMap,
  setMode: setEngineMode,
  getDomain: () => domainBridge.getDungeon(),
  projectDomain: () => domainBridge.project(),
  descendFloor,
};

export interface DungeonEngineApi {
  readonly id: string;
  readonly ready: boolean;
  getState(): DungeonRuntimeState;
  reset(seed?: string): Promise<DungeonRuntimeState>;
  primaryAction(): DungeonRuntimeState;
  toggleMap(forceExpanded?: boolean): void;
  setMode(mode: EngineMode): void;
  getDomain(): ReturnType<DomainBridge["getDungeon"]>;
  projectDomain(): ReturnType<DomainBridge["project"]>;
  descendFloor(): Promise<DungeonRuntimeState>;
}

window.__BLACK_FLAG_DUNGEON_ENGINE__ = api;
window.__BLACK_FLAG_PROTOTYPE__ = api;
window.__THREE_GAME_DIAGNOSTICS__ = {
  getState: getRuntimeState,
  getDungeon: () => dungeon,
  getResidentFloorCount: () => campaignFloorSet?.count ?? 1,
  getRenderer: rendererInspector.snapshot,
  getScene: () => scene,
  getCamera: () => camera,
  getController: () => controller,
  getWorld: () => world,
  getAudio: () => audio.getLoadDiagnostics(),
  getLoop: getThreeLoopDiagnostics,
  resetFrameGaps(warmupMs = 0) {
    frameGapProfiler.reset();
    profileWarmupUntil = performance.now() + THREE.MathUtils.clamp(warmupMs, 0, 30_000);
  },
};

// Three r185+ Timer API is absent from the pinned renderer; use a local delta clock.
let lastFrameMs = performance.now();
let damageHitActive = false;
let lastPaused = "";
let lastAudioFrameSync = Number.NEGATIVE_INFINITY;
let appDisposed = false;
let animationFrameId = 0;
let threeFrameCount = 0;
let threeRenderCount = 0;
const locomotionModsScratch = {
  invertLook: false,
  invertMove: false,
  yawBias: 0,
  sensitivityScale: 1,
  slowActive: false,
  mobilityActive: false,
};
const playStepPresentationEvents: PlayStepPresentationEvent[] = [];
const playStepPresentationHost: PlayStepPresentationHost = {
  setStatus,
  playPickup: (pickup) => audio.playPickup(pickup),
  playPortal: () => audio.playPortal(world.getAudioFrame().portal),
  showPickupFeedback,
  playAnnihilationPulse: (position) => audio.playAnnihilationPulse(position),
  playCullBrandKill: (position) => audio.playCullBrandKill(position),
  playShotgunFire: (position, pump) => audio.playShotgunFire(position, { pump }),
  playShotgunDry: (position) => audio.playShotgunDry(position),
  kickShotgun: () => playView.kickShotgun(),
  confirmShotHit: () => runHud.status.confirmShotHit(),
  applyPhoenixRevive: () => world.applyPhoenixRevive(playerPosition),
  setPhoenixCharges: (charges) => world.setPhoenixCharges(charges),
  syncPhoenixHud: (charges) => runHud.syncPhoenix(charges),
  playPhoenixRevive: () => audio.playPhoenixRevive(playerPosition),
  showPhoenixBanner: () => showObjectiveBanner(COPY.status.phoenixRevive, "hunt", 2800, 1200),
  addHitTrauma: (amount) => playView.shake(amount),
  flash,
  playDoor: (kind, position) => audio.playDoor(kind, position),
  playChest: (position) => audio.playChest(position),
  playEnemyHit: (position, voice) =>
    audio.playEnemyHit(position, voice as Parameters<GameAudio["playEnemyHit"]>[1]),
  playHazardDamage: () => audio.play("damage"),
  triggerDamageFeedback,
  updateResolve,
};

function shouldRunThreeRenderLoop(): boolean {
  return shouldRunGameRenderLoop({
    appDisposed,
    engineMode,
    visibilityState: document.visibilityState,
    welcomeOpen,
  });
}

function syncThreeRenderLoop(): void {
  const shouldRun = shouldRunThreeRenderLoop();
  if (!shouldRun) {
    if (animationFrameId) renderer.setAnimationLoop(null);
    animationFrameId = 0;
    return;
  }
  if (animationFrameId) return;
  lastFrameMs = performance.now();
  // Prefer the renderer loop so WebGPU init / XR share one frame scheduler.
  renderer.setAnimationLoop(frame);
  animationFrameId = 1;
}

function getThreeLoopDiagnostics(): {
  running: boolean;
  frames: number;
  renders: number;
} {
  return {
    running: animationFrameId !== 0 && shouldRunThreeRenderLoop(),
    frames: threeFrameCount,
    renders: threeRenderCount,
  };
}

/** Follows the player to another floor and uncovers the map around them. */
function followExploration(player: ReturnType<FirstPersonController["getState"]>): void {
  // Domain explore: only on cell change, and coalesced (no network/health per step).
  // Multi-slab: rebind the logical floor from feet height (no scene rebuild).
  if (dungeon && campaignFloorSet && campaignFloorSet.count > 1 && player.cell) {
    const supportY = Math.max(0, player.position.y - PLAYER_COMBAT_EYE_HEIGHT);
    const nextIndex = activeFloorFromSupportY(supportY, campaignFloorSet.count);
    if (nextIndex !== (dungeon.floor?.index ?? 0)) {
      const nextDungeon = campaignFloorSet.floor(nextIndex);
      if (nextDungeon) {
        dungeon = nextDungeon;
        // Never call controller.setDungeon here — it teleports to spawn.
        floorExploration.switchFloor(nextDungeon, player.cell);
        controller.bindDungeon(nextDungeon);
        world.rebindActiveDungeon(nextDungeon);
        updateReadout();
        drawMap(true);
        const captured = domainBridge.captureBuild({
          seed: nextDungeon.seed,
          topologySignature: nextDungeon.topologySignature,
          ...generationParams,
        });
        if (!captured.ok) {
          // Keep play going; save path may be stale until the next successful build capture.
        }
      }
    }
  }
  if (dungeon && player.cell) {
    const exploration = floorExploration.reveal(player.cell);
    if (exploration.cellChanged) syncDomainExplore();
  }
}

/** One step of the run, and everything on the page that answers to it. */
function stepRun(
  delta: number,
  player: ReturnType<FirstPersonController["getState"]>,
  result: ReturnType<FirstPersonController["update"]>,
): WorldUpdate | null {
  world.setPlayerTraversalState({ jumpHeight: player.jumpHeight });
  camera.getWorldDirection(audioForward);
  aimScratch.x = audioForward.x;
  aimScratch.y = audioForward.y;
  aimScratch.z = audioForward.z;
  world.setCombatInput(result);
  const step = playRuntime.step({
    delta: combatFeedback.stepDelta(delta),
    player: playerPosition,
    atExit: result.atExit,
    interactPressed: result.interactPressed || pause.interactQueued,
    firePressed: result.firePressed,
    aim: aimScratch,
  });
  pause.interactQueued = false;
  const { worldUpdate, effects, state } = step;
  if (worldUpdate) {
    syncBiomeEvent(worldUpdate.biomeEvent);
    floorExploration.setMapRevealed(worldUpdate.mapRevealed);
    controller.setSurfaceMovement(
      worldUpdate.surfaceEffect.movementScale,
      worldUpdate.surfaceEffect.traction,
    );
    runHud.syncHazard(worldUpdate.surfaceEffect);
    const interactionPrompt = worldUpdate.interactionPrompt;
    elements.interactionPrompt.hidden = interactionPrompt === null;
    if (interactionPrompt) {
      const label =
        interactionPrompt === "take-torch"
          ? COPY.interaction.takeTorch
          : COPY.interaction.openChest;
      const text = elements.interactionPrompt.querySelector("span");
      if (text) text.textContent = label;
      elements.interactionPrompt.setAttribute("aria-label", label.toLowerCase());
    }
    // Walkable multi-slab stairs: no fade transition on height change.

    if (effects.questStonesFound !== undefined) {
      elements.shell.dataset.relic = effects.questPortalOpen ? "true" : "false";
      elements.shell.dataset.stones = String(effects.questStonesFound);
      updateObjective();
    }
    runHud.shotgunPumpRemaining = worldUpdate.shotgunPumpRemaining;
    combatFeedback.apply(worldUpdate, delta);
    encounterHud.announce(worldUpdate.encounterEvent);
    encounterHud.sync(world.encounterStatus);
    if (worldUpdate.weaponGranted) announceWeapon(worldUpdate.weaponGranted);
    if (worldUpdate.encounterEvent?.kind === "arena-clear") localRunSave.schedule();
    runHud.syncWeapon();
    if (effects.sessionChanged) {
      domainBridge.syncSession(playRuntime.snapshot());
      localRunSave.schedule();
    }
    if (effects.playEnemyHit) {
      elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
    }
    applyPlayStepPresentation(
      collectPlayStepPresentation(worldUpdate, effects, playStepPresentationEvents),
      playStepPresentationHost,
    );
    if (
      effects.damageHit ||
      effects.pickup?.restoreResolve ||
      effects.questStonesFound !== undefined
    ) {
      updateResolve();
    }
    if (effects.endOverlay) showEndOverlay(effects.endOverlay);
    syncQuestHud();
    // Threat distance still drives lighting / audio feel; no HUD spam.
    currentThreatDistance = worldUpdate.nearestThreat;
  }
  return worldUpdate;
}

function syncSoundscape(now: number, delta: number, simulationActive: boolean): void {
  camera.getWorldDirection(audioForward);
  audio.setListener(camera.position, audioForward);
  // World anchors move far slower than render frames. A bounded refresh keeps
  // the selected biome and HRTF placement current even before play resumes.
  if (now - lastAudioFrameSync >= 125) {
    audio.syncWorld(world.getAudioFrame());
    lastAudioFrameSync = now;
  }
  // Threat reactions and soundscape timers advance only during active play.
  if (simulationActive) {
    audio.setThreatDistance(currentThreatDistance);
    audio.tick(delta);
  } else {
    audio.setThreatDistance(null);
  }
}

/** Fog and lantern of this frame. Returns the brightness of the lantern for the hands. */
function lightView(now: number, delta: number, simulationActive: boolean): number {
  camera.getWorldDirection(lanternForward);
  const explorationView = floorExploration.activeView();
  // Clarity always wins over gloom when both windows overlap.
  let explorationFogMul = resolveExplorationFogMultiplier({
    exploredCount: explorationView.exploredCount,
    totalWalkableCells: dungeon?.stats.floorCount ?? 1,
    mapRevealed: explorationView.mapRevealed,
    // Fourth stone opens the portal and lifts the deep fog wall for the escape run.
    allStonesBound: playRuntime.state().quest.portalOpen,
    // Clarity phial temporarily opens the air without revealing the minimap.
    fogClearActive: world.isFogClearActive,
  });
  let lanternMul = 1;
  if (world.isGloomCurseActive && !world.isFogClearActive) {
    explorationFogMul *= GLOOM_CURSE_FOG_MULTIPLIER;
    lanternMul = GLOOM_CURSE_LANTERN_MULTIPLIER;
  }
  const handTorchFuel = world.handTorchRemaining;
  lanternMul *= handTorchLanternMultiplier(handTorchFuel);
  if (simulationActive) lanternMul *= combatFeedback.lightMultiplier(now * 0.001);
  explorationFogMul *= handTorchFogMultiplier(handTorchFuel);
  lighting.update(
    delta,
    playerPosition,
    currentThreatDistance,
    lanternForward,
    explorationFogMul,
    lanternMul,
  );
  return lanternMul;
}

function frame(now: number): void {
  if (!shouldRunThreeRenderLoop()) {
    renderer.setAnimationLoop(null);
    animationFrameId = 0;
    return;
  }
  threeFrameCount += 1;
  if (launchConfig.performanceAudit || engineMode === "debug") renderer.info.reset();
  const rawFrameGapMs = now - lastFrameMs;
  const delta = Math.min(Math.max(0, rawFrameGapMs / 1000), 0.05);
  lastFrameMs = now;
  smoothedFrameMs = THREE.MathUtils.lerp(smoothedFrameMs, delta * 1000, 0.08);
  const reducedMotion = REDUCED_MOTION_QUERY.matches;
  world.reducedMotion = reducedMotion;
  const criticalHealth = computeCriticalHealthFeel(
    playRuntime.state().resolve,
    now * 0.001,
    reducedMotion,
  );
  controller.setCriticalMovementDrift(criticalHealth.movementDrift);
  controller.setLocomotionMods(
    projectLocomotionMods(
      {
        mirrorCurseRemaining: world.mirrorCurseRemaining,
        spinCurseRemaining: world.spinCurseRemaining,
        slowCurseRemaining: world.slowCurseRemaining,
        mobilityBoostRemaining: world.mobilityBoostRemaining,
      },
      locomotionModsScratch,
    ),
  );
  const result = controller.update(delta);
  const player = controller.getState();
  playerPosition.set(player.position.x, player.position.y, player.position.z);
  const simulationActive =
    engineMode === "play" &&
    !pause.open &&
    !elements.displayPostFxLab.open &&
    (player.locked || pause.touchActive);
  // Local fog volume follows the player (smooth height gradient around the view).
  atmosphere.update(delta, playerPosition, simulationActive);
  // Fire LOD + LOS is play-path cost; skip full torch budget work in editor/debug chrome.
  if (engineMode === "play") {
    world.updateEffects(delta, playerPosition);
  }

  followExploration(player);

  if (simulationActive !== profileSimulationActive) {
    profileSimulationActive = simulationActive;
    frameGapProfiler.reset();
    profileWarmupUntil = simulationActive ? now + 1800 : Number.POSITIVE_INFINITY;
  }
  if (simulationActive && now >= profileWarmupUntil) frameGapProfiler.record(rawFrameGapMs);
  if (!simulationActive) elements.interactionPrompt.hidden = true;
  const pausedFlag = String(!simulationActive);
  let steppedUpdate: WorldUpdate | null = null;
  if (pausedFlag !== lastPaused) {
    lastPaused = pausedFlag;
    elements.shell.dataset.paused = pausedFlag;
  }
  if (simulationActive && document.visibilityState === "visible") {
    steppedUpdate = stepRun(delta, player, result);
  }
  runHud.syncStatus(steppedUpdate ?? undefined);
  runHud.syncTimer();

  damageTimer = Math.max(0, damageTimer - delta);
  if (damageTimer === 0 && damageHitActive) {
    damageHitActive = false;
    elements.damage.classList.remove("is-hit");
  }
  updateStaminaHud(result.stamina, result.staminaExhausted, simulationActive && player.sprinting);
  if (simulationActive && result.footstep) {
    audio.playFootstep(
      footstepSurfaceAt(dungeon, result.cell),
      world.mobilityBoostRemaining > 0 ? MOBILITY_BOOST_FOOTSTEP_GAIN : 1,
    );
  }
  syncSoundscape(now, delta, simulationActive);
  const lanternMul = lightView(now, delta, simulationActive);
  const handsActive = simulationActive && playRuntime.state().runMode === "playing";
  runHud.status.updateShotFeedback(delta, handsActive);
  playView.update({
    delta,
    seconds: now * 0.001,
    active: simulationActive,
    handsActive,
    reducedMotion,
    player,
    justExhausted: result.justExhausted,
    threatDistance: currentThreatDistance,
    torchFuel: world.handTorchRemaining,
    lantern: lanternMul,
    arsenal: world.arsenal,
    shotgunEquipped: world.isShotgunEquipped,
    shotgunPumpRemaining: runHud.shotgunPumpRemaining,
    mobilityBoostRemaining: world.mobilityBoostRemaining,
    hazardKind: runHud.hazardKind,
    redTint: criticalHealth.redTint,
    moodId: simulationActive && dungeon ? resolveActiveMood(dungeon).id : null,
  });
  if (engineMode === "play") displayLab.stepAdaptive(smoothedFrameMs);
  const criticalHealthState = String(criticalHealth.active);
  if (elements.shell.dataset.criticalHealth !== criticalHealthState) {
    elements.shell.dataset.criticalHealth = criticalHealthState;
  }
  povPost.setEnabled(
    engineMode === "play" &&
      (!playRendererHandle.isWebGpuRenderer ||
        povPost.isCrtEnabled() ||
        povPost.hasGameplayGrade()),
  );

  if (result.changedCell) {
    updateReadout();
    drawMap();
    lastMapDraw = now;
    localRunSave.schedule();
  } else if (now - lastMapDraw > 350) {
    drawMap();
    lastMapDraw = now;
  }
  displayLab.syncReadout(now, smoothedFrameMs, lastRenderSnapshot.calls);
  // Do not clear the submitted play frame while waiting for the GPU.
  if (!renderWarmupReady) return;
  povPost.render(renderer, scene, camera);
  threeRenderCount += 1;
  lastRenderSnapshot.calls = renderer.info.render.drawCalls ?? renderer.info.render.calls;
  lastRenderSnapshot.triangles = renderer.info.render.triangles;
  lastRenderSnapshot.points = renderer.info.render.points;
  lastRenderSnapshot.lines = renderer.info.render.lines;
  publishPerformanceDiagnostics(now);
}

window.addEventListener("pagehide", () => pause.clearTouch());
window.addEventListener("pagehide", () => localRunSave.flush());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") pause.clearTouch();
});
document.addEventListener("visibilitychange", flushLocalRunSaveWhenHidden);
document.addEventListener("visibilitychange", syncThreeRenderLoop);
window.addEventListener("beforeunload", () => {
  if (appDisposed) return;
  appDisposed = true;
  renderer.setAnimationLoop(null);
  animationFrameId = 0;
  localRunSave.flush();
  localRunSave.dispose();
  runIntroDirector.dispose();
  forgeFrameClient.dispose();
  debugTelemetry.dispose();
  longTaskObserver?.disconnect();
  minimapResizeObserver.disconnect();
  minimapLayout.dispose();
  editorView.dispose();
  audio.dispose();
  controller.dispose();
  atmosphere.dispose();
  playRuntime.dispose();
  textureRegistry.clear();
  povPost.dispose();
  lighting.dispose();
  playRendererHandle.dispose();
});
function setBootProgress(progress: number, message: string): void {
  const pct = Math.max(0, Math.min(1, progress));
  elements.bootFill.style.width = `${Math.round(pct * 100)}%`;
  elements.bootStatus.textContent = message;
}

async function waitForRendererWarmup(timeoutMs = 6_000, signal?: AbortSignal): Promise<void> {
  const expectedSequence = renderWarmupSequence;
  const started = performance.now();
  while (expectedSequence === renderWarmupSequence && !renderWarmupReady && !signal?.aborted) {
    // The budget controls the loading indicator, never renderer readiness.
    if (
      performance.now() - started >= timeoutMs &&
      elements.shell.dataset.rendererReady !== "loading"
    ) {
      elements.shell.dataset.rendererReady = "loading";
      if (isSceneFadeCovering()) setSceneLoaderVisible(true);
    }
    await waitForFrame(32, signal);
  }
}

async function dismissBootScreen(): Promise<void> {
  setBootProgress(1, "Ready.");
  await waitAnimationFrames(1);
  document.body.classList.remove("is-booting");
  elements.bootScreen.classList.add("is-done");
  elements.bootScreen.setAttribute("aria-busy", "false");
  window.setTimeout(() => {
    elements.bootScreen.hidden = true;
    setShellInteraction(elements.shell, welcomeOpen ? "welcome" : "runtime");
    // Some browsers return focus to body when the covering boot region becomes
    // hidden. Restore the first real menu action after that observable milestone.
    if (welcomeOpen) focusWelcomeEntry();
  }, 480);
}

function consumeShellIntent(): void {
  const intent = window.__DUNGEON_SHELL_INTENT__;
  delete window.__DUNGEON_SHELL_INTENT__;
  if (!intent) return;
  if (intent.type === "profile-submit") {
    profileAvatarDraft = intent.avatarIndex;
    elements.welcomeProfileName.value = intent.profileName;
    profileAvatarControl.setIndex(profileAvatarDraft);
    elements.welcomeProfileForm.requestSubmit();
    return;
  }
  if (intent.type === "leaderboard-seed") {
    forcedPlayMoodId =
      listBiomeIdentities().find((biomeIdentity) => biomeIdentity.label === intent.biome)?.id ??
      null;
    void startPlayWithSeed(intent.seed, { runSource: "campaign" });
    return;
  }
  document.getElementById(intent.targetId)?.click();
}

resize();
applyCameraSettings();
setBootProgress(0.12, "Binding audio…");
// Restore music preference before the welcome bed is requested.
audio.setMusicMuted(readStoredMusicMuted());
syncMusicToggleUi();
// Welcome owns the first choice. New Game starts play; Custom Run opens Creation.
const visualQaState = launchConfig.visualQa.state;
const visualQaEnabled = launchConfig.visualQa.enabled;
setBootProgress(0.28, visualQaEnabled ? "Forging the QA map…" : "Opening the hall…");
// The welcome screen does not need either WebGL world. Keep the runtime canvas
// empty and the Forge iframe unmounted until the player chooses a real route.
setEditorSurface("runtime");
setEngineMode("editor", { hydrate: false, persist: false, loadEditor: false });
// Keep welcome closed only while its font and cover art settle.
setWelcomeOpen(false);
let savedMapNotice = "";
const localContinue = readLocalRunSave(undefined, (notice) => {
  savedMapNotice = notice;
});
if (canContinueLocalRun(localContinue)) {
  // Continue builds only after the player asks for it; parsing the validated
  // save is enough to render the menu and keeps first choice immediate.
  setContinueCandidate(localContinue.state, "Saved descent ready.", {
    runSeconds: localContinue.resume?.runSeconds,
    savedAt: localContinue.savedAt,
    biomeId: localContinue.resume?.campaignBiomeId,
  });
} else {
  setContinueCandidate(null, savedMapNotice);
}
if (visualQaEnabled) {
  // Deterministic visual-QA URLs intentionally own a live world at boot.
  setBootProgress(0.55, "Warming the renderer…");
  void (async () => {
    forcedPlayMoodId = parseDungeonMoodId(launchConfig.mood);
    setRunSource("campaign", false);
    await buildDungeon(urlSeed, {
      persistBuild: false,
      activeFloor: launchConfig.visualQa.floorIndex,
    });
    runHasStarted = false;
    setWelcomeOpen(false);
    setEngineMode("play", { hydrate: false, persist: false });
    if (visualQaState) {
      const qaState = playRuntime.loadFixture(visualQaState);
      runHud.resetQuest(qaState.quest.portalOpen);
      updateResolve();
      elements.shell.dataset.resolve = String(qaState.resolve);
      elements.shell.dataset.relic = String(qaState.quest.portalOpen);
      elements.shell.dataset.stones = String(qaState.quest.stonesFound);
      syncQuestHud();
      if (qaState.runMode !== "playing") showEndOverlay(qaState.runMode);
    }
    setStatus(
      launchConfig.visualQa.parityScene
        ? `Visual parity scene · ${launchConfig.visualQa.parityScene}`
        : `Visual QA state · ${visualQaState}`,
    );
    setBootProgress(0.8, "Loading type…");
    await Promise.all([
      document.fonts.ready.catch(() => undefined),
      preloadImage("/assets/ui/biome-screens/ancient-main.webp"),
      preloadImage(elements.endArt.src),
      waitForRendererWarmup(renderCaps.rendererReadyTimeoutMs),
    ]);
    await waitAnimationFrames(2);
    await dismissBootScreen();
    consumeShellIntent();
  })();
} else {
  void (async () => {
    setBootProgress(0.62, "Checking saved runs…");
    try {
      if (localDevTools) {
        const hydrated = await domainBridge.hydrateFromAuthority();
        if (hydrated && canContinueDomainRun(hydrated.state)) {
          applyDungeonDomainParams(hydrated.state);
          elements.seed.value = hydrated.seed;
          setContinueCandidate(hydrated.state, "Saved descent ready.", {
            biomeId: forcedPlayMoodId ?? undefined,
          });
          setStatus(`Saved run ready · seed ${hydrated.seed}`);
        } else if (!continueDomainState) {
          setContinueCandidate(null, savedMapNotice);
        }
        await refreshRunSelect();
      } else if (!continueDomainState) {
        setContinueCandidate(null, savedMapNotice);
      }
    } catch (error) {
      console.warn("Boot hydrate failed", error);
    }
    setBootProgress(0.8, "Loading type and art…");
    await Promise.all([
      document.fonts.ready.catch(() => undefined),
      preloadImage("/assets/ui/biome-screens/ancient-main.webp"),
    ]);
    setBootProgress(0.96, "Opening the hall…");
    await waitAnimationFrames(2);
    setWelcomeOpen(true);
    await dismissBootScreen();
    consumeShellIntent();
  })();
}
syncThreeRenderLoop();
