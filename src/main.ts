import { confirmLeave, leavePrompt } from "./ui/LeaveRun";
import { motionPreference } from "./game/MotionPreference";
import { pickupSessionEffects } from "./game/PickupSessionEffects";
import { RELICS } from "./game/ItemRules";
import { ItemModels } from "./ui/ItemModels";
import { ItemBreaks } from "./ui/ItemBreaks";
import { recordMapBest } from "./game/MapBest";
import { mapResults, showMapResults } from "./ui/MapResults";
import { hasLowerFloor } from "./world/FloorStair";
import { GATE_STRIKE } from "./world/GateKit";
import { GateWalk } from "./player/GateWalk";
import { runMetal, showMetal } from "./ui/Patina";
import { MenuArrival } from "./game/MenuArrival";
import { shellDescent } from "./shellRoute";
import { menuCorridor } from "./world/MenuCorridor";
import { GateCompass } from "./ui/GateCompass";
import { GateNeedle } from "./ui/GateNeedle";
import { InteractionPrompt } from "./ui/InteractionPrompt";
import { hashSeed } from "./core/random";
import { waitForFrame } from "./ui/waitForFrame";
import * as THREE from "three";

import { biomeFloor, footstepSurfaceAt, type FootstepSurface } from "./audio/FootstepSurface";
import { audio } from "./audio/sessionAudio";
import {
  type GameAudio,
  musicTrackForBiome,
  type AudioCue,
  type MusicTrack,
} from "./audio/GameAudio";
import {
  resolveUiChangeCue,
  resolveUiClickCue,
  resolveUiHoverCue,
  resolveUiSoundTarget,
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
import { DUNGEON_PRESETS, type DungeonPresetId } from "./dungeon/presets";
import { setDungeonSpawn } from "./dungeon/generateDungeon";
import { exportMap, importMap, type MapDocument } from "./dungeon/mapDocument";
import type { DungeonData } from "./dungeon/types";
import { LazyDungeonEditorView } from "./editor/LazyDungeonEditorView";
import { EditorDebugTelemetry } from "./editor/EditorDebugTelemetry";
import { shouldRunGameRenderLoop } from "./editor/EditorRuntimePolicy";
import { type EngineMode, isEngineMode } from "./game/EngineMode";
import { MOBILITY_BOOST_FOOTSTEP_GAIN } from "./game/MobilityBoost";
import { GLOOM_CURSE_FOG_MULTIPLIER, GLOOM_CURSE_LANTERN_MULTIPLIER } from "./game/GloomCurse";
import { handTorchFogMultiplier, handTorchLanternMultiplier } from "./game/HandTorch";
import { projectLocomotionMods } from "./player/ControlModsProjection";
import {
  difficultyLabel,
  formatRunClock,
  type DifficultySnapshot,
} from "./game/DifficultyDirector";
import { isLocalDevToolsEnabled, readLocalDevToolsEnv } from "./game/LocalDevTools";
import { createLaunchHistory, parseLaunchConfiguration } from "./launch/LaunchConfiguration";
import { FirstPersonController } from "./player/FirstPersonController";
import { AtmosphereSystem, fogVolumeColor, SOFT_FOG_DENSITY } from "./systems/AtmosphereSystem";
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
import { HeadMotion } from "./player/HeadMotion";
import { PlayView } from "./player/PlayView";
import { mirrorViewActive } from "./game/MirrorCurse";
import { PowerMoment } from "./player/PowerMoment";
import { prepareLiquidBed } from "./world/LiquidBed";
import { prepareLava } from "./world/AncientLava";
import { KeyCamera } from "./world/KeyCamera";
import { noteLoadBatch, offerReload, recordLoad, watchLoading } from "./ui/LoadRecovery";
import { prepareWelcomeAssets, takeWelcomeGraphics } from "./systems/WelcomeGraphics";
import { PovPostFx } from "./systems/PovPostFx";
import { computeBodycamLens } from "./systems/BodycamOptics";
import { computeCriticalHealthFeel, CRITICAL_HEALTH_THRESHOLD } from "./systems/CriticalHealthFeel";
import {
  DUNGEON_LOAD_TIMED_PHASES,
  DungeonLoadTraceController,
  type DungeonLoadTerminal,
  type DungeonLoadTrace,
  type DungeonLoadTraceSnapshot,
} from "./systems/DungeonLoadTrace";
import { contactFor, HurtState } from "./systems/HurtState";
import { type DamageWashKind } from "./systems/HazardFeel";
import { RunHud } from "./ui/RunHud";
import { createSceneFade } from "./ui/SceneFade";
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
  shouldStartDeathScreen,
  type PlayStepPresentationEvent,
  type PlayStepPresentationHost,
} from "./game/PlayStepPresentation";
import { applyWelcomeMusicToggle } from "./ui/WelcomeMusicToggle";
import { setShellInteraction } from "./ui/ShellInteraction";

/** Play renderer surface used by the host after backend selection. */
export type PlayHostRenderer = DungeonRenderer & {
  getClearAlpha(): number;
  setClearAlpha(alpha: number): void;
  initTexture(texture: THREE.Texture): void;
  copyTextureToTexture: THREE.WebGLRenderer["copyTextureToTexture"];
  backend?: {
    device?: {
      lost?: Promise<{ reason: string }>;
      queue: { onSubmittedWorkDone(): Promise<void> };
    };
  };
  outputColorSpace: string;
  toneMappingExposure: number;
  getSize(target: THREE.Vector2): THREE.Vector2;
  setDrawingBufferSize(width: number, height: number, ratio: number): void;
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
import { COPY, keyLabel } from "./ui/copy";
import { createMinimapDrawInvalidator, createMinimapLayoutScheduler } from "./ui/minimapLayout";
import { PlayRuntime } from "./game/PlayRuntime";
import { shouldAdoptHydratedSeed } from "./game/hydratePolicy";
import { mintCampaignSeed, nextCampaignSeed } from "./game/CampaignSeed";
import { FloorExploration } from "./game/FloorExploration";
import { readUserSettings, type UserSettings } from "./game/UserSettings";
import { LocalRunSaveCoordinator } from "./game/LocalRunSaveCoordinator";
import {
  RunIntroDirector,
  type RunIntroRequest,
  type RunIntroResult,
  type RunIntroWarmup,
} from "./game/RunIntroDirector";
import {
  captureRunResume,
  planGateDescentRestore,
  planRunResumeRestore,
  type RunResumeActivationPlan,
} from "./game/RunResumeMapping";
import {
  canContinueDomainRun,
  canContinueCampaign,
  readLocalRunSave,
  writeLocalRunSave,
  type LocalRunResumeState,
} from "./game/LocalRunSave";
import { type RunSource } from "./game/RunSource";
import {
  completeCampaignBiome,
  isBiomeUnlocked,
  markPlayerRunCompleted,
  loadCampaignPlayer,
  writePlayerProfile,
} from "./game/PlayerProfile";
import { bindScoreRetry } from "./leaderboard/pending";
import { loadLeaderboard } from "./leaderboard/client";
import { campaignMapLabel } from "./systems/BiomeUi";
import { renderWelcomeLeaderboard, toggleHall } from "./leaderboard/render";
import { createRunEndScreen } from "./ui/RunEndScreen";
import type { LeaderboardEntry, PlayerBiomeStars } from "./leaderboard/contract";
import { biomeCampaignFloorCount, biomeCampaignParams, nextBiomeId } from "./systems/BiomeCampaign";
import { CAMPAIGN_ORDER, mapLanguage, parseBiomeId, type BiomeId } from "./systems/BiomeIdentity";
import { settle, turnScreen } from "./ui/Motion";
import { closeThreshold, holdThreshold, turnMap } from "./ui/Threshold";
import { renderBiomePicker as fillBiomePicker } from "./ui/BiomePicker";
import { uploadEnemyAtlas } from "./world/EnemyAtlasUpload";
import { restoreBesideChest } from "./world/ChestPlacement";
import { DungeonWorld, type WorldUpdate } from "./world/DungeonWorld";
import { FEEL, PACE } from "./game/PaceTuning";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./world/WorldMetrics";
import { createRendererInspector, type RendererDiagnostics } from "./debug/RendererInspector";
import { elements } from "./ui/AppElements";
import { createDisplayPostFxLab } from "./ui/DisplayPostFxLab";
import { PauseSession } from "./ui/PauseSession";
import { installUiSurfaceGuard } from "./ui/UiSurfaceGuard";
import { createReloadHint } from "./ui/ReloadHint";
import { input as mapper, controls } from "./ui/Controls";
import { connectSettings, mountSettings, updateUserSettings } from "./ui/SettingsPages";
import { bindPlayerName } from "./ui/PlayerName";
import { startMenuInput, startWelcomeInput } from "./ui/MenuInput";
import { bindPlayInput, syncControlLabels } from "./ui/PlayInput";
import { refreshSaveTitle } from "./ui/MenuLanguage";
import { syncWelcomeSaveSummary, type ContinuePresentation } from "./ui/WelcomeSave";
import { setToggleValue } from "./ui/toggleValue";
import { preloadImage, waitAnimationFrames } from "./ui/bootSteps";
import { hideObjectiveBanner, showObjectiveBanner, showPickupFeedback } from "./ui/PlayBanners";
import { heart, resetVitalsHud, showResolve } from "./ui/VitalsHud";
import { seatReadouts } from "./ui/Readouts";
import "./styles/editor.css";

let tools: import("./debug/PlayTools").PlayTools | undefined;
const launchConfig = parseLaunchConfiguration(window.location.search);
const launchHistory = createLaunchHistory({
  currentHref: () => window.location.href,
  replaceHref: (href) => window.history.replaceState({}, "", href),
});

const TILE_SIZE = WORLD_TILE_SIZE;
const PLAYER_MOVE_SPEED = PACE.moveSpeed;
const PLAYER_SPRINT_MULT = PACE.sprintMultiplier;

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

let userSettings: UserSettings = readUserSettings();
const camera = new THREE.PerspectiveCamera(
  userSettings.fov,
  window.innerWidth / window.innerHeight,
  0.08,
  120,
);
const renderPathCaps = detectRenderCapabilities({
  overrides: launchConfig.render,
});
const welcomeGraphics = takeWelcomeGraphics();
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
elements.scene.addEventListener("webglcontextlost", () => offerReload("graphics"));
void renderer.backend?.device?.lost?.then(({ reason }) => {
  if (reason !== "destroyed") offerReload("graphics");
});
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
// Allocate the play buffer under the boot screen. Setting the same canvas
// dimensions again clears it and can stall the corridor on the GPU.
const renderSize = new THREE.Vector2();
function sizeRenderer(width: number, height: number, play: boolean) {
  const cap = play ? (width <= 760 ? 0.85 : 1) : width <= 760 ? 0.92 : 1.25;
  const ratio =
    resolveRenderPixelRatio(window.devicePixelRatio, cap) * (play ? userSettings.scale / 100 : 1);
  renderer.getSize(renderSize);
  if (renderSize.x !== width || renderSize.y !== height || renderer.getPixelRatio() !== ratio)
    renderer.setDrawingBufferSize(width, height, ratio);
  return ratio;
}
const initialDpr = sizeRenderer(
  window.innerWidth,
  window.innerHeight,
  !!welcomeGraphics || shellDescent(),
);
// The CRT path draws the scene plus two full-screen passes. Keep renderer.info across all draws, then
// reset once per animation frame so diagnostics describe the real scene cost.
renderer.info.autoReset = false;

const keyCamera = new KeyCamera(elements.shell, shaderProgramMode === "tsl");
const textureRegistry = new SceneTextureRegistry(userSettings.textureSmoothing);
const lighting = new LightingRig(scene, camera);
const world = new DungeonWorld(scene, {
  tileSize: TILE_SIZE,
  wallHeight: WORLD_WALL_HEIGHT,
  textureRegistry,
});
if (shellDescent()) await yieldMapLoadFrame();
const playRuntime = new PlayRuntime(world);
const dungeonLoadTraces = new DungeonLoadTraceController();
const loadLabels = {
  generation: ["generación del mapa", "map generation"],
  plan: ["plano", "layout"],
  sceneCommit: ["escenario", "scene"],
  actors: ["criaturas", "creatures"],
  colliderIndex: ["colisiones", "collision bounds"],
  texturePolicy: ["texturas", "textures"],
  atmosphere: ["ambiente", "atmosphere"],
  editorProjection: ["editor", "editor"],
  warmup: ["preparación gráfica", "graphics warmup"],
};
function loadStage() {
  const active = dungeonLoadTraces.active();
  const phase = DUNGEON_LOAD_TIMED_PHASES.find((key) => active?.isPhaseOpen(key));
  const es = mapLanguage === "es";
  if (phase) return loadLabels[phase][es ? 0 : 1]!;
  if (elements.shell.dataset.arrival === "walk") return es ? "entrada" : "entrance";
  if (!renderWarmupReady) return es ? "primer cuadro" : "first frame";
  return es ? "pasillo" : "corridor";
}
// Ceiling debris shares WorldMetrics with the architecture stack.
const atmosphere = new AtmosphereSystem(
  scene,
  TILE_SIZE,
  world.airLight,
  WORLD_WALL_HEIGHT,
  textureRegistry,
);
const povPost = new PovPostFx({
  programMode: playRendererHandle.shaderProgramMode,
});
if (playRendererHandle.isWebGpuRenderer) {
  console.info("[renderer] WebGPU path: PovPostFx TSL RenderPipeline enabled.");
}
// Start linking the scene-independent passes while preparing the textures,
// dungeon and actors. Keep failures on the regular warmup error path.
world.airLight.volume = povPost.power.volume;
const compositeReady =
  webGlRenderer && renderCaps.canCompileAsync && renderCaps.allowAsyncShaderWarmup
    ? povPost.compileComposite(renderer).then(
        () => null,
        (error: unknown) => ({ error }),
      )
    : null;
// Queue the neutral environment before constructing the map. LightingRig
// applies the biome intensity when the mood arrives, regardless of order.
const initialEnvironment = webGlRenderer ? lighting.bindEnvironment(renderer) : undefined;
if (shellDescent()) await yieldMapLoadFrame();
const itemModels = new ItemModels(world);
const itemBreaks = new ItemBreaks(itemModels, audio, () =>
  playView.feedback.impact(0.32, 0.018, -0.65),
);
const reloadHint = createReloadHint(elements.shotgunStatus);
const powerMoment = new PowerMoment(povPost.power);
const displayLab = createDisplayPostFxLab({
  povPost,
  renderer,
  devTools: localDevTools,
  crtEnabled: userSettings.crtEnabled ?? renderCaps.enableCrtByDefault,
  crtDefault: renderCaps.enableCrtByDefault,
  manualOverride: userSettings.crtEnabled !== null,
  crtDisableMs: renderCaps.adaptiveCrtDisableMs,
  setOpen: (open) => pause.setDisplayLabOpen(open),
  saveCrtEnabled: (crtEnabled) => updateUserSettings({ crtEnabled }),
  setStatus: (text) => setStatus(text),
  playTick: () => playCue("uiTick"),
});

const playerPosition = new THREE.Vector3();
const walk = new GateWalk();
const movementOrigin = new THREE.Vector3();
const audioForward = new THREE.Vector3();
const aimScratch = { x: 0, y: 0, z: 0 };
const lanternForward = new THREE.Vector3();
const handLight = new THREE.Vector3();
let torchWall = 0;
const spill = new THREE.Color();
let warmth = 0,
  displayedWarmth = -1;
// Cached once — reading matchMedia every frame is wasteful and some browsers do
// non-trivial work on each call. The live MediaQueryList keeps .matches current.
const REDUCED_MOTION_QUERY = motionPreference;
const { isSceneFadeCovering, setSceneLoaderVisible, setSceneFadeOpaque } = createSceneFade({
  moodId: resolveSceneLoaderMoodId,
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
const minimapViewport = { width: 0, height: 0, pixelRatio: 1, expanded: false };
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
let hurt = new HurtState();
const bodySound = (id: "air" | "breath" | "frost") => audio.playHurt(id, id === "frost" ? 0.55 : 1);
let engineMode: EngineMode = "editor";
let welcomeOpen = true;
let leaderboardLoadSequence = 0;
/**
 * Campaign (New Game / Hall seed / eligible continue) may rank.
 * Custom (Undercroft, Map Tools) never ranks.
 */
let runSource: RunSource = "campaign";
/** When set, NEW GAME forces this biome instead of seed-random mood. */
let forcedPlayMoodId: DungeonMoodId | null = null;
/** Aggregate stars from every saved escape (player → biome label → count). */
let playerBiomeStars: PlayerBiomeStars = {};
let continueDomainState: DungeonDomainState | null = null;
let runHasStarted = false;
let renderWarmupReady = false;
let renderWarmupSequence = 0;
let rendererWarmupTrace: DungeonLoadTrace | undefined;
const runIntroLoadTraces = new WeakMap<RunIntroRequest, DungeonLoadTrace>();
const introRestores = new WeakMap<DungeonLoadTrace, RunResumeActivationPlan>();
let activeRunIntroTrace: DungeonLoadTrace | undefined;
let regenerateTimer = 0;
let currentThreatDistance: number | null = null;
let chargeSpent = false;
function heartbeat(strength: number) {
  audio.pulse(strength);
  if (mapper.usingPad && strength < 1) mapper.rumble(strength * 0.15, strength * 0.09, 62);
}
type EditorSurface = "runtime" | "undercroft";
/** The Undercroft map of the current custom run. Try again rebuilds from it. */
let undercroftMap: MapDocument | null = null;
type EditorSurfaceState = "idle" | "updating" | "ready" | "error";

/** Status line of the Debug map. The Undercroft reports in its own bar. */
function setEditorStatus(message: string, state: EditorSurfaceState): void {
  elements.editorWorkspace.dataset.editorState = state;
  elements.editorStatus.dataset.state = state;
  elements.editorStatus.textContent = message;
  elements.editorStatus.classList.toggle("is-ready", state === "ready");
}

let undercroftModule: Promise<typeof import("./undercroft/Undercroft")> | null = null;
let undercroftEditor: import("./undercroft/Undercroft").Undercroft | null = null;
function loadUndercroft() {
  undercroftModule ??= import("./undercroft/Undercroft").catch((error: unknown) => {
    undercroftModule = null;
    throw error;
  });
  return undercroftModule;
}

async function openUndercroft(): Promise<void> {
  const { Undercroft } = await loadUndercroft();
  if (engineMode !== "editor" || welcomeOpen || elements.undercroft.hidden) return;
  undercroftEditor ??= new Undercroft(elements.undercroft, {
    play: playUndercroftMap,
    leave: returnToMainScreen,
  });
  undercroftEditor.open();
}

const controller = new FirstPersonController(camera, elements.scene, {
  lockedGate: () => world.getLockedGateCollider(),
  constrainMovement: (start, end, push, delta, eyeHeight) => {
    const runtime = world.getActiveEnemyRuntime();
    if (!runtime) return false;
    const crossing = runtime.neighbours.constrain(
      runtime.localPlayerPosition(start),
      end,
      push,
      delta,
      eyeHeight,
      world.mobilityBoostRemaining > 0 && world.timeFreezeRemaining <= 0,
    );
    if (runtime.neighbours.pushImpact) playView.feedback.shove(runtime.neighbours.pushImpact);
    return crossing;
  },
  tileSize: TILE_SIZE,
  moveSpeed: PLAYER_MOVE_SPEED,
  sprintMultiplier: PLAYER_SPRINT_MULT,
  acceleration: 90,
  deceleration: 110,
  airAcceleration: 38,
  cameraMotion: 0.62,
  ceilingHeight: WORLD_WALL_HEIGHT,
  jumpSpeed: 5.8,
  gravity: 17,
  onLockChange: (locked, message) => {
    mapper.releaseAll();
    if (tools?.open) {
      if (locked) controller.releasePointerLock();
      return;
    }
    if (!locked && mapExpanded && !pause.open) {
      toggleMap(false);
      pause.suppressOnUnlock = true;
    }
    if ((mapRebuildPending && !walk.active) || (mapResults.open && !locked)) return;
    pause.onLockChange(locked, locked ? COPY.status.exploring(controls.actionLabel) : message);
  },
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
      return (
        walk.active ||
        (!mapResults.open && !mapRebuildPending && playRuntime.state().runMode === "playing")
      );
    },
    get kicker() {
      if (!dungeon) return COPY.pause.kicker;
      return activeMapLabel(resolveActiveMood(dungeon).id);
    },
  },
  ledger: () => {
    const quest = playRuntime.state().quest;
    const clock = formatRunClock(Math.floor(playRuntime.runSeconds()));
    return COPY.pause.ledger(clock, quest.keysFound, quest.keysTotal);
  },
  canEnablePlayController,
  syncDisplayLab: () => displayLab.sync(),
  setStatus: (text) => setStatus(text),
});
elements.scene.addEventListener("click", () => {
  if (!tools?.open && arrival.entering && !pause.open) controller.setEnabled(true);
  if (!tools?.open && controls.read().profile !== "keyboard-only") controller.requestPointerLock();
});

scene.add(heart.mount.mesh);
const playView = new PlayView({
  camera,
  scene,
  maxSpeed: PLAYER_MOVE_SPEED * PLAYER_SPRINT_MULT,
  povPost,
  onBodycamRecoil: (side, reduced) => controller.kickBodycamRecoil(side, reduced),
  onBodycamReload: (reduced) => controller.nudgeBodycamReload(reduced),
});
// The shell starts accepting preferences before it releases the prepared renderer.
connectSettings(applyPreferences);
applyPreferences(userSettings);
// An unchanged texture can span several floors. A disposed texture needs
// another upload even when its CPU image and version remain the same.
const uploadedVersions = new WeakMap<THREE.Texture, number>();
function forgetUpload(event: { target: THREE.Texture }) {
  uploadedVersions.delete(event.target);
}

// Hold just one unplayed campaign floor. Saves and leaderboard replays
// always go through their own generation and restore path.
let prepared: { id: BiomeId; seed: string; map: DungeonData } | undefined;
if (welcomeGraphics) {
  const { first, progress, ready, signal } = welcomeGraphics;
  povPost.setSize(window.innerWidth, window.innerHeight, initialDpr);
  // Populate the two real status layouts behind the opaque loader. The
  // compositor otherwise builds their filtered layers on the first reward.
  const indicators = [elements.timeFreezeStatus, elements.shotgunStatus];
  for (const element of indicators) {
    element.inert = true;
    element.hidden = false;
  }
  const seed = nextCampaignSeed(launchConfig.visualQa, makeSeed);
  const params = biomeCampaignParams(first);
  const mood = getDungeonMood(first);
  const assets = prepareWelcomeAssets(world.assets, first, progress);
  const buildFloor = async () => {
    await Promise.all([
      initialEnvironment,
      povPost.grainReady,
      assets.selected,
      prepareWaterAndLava(),
    ]);
    progress("scene");
    const { dungeon: map } = await generateDungeonBuildWithYield(
      { seed, params, floorCount: biomeCampaignFloorCount(first), activeFloor: 0 },
      yieldMapLoadFrame,
    );
    world.setDecorDensity(params.decorDensity / 100);
    world.setEnemyDensity(params.enemyDensity / 100);
    lighting.applyMood(mood);
    povPost.setMood(first);
    playView.setMood(mood);
    let slice = performance.now();
    await playRuntime.loadWithYield({ dungeon: map, mood }, async () => {
      if (performance.now() - slice < 8) return;
      await yieldMapLoadFrame();
      slice = performance.now();
    });
    return map;
  };
  let map: DungeonData;
  try {
    [map] = await Promise.all([buildFloor(), assets.remaining]);
  } finally {
    for (const element of indicators) {
      element.hidden = true;
      element.inert = false;
    }
  }
  // Compile with the actual map bindings even when the menu reuses this floor.
  const destination = (map.floor?.count ?? 1) > 1 ? first : nextBiomeId(first);
  world.setDestination(!destination, destination ?? first);
  atmosphere.setDungeon(map, mood);
  controller.setDungeon(map);
  progress("lights");
  await preparePlayDraw(
    () => true,
    () => progress("surfaces"),
  );
  await renderer.backend?.device?.queue.onSubmittedWorkDone();
  world.setPickupEffectsWarmupVisible(false);
  playView.setWarmupVisible(false);
  heart.mount.mesh.visible = false;
  prepared = { id: first, seed, map };
  progress("passage");
  ready();
  if (!signal.aborted)
    await new Promise<void>((resolve) =>
      signal.addEventListener("abort", () => resolve(), { once: true }),
    );
}
if (shellDescent()) await yieldMapLoadFrame();
// The shell can save a new name and map grants while the engine waits at the menu.
let playerProfile = loadCampaignPlayer();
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
  if (/\bmood\b/i.test(text) && /collect four keys/i.test(text)) return false;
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
    mapProgress: currentMapProgress(),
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
      items: world.itemProgress,
      shotgunShells: world.shotgunShells,
      shotgunFireShells: world.shotgunFireShells,
      shotgunPumpRemaining: world.shotgunPumpRemaining,
      handTorchRemaining: world.handTorchRemaining,
      mirrorCurseRemaining: world.mirrorCurseRemaining,
      spinCurseRemaining: world.spinCurseRemaining,
      phoenixCharges: world.phoenixChargeCount,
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
  if (plan.playerPose) {
    if (!controller.restoreSavedPose(plan.playerPose))
      restoreBesideChest(controller, plan.playerPose, world.getActiveFloorRuntime()?.chests ?? []);
  } else if (plan.distanceAtSpawn !== undefined) {
    const spawn = controller.getState();
    controller.restorePose({
      ...spawn.position,
      yaw: spawn.lookYaw,
      pitch: spawn.lookPitch,
      distanceTravelled: plan.distanceAtSpawn,
    });
  }
  runHud.resetTimer();
}

function setRunSource(next: RunSource): void {
  runSource = next;
  elements.shell.dataset.runSource = runSource;
}

function persistCurrentRun(): boolean {
  if (tools?.used) return false;
  if (!dungeon) return false;
  const resume = captureLocalRunResume();
  // Continue restores the pose before the grille opens. Save the approach
  // instead of a point that would overlap the closed gate and lose distance.
  if (resume && (walk.active || mapResults.open)) {
    resume.player.x = walk.gate.x - walk.forward.x;
    resume.player.z = walk.gate.z - walk.forward.z;
  } else if (resume && world.isGateOpen && hasLowerFloor(dungeon)) {
    // On reload the grille must rise again. Move only a save inside its
    // collision volume back to the lip, retaining lateral offset and aim.
    const p = resume.player,
      gate = world.gatePosition;
    const s = Math.sin(world.gateYaw),
      c = Math.cos(world.gateYaw);
    const dx = p.x - gate.x,
      dz = p.z - gate.z,
      distance = dx * s + dz * c;
    if (distance >= -1.02 && distance < 0.94 && Math.abs(dx * c - dz * s) < 1) {
      p.x += (0.94 - distance) * s;
      p.z += (0.94 - distance) * c;
    }
  }
  return writeLocalRunSave(
    currentDomainSave(),
    localStorage,
    Date.now(),
    resume,
    runSource,
    runSource === "custom" ? (undercroftMap ? "undercroft" : "procedural") : undefined,
    undercroftMap ? exportMap(undercroftMap) : undefined,
  );
}

const localRunSave = new LocalRunSaveCoordinator({
  isActive: () => runHasStarted && !launchConfig.visualQa.enabled && !tools?.used,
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
  else {
    elements.welcomeScreen.removeAttribute("aria-busy");
    elements.endOverlay.removeAttribute("aria-busy");
  }
  elements.welcomeNew.disabled = busy;
  elements.welcomeContinue.disabled = busy || continueDomainState === null;
  elements.welcomeProfileEdit.disabled = busy;
  elements.welcomeHallToggle.disabled = busy;
  elements.biomePickerBack.disabled = busy;
  const languageButton = document.getElementById("menu-language");
  if (languageButton instanceof HTMLButtonElement) languageButton.disabled = busy;
  if (message) elements.welcomeStatus.textContent = message;
}

function syncWelcomeLeaderboardVisibility(): boolean {
  const visible = welcomeOpen;
  elements.welcomeLeaderboard.hidden = !visible;
  elements.welcomeContent.classList.toggle("is-ranked", visible);
  return visible;
}

function recordPlayerRunCompleted(): void {
  if (playerProfile.hasCompletedRun) return;
  const completedProfile = markPlayerRunCompleted(playerProfile);
  playerProfile = completedProfile;
  writePlayerProfile(completedProfile);
}

/** Unlock and count a biome as soon as its last gate is crossed. */
function recordCampaignBiomeClear(biomeId: BiomeId): void {
  if (tools?.used) return;
  const nextProfile = completeCampaignBiome(playerProfile, biomeId);
  if (nextProfile === playerProfile) return;
  playerProfile = nextProfile;
  writePlayerProfile(nextProfile);
  renderBiomePicker();
}

function showPlayerProfileEditor(): void {
  const { welcomeHome, welcomeBiomePicker, welcomeProfile } = elements;
  turnScreen([welcomeHome, welcomeBiomePicker], welcomeProfile, "deeper", () => {
    welcomeHome.hidden = true;
    welcomeBiomePicker.hidden = true;
    welcomeProfile.hidden = false;
    syncWelcomeLeaderboardVisibility();
    mountSettings(true);
  });
}

function focusWelcomeEntry(): void {
  if (!elements.welcomeBiomePicker.hidden) {
    elements.biomePickerGrid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
    return;
  }
  (continueDomainState ? elements.welcomeContinue : elements.welcomeNew).focus({
    preventScroll: true,
  });
}

let stopWelcomeInput: (() => void) | undefined;
function clearThreat(): void {
  currentThreatDistance = null;
  audio.setThreatDistance(null);
}

function setWelcomeOpen(open: boolean): void {
  if (open) {
    menuCorridor.mount();
    menuCorridor.showLanding();
    clearThreat();
  }
  stopWelcomeInput?.();
  stopWelcomeInput = open ? startWelcomeInput(elements.welcomeScreen) : undefined;
  welcomeOpen = open;
  elements.welcomeScreen.hidden = !open;
  setShellInteraction(
    elements.shell,
    elements.bootScreen.hidden ? (open ? "welcome" : "runtime") : "boot",
  );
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
    if (descending()) {
      setMusicBed("descent");
    } else if (playRuntime.state().runMode === "playing") setActiveBiomeMusic();
    else setMusicBed(null);
  }
  syncThreeRenderLoop();
}

function showWelcomeHome(): void {
  const wasProfileOpen = !elements.welcomeProfile.hidden;
  const { welcomeHome, welcomeBiomePicker, welcomeProfile } = elements;
  turnScreen([welcomeProfile, welcomeBiomePicker], welcomeHome, "back", () => {
    welcomeHome.hidden = false;
    welcomeProfile.hidden = true;
    welcomeBiomePicker.hidden = true;
  });
  syncWelcomeLeaderboardVisibility();
  syncWelcomeMusic();
  if (!wasProfileOpen) {
    mountSettings(false);
    return;
  }
  const animations = elements.welcomeProfile.getAnimations();
  if (!animations.length) {
    mountSettings(false);
    return;
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (elements.welcomeProfile.hidden && welcomeOpen) mountSettings(false);
  });
}

function renderBiomePicker(): void {
  if (!elements.welcomeScreen.hidden && !elements.welcomeBiomePicker.hidden) {
    fillBiomePicker(elements.biomePickerGrid, playerProfile, startNewGameWithBiome);
  }
}

function showBiomePicker(): void {
  const { welcomeHome, welcomeBiomePicker, welcomeProfile } = elements;
  turnScreen([welcomeHome, welcomeProfile], welcomeBiomePicker, "deeper", () => {
    welcomeHome.hidden = true;
    welcomeProfile.hidden = true;
    welcomeBiomePicker.hidden = false;
    renderBiomePicker();
  });
  syncWelcomeLeaderboardVisibility();
  syncWelcomeMusic();
  elements.biomePickerGrid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
}

function startNewGameWithBiome(biomeId: BiomeId): void {
  if (!isBiomeUnlocked(playerProfile, biomeId)) return;
  if (elements.welcomeScreen.getAttribute("aria-busy") === "true") return;
  document.body.dataset.biomeId = biomeId;
  forcedPlayMoodId = biomeId;
  const seed =
    prepared?.id === biomeId ? prepared.seed : nextCampaignSeed(launchConfig.visualQa, makeSeed);
  elements.seed.value = seed;
  setWelcomeTransitionBusy(true, COPY.status.preparingDungeon);
  void startPlayWithSeed(seed, {
    runSource: "campaign",
  }).then((result) => {
    setWelcomeTransitionBusy(false);
    if (result.kind !== "entered-play") return;
    const floors = biomeCampaignFloorCount(biomeId);
    const es = mapLanguage === "es";
    setStatus(
      `${es ? "Nivel" : "Level"} ${CAMPAIGN_ORDER.indexOf(biomeId) + 1} · ${getDungeonMood(biomeId).label} · ${floors} ${es ? "piso" : "floor"}${floors === 1 ? "" : "s"}.`,
    );
  });
}

/** Scene beds. Menu / end screens keep music while play SFX are paused. */
function setMusicBed(track: MusicTrack | null): void {
  audio.setMusicTrack(track);
}

function syncWelcomeMusic(): void {
  if (!welcomeOpen || shellDescent()) return;
  if (!elements.welcomeBiomePicker.hidden) {
    setMusicBed("biome-select");
    return;
  }
  if (elements.welcomeHallToggle.getAttribute("aria-expanded") === "true") {
    setMusicBed("hall");
    return;
  }
  setMusicBed("menu");
}

function descending(): boolean {
  return elements.shell.dataset.runIntroInputGate === "true" || mapRebuildPending || shellDescent();
}

/** Exploration bed, or denser gate bed once all four keys are bound. */
function setActiveBiomeMusic(): void {
  if (descending()) return;
  if (!dungeon || engineMode !== "play") {
    setMusicBed(null);
    return;
  }
  const gateOpen = playRuntime.state().quest.gateOpen;
  setMusicBed(musicTrackForBiome(resolveActiveMood(dungeon).id, { gateOpen }));
}

function readStoredMusicMuted(): boolean {
  return readMusicMuted();
}

function writeStoredMusicMuted(muted: boolean): void {
  writeMusicMuted(muted);
}

function syncMusicToggleUi(): void {
  const muted = audio.isMusicMuted;
  const title =
    mapLanguage === "es"
      ? muted
        ? "Activar música"
        : "Desactivar música"
      : muted
        ? "Enable music"
        : "Disable music";
  setToggleValue(elements.musicToggle, !muted, COPY.hud.musicOn, COPY.hud.musicOff);
  elements.musicToggle.title = title;

  applyWelcomeMusicToggle(elements.welcomeMusicToggle, muted);
}

function setMusicMutedPreference(muted: boolean, options: { playClick?: boolean } = {}): void {
  audio.setMusicMuted(muted);
  writeStoredMusicMuted(muted);
  syncMusicToggleUi();
  if (options.playClick !== false && !audio.isMuted) audio.play("uiToggle");
  setStatus(muted ? "Music off." : "Music on.");
}

function setRunIntroActive(active: boolean): void {
  elements.runIntroStatus.hidden = !active;
  elements.runIntroStatus.textContent = active ? COPY.status.preparingDungeon : "";
}

function isRunIntroActive(): boolean {
  return !elements.runIntroStatus.hidden;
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

const arrival = new MenuArrival(elements.shell, camera, audio, REDUCED_MOTION_QUERY);
const runIntroDirector = new RunIntroDirector({
  prepare(request) {
    const trace = runIntroLoadTraces.get(request);
    activeRunIntroTrace = trace && dungeonLoadTraces.isActive(trace) ? trace : undefined;
    elements.shell.dataset.runIntroInputGate = "true";
    if (request.runSource) setRunSource(request.runSource);
    if (request.skip) {
      closeThreshold();
      arrival.reset();
    } else {
      const mood = parseDungeonMoodId(resolveSceneLoaderMoodId()) ?? menuCorridor.lastPlayed;
      const restore = trace && introRestores.get(trace);
      runHasStarted = false;
      arrival.begin(mood, activeMapLabel(mood), !!restore?.playerPose);
      // Retire any veil left over from a previous session.
      if (isSceneFadeCovering()) void setSceneFadeOpaque(false, { instant: true });
    }
    void audio.unlock();
    elements.seed.value = request.seed;
    setWelcomeOpen(false);
    if (forcedPlayMoodId) showMetal(forcedPlayMoodId);
    setWelcomeTransitionBusy(false);
    controller.setEnabled(false);
    closeEndOverlay();
    pause.setOpen(false);
  },
  fade(target, options, signal) {
    return setSceneFadeOpaque(target === "opaque", { ...options, signal });
  },
  clearLoader() {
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
    setRunIntroActive(true);
  },
  setTheaterStatus() {
    setRunIntroStatus(COPY.status.enteringDungeon);
  },
  leaveTheater() {
    setRunIntroActive(false);
  },
  waitFrames(count, signal) {
    return waitAnimationFrames(count, signal);
  },
  async buildWorld(seed, signal) {
    if (signal.aborted) return { ok: false, message: "cancelled" };
    const trace = activeRunIntroTrace;
    if (!trace || !dungeonLoadTraces.isActive(trace)) {
      return { ok: false, message: "cancelled" };
    }
    try {
      await buildDungeon(seed, { restore: introRestores.get(trace) }, trace);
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
  async startPresentation({ dungeon: map }, signal) {
    const mood = resolveActiveMood(map).id;
    return arrival.present(mood, activeMapLabel(mood), signal);
  },
  activatePlayMode() {
    setEngineMode("play", { hydrate: false, deferController: true });
  },
  async revealPlay(signal) {
    // Switching from the editor resizes the render target. Wait for the Play
    // loop to replace it before starting the dissolve, even on a fast entry.
    const before = threeRenderCount;
    while (!signal.aborted && threeRenderCount === before) await waitAnimationFrames(1, signal);
    if (signal.aborted) return;
    if (!dungeon) throw new Error("Could not enter the dungeon.");
    const mood = resolveActiveMood(dungeon).id;
    setMusicBed(musicTrackForBiome(mood, { gateOpen: playRuntime.state().quest.gateOpen }));
    audio.syncWorld(world.getAudioFrame());
    await arrival.reveal(
      holdThreshold(mood, activeMapLabel(mood)),
      signal,
      controller.getState().cameraMotion,
    );
    if (!signal.aborted) {
      controller.continueStride(arrival.phase);
      closeThreshold();
    }
  },
  async restorePlayInputAndFocus(signal) {
    setStatus(COPY.status.enterPlay(controls.actionLabel));
    // rAF callbacks run before style/layout. Wait until the intro visibility
    // rule has been painted away before releasing input to the Play canvas.
    for (let frame = 0; frame < 8 && !signal.aborted; frame += 1) {
      await waitAnimationFrames(1, signal);
      if (getComputedStyle(elements.scene).visibility === "visible") break;
    }
    if (signal.aborted) return;
    delete elements.shell.dataset.runIntroInputGate;
    setActiveBiomeMusic();
    playInput.finishRebuild();
    const { quest } = playRuntime.state();
    if (quest.isRunning && !quest.gateOpen) showRunHint();
    const inputEnabled = canEnablePlayController();
    arrival.restoreMovement(mapper, inputEnabled);
    controller.setEnabled(inputEnabled);
    if (!runHasStarted) {
      runHasStarted = true;
      localRunSave.schedule(0);
    }
    const trace = activeRunIntroTrace;
    if (inputEnabled && trace && trace === rendererWarmupTrace) {
      markDungeonLoadInputReady(trace);
    }
    for (let attempt = 0; attempt < 4 && !signal.aborted && !pause.open; attempt += 1) {
      elements.scene.focus({ preventScroll: true });
      if (document.activeElement === elements.scene) return;
      await waitAnimationFrames(1, signal);
    }
  },
  recoverToWelcome(message) {
    arrival.reset();
    closeThreshold();
    finishDungeonLoadTrace(activeRunIntroTrace, "error", message ?? "Run intro recovery");
    delete elements.shell.dataset.runIntroInputGate;
    setSceneLoaderVisible(false);
    setRunIntroActive(false);
    setWelcomeOpen(true);
    if (message) setStatus(message);
  },
  resetIntro(destination) {
    arrival.reset();
    closeThreshold();
    finishDungeonLoadTrace(
      activeRunIntroTrace,
      destination === "superseded" ? "superseded" : "error",
      `Run intro ${destination}`,
    );
    controller.setEnabled(false);
    if (destination !== "superseded") delete elements.shell.dataset.runIntroInputGate;
    setSceneLoaderVisible(false);
    setRunIntroActive(false);
    void setSceneFadeOpaque(false, { instant: true, showLoader: false });
    if (destination === "cancelled") setWelcomeOpen(true);
  },
});

/** The menu and the results dialog both hand off their live corridor. */
function startPlayWithSeed(
  seed: string,
  options: { runSource?: RunSource; restore?: RunResumeActivationPlan; fromGate?: boolean } = {},
): Promise<RunIntroResult> {
  audio.startPlayerRun();
  const normalizedSeed = seed.trim() || makeSeed();
  // Both New Game and Hall replays use the biome's campaign layout.
  if (
    options.runSource === "campaign" &&
    forcedPlayMoodId &&
    !options.restore?.generation.activeFloor
  )
    setGenerationParams(biomeCampaignParams(forcedPlayMoodId));
  const request: RunIntroRequest = {
    seed: normalizedSeed,
    runSource: options.runSource,
    skip: launchConfig.skipRunIntro,
    fromGate: options.fromGate,
    reducedMotion: REDUCED_MOTION_QUERY.matches,
  };
  const trace = openDungeonLoadTrace();
  runIntroLoadTraces.set(request, trace);
  if (options.restore) introRestores.set(trace, options.restore);
  const loading = watchLoading(
    loadStage,
    [playRendererHandle.backend, forcedPlayMoodId, normalizedSeed].join(" "),
  );
  return runIntroDirector
    .start(request)
    .finally(loading.finish)
    .then((result) => {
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

const endings = createRunEndScreen({
  audio,
  controller,
  playRuntime,
  get visualQa() {
    return launchConfig.visualQa.enabled || !!tools?.used;
  },
  get practice() {
    return tools?.used;
  },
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
    get hallRunId() {
      return mapProgress.hallRunId!;
    },
    get difficulty() {
      return getEnemyDensity();
    },
  },
  profile: {
    get current() {
      return playerProfile;
    },
  },
  setMusicBed,
  setActiveBiomeMusic,
  canEnablePlayController,
  recordPlayerRunCompleted,
  playCue,
});

const { closeEndOverlay, showEndOverlay, focusEndAction, showMapScore } = endings;

function renderLeaderboard(entries: readonly LeaderboardEntry[]): void {
  renderWelcomeLeaderboard({
    list: elements.leaderboardList,
    player: playerProfile,
    entries,
    playerBiomeStars,
    onPlaySeed: (entry) => {
      forcedPlayMoodId = parseBiomeId(entry.biome);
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
  elements.welcomeLeaderboard.inert = true;
  try {
    const response = await loadLeaderboard();
    if (sequence !== leaderboardLoadSequence) return;
    playerBiomeStars = response.playerBiomeStars ?? {};
    renderLeaderboard(response.entries);
    elements.welcomeHallToggle.hidden = false;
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
    elements.leaderboardStatus.textContent = response.entries.length
      ? COPY.leaderboard.records(response.entries.length)
      : COPY.leaderboard.empty;
  } catch (error) {
    if (sequence !== leaderboardLoadSequence) return;
    playerBiomeStars = {};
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
    !mapResults.open &&
    !mapRebuildPending &&
    elements.shell.dataset.runIntroInputGate !== "true" &&
    !welcomeOpen &&
    renderWarmupReady &&
    engineMode === "play" &&
    !pause.open &&
    !elements.displayPostFxLab.open &&
    (walk.active || playRuntime.state().runMode === "playing")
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
  heart.mount.mesh.visible = false;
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
      setStatus(COPY.status.enterPlay(controls.actionLabel));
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
    setStatus(COPY.status.enterPlay(controls.actionLabel));
  } else {
    setStatus(readyMessage);
  }
}

// All campaign maps share these four CPU images (1 MiB total). Bake them
// during the initial downloads, without creating any GPU textures.
async function prepareWaterAndLava() {
  for (const steps of [prepareLiquidBed(false), prepareLiquidBed(true), prepareLava()]) {
    let start = performance.now();
    while (!steps.next().done) {
      if (performance.now() - start < 4) continue;
      await yieldToEventLoop();
      start = performance.now();
    }
  }
}

// Submit decoded material maps in small batches after shaders link.
async function uploadVisibleMaps(current: () => boolean, root: THREE.Object3D = scene) {
  const maps = new Set<THREE.Texture>();
  const seen = new Set<THREE.Material>();
  root.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (seen.has(material)) continue;
      seen.add(material);
      for (const value of Object.values(material)) {
        if (
          value instanceof THREE.Texture &&
          !value.isRenderTargetTexture &&
          value.image?.width &&
          value.version > 0 &&
          uploadedVersions.get(value) !== value.version
        ) {
          maps.add(value);
        }
      }
    }
  });
  if (!maps.size) return;
  // Request the large decodes together. Waiting for each image between
  // uploads can cost a whole paint even if the texture is already cached.
  const images = new Set<HTMLImageElement>();
  for (const map of maps) {
    const image = map.image;
    if (image instanceof HTMLImageElement && image.width * image.height >= 512 * 512) {
      images.add(image);
    }
  }
  await Promise.all([yieldMapLoadFrame(), ...Array.from(images, (image) => image.decode())]);
  if (!current()) return;
  let start = performance.now();
  let pixels = 0;
  for (const map of maps) {
    const image = map.image as { width: number; height: number };
    renderer.initTexture(map);
    if (!uploadedVersions.has(map)) map.addEventListener("dispose", forgetUpload);
    uploadedVersions.set(map, map.version);
    pixels += image.width * image.height;
    if (pixels >= 2 * 1024 * 1024 || performance.now() - start >= 4) {
      pixels = 0;
      await yieldMapLoadFrame();
      if (!current()) return;
      start = performance.now();
    }
  }
}

// The boot and subsequent descents must submit exactly the same passes.
async function preparePlayDraw(current: () => boolean, onSceneLinked?: () => void) {
  world.prepareVisibleZone(camera.position);
  world.setPickupEffectsWarmupVisible(true);
  playView.setWarmupVisible(true);
  heart.mount.mesh.visible = true;
  await Promise.all([initialEnvironment ?? lighting.bindEnvironment(renderer), povPost.grainReady]);
  await yieldMapLoadFrame();
  if (!current()) return;
  await uploadEnemyAtlas(renderer, world.getActiveEnemyRuntime(), current, yieldMapLoadFrame);
  if (!current()) return;
  if (
    (playRendererHandle.isWebGpuRenderer ||
      (renderCaps.canCompileAsync && renderCaps.allowAsyncShaderWarmup)) &&
    typeof renderer.compileAsync === "function"
  ) {
    if (!webGlRenderer) {
      // WebGPU shares the command encoder. Finish staged transfers before
      // compiling the scene pass so its first draw cannot bulk-upload them.
      await uploadVisibleMaps(current);
    }
    if (!current()) return;
    await povPost.compileAsync(renderer, scene, camera, {
      current,
      nextFrame: yieldMapLoadFrame,
    });
    if (webGlRenderer && current()) await uploadVisibleMaps(current);
    // WebGPU shares compile state. Warm the unlit stair separately, using
    // the same offscreen target we will draw into after the final gate.
    if (current()) {
      const stair = world.previewPassage();
      playView.runner.preview(stair);
      await povPost.compileAsync(renderer, stair, camera);
    }
  }
  onSceneLinked?.();
  if (current()) {
    await povPost.primeGeometry(renderer, scene, camera, current, yieldMapLoadFrame);
  }
  if (!current()) return;
  await yieldMapLoadFrame();
  if (!current()) return;
  // WebGL primes geometry straight into the scene target. Let the full-screen
  // programs link during texture uploads, stair compilation and geometry draws.
  // Only the composite draw below needs them. Polling a link is not progress.
  if (compositeReady) {
    const composite = await compositeReady;
    if (composite) throw composite.error;
    if (!current()) return;
  }
  // Frames during async compilation hide unequipped hands. Restore them
  // for the real depth pass before the first torch appears.
  playView.setWarmupVisible(true);
  keyCamera.warm(renderer, scene, world, camera);
  itemModels.draw(renderer, itemBreaks, 0);
  povPost.warmup(renderer, scene, camera);
}

function startRendererWarmup(
  sequence: number,
  readyMessage: string,
  trace?: DungeonLoadTrace,
  reuse = false,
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
        const drawStartedAt = performance.now();
        if (reuse) world.prepareVisibleZone(camera.position);
        else await preparePlayDraw(() => isCurrentRendererWarmup(sequence, trace));
        warmupWorkMs += performance.now() - drawStartedAt;
      } catch (error) {
        warmupError = error;
      }
      if (!isCurrentRendererWarmup(sequence, trace)) return;
      try {
        world.setPickupEffectsWarmupVisible(false);
        playView.setWarmupVisible(false);
        heart.mount.mesh.visible = false;
        if (warmupError === null) {
          // Submit a real frame without the extra warmup meshes. WebGPU may still
          // be compiling the first submission after render() returns.
          await yieldMapLoadFrame();
          if (!isCurrentRendererWarmup(sequence, trace)) return;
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

function showRunHint() {
  // Start the full reading time once the map has cleared and input is available.
  if (elements.shell.dataset.runIntroInputGate === "true") return;
  let first = false;
  if (!playerProfile.hasCompletedRun) {
    try {
      const key = "dungeon-escape:movement-hint";
      first = !localStorage.getItem(key);
      if (first) localStorage.setItem(key, "seen");
    } catch {
      /* Private storage may be disabled. The guide stays available. */
    }
  }
  if (first)
    elements.mapToggle.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.92 }, { opacity: 0 }],
      5400,
    );
  const { keysFound, keysTotal } = playRuntime.state().quest;
  showObjectiveBanner(COPY.objective.findKeys(keysFound, keysTotal));
}

// Dirty-tracking for the quest HUD. syncQuestHud() runs every simulation frame;
// without this guard it rebuilds the full QuestSnapshot + toggles DOM classes even
// when no key/gate state changed. We compare the cheap quest getters instead.

function syncQuestHud(): void {
  const state = playRuntime.state();
  if (!runHud.syncQuest(state.quest) || state.runMode === "dead") return;
  // The fourth key opened the gate: one banner, and a stronger music bed.
  setActiveBiomeMusic();
  const final = openGateLeadsToEscape();
  if (final) endings.prepareVictory();
  const gate = final ? COPY.objective.openGate : COPY.objective.nextGate;
  showObjectiveBanner(gate, "gate");
}

function applyPersistedRunSession(plan: RunResumeActivationPlan): void {
  const state = playRuntime.restore(plan.persistedSession, plan.runtimeProgress);
  applyRunResumePlan(plan, false);
  if (plan.playerPose) syncDomainExplore();
  runHud.resetTimer();
  runHud.status.reset();
  runHud.syncStatus();
  runHud.syncTimer();
  controller.setSolidColliders(world.getSolidColliders());
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.gateOpen = String(state.quest.gateOpen);
  elements.shell.dataset.keys = String(state.quest.keysFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  runHud.resetQuest(state.quest.gateOpen);
  if (state.quest.gateOpen && openGateLeadsToEscape()) endings.prepareVictory();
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
async function rebuildDungeonCovered(
  build: () => void | Promise<unknown>,
  retry = false,
): Promise<void> {
  if (mapRebuildPending) return;
  if (cancelRunIntroBeforeDirectDungeonBuild()) return;
  mapRebuildPending = true;
  const loading = watchLoading(
    loadStage,
    [playRendererHandle.backend, forcedPlayMoodId, dungeon?.seed].join(" "),
  );
  cancelWalk();
  if (engineMode === "play" && !welcomeOpen) setMusicBed("descent");
  controller.setEnabled(false);
  try {
    await setSceneFadeOpaque(true, { durationMs: 180, showLoader: !retry });
    if (retry) arrival.beginRetry();
    await build();
    // The reveal waits for the new world's compiled first frame; otherwise the
    // old layout flashes through the fade and the new one pops in behind it.
    await waitForRendererWarmup(10_000);
    if (retry) {
      audio.syncWorld(world.getAudioFrame());
      if (dungeon)
        setMusicBed(musicTrackForBiome(resolveActiveMood(dungeon).id, { gateOpen: false }));
      const enter = arrival.revealRetry();
      await setSceneFadeOpaque(false, { instant: true });
      await enter;
      controller.continueStride(arrival.phase);
      runHasStarted = true;
      localRunSave.schedule(0);
    }
  } catch (error) {
    console.error("Dungeon rebuild failed", error);
  } finally {
    try {
      if (retry) arrival.reset();
      if (isSceneFadeCovering()) await setSceneFadeOpaque(false, { durationMs: 240 });
    } finally {
      loading.finish();
      mapRebuildPending = false;
      if (audio.currentMusic === "descent") {
        if (welcomeOpen) syncWelcomeMusic();
        else setActiveBiomeMusic();
      }
      playInput.finishRebuild();
      arrival.restoreMovement(mapper, canEnablePlayController());
      controller.setEnabled(canEnablePlayController());
    }
  }
}

function rebuildCurrentMap(): Promise<DungeonRuntimeState> {
  const floor = dungeon?.floor;
  return buildDungeon(floor?.rootSeed ?? dungeon?.seed, { activeFloor: floor?.index });
}

/** Rebuild the current seed from the pause menu (same as R while options open). */
function restartCurrentMap(): void {
  audio.startPlayerRun();
  void audio.unlock();
  pause.endTouch();
  void rebuildDungeonCovered(async () => {
    closeEndOverlay();
    pause.setOpen(false);
    await rebuildCurrentMap();
    setStatus(COPY.pause.restarted);
  }, true);
}

/** Leave play and open the welcome screen without wiping the continue save. */
function returnToMainScreen(): void {
  cancelWalk();
  runIntroDirector.cancel();
  void audio.unlock();
  pause.endTouch();
  closeEndOverlay();
  pause.setOpen(false);
  localRunSave.flush();
  const save = readLocalRunSave();
  if (canContinueCampaign(save)) {
    setContinueCandidate(save.state, "", {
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

/** Resolve active mood: forced biome (New Game or Undercroft map), URL, profile, or seed. */
function resolveActiveMood(nextDungeon: DungeonData) {
  if (forcedPlayMoodId) return getDungeonMood(forcedPlayMoodId);
  const forced = parseDungeonMoodId(launchConfig.mood);
  if (forced) return getDungeonMood(forced);
  return resolveDungeonMood(
    nextDungeon.floor ? { seedHash: hashSeed(nextDungeon.floor.rootSeed) } : nextDungeon,
    generationParams.profile,
  );
}

function activeMapLabel(id: DungeonMoodId) {
  return runSource === "campaign" ? campaignMapLabel(id, playerProfile) : getDungeonMood(id).label;
}

function applyAtmosphereFromParams(): void {
  world.setDecorDensity(getDecorDensity());
  world.setEnemyDensity(getEnemyDensity());
  const moodBias = dungeon ? resolveActiveMood(dungeon).exposureBias : 0;
  renderer.toneMappingExposure = resolveDungeonExposure(getLightLevel(), moodBias);
}

function applyDungeonMood(nextDungeon: DungeonData): ReturnType<typeof resolveDungeonMood> {
  const mood = resolveActiveMood(nextDungeon);
  if (runSource === "campaign") {
    document.body.dataset.biomeId = mood.id;
    runMetal(mood.id);
  }
  itemBreaks.ancient = mood.id === "ancient";
  itemModels.reset();
  lighting.applyMood(mood);
  povPost.setMood(mood.id);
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

let hoverTimer: number | undefined;
let lastUiClickAt = 0;

/** Light global UI SFX so menus, toggles, and pickers feel like a game shell. */
function wireInterfaceSounds(): void {
  document.addEventListener(
    "click",
    (event) => {
      window.clearTimeout(hoverTimer);
      if (event.detail !== 0) return;
      const target = resolveUiSoundTarget(event.target);
      if (target && !target.closest("#map-toggle, .touch-controls"))
        playCue(resolveUiClickCue(target));
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      window.clearTimeout(hoverTimer);
      if (event.button !== 0) return;
      const target = resolveUiSoundTarget(event.target);
      if (!target || target.closest("#scene, #map-toggle, .touch-controls")) return;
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
      if (!target || target.closest("#scene, #map-toggle, .touch-controls")) return;
      const cue = resolveUiHoverCue(target);
      if (!cue) return;
      if (event.pointerType !== "mouse" || target === resolveUiSoundTarget(event.relatedTarget))
        return;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => {
        if (target.matches(":hover:enabled")) playCue(cue);
      }, 100);
    },
    true,
  );

  document.addEventListener(
    "change",
    (event) => {
      const cue = resolveUiChangeCue(event.target);
      if (cue && cue !== "uiTick") playCue(cue);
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
  const overlay = elements.eventFlash;
  if (overlay.classList.contains("is-active")) {
    // Only an overlapping flash needs to restart an unfinished animation.
    overlay.classList.remove("is-active");
    void overlay.offsetWidth;
  }
  overlay.onanimationend = () => overlay.classList.remove("is-active");
  overlay.classList.add("is-active");
}

function triggerDamageFeedback(
  knockback: { x: number; z: number } | null,
  washKind: DamageWashKind,
  amount: number,
  attacker: { position: { x: number; z: number }; voice: unknown } | null,
): void {
  if (powerMoment.inhaling) return;
  controller.applyKnockback(knockback?.x ?? 0, knockback?.z ?? 0);
  if (povPost.power.clock.y === 0) return;
  const source = attacker?.position;
  hurt.hit(
    washKind,
    amount,
    attacker?.voice,
    source ? source.x - playerPosition.x : -(knockback?.x ?? 0),
    source ? source.z - playerPosition.z : -(knockback?.z ?? 0),
    controller.getState().lookYaw,
  );
  const direct = washKind === "enemy" || washKind === "spikes";
  if (direct && !REDUCED_MOTION_QUERY.matches) {
    playView.shake(FEEL.trauma.hurt * 0.46 * hurt.strength);
    if (washKind === "spikes") playView.feedback.stop(0.043);
  }
  if (washKind !== "enemy") {
    playView.hazardHit();
    audio.playHurt(washKind === "ice" ? "frost" : washKind);
  } else if (!attacker) audio.play("damage");
  if (mapper.usingPad) {
    if (washKind === "fire") mapper.rumble(0.12, 0.49, 126);
    else if (washKind === "toxin") mapper.rumble(0.32, 0.04, 215);
    else if (washKind === "spikes") mapper.rumble(0.72, 0.91, 98);
    else mapper.rumble(hurt.strength * 0.84, hurt.strength * 0.45, 125);
  }
  elements.playVitals.dataset.damageKind = washKind;
  heart.hit(washKind === "enemy" ? hurt.contact : washKind);
}

function applyCameraSettings(): void {
  const motion = Number(elements.cameraMotion.value) / 100;
  controller.setCameraMotion(motion);
  elements.cameraMotionLabel.value = `${elements.cameraMotion.value}%`;
}

function updateResolve(): void {
  const { resolve, maxHearts } = playRuntime.state();
  showResolve(resolve, maxHearts);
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

const compass = new GateCompass(new GateNeedle(elements.gateCompass));
const prompt = new InteractionPrompt(elements.interactionPrompt, elements.interactionLabel);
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
    chests: world.getActiveFloorRuntime()?.chests,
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
  noteLoadBatch();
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
  const stage = terminal === "error" || terminal === "timeout" ? loadStage() : undefined;
  const snapshot = dungeonLoadTraces.finish(trace, terminal, detail);
  if (!snapshot) return;
  if (stage) {
    const context = [playRendererHandle.backend, forcedPlayMoodId, elements.seed.value].join(" ");
    recordLoad(context + " " + Math.round(snapshot.totalMs) + " ms · error · " + stage);
  }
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

function captureDungeon(nextDungeon: DungeonData, params: DungeonParams) {
  const captured = domainBridge.captureBuild({
    ...params,
    seed: nextDungeon.seed,
    topologySignature: nextDungeon.topologySignature,
    floor: nextDungeon.floor?.number ?? 1,
  });
  if (!captured.ok) {
    const error = new Error(`Dungeon build rejected: ${captured.error.message}`);
    setStatus(error.message);
    throw error;
  }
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
  if (persistBuild) captureDungeon(nextDungeon, params);
  // Parent covers (intro and rebuildDungeonCovered) own reveal.
  // Never self-own a cover-and-wait here: that deadlocked first-map loads when
  // the warmup rAF and the waiter both stalled behind the same fade.
  // Keep a retry dark until the walk resumes. The slow-load indicator still
  // belongs to waitForRendererWarmup if the renderer exceeds its budget.
  if (!arrival.active && isSceneFadeCovering()) setSceneLoaderVisible(true);
  const warmupSequence = beginRendererWarmup();
  const loadStartedAt = performance.now();
  let sliceStarted = loadStartedAt;
  const yieldIfCovered = async (): Promise<void> => {
    // Several small scene steps fit between paints. Yield once per time
    // budget instead of spending a frame on every generator boundary.
    if (!isMapLoadCovered() || performance.now() - sliceStarted < (arrival.active ? 6 : 12)) return;
    await yieldMapLoadFrame();
    sliceStarted = performance.now();
  };

  clearThreat();
  releasePassage();
  mapProgress = options.restore?.mapProgress ?? { startSeconds: 0, startDistance: 0, defeated: 0 };
  mapProgress.hallRunId ??=
    crypto.randomUUID?.() ?? `run_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
  dungeon = nextDungeon;
  world.prepareDestination(destinationMood());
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
  const reuse = nextDungeon === prepared?.map;
  prepared = undefined;
  let state = reuse
    ? playRuntime.state()
    : await playRuntime.loadWithYield(
        {
          dungeon,
          mood,
          loadTrace: trace,
          legacyMap: options.restore?.runtimeProgress?.legacyMap,
          carryPhoenix: (options.restore?.runtimeProgress?.progress.phoenixCharges ?? 0) > 0,
        },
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
  slideFloor = "stone";
  controller.setSurfaceMovement(1, 1);
  controller.setControlMods({});
  runHud.clearHazard();
  elements.playVitals.dataset.damageKind = "enemy";
  runHud.resetTimer();
  runHud.syncTimer();
  trace?.begin("atmosphere");
  const atmosphereStartedAt = performance.now();
  try {
    if (!reuse) atmosphere.setDungeon(dungeon, mood);
  } finally {
    trace?.end("atmosphere");
  }
  const atmosphereMs = performance.now() - atmosphereStartedAt;
  await yieldIfCovered();
  if (trace && !dungeonLoadTraces.isActive(trace)) return getRuntimeState();
  controller.setDungeon(dungeon, arrival.approach(dungeon, world));
  configureGate();
  controller.setBlockedCells([]);
  trace?.begin("colliderIndex");
  try {
    controller.setSolidColliders(world.getSolidColliders());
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
  audio.preparePlayerLines(world.isShotgunEquipped, world.isPhoenixArmed);
  if (options.restore?.playerPose) syncDomainExplore();
  controller.setEnabled(canEnablePlayController());
  setEditorStatus(
    `PLAY MAP · FLOOR ${nextDungeon.floor?.number ?? 1}/${nextDungeon.floor?.count ?? 1} · ${nextDungeon.stats.roomCount} ROOMS · ${nextDungeon.stats.loopCount} LOOPS`,
    "ready",
  );
  elements.shell.dataset.ready = "true";
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.gateOpen = String(state.quest.gateOpen);
  elements.shell.dataset.keys = String(state.quest.keysFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  elements.editorCell.textContent = `SPAWN ${formatCell(dungeon.spawn)}`;
  hurt = new HurtState();
  resetVitalsHud();
  chargeSpent = false;
  playView.reset();
  powerMoment.reset();
  itemBreaks.reset(world);
  runHud.resetQuest(state.quest.gateOpen);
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
  if (engineMode === "play" && state.runMode === "playing" && !state.quest.gateOpen) {
    showRunHint();
  } else {
    hideObjectiveBanner();
  }
  updateReadout();
  toggleMap(mapExpanded);
  // Players never need profile/renderer telemetry in the pause strip.
  if (localDevTools) setStatus(message);
  else if (engineMode === "play") setStatus(COPY.status.enterPlay(controls.actionLabel));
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
    residentFloorCount: 1,
  });
  startRendererWarmup(warmupSequence, message, trace, reuse);
  if (persistBuild) {
    domainBridge.syncSession(playRuntime.snapshot());
    if (!arrival.active) {
      runHasStarted = true;
      localRunSave.schedule(0);
    }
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
  if (trace && tools?.floor !== undefined) {
    options = { ...options, activeFloor: tools.floor, params: tools.layout };
  }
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
    // Map Tools pass params to ask for another layout; every other custom build repeats the map.
    if (runSource !== "custom" || options.params || undercroftMap?.seed !== normalizedSeed)
      undercroftMap = null;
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
      if (
        prepared &&
        prepared.id === requestedCampaignMood &&
        prepared.seed === normalizedSeed &&
        !options.restore &&
        !options.params &&
        !activeFloor
      ) {
        generated = prepared.map;
      } else if (undercroftMap) {
        generated = importMap(exportMap(undercroftMap)).present.dungeon;
      } else {
        const moodId =
          requestedCampaignMood ??
          resolveDungeonMood({ seedHash: hashSeed(rootSeed) }, params.profile).id;
        const floorCount = runSource === "campaign" ? biomeCampaignFloorCount(moodId) : 1;
        generated = (
          await generateDungeonBuildWithYield(
            { seed: rootSeed, params, floorCount, activeFloor },
            yieldMapLoadFrame,
          )
        ).dungeon;
      }
    } finally {
      loadTrace.end("generation");
    }
    const mood = resolveActiveMood(generated);
    const label = activeMapLabel(mood.id);
    const statusMessage = localDevTools
      ? COPY.status.generation(params.profile, label)
      : COPY.status.generationPlayer(label);
    return await activateDungeon(generated, statusMessage, params, options, loadTrace);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate the dungeon.";
    finishDungeonLoadTrace(loadTrace, "error", message);
    setEditorStatus("PLAY MAP · GENERATION FAILED", "error");
    setStatus(message);
    throw error;
  }
}

function setEditorSurface(
  nextSurface: EditorSurface,
  options: { loadEditor?: boolean } = {},
): void {
  elements.editorWorkspace.dataset.editorSurface = nextSurface;
  elements.editorRuntimeSurface.hidden = nextSurface !== "runtime";
  elements.undercroft.hidden = nextSurface !== "undercroft";
  if (nextSurface === "undercroft" && engineMode === "editor" && !isRunIntroActive()) {
    void openUndercroft().catch((error: unknown) => {
      console.error("Could not open the Undercroft", error);
      returnToMainScreen();
      elements.welcomeStatus.textContent = "Could not open the Undercroft. Try again.";
    });
    return;
  }
  undercroftEditor?.close();
  if (
    nextSurface === "runtime" &&
    engineMode === "debug" &&
    options.loadEditor !== false &&
    Boolean(elements.shell.dataset.engineMode)
  ) {
    if (dungeon) editorView.setDungeon(dungeon, resolveActiveMood(dungeon));
    editorView.setDebug(true);
    void editorView.ensureLoaded().then(() => editorView.redraw());
  }
}

/** Starts a custom run on exactly the map the Undercroft shows. */
function playUndercroftMap(map: MapDocument): void {
  void audio.unlock();
  void rebuildDungeonCovered(async () => {
    try {
      const sides = map.rooms.flatMap((room) => [room.width, room.height]);
      forcedPlayMoodId = map.biome;
      // Fights and light follow the biome's campaign level; the layout is the map's own.
      setGenerationParams({
        ...biomeCampaignParams(map.biome),
        profile: "custom",
        roomTarget: map.rooms.length,
        loopRate: Math.min(
          100,
          Math.round(((map.links.length - map.rooms.length + 1) / map.rooms.length) * 100),
        ),
        decorDensity: Math.round((map.decorDensity ?? 1) * 100),
        mapWidth: map.width,
        mapHeight: map.height,
        minRoomSize: Math.min(15, ...sides),
        maxRoomSize: Math.max(...sides),
        corridorRadius: map.corridorRadius,
        roomPadding: 1,
      });
      setRunSource("custom");
      undercroftMap = map;
      await buildDungeon(map.seed);
      setEngineMode("play", { hydrate: false });
    } catch (error) {
      undercroftEditor?.tell(
        error instanceof Error ? error.message : "Could not start this map.",
        true,
      );
      throw error;
    }
  });
}

function selectEditorSpawn(cell: { x: number; y: number }): void {
  if (!dungeon || engineMode !== "editor") return;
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
  configureGate();
  controller.setBlockedCells([]);
  controller.setSolidColliders(world.getSolidColliders());
  editorView.setDungeon(dungeon, mood);
  editorView.setSpawn(cell);
  elements.editorCell.textContent = `SPAWN ${formatCell(cell)} · EXIT ${formatCell(dungeon.exit)}`;
  elements.shell.dataset.spawn = `${cell.x},${cell.y}`;
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.gateOpen = String(state.quest.gateOpen);
  elements.shell.dataset.keys = String(state.quest.keysFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  runHud.resetQuest(state.quest.gateOpen);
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
      setEditorSurface(nextMode === "debug" ? "runtime" : "undercroft");
    }
    return;
  }
  engineMode = nextMode;
  pause.setDisplayLabOpen(false, false);
  // Apply the play DPR cap immediately; waiting for browser resize caused the
  // game to keep the editor-resolution render target.
  resize();
  const external = nextMode !== "play";
  if (external) {
    audio.stopWorldAmbience(arrival.active);
    if (!welcomeOpen && !descending()) setMusicBed(null);
  }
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
    if (dungeon) editorView.setDungeon(dungeon, resolveActiveMood(dungeon));
    editorView.setDebug(nextMode === "debug");
  }
  if (nextMode === "editor" && options.loadEditor !== false) setEditorSurface("undercroft");
  else setEditorSurface("runtime", { loadEditor: options.loadEditor });
  // Play starts with options closed (minimal HUD). Creation/Debug keep tools docked.
  if (nextMode === "play") pause.setOpen(false);
  else pause.setOpen(false); // forces docked tools visible via engine mode CSS
  const runtimeState = playRuntime.state();
  if (runtimeState.runMode === "playing") closeEndOverlay();
  else showEndOverlay(runtimeState.runMode);
  audio.setPaused(
    !arrival.active &&
      (nextMode !== "play" || (!controller.getState().locked && !pause.pointerFree)),
  );
  setStatus(
    nextMode === "play"
      ? COPY.status.enterPlay(controls.actionLabel)
      : nextMode === "editor"
        ? "The Undercroft. Draw a map, then play it."
        : "Debug mode. Graph, rooms, and telemetry visible.",
  );
  // Entering play mid-session: replay intro if the hunt is still open.
  if (
    nextMode === "play" &&
    dungeon &&
    runtimeState.quest.isRunning &&
    !runtimeState.quest.gateOpen
  ) {
    showRunHint();
  } else if (nextMode !== "play") {
    hideObjectiveBanner();
  }
  if (elements.shell.dataset.runIntroInputGate !== "true") {
    if (initialized) playCue("mode");
    flash();
  }
  scheduleMinimapLayout();
  if (nextMode === "debug" && options.loadEditor !== false) {
    void editorView.ensureLoaded().then(() => editorView.redraw());
  }
}

function toggleMap(forceExpanded = !mapExpanded): void {
  if (mapExpanded !== forceExpanded) {
    const from = elements.mapPanel.getBoundingClientRect();
    mapExpanded = forceExpanded;
    // The instruments travel to the corners of the sheet and back.
    settle(
      [
        elements.runTimer,
        elements.playKeys,
        elements.inventory,
        elements.playProgress,
        elements.gateCompass,
        elements.playVitals,
      ],
      () => elements.mapPanel.classList.toggle("is-expanded", mapExpanded),
    );
    turnMap(elements.mapPanel, elements.minimap, from);
    refreshMinimapViewport();
    drawMap(true);
    playCue(mapExpanded ? "uiSelect" : "uiBack");
  }
  elements.mapToggle.setAttribute("aria-expanded", String(mapExpanded));
  mapper.setContext({ mapExpanded });
  syncControlLabels(mapExpanded);
  scheduleMinimapLayout();
}

function makeSeed(): string {
  return mintCampaignSeed();
}

function refreshMinimapViewport(): void {
  // Measure once here instead of on every minimap redraw (which fires on each
  // cell change). Called from resize() and at boot.
  if (!elements.playHud.offsetWidth) return;
  const scale = elements.playHud.getBoundingClientRect().width / elements.playHud.offsetWidth;
  minimapViewport.expanded = mapExpanded;
  minimapViewport.width = elements.minimap.clientWidth * scale;
  minimapViewport.height = elements.minimap.clientHeight * scale;
  minimapViewport.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
}

function scheduleMinimapLayout(): void {
  minimapLayout.schedule();
}

const headMotion = new HeadMotion();
const movingHud = [
  elements.playVitals,
  elements.playLife,
  elements.runTimer,
  elements.playKeys,
  elements.inventory,
  elements.minimap,
];
let viewHeight = window.innerHeight;
function resize(): void {
  const height = window.innerHeight;
  viewHeight = height;
  const width = window.innerWidth;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (walk.active || mapResults.open) {
    walk.camera.aspect = camera.aspect;
    walk.camera.updateProjectionMatrix();
  }
  // Play draws the scene plus a full-screen lens pass. Keep its buffer at 1x
  // so a first run does not silently retain the editor's higher DPR.
  const dpr = sizeRenderer(width, height, engineMode === "play" || shellDescent());
  povPost.setSize(width, height, dpr);
  keyCamera.resize();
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
  gateOpen?: boolean;
  keysFound?: number;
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
  dataset.residentFloorCount = String(dungeon ? 1 : 0);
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
    gateOpen: state.quest.gateOpen,
    keysFound: state.quest.keysFound,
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
  setRunSource("custom");
  const params = captureEditorParams();
  void rebuildDungeonCovered(async () => {
    await buildDungeon(elements.seed.value, { params });
    playCue("metal");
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
  setEditorStatus("PLAY MAP · UPDATING", "updating");
  regenerateTimer = window.setTimeout(() => {
    elements.profileSelect.value = "custom";
    setRunSource("custom");
    void buildDungeon(elements.seed.value, { params }).then(() => {
      audio.play("metal");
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
    setRunSource("custom");
    void rebuildDungeonCovered(async () => {
      await buildDungeon(elements.seed.value, { params });
      playCue("metal");
      setStatus(`Preset ${id} applied and regenerated.`);
    });
  });
});
elements.cameraSensitivity.addEventListener("input", () => {
  if (!controls.write({ mouseSensitivity: Number(elements.cameraSensitivity.value) / 100 }))
    setStatus("Could not save settings.");
  elements.cameraSensitivityLabel.value = elements.cameraSensitivity.value + "%";
});
elements.cameraMotion.addEventListener("input", () =>
  updateUserSettings({ cameraMotion: Number(elements.cameraMotion.value) / 100 }),
);
elements.reroll.addEventListener("click", () => {
  if (!localDevTools) return;
  elements.seed.value = makeSeed();
  setRunSource("custom");
  void rebuildDungeonCovered(async () => {
    await buildDungeon(elements.seed.value, { params: generationParams });
    playCue("metal");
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
      playCue("metal");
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
const newGame = bindPlayerName(
  () => playerProfile,
  (profile) => {
    playerProfile = profile;
    refreshSaveTitle(elements.welcomeScreen);
    if (welcomeOpen) void refreshLeaderboard();
  },
);
elements.welcomeNew.addEventListener("click", () => {
  if (!welcomeOpen || elements.welcomeHome.hidden) return;
  void audio.unlock();
  newGame(showBiomePicker);
});
bindScoreRetry(elements.scoreRetry, refreshLeaderboard);
elements.leaderboardRetry.addEventListener("click", () => {
  if (!elements.leaderboardRetry.disabled) void refreshLeaderboard();
});
elements.welcomeScreen.addEventListener("menulanguage", () => void refreshLeaderboard());
elements.welcomeHallToggle.addEventListener("click", () => {
  toggleHall(elements.welcomeLeaderboard, elements.welcomeHallToggle);
  syncWelcomeMusic();
});
elements.welcomeProfileEdit.addEventListener("click", () => {
  showPlayerProfileEditor();
});
elements.welcomeProfileBack.addEventListener("click", () => {
  showWelcomeHome();
  window.requestAnimationFrame(() => elements.welcomeProfileEdit.focus());
});
elements.biomePickerBack.addEventListener("click", () => {
  showWelcomeHome();
  window.requestAnimationFrame(() => elements.welcomeNew.focus());
});
elements.welcomeContinue.addEventListener("click", () => {
  if (elements.welcomeScreen.getAttribute("aria-busy") === "true") return;
  void (async () => {
    const save = readLocalRunSave();
    const validSave = canContinueCampaign(save) ? save : null;
    const state = validSave?.state ?? continueDomainState;
    if (!state) return setWelcomeOpen(true);

    void audio.unlock();
    setMusicBed("descent");
    setWelcomeTransitionBusy(true, COPY.status.restoringDungeon);
    try {
      setRunSource("campaign");
      undercroftMap = null;
      applyDungeonDomainParams(state);
      const restore = planRunResumeRestore(state, validSave?.resume);
      forcedPlayMoodId = parseDungeonMoodId(restore.generation.campaignBiomeId);
      const result = await startPlayWithSeed(restore.generation.seed, { restore });
      if (result.kind !== "entered-play") return;
      setStatus(
        `Continued run · seed ${state.seed}. ${COPY.status.enterPlay(controls.actionLabel)}`,
      );
    } catch (error) {
      setWelcomeOpen(true);
      console.warn("Could not restore saved dungeon", error);
      setWelcomeTransitionBusy(false, "Could not restore this run. Try again or start a new game.");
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
  confirmLeave(true, restartCurrentMap);
});
elements.optionsHome.addEventListener("click", () => {
  if (leavePrompt.open) return;
  confirmLeave(false, returnToMainScreen);
  // Start the worker behind the confirmation, as on a floor crossing.
  // Cancel (including Escape) must release the unused canvas.
  menuCorridor.prepareLanding(menuCorridor.lastPlayed);
  leavePrompt.addEventListener(
    "close",
    () => {
      if (!welcomeOpen) menuCorridor.dispose();
    },
    { once: true },
  );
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
function onMusicToggleClick(): void {
  void audio.unlock();
  setMusicMutedPreference(!audio.isMusicMuted, { playClick: false });
}
elements.welcomeMusicToggle.addEventListener("click", onMusicToggleClick);
function applyPreferences(next: UserSettings, old?: UserSettings) {
  userSettings = next;
  if (next.detailedLight !== old?.detailedLight) povPost.power.volume.fine = next.detailedLight;
  if (next.textureSmoothing !== old?.textureSmoothing && old) {
    const { textureSmoothing } = next;
    textureRegistry.setSmoothing(textureSmoothing);
    setStatus("Textures · " + textureRegistry.diagnostics().registered);
  }
  if (old && next.scale !== old.scale) {
    const { innerWidth: width, innerHeight: height } = window;
    povPost.setSize(width, height, sizeRenderer(width, height, true));
  }
  if (old && next.fov !== old.fov) controller.setFieldOfView(next.fov);
  if (
    !old ||
    next.bodycam !== old.bodycam ||
    next.bodycamLens !== old.bodycamLens ||
    next.reducedMotion !== old.reducedMotion ||
    next.fov !== old.fov
  ) {
    const reduced = next.reducedMotion || REDUCED_MOTION_QUERY.matches;
    controller.setBodycam(next.bodycam, next.bodycamLens, reduced);
    const lens = computeBodycamLens(next.bodycam, next.bodycamLens, next.fov, reduced);
    povPost.setBodycamLens(lens.panini, lens.barrel);
  }
  if (next.cameraMotion !== old?.cameraMotion) {
    elements.cameraMotion.value = String(Math.round(next.cameraMotion * 100));
    applyCameraSettings();
  }
  if (next.crtEnabled === null && old?.crtEnabled != null) displayLab.restoreCrt();
  playView.shakeAmount = next.shake;
}
function syncPreferences() {
  const sensitivity = Math.round(controls.read().mouseSensitivity * 100);
  elements.cameraSensitivity.value = String(sensitivity);
  elements.cameraSensitivityLabel.value = sensitivity + "%";
  syncControlLabels(mapExpanded);
  syncMusicToggleUi();
  if (pause.open && elements.shell.dataset.pausePane === "settings")
    elements.optionsTitle.textContent = COPY.pause.settings;
}
elements.welcomeScreen.addEventListener("menulanguage", syncPreferences);
elements.welcomeScreen.addEventListener("inputsettings", syncPreferences);

elements.retry.addEventListener("click", () => {
  if (mapRebuildPending || elements.endOverlay.getAttribute("aria-busy") === "true") return;
  elements.endOverlay.setAttribute("aria-busy", "true");
  void rebuildDungeonCovered(rebuildCurrentMap, true).finally(() =>
    elements.endOverlay.removeAttribute("aria-busy"),
  );
});
elements.newDungeon.addEventListener("click", () => {
  if (mapRebuildPending || elements.endOverlay.getAttribute("aria-busy") === "true") return;
  if (runSource === "custom") {
    setEngineMode("editor", { hydrate: false });
    return;
  }
  elements.endOverlay.setAttribute("aria-busy", "true");
  elements.seed.value = makeSeed();
  void rebuildDungeonCovered(() => buildDungeon()).finally(() =>
    elements.endOverlay.removeAttribute("aria-busy"),
  );
});
elements.endHome.addEventListener("click", () => {
  if (mapRebuildPending || elements.endOverlay.getAttribute("aria-busy") === "true") return;
  returnToMainScreen();
});
elements.endNextBiome.addEventListener("click", () => {
  if (
    runSource !== "campaign" ||
    elements.endNextBiome.disabled ||
    elements.endOverlay.getAttribute("aria-busy") === "true"
  )
    return;
  const biomeId = parseDungeonMoodId(elements.endNextBiome.dataset.biomeId);
  if (!biomeId) return;
  elements.endOverlay.setAttribute("aria-busy", "true");
  startNewGameWithBiome(biomeId);
});
window.addEventListener("beforeunload", (event) => {
  if (!welcomeOpen && engineMode === "play" && playRuntime.state().runMode === "playing") {
    event.preventDefault();
    event.returnValue = true;
  }
});
const playInput = bindPlayInput({
  audio,
  pause,
  session: {
    get welcomeOpen() {
      return welcomeOpen;
    },
    get engineMode() {
      return engineMode;
    },
    get rebuilding() {
      return (
        (mapRebuildPending && !walk.active) || elements.shell.dataset.runIntroInputGate === "true"
      );
    },
    get playable() {
      return walk.active ? !pause.open : arrival.entering || canEnablePlayController();
    },
    get mapExpanded() {
      return mapExpanded;
    },
  },
  devTools: localDevTools,
  closeEditorToolDrawers,
  toggleMap,
  rebuild: () => void rebuildDungeonCovered(rebuildCurrentMap),
  setEngineMode: (mode) => setEngineMode(mode),
});

const minimapResizeObserver = new ResizeObserver(() => scheduleMinimapLayout());
minimapResizeObserver.observe(elements.minimap);
window.addEventListener("resize", resize);

/** True only when the open gate of the current map is the last gate of the run. */
function openGateLeadsToEscape(): boolean {
  if (!dungeon) return true;
  const floor = dungeon.floor;
  if (floor && floor.index + 1 < floor.count) return false;
  return runSource !== "campaign" || !nextBiomeId(resolveActiveMood(dungeon).id);
}

let preparingFloor: DungeonData | undefined;
async function prepareFloor(source: DungeonData) {
  const floor = source.floor!;
  preparingFloor = source;
  try {
    const { dungeon: next } = await generateDungeonBuildWithYield(
      {
        seed: floor.rootSeed,
        params: generationParams,
        floorCount: floor.count,
        activeFloor: floor.index + 1,
      },
      yieldMapLoadFrame,
    );
    if (source !== dungeon || appDisposed) return;
    world.prepareDestination(destinationMood(next));
    await world.prepareFloor(next, yieldMapLoadFrame, async (floor, current) => {
      atmosphere.prepareFloor(next, resolveActiveMood(next), floor.root);
      await yieldMapLoadFrame();
      if (!current()) return;
      await uploadEnemyAtlas(renderer, floor.enemyRuntime, current, yieldMapLoadFrame);
      if (current()) await uploadVisibleMaps(current, floor.root);
      if (
        current() &&
        (!webGlRenderer || (renderCaps.canCompileAsync && renderCaps.allowAsyncShaderWarmup))
      )
        await povPost.compileFloor(renderer, scene, camera, floor.root, {
          current,
          nextFrame: yieldMapLoadFrame,
        });
    });
    if (preparingFloor === source) preparingFloor = undefined;
  } catch (error) {
    if (source !== dungeon || appDisposed) return;
    console.error("Could not prepare the next floor", error);
    localRunSave.flush();
    offerReload("floor");
  }
}

function configureGate() {
  const final = openGateLeadsToEscape(),
    destination = destinationMood();
  world.setDestination(final, destination);
  if (!final && dungeon && !hasLowerFloor(dungeon)) menuCorridor.stage(destination);
  audio.prepareGate(final ? null : destination);
}

// Commit in a single simulation step, before combat, the listener or the
// renderer observes this frame. There is no second run or arrival sequence.
function enterFloor(next: DungeonData) {
  localRunSave.flush();
  const progress = currentMapProgress();
  const { gate, yaw, landing } = world.enterFloor();
  playRuntime.enterFloor();
  dungeon = next;
  mapProgress = progress;
  controller.crossFloor(next, gate, yaw, landing, movementOrigin);
  controller.setSolidColliders(world.getSolidColliders());
  floorExploration.start(next, controller.getState().cell ?? next.spawn);
  captureDungeon(next, generationParams);
  domainBridge.syncSession(playRuntime.snapshot());
  syncDomainExplore();
  flushDomainExplore();
  elements.seed.value = next.seed;
  launchHistory.replace({ seed: next.seed });
  rendererInspector.invalidate();
  const mood = resolveActiveMood(next);
  atmosphere.setDungeon(next, mood, world.getActiveFloorRuntime()!.root);
  atmosphere.setFogClearPulse(world.isFogClearActive ? 1 : 0);
  clearThreat();
  lastAudioFrameSync = Number.NEGATIVE_INFINITY;
  announcedGate = false;
  configureGate();
  // Both the HUD models and the key camera borrow the current floor's meshes.
  itemModels.enterFloor();
  keyCamera.warm(renderer, scene, world, camera);
  runHud.resetQuest(false);
  hideObjectiveBanner();
  syncQuestHud();
  setActiveBiomeMusic();
  updateObjective();
  localRunSave.flush();
}

function destinationMood(map = dungeon!) {
  const mood = resolveActiveMood(map).id;
  const floor = map.floor;
  return floor && floor.index + 1 < floor.count ? mood : (nextBiomeId(mood) ?? mood);
}

let passage: ReturnType<DungeonWorld["enterPassage"]> | undefined;
let mapProgress: NonNullable<LocalRunResumeState["mapProgress"]>;

function currentMapProgress() {
  let defeated = mapProgress.defeated;
  const runtime = world.getActiveEnemyRuntime();
  if (runtime) {
    defeated += runtime.retiredDefeats;
    for (const actor of runtime.actors) if (actor.defeated) defeated++;
  }
  return { ...mapProgress, defeated };
}

function releasePassage() {
  passage?.dispose();
  passage = undefined;
  delete elements.shell.dataset.crossing;
}

function cancelWalk() {
  if (!walk.active && !mapResults.open) return;
  walk.active = false;
  arrival.reset();
  mapResults.close();
  releasePassage();
  elements.sceneFade.style.opacity = "";
  elements.sceneFade.style.background = "";
  void setSceneFadeOpaque(false, { instant: true });
}

function crossed(final: boolean) {
  mapper.releaseAll();
  if (final) {
    releasePassage();
    const fade = elements.sceneFade;
    void setSceneFadeOpaque(true, { instant: true, showLoader: false });
    fade.style.opacity = "";
    showEndOverlay("won");
    void setSceneFadeOpaque(false, { durationMs: 410 }).finally(() => {
      fade.style.background = "";
    });
    return;
  }

  const source = dungeon!;
  const current = resolveActiveMood(source).id;
  const mood = destinationMood();
  const floor = source.floor?.index ?? 0;
  const activeFloor = 0;
  if (!mapProgress.biomeCleared) {
    recordCampaignBiomeClear(current);
    mapProgress = { ...mapProgress, biomeCleared: true };
  }
  const resume = captureLocalRunResume()!;
  const session = currentDomainSave();
  showMapResults(
    {
      current,
      floor,
      mood,
      activeFloor,
      resume,
      quest: playRuntime.state().quest,
      player: playerProfile,
    },
    showMapScore,
    () => {
      const rootSeed = makeSeed();
      const restore = planGateDescentRestore(session, resume, {
        rootSeed,
        activeFloor,
        campaignBiomeId: mood,
      });
      // Keep the gate checkpoint until activation can save a complete new map.
      runHasStarted = false;
      arrival.listenForMovement();
      walk.leaveLanding(() => {
        releasePassage();
        forcedPlayMoodId = mood;
        document.body.dataset.biomeId = mood;
        void startPlayWithSeed(rootSeed, { runSource, restore, fromGate: true });
      });
    },
  );
  localRunSave.flush();
  controller.setEnabled(false);
  controller.releasePointerLock();
  audio.setPaused(false);
}

const api: DungeonEngineApi = {
  id: "black-flag-dungeon-engine",
  get ready() {
    return Boolean(dungeon) && renderWarmupReady;
  },
  getState: getRuntimeState,
  reset(seed?: string) {
    return seed === undefined ? rebuildCurrentMap() : buildDungeon(seed);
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
}

window.__BLACK_FLAG_DUNGEON_ENGINE__ = api;
window.__BLACK_FLAG_PROTOTYPE__ = api;
window.__THREE_GAME_DIAGNOSTICS__ = {
  getState: getRuntimeState,
  getDungeon: () => dungeon,
  getResidentFloorCount: () => (dungeon ? world.residentFloorCount : 0),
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
let lastPaused = "";
let announcedGate = false;
let lastAudioFrameSync = Number.NEGATIVE_INFINITY;
let appDisposed = false;
let animationFrameId = 0;
let threeFrameCount = 0;
let threeRenderCount = 0;
const locomotionModsScratch = {
  yawBias: 0,
  sensitivityScale: 1,
  slowActive: false,
  mobilityActive: false,
};
const playStepPresentationEvents: PlayStepPresentationEvent[] = [];
const playStepPresentationHost: PlayStepPresentationHost = {
  setStatus,
  playPickup: (pickup) => {
    if (pickup.kind === "shell" || pickup.kind === "shell-box" || pickup.kind === "fire-shell")
      audio.play("metal", pickup.position);
    else audio.playPickup({ ...pickup, kind: pickup.kind });
  },
  playGate: () => audio.playGate(world.getAudioFrame().gate),
  showPickupFeedback: (label, flags) => {
    if (!world.itemMotion.contact?.shown) showPickupFeedback(label, flags);
  },
  playAnnihilationPulse: (position) => audio.playAnnihilationPulse(position),
  playCullBrandKill: (position) => audio.playCullBrandKill(position),
  playShotgunFire: (position, pump, fireShell) =>
    audio.playShotgunFire(position, {
      pump,
      last: world.shotgunShells === 0 && world.spareShells === 0 && world.fireSpareShells === 0,
      ...(fireShell ? { fireShell: true } : {}),
    }),
  playShotgunDry: (position) => {
    playView.dryShotgun();
    audio.playShotgunDry(position);
  },
  kickShotgun: (fireShell) => playView.kickShotgun(fireShell),
  confirmShotHit: (hits) => {
    runHud.status.confirmShotHit(hits);
    playView.feedback.stop(world.closeShot ? 0.068 : hits > 1 ? 0.052 : 0.037);
  },
  applyPhoenixRevive: () => {
    hurt = new HurtState();
    world.phoenixAge = -1;
    powerMoment.revive(playerPosition, REDUCED_MOTION_QUERY.matches);
    audio.beginPhoenixRescue(powerMoment.intakeSeconds);
  },
  setPhoenixCharges: (charges) => world.setPhoenixCharges(charges),
  syncPhoenixHud: (charges) => runHud.syncPhoenix(charges),
  addHitTrauma: (amount) => playView.shake(amount),
  flash: (kind) => {
    if (povPost.power.clock.y !== 0) flash(kind);
  },
  playDoor: (kind, position) => audio.playDoor(kind, position),
  playChest: (position, reward) => audio.playChest(position, reward),
  playEnemyHit: (position, voice) =>
    audio.playEnemyHit(
      position,
      voice as Parameters<GameAudio["playEnemyHit"]>[1],
      contactFor(voice),
      hurt.strength,
    ),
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

let stopEditorInput: (() => void) | undefined;
function syncThreeRenderLoop(): void {
  stopEditorInput?.();
  stopEditorInput = undefined;
  if (
    !appDisposed &&
    !welcomeOpen &&
    elements.shell.dataset.runIntroInputGate !== "true" &&
    engineMode !== "play" &&
    document.visibilityState === "visible"
  ) {
    stopEditorInput = startMenuInput(elements.shell, () => {
      if (closeEditorToolDrawers()) return;
      if (engineMode === "editor" && undercroftEditor) undercroftEditor.back();
      else returnToMainScreen();
    });
  }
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

/** Uncovers the map around the player on the current floor. */
function followExploration(player: ReturnType<FirstPersonController["getState"]>): void {
  // Domain explore: only on cell change, and coalesced (no network/health per step).
  if (dungeon && player.cell) {
    const exploration = floorExploration.reveal(player.cell);
    if (exploration.cellChanged) syncDomainExplore();
  }
}

/** One step of the run, and everything on the page that answers to it. */
function stepRun(
  delta: number,
  gateDelta: number,
  player: ReturnType<FirstPersonController["getState"]>,
  result: ReturnType<FirstPersonController["update"]>,
): WorldUpdate | null {
  const gateTime = world.gateTime;
  world.setPlayerTraversalState({
    slideDepth: player.slideDepth,
    gateDelta,
    jumpHeight: player.jumpHeight,
    forwardFrom:
      dungeon && !hasLowerFloor(dungeon) && player.intents.includes("forward")
        ? movementOrigin
        : undefined,
  });
  camera.getWorldDirection(audioForward);
  aimScratch.x = audioForward.x;
  aimScratch.y = audioForward.y;
  aimScratch.z = audioForward.z;
  world.itemMotion.fov = camera.fov;
  world.itemMotion.aspect = camera.aspect;
  world.setCombatInput(result, playView.muzzleOffset);
  const step = playRuntime.step({
    delta,
    player: playerPosition,
    atExit: result.atExit,
    openGateLeadsToEscape: openGateLeadsToEscape(),
    interactPressed: result.interactPressed,
    firePressed: result.firePressed,
    aim: aimScratch,
  });
  const { worldUpdate, effects, state } = step;
  if (worldUpdate) {
    playView.feedback.resolve(worldUpdate, result, audio, world);
    // A nearby chest can open while the introductory hint still occupies
    // the reward's landing position. Keep the gate announcement independent.
    if (worldUpdate.chestSound && elements.playObjective.dataset.state === "hunt")
      hideObjectiveBanner();
    const held = world.itemMotion.hold;
    if (held) {
      playView.feedback.impact(0.23, 0.015, 0.52);
      const kind = held.pickup.kind;
      const key = held.pickup.keyId;
      if (key) showPickupFeedback(keyLabel(key), { keyId: key });
      else if (kind === "resolve")
        showPickupFeedback(RELICS.resolve[0], {
          restoreResolve: true,
          heartFound: held.pickup?.abandonedHeart,
        });
      else if (kind !== "key") {
        const row = pickupSessionEffects(kind)?.pickup;
        if (row) showPickupFeedback(row.label, row);
      }
      audio.playFootstep(
        kind === "time-freeze"
          ? "ice"
          : kind === "key" || kind === "shotgun" || kind === "shell" || kind === "fire-shell"
            ? "metal"
            : kind === "resolve"
              ? "moss"
              : "stone",
        0.36,
      );
    }
    // The bell breaks when it releases the field. Its later rings and the Phoenix share that field.
    const spent = worldUpdate.collectedPickup?.kind;
    if (
      (spent === "resolve" && !worldUpdate.heartFound) ||
      spent === "annihilation-pulse" ||
      spent === "shell-box"
    )
      itemBreaks.queue(spent);
    if (worldUpdate.chestBite) {
      audio.playerMoment("bite");
      audio.play("enemyAttack", worldUpdate.chestSound?.position);
      if (!effects.playEnemyHit) triggerDamageFeedback(worldUpdate.knockback, "enemy", 0, null);
    }
    if (spent === "hand-torch") playView.takeTorch();
    if (spent === "shotgun") playView.drawShotgun();
    if (!world.isGateOpen) announcedGate = false;
    else if (
      !announcedGate &&
      world.gateTime >= 2.58 &&
      camera.position.distanceTo(world.gatePosition) < 10
    ) {
      announcedGate = true;
      audio.playerMoment("gate");
    }
    if (world.gateTime !== gateTime && camera.position.distanceTo(world.gatePosition) < 10) {
      if (gateTime < GATE_STRIKE && world.gateTime >= GATE_STRIKE) {
        world.gateBeat(false);
        audio.gateStop(world.gatePosition);
        playView.feedback.impact(0.92, 0.061);
      }
      for (const mark of [0.32, 0.63, 0.94, 1.25, 1.49])
        if (gateTime < mark && world.gateTime >= mark) audio.play("metal", world.gatePosition);
    }
    const contact = world.takeFluidContact();
    if (contact) audio.fluidContact(contact);
    const shot = worldUpdate.shotgunFire;
    if (shot?.hits && world.shotSpray) hurt.splash(world.shotSpray);
    if (shot?.hits)
      audio.shotgunKill(
        shot.hits,
        shot.bigKill,
        shot.shells === 0 && world.spareShells === 0 && world.fireSpareShells === 0,
      );
    audio.syncSun(world.sunPhase);
    for (const sound of worldUpdate.enemySounds) {
      audio.playEnemySound(sound);
      if (sound.kind === "sunlight") playView.feedback.impact(0.82, 0.04);
    }
    syncBiomeEvent(worldUpdate.biomeEvent);
    floorExploration.setMapRevealed(worldUpdate.mapRevealed);
    if (
      result.changedCell ||
      result.slideStarted ||
      result.footstep ||
      result.landed ||
      worldUpdate.surfaceEffect.kind === "ice"
    ) {
      const kit = world.getActiveFloorRuntime()?.liquidKit;
      slideFloor =
        worldUpdate.surfaceEffect.kind === "ice"
          ? "ice"
          : dungeon &&
              kit &&
              result.cell &&
              footstepSurfaceAt(dungeon, kit.masks, result.cell) === "water"
            ? "water"
            : biomeFloor(dungeon ? resolveActiveMood(dungeon).id : null);
    }
    controller.setSurfaceMovement(
      worldUpdate.surfaceEffect.movementScale,
      worldUpdate.surfaceEffect.traction,
      slideFloor === "ice" || slideFloor === "water",
    );
    runHud.syncHazard(worldUpdate.surfaceEffect);
    const interactionPrompt = worldUpdate.interactionPrompt;
    mapper.setContext({
      interactionInReach:
        interactionPrompt !== null &&
        interactionPrompt !== "locked-gate" &&
        !world.isShotgunEquipped,
    });
    if (effects.questKeysFound !== undefined) {
      elements.shell.dataset.gateOpen = effects.questGateOpen ? "true" : "false";
      elements.shell.dataset.keys = String(effects.questKeysFound);
      if (!effects.questGateOpen) {
        showObjectiveBanner(
          COPY.objective.findKeys(effects.questKeysFound, state.quest.keysTotal),
          "hunt",
          2100,
        );
      }
      updateObjective();
    }
    runHud.shotgunPumpRemaining = worldUpdate.shotgunPumpRemaining;
    if (effects.sessionChanged) {
      const snapshot = playRuntime.snapshot();
      domainBridge.syncSession(snapshot);
      // Persist the escape on the winning step, before retiring the checkpoint.
      // The walk and the results screen can both be interrupted by a reload.
      if (
        effects.endOverlay === "won" &&
        runSource === "campaign" &&
        !visualQaEnabled &&
        !tools?.used &&
        dungeon
      ) {
        const id = resolveActiveMood(dungeon).id;
        recordCampaignBiomeClear(id);
        recordMapBest(id, snapshot.runSeconds - mapProgress.startSeconds);
        endings.queueFinalScore(snapshot.runSeconds, player.distanceTravelled);
      }
      if (effects.endOverlay) localRunSave.flush();
      else localRunSave.schedule();
    }
    if (effects.playEnemyHit || effects.phoenixRevive || effects.pickup?.restoreResolve) {
      elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
    }
    applyPlayStepPresentation(
      collectPlayStepPresentation(worldUpdate, effects, playStepPresentationEvents),
      playStepPresentationHost,
    );
    if (worldUpdate.chestBite) heart.hit("bite");
    if (spent && !worldUpdate.gateDescent) {
      audio.pickupLine(spent, state.quest.keysFound);
    }
    if (
      effects.damageHit ||
      effects.pickup?.restoreResolve ||
      effects.questKeysFound !== undefined
    ) {
      updateResolve();
    }
    if (shouldStartDeathScreen(effects)) {
      setMusicBed("lose");
      if (pause.open) pause.setOpen(false);
      if (mapExpanded) toggleMap(false);
      audio.stopWorldAmbience();
      audio.syncPlayerLines(false);
      audio.setPoisoned(false);
      audio.setPaused(false);
      heartbeat(1);
      endings.showDeath();
    } else if (worldUpdate.gateDescent) {
      audio.playerMoment(world.isShotgunEquipped ? "jam" : "exit");
      walk.begin(
        camera,
        world.gatePosition,
        world.gateYaw,
        state.runMode === "won",
        player.stridePhase,
        player.cameraMotion,
      );
      if (!walk.final) menuCorridor.prepareLanding(destinationMood());
      elements.shell.dataset.crossing = "true";
      toggleMap(false);
    }
    syncQuestHud();
    // Threat distance still drives lighting / audio feel; no HUD spam.
    currentThreatDistance = worldUpdate.nearestThreat;
  }
  return worldUpdate;
}

function syncSoundscape(
  now: number,
  delta: number,
  simulationActive: boolean,
  reflected: boolean,
): void {
  camera.getWorldDirection(audioForward);
  audio.setSpatialReflection(reflected);
  audio.setListener(camera.position, audioForward);
  // World anchors move far slower than render frames. A bounded refresh keeps
  // the selected biome and HRTF placement current even before play resumes.
  if (engineMode === "play" && now - lastAudioFrameSync >= 125) {
    audio.syncWorld(world.getAudioFrame());
    if (world.isGateOpen) audio.hearGate(THREE.MathUtils.smoothstep(world.gateTime, 1.56, 2.77));
    lastAudioFrameSync = now;
  }
  // Threat reactions and soundscape timers advance only during active play.
  if (simulationActive) {
    audio.setThreatDistance(currentThreatDistance);
    audio.syncFreeze(world.timeFreezeRemaining);
    audio.syncPower("luminous-ward", world.luminousWardRemaining);
    audio.syncPower("annihilation-pulse", world.annihilationPulseRemaining);
    audio.syncPower("cull-brand", world.cullBrandRemaining);
    audio.syncPower("mobility", world.mobilityBoostRemaining);
    audio.syncPower("clarity", world.fogClearRemaining);
    audio.syncPower("hand-torch", world.handTorchRemaining);
    audio.syncPower("slow-curse", world.slowCurseRemaining);
    audio.syncPower("frenzy-curse", world.frenzyCurseRemaining);
    audio.syncPower("gloom-curse", world.gloomCurseRemaining);
    audio.syncPower("mirror-curse", world.mirrorCurseRemaining);
    audio.syncPower("spin-curse", world.spinCurseRemaining);
    audio.tick(delta);
  } else {
    audio.setThreatDistance(null);
  }
}

/** The run stops at the gate, but the marks of the last blow keep fading over the crossing. */
function fadeHurt(delta: number, reduced: boolean) {
  if (delta <= 0) return;
  hurt.step(delta, null, false, reduced, () => {});
  povPost.power.hurt.update(hurt, true, camera.aspect);
}

let slideFloor: FootstepSurface = "stone";
/** Fog and lantern of this frame. Returns the brightness of the lantern for the hands. */
function lightView(delta: number): number {
  camera.getWorldDirection(lanternForward);
  const explorationView = floorExploration.activeView();
  // Clarity always wins over gloom when both windows overlap.
  let explorationFogMul = resolveExplorationFogMultiplier({
    exploredCount: explorationView.exploredCount,
    totalWalkableCells: dungeon?.stats.floorCount ?? 1,
    mapRevealed: explorationView.mapRevealed,
    // Fourth key opens the gate and lifts the deep fog wall for the escape run.
    gateOpen: playRuntime.state().quest.gateOpen,
    // Clarity phial temporarily opens the air without revealing the minimap.
    fogClearActive: world.isFogClearActive,
  });
  const gloom = world.isGloomCurseActive && !world.isFogClearActive;
  let lanternMul = gloom ? GLOOM_CURSE_LANTERN_MULTIPLIER : 1;
  const burn = world.handTorchBurn;
  lanternMul *= handTorchLanternMultiplier(burn) * (1 - 0.74 * torchWall);
  explorationFogMul *= handTorchFogMultiplier(burn);
  lighting.update(
    delta,
    arrival.active || tools?.sandbox.view ? camera.position : playerPosition,
    currentThreatDistance,
    lanternForward,
    explorationFogMul,
    lanternMul,
    burn,
    world.reducedMotion,
    world.isFogClearActive,
    gloom ? GLOOM_CURSE_FOG_MULTIPLIER : 1,
    handLight,
  );
  if (hurt.fire > 0 && playRuntime.state().runMode === "playing")
    lighting.burningBody(
      hurt.fire *
        (0.83 + 0.14 * hurt.tick + (world.reducedMotion ? 0 : 0.09 * Math.sin(hurt.clock * 17))),
      playerPosition,
    );
  const bounce = world.shotBounce;
  if (world.shotgunFlash || bounce)
    lighting.flashShotgun(world.shotgunFlash, playerPosition, lanternForward, bounce);
  else if (playView.feedback.light > 0.02 && !hurt.fire)
    lighting.rewardLight(playView.feedback.light, playView.feedback.heal);
  return lanternMul;
}

let nextFrame = 0;
function frame(now: number): void {
  if (!shouldRunThreeRenderLoop()) {
    renderer.setAnimationLoop(null);
    animationFrameId = 0;
    return;
  }
  if (userSettings.fps && engineMode === "play" && !pause.open && !isRunIntroActive()) {
    if (now + 0.4 < nextFrame) return;
    const interval = 1000 / userSettings.fps;
    nextFrame = Math.max(now - interval + 1, nextFrame || now) + interval;
  } else nextFrame = 0;
  threeFrameCount += 1;
  const rawFrameGapMs = now - lastFrameMs;
  const seconds = tools?.used ? tools.tick(rawFrameGapMs) : rawFrameGapMs / 1000;
  if (launchConfig.performanceAudit || engineMode === "debug" || tools?.used) renderer.info.reset();
  const frameDelta = Math.min(Math.max(0, seconds), 0.05);
  const pauseTime = playView.feedback.consumeStop(frameDelta, motionPreference.matches);
  let delta = frameDelta - pauseTime;
  lastFrameMs = now;
  // Leave the last submitted view on the compositor until results cover it.
  if (endings.death.running) return endings.death.step(delta);
  smoothedFrameMs = THREE.MathUtils.lerp(smoothedFrameMs, frameDelta * 1000, 0.08);
  const reducedMotion = motionPreference.matches;
  world.reducedMotion = reducedMotion;
  world.paused = pause.open;
  const criticalHealth = computeCriticalHealthFeel(
    playRuntime.state().resolve,
    now * 0.001,
    reducedMotion,
  );
  controller.setCriticalMovementDrift(
    criticalHealth.movementDrift,
    criticalHealth.active ? 0.55 + criticalHealth.severity * 0.45 : 0,
  );
  controller.setLocomotionMods(
    projectLocomotionMods(
      {
        spinCurseRemaining: world.spinCurseRemaining,
        slowCurseRemaining: world.slowCurseRemaining,
        mobilityBoostRemaining: world.mobilityBoostRemaining,
      },
      locomotionModsScratch,
    ),
  );
  // Accept can close the dialog and change renderer mode inside update().
  // This frame belongs to the results, even after the next intro has started.
  const showingResults = mapResults.open;
  const inputFrame = tools?.open ? null : playInput.update(delta);
  // Keep polling the results controls without restarting the dungeon soundscape.
  if (!elements.endOverlay.hidden && elements.endOverlay.hasAttribute("data-escaped")) return;
  if (showingResults || walk.active || !renderWarmupReady) keyCamera.hide();
  if (showingResults) {
    if (passage) {
      walk.rest(frameDelta, reducedMotion);
      passage.advance(walk.t, reducedMotion);
      fadeHurt(frameDelta, reducedMotion);
      povPost.render(renderer, passage.scene, walk.camera);
    }
    return;
  }
  if (walk.active && !playView.feedback.completing) {
    playView.hideEquipment();
    const running =
      !pause.open && !document.hidden && (!!inputFrame || !!tools?.open || !!tools?.used);
    const skip = !!(inputFrame?.actions.jump.pressed || inputFrame?.actions.interact.pressed);
    const dt = running ? Math.min(Math.max(0, seconds), 0.22) : 0;
    heart.mount.mesh.visible = false;
    if (walk.t === 0 && dt > 0) itemBreaks.cross(world);
    const outside = walk.final && dungeon !== null && resolveActiveMood(dungeon).id === "inferno";
    movementOrigin.copy(walk.camera.position);
    walk.step(dt, reducedMotion, running && skip, outside);
    const { t, cover, stepSound, shut } = walk;
    if (t - dt < 0.45) world.finishGateSparks(dt, walk.camera.position);
    const held = world.isShotgunEquipped ? "empty" : world.heldItem;
    if (stepSound && !shut && dt > 0)
      audio.plantBoot(
        walk.final || !passage ? slideFloor : biomeFloor(destinationMood()),
        walk.camera.position.distanceTo(movementOrigin) / dt,
        0.81,
      );
    if (shut) audio.playDoor("close", walk.gate);
    if (!passage && (walk.final && !outside ? t >= 0.2 : walk.depth >= -0.08)) {
      passage = world.enterPassage();
      if (outside) {
        // The indoor fog can shorten the view to 24 m. Restore the full
        // viewing distance for the valley once the room is behind us.
        walk.camera.far = 120;
        walk.camera.updateProjectionMatrix();
        setMusicBed(null);
        audio.stopWorldAmbience();
        audio.setPoisoned(false);
        // No dungeon surface response beyond the arch. Room air has a
        // black horizon at 16.5 m even with fog density set to zero.
        povPost.setMood("outside");
      } else if (!walk.final) {
        // The old room no longer contributes shafts or fog past the sill.
        const mood = getDungeonMood(destinationMood());
        const tint = fogVolumeColor(mood);
        povPost.setMood(mood.id);
        const volume = povPost.power.volume;
        volume.begin(mood.id);
        volume.fog.set(tint.r, tint.g, tint.b, SOFT_FOG_DENSITY * mood.volumeFogMul);
      }
    }
    if (passage) {
      if (walk.final && !outside) playView.runner.exit(passage.scene, t, reducedMotion, held);
      if (walk.final) passage.closeBehind(t);
      passage.advance(t, reducedMotion);
    } else {
      world.updateSight(walk.camera);
    }
    if (!walk.final) {
      if (cover > 0) arrival.darken(cover);
    } else if (cover > 0) {
      const fade = elements.sceneFade;
      fade.hidden = false;
      fade.style.transitionDuration = "0ms";
      fade.style.background = "#f5fbff";
      fade.style.opacity = String(cover);
    }
    itemBreaks.frame(running ? delta : 0, world, false, true);
    itemModels.draw(renderer, itemBreaks, running ? delta : 0, true);
    fadeHurt(dt, reducedMotion);
    povPost.render(renderer, passage?.scene ?? scene, walk.camera);
    threeRenderCount += 1;
    if (!walk.active && !walk.continueRun()) crossed(walk.final);
    return;
  }
  const locked = controller.getState().locked;
  const continuing = arrival.takeControl(
    !!(inputFrame?.moveX || inputFrame?.moveY),
    locked,
    pause.open || welcomeOpen || walk.active,
    !descending(),
  );
  const simulationActive =
    !walk.active &&
    !mapRebuildPending &&
    !pause.open &&
    elements.shell.dataset.runIntroInputGate !== "true" &&
    !tools?.stopped &&
    (tools?.open || tools?.stepping
      ? canEnablePlayController()
      : inputFrame !== null && (continuing || locked || pause.pointerFree));
  if (simulationActive && document.visibilityState === "visible" && powerMoment.inhaling) {
    delta = powerMoment.rescueDelta(delta);
    if (powerMoment.inhaling) world.phoenixAge = povPost.power.clock.y - 1;
    else {
      world.applyPhoenixRevive(povPost.power.pyre);
      itemBreaks.queue("phoenix-egg");
      audio.playPhoenixRevive(playerPosition);
      playView.feedback.impact(0.95, 0.055, 0, true);
    }
  }
  world.releaseRetired();
  if (arrival.active) arrival.step(frameDelta, controller.getState().cameraMotion);
  movementOrigin.copy(controller.position);
  const motion = simulationActive ? inputFrame : null;
  const result = controller.update(delta, tools?.sandbox.view ? null : motion);
  if (simulationActive && dungeon && hasLowerFloor(dungeon)) {
    if (world.keysFound && !world.hasAdjacentFloor && preparingFloor !== dungeon)
      void prepareFloor(dungeon);
    const next = world.floorAtThreshold(movementOrigin, controller.position);
    if (next) {
      try {
        enterFloor(next);
      } catch (error) {
        // Never replace a valid checkpoint with partially switched state.
        runHasStarted = false;
        console.error("Could not enter the next floor", error);
        offerReload("floor");
        return;
      }
      result.atExit = false;
      result.changedCell = true;
    }
  }
  const flightView = tools?.sandbox.view;
  if (flightView && tools) {
    tools.sandbox.move(motion, delta);
    tools.sandbox.camera();
  }
  const player = controller.getState();
  playerPosition.set(player.position.x, player.position.y, player.position.z);
  const viewer = flightView ? camera.position : playerPosition;
  // Drive the world-space drift and wake before the depth composite.
  atmosphere.update(delta, viewer, simulationActive && !world.timeFreezeRemaining, reducedMotion);
  // Fire LOD + LOS is play-path cost; skip full torch budget work in editor/debug chrome.
  if (engineMode === "play") {
    // Follow the flame in open space and pull the light in before a wall.
    const yaw = flightView?.yaw ?? player.lookYaw;
    torchWall =
      world.handTorchRemaining > 0 && !world.isShotgunEquipped
        ? world.torchWall(player.slideDepth ? camera.position : viewer, yaw)
        : 0;
    handLight.set(
      viewer.x + 0.26 * Math.cos(yaw) - 0.12 * Math.sin(yaw),
      viewer.y + 0.08 - PACE.slide.crouch * player.slideDepth,
      viewer.z - 0.26 * Math.sin(yaw) - 0.12 * Math.cos(yaw),
    );
    if (!flightView && world.handTorchRemaining > 0 && !world.isShotgunEquipped)
      playView.placeTorchLight(handLight);
    if (torchWall) {
      handLight.lerp(viewer, torchWall);
      handLight.x -= torchWall * (0.24 * Math.cos(yaw) - 0.13 * Math.sin(yaw));
      handLight.z += torchWall * (0.24 * Math.sin(yaw) + 0.13 * Math.cos(yaw));
    }
    const projections = world.getActiveFloorRuntime()?.enemyRuntime?.projections;
    if (projections) {
      projections.player = playRuntime.state().runMode === "playing" ? player : undefined;
      projections.held = world.heldItem;
    }
    world.updateEffects(
      delta,
      viewer,
      handLight,
      frameDelta,
      yaw,
      playView.shellPort,
      camera,
      player,
      true,
    );
  }

  followExploration(player);

  if (simulationActive !== profileSimulationActive) {
    if (simulationActive && dungeon) menuCorridor.remember(resolveActiveMood(dungeon).id);
    profileSimulationActive = simulationActive;
    frameGapProfiler.reset();
    profileWarmupUntil = simulationActive ? now + 1800 : Number.POSITIVE_INFINITY;
  }
  if (simulationActive && now >= profileWarmupUntil) frameGapProfiler.record(rawFrameGapMs);
  if (!simulationActive && !elements.interactionPrompt.hidden) {
    elements.interactionPrompt.hidden = true;
    mapper.setContext({ interactionInReach: false });
  }
  const pausedFlag = String(!simulationActive);
  let steppedUpdate: WorldUpdate | null = null;
  if (pausedFlag !== lastPaused) {
    lastPaused = pausedFlag;
    elements.shell.dataset.paused = pausedFlag;
  }
  if (simulationActive && document.visibilityState === "visible") {
    steppedUpdate = stepRun(delta, Math.max(0, seconds), player, result);
    if (endings.death.running) {
      // Freeze the world without the old live row behind the final break.
      if (engineMode === "play") world.syncLocalLight(viewer, camera);
      heart.mount.mesh.visible = false;
      playView.runner.reset();
      povPost.render(renderer, scene, camera);
      return;
    }
  }
  // Build shards from this step's poses before drawing the frame that hides the victims.
  if (engineMode === "play") {
    world.updatePowerMatter(delta, viewer, player);
    world.syncLocalLight(viewer, camera);
    world.airLight.sampleAir(viewer.x, viewer.z, spill);
    const fire = world.isShotgunEquipped ? 0 : world.handTorchBurn;
    const light = Math.min(1, fire * 0.68 + spill.r + spill.g * 0.35);
    warmth += (light - warmth) * (1 - Math.exp(-frameDelta * 2.4));
    const step = Math.round(warmth * 16);
    if (step !== displayedWarmth) {
      displayedWarmth = step;
      elements.playHud.style.setProperty("--warmth", String(step / 16));
    }
  }
  runHud.syncDanger(currentThreatDistance);
  runHud.syncStatus(steppedUpdate ?? undefined);
  runHud.syncTimer();

  if (simulationActive)
    heart.step(
      Math.min(frameDelta, 0.1),
      currentThreatDistance,
      reducedMotion,
      heartbeat,
      player.sprinting,
      world,
    );
  if (simulationActive && inputFrame) {
    const spent = result.stamina < 1;
    if (
      spent &&
      !result.slideStarted &&
      !result.dashStarted &&
      // The initial press is a valid crouch, including on an empty charge.
      // Wait for the tap that asks to dash. A slide also releases the same key.
      !player.sliding &&
      inputFrame.actions.dash.pressed
    ) {
      audio.charge(false);
      if (!reducedMotion) playView.shake(0.12);
    }
    if (chargeSpent && !spent) audio.charge(true);
    chargeSpent = spent;
  }
  if (simulationActive) {
    world.contactEffects(player, result, slideFloor);
    audio.syncFooting(player.grounded, player.sliding && result.moved, !!result.slideStarted);
    if (result.dashStarted) audio.play("dash");
    if (player.sliding && !reducedMotion)
      world.slideTrail(playerPosition, player.lookYaw, slideFloor, delta);
    if (result.jumped) audio.play(result.wallJumped ? "wallJump" : "jump");
    if (result.landed && player.landingSpeed > 2) {
      audio.plantBoot(slideFloor, player.landingSpeed, 1, player.stridePhase, true);
      world.footfall(
        playerPosition,
        player.lookYaw,
        slideFloor,
        player.stridePhase,
        1.55,
        movementOrigin,
      );
    }
  }
  if (simulationActive && result.footstep && !result.landed) {
    const weight =
      player.slideDepth > 0.25
        ? 0.43
        : world.mobilityBoostRemaining > 0
          ? MOBILITY_BOOST_FOOTSTEP_GAIN
          : player.sprinting
            ? 1.22
            : 1;
    playView.feedback.footstep(weight);
    const travel = Math.hypot(
      playerPosition.x - movementOrigin.x,
      playerPosition.z - movementOrigin.z,
    );
    if (result.moved && player.grounded && !player.sliding && !player.dashing && delta > 0)
      audio.plantBoot(slideFloor, travel / delta, weight, player.stridePhase);
    world.footfall(
      playerPosition,
      player.lookYaw,
      slideFloor,
      player.stridePhase,
      weight,
      movementOrigin,
    );
  }
  const crossing = walk.active;
  const alive = playRuntime.state().runMode === "playing";
  if (simulationActive && alive)
    hurt.step(
      delta,
      runHud.hazardKind,
      playRuntime.state().resolve < CRITICAL_HEALTH_THRESHOLD,
      reducedMotion,
      bodySound,
      runHud.poisoned,
    );
  else if (crossing && !pause.open && !document.hidden) fadeHurt(frameDelta, reducedMotion);
  audio.setPoisoned(walk.active || (simulationActive && alive && hurt.muted));
  const handsActive =
    !crossing &&
    (simulationActive || (!!tools?.stopped && canEnablePlayController())) &&
    alive &&
    tools?.sandbox.flight !== "free";
  const inWorld = handsActive && !pause.open;
  const reflected = inWorld && mirrorViewActive(world.mirrorCurseRemaining, reducedMotion);
  // Composite only the play canvas and map. Menus, chips and labels stay readable.
  const scale = reflected ? "-1 1" : "";
  if (elements.scene.style.scale !== scale) {
    elements.scene.style.scale = scale;
    elements.minimap.style.scale = scale;
  }
  world.setMirrorReflection(reflected);
  syncSoundscape(now, delta, simulationActive, reflected);
  const rhythm = simulationActive && !crossing ? world.gateRhythm : undefined;
  audio.syncGate(rhythm);
  audio.syncPlayerLines(
    (inWorld || (crossing && !pause.open)) &&
      userSettings.playerLines &&
      !powerMoment.inhaling &&
      document.visibilityState === "visible",
    result.atExit || crossing,
    hurt.age < 1 && hurt.strength >= 0.7,
  );
  runHud.status.updateShotFeedback(delta, handsActive);
  if (crossing) powerMoment.reset();
  else
    powerMoment.step(camera, world, steppedUpdate, handsActive ? delta : 0, reducedMotion, inWorld);
  if (!crossing) itemBreaks.frame(frameDelta, world, handsActive, false);
  reloadHint(frameDelta, world, handsActive && !crossing);

  if (crossing) {
    if (!pause.open && !document.hidden) {
      playView.feedback.advance(frameDelta, reducedMotion, mapper, audio, world);
      world.completionLight = playView.feedback.completing ? playView.feedback.light : 0;
      world.finishGateSparks(frameDelta, camera.position);
    }
  } else if (simulationActive)
    playView.feedback.advance(frameDelta, reducedMotion, mapper, audio, world);
  else playView.feedback.reset();
  const lanternMul = lightView(delta);
  playView.update({
    delta,
    seconds: now * 0.001,
    active: simulationActive || crossing,
    handsActive,
    reducedMotion,
    player,
    justExhausted: result.justExhausted,
    threatDistance: currentThreatDistance,
    itemReach: world.itemMotion.hands,
    itemImpulse: world.itemMotion.impulse,
    torchSeconds: world.handTorchRemaining,
    torchBurn: world.handTorchBurn,
    torchWall,
    lantern: lanternMul,
    shotgunEquipped: world.isShotgunEquipped,
    shotgunLoadRemaining: world.shotgunLoadRemaining,
    shotgunFireLoaded: world.shotgunFireShells,
    shotgunLoadingFire: world.shotgunLoadingFire,
    shotgunWarmth: world.isShotgunEquipped ? world.shotgunWarmth(playerPosition) : 0,
    shotgunWall: world.isShotgunEquipped
      ? world.shotgunWall(player.slideDepth ? camera.position : playerPosition, lanternForward)
      : 0,
    shotgunPumpRemaining: world.shotgunPumpRemaining,
    mobilityBoostRemaining: world.mobilityBoostRemaining,
    hazardKind: runHud.hazardKind,
    hurt,
    redTint: hurt.vital * (0.34 + 0.42 * hurt.pulse + criticalHealth.redTint * 0.4),
    moodId: simulationActive && dungeon ? resolveActiveMood(dungeon).id : null,
    bodycam: userSettings.bodycam,
    bodycamLens: userSettings.bodycamLens,
    bodycamPose: controller.bodycamPose,
  });
  headMotion.update(delta, playView.handMotion, hurt, world.shotgunFlash, handsActive);
  headMotion.moveHud(movingHud, viewHeight, mapExpanded);
  if (dungeon)
    compass.sync(
      dungeon,
      player.position,
      player.lookYaw,
      world.isGateOpen,
      reflected,
      reducedMotion ? 0 : frameDelta,
    );
  prompt.sync(
    inWorld ? steppedUpdate : null,
    camera,
    viewHeight,
    reflected,
    povPost.curvature,
    povPost.bodycamPanini,
    povPost.bodycamBarrel,
  );
  playView.runner.update(
    player,
    camera,
    handsActive,
    delta,
    reducedMotion,
    lanternMul,
    result.wallJumped,
    result.landed,
    world.heroAura,
  );
  if (engineMode === "play" && !userSettings.fps) displayLab.stepAdaptive(smoothedFrameMs);
  const criticalHealthState = String(criticalHealth.active);
  if (elements.shell.dataset.criticalHealth !== criticalHealthState) {
    elements.shell.dataset.criticalHealth = criticalHealthState;
  }
  povPost.setEnabled(
    tools?.scope.look.post !== false &&
      engineMode === "play" &&
      (camera.aspect > 16 / 9 ||
        !playRendererHandle.isWebGpuRenderer ||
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
  heart.mount.present(
    inWorld && !mapExpanded && tools?.scope.look.hud !== false,
    camera,
    viewHeight,
    povPost.curvature,
    reflected,
    playView.handMotion,
    hurt,
    lanternMul,
    spill,
    world.shotgunFlash,
    povPost.bodycamPanini,
    povPost.bodycamBarrel,
  );
  seatReadouts(povPost.power.hurt, heart.mount.seat, now, reflected);
  if (tools?.sandbox.view) tools.sandbox.camera();
  if (userSettings.keyCamera && inWorld && !mapExpanded && !crossing)
    keyCamera.capture(renderer, scene, world, camera, now);
  else keyCamera.hide();
  world.updateSight(simulationActive || crossing || flightView ? camera : null, viewer);

  if (inWorld) itemModels.draw(renderer, itemBreaks, frameDelta);
  if (tools?.used) tools.scope.before();
  povPost.render(renderer, scene, camera);
  keyCamera.present(renderer);
  if (tools?.used) tools.scope.after();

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
window.addEventListener("pagehide", (event) => {
  if (event.persisted || appDisposed) return;
  appDisposed = true;
  releasePassage();
  stopEditorInput?.();
  renderer.setAnimationLoop(null);
  animationFrameId = 0;
  localRunSave.dispose();
  runIntroDirector.dispose();
  menuCorridor.dispose();
  undercroftEditor?.close();
  debugTelemetry.dispose();
  longTaskObserver?.disconnect();
  minimapResizeObserver.disconnect();
  minimapLayout.dispose();
  editorView.dispose();
  audio.dispose();
  stopWelcomeInput?.();
  playInput.dispose();
  controller.dispose();
  atmosphere.dispose();
  playRuntime.dispose();
  textureRegistry.clear();
  heart.mount.dispose();
  itemBreaks.dispose();
  itemModels.dispose();
  keyCamera.dispose();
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
  setBootProgress(1, mapLanguage === "es" ? "Listo." : "Ready.");
  await waitAnimationFrames(1);
  document.body.classList.remove("is-booting");
  elements.bootScreen.classList.add("is-done");
  elements.bootScreen.setAttribute("aria-busy", "false");
  window.setTimeout(() => {
    initialLoad.finish();
    elements.bootScreen.hidden = true;
    setShellInteraction(elements.shell, welcomeOpen ? "welcome" : "runtime");
    // Some browsers return focus to body when the covering boot region becomes
    // hidden. Restore the first real menu action after that observable milestone.
    if (welcomeOpen) focusWelcomeEntry();
    else if (!elements.endOverlay.hidden) focusEndAction();
  }, 220);
}

function consumeShellIntent(): void {
  if (import.meta.env.DUNGEON_DEBUG) {
    void import("./debug/PlayTools").then(({ PlayTools }) => {
      tools = new PlayTools({
        renderer,
        scene,
        camera,
        backend: playRendererHandle.backend,
        hud: elements.playHud,
        controller,
        world,
        pause,
        audio,
        mapper,
        playRuntime,
        ready: () => canEnablePlayController() && !walk.active && !!elements.endOverlay.hidden,
        effect(kind) {
          switch (kind) {
            case "shake":
              return playView.shake(0.7);
            case "event":
            case "damage":
              return flash(kind);
            case "death":
              playRuntime.loadFixture("dead");
              setMusicBed("lose");
              return endings.showDeath();
            case "results":
              playRuntime.loadFixture("won");
              return showEndOverlay("won");
            case "transition":
              if (dungeon && hasLowerFloor(dungeon)) return;
              const player = controller.getState();
              walk.begin(
                camera,
                world.gatePosition,
                world.gateYaw,
                openGateLeadsToEscape(),
                player.stridePhase,
                player.cameraMotion,
              );
              if (!walk.final) menuCorridor.prepareLanding(destinationMood());
              elements.shell.dataset.crossing = "true";
              return;
            default:
              triggerDamageFeedback(null, kind, 24, null);
          }
        },
        params: () => generationParams,
        dungeon: () => dungeon,
        biome: () => (dungeon ? resolveActiveMood(dungeon).id : forcedPlayMoodId),
        async start(id, seed) {
          forcedPlayMoodId = id;
          document.body.dataset.biomeId = id;
          const result = await startPlayWithSeed(seed, { runSource: "campaign" });
          if (result.kind !== "entered-play") throw Error(result.kind);
        },
        sync() {
          const { resolve, quest } = playRuntime.state();
          elements.shell.dataset.resolve = String(resolve);
          elements.shell.dataset.gateOpen = String(quest.gateOpen);
          elements.shell.dataset.keys = String(quest.keysFound);
          updateResolve();
          syncQuestHud();
        },
      });
      tools.boot();
    });
  }
  const intent = window.__DUNGEON_SHELL_INTENT__;
  delete window.__DUNGEON_SHELL_INTENT__;
  if (!intent) return;
  if (intent.type === "descent") {
    startNewGameWithBiome(intent.biome);
    return;
  }
  if (intent.type === "leaderboard-seed") {
    forcedPlayMoodId = parseBiomeId(intent.biome);
    void startPlayWithSeed(intent.seed, { runSource: "campaign" });
    return;
  }
  document.getElementById(intent.targetId)?.click();
}

resize();
installUiSurfaceGuard();
setBootProgress(0.12, "Waking the hall");
// Restore music preference before the welcome bed is requested.
audio.setMusicMuted(readStoredMusicMuted());
syncMusicToggleUi();
// The welcome screen owns the first map choice.
// The corridor can hide the boot panel before save hydration or fonts resolve.
const initialLoad = watchLoading(() => elements.bootStatus.textContent || loadStage());
const visualQaState = launchConfig.visualQa.state;
const visualQaEnabled = launchConfig.visualQa.enabled;
setBootProgress(
  0.28,
  visualQaEnabled
    ? "Drawing the QA map…"
    : mapLanguage === "es"
      ? "Abriendo la sala…"
      : "Opening the hall…",
);
// The welcome screen does not need either WebGL world. Keep the runtime canvas
// empty and the Undercroft unloaded until the player chooses a real route.
setEditorSurface("runtime");
setEngineMode("editor", { hydrate: false, persist: false, loadEditor: false });
// Keep welcome closed only while its fonts settle.
setWelcomeOpen(false);
let savedMapNotice = "";
const localContinue = readLocalRunSave(undefined, (notice) => {
  savedMapNotice = notice;
});
if (canContinueCampaign(localContinue)) {
  // Continue builds only after the player asks for it; parsing the validated
  // save is enough to render the menu and keeps first choice immediate.
  setContinueCandidate(localContinue.state, "", {
    runSeconds: localContinue.resume?.runSeconds,
    savedAt: localContinue.savedAt,
    biomeId: localContinue.resume?.campaignBiomeId,
  });
} else {
  setContinueCandidate(null, savedMapNotice);
}
if (visualQaEnabled) {
  // Deterministic visual-QA URLs intentionally own a live world at boot.
  setBootProgress(
    0.55,
    mapLanguage === "es" ? "Encendiendo las antorchas" : "Lighting the torches",
  );
  void (async () => {
    forcedPlayMoodId = parseDungeonMoodId(launchConfig.mood);
    setRunSource("campaign");
    await buildDungeon(urlSeed, {
      persistBuild: false,
      activeFloor: launchConfig.visualQa.floorIndex,
    });
    runHasStarted = false;
    setWelcomeOpen(false);
    setEngineMode("play", { hydrate: false, persist: false });
    if (visualQaState) {
      const qaState = playRuntime.loadFixture(visualQaState);
      runHud.resetQuest(qaState.quest.gateOpen);
      updateResolve();
      elements.shell.dataset.resolve = String(qaState.resolve);
      elements.shell.dataset.gateOpen = String(qaState.quest.gateOpen);
      elements.shell.dataset.keys = String(qaState.quest.keysFound);
      syncQuestHud();
      if (qaState.runMode !== "playing") showEndOverlay(qaState.runMode);
    }
    setStatus(
      launchConfig.visualQa.parityScene
        ? `Visual parity scene · ${launchConfig.visualQa.parityScene}`
        : `Visual QA state · ${visualQaState}`,
    );
    setBootProgress(
      0.8,
      mapLanguage === "es" ? "Preparando imágenes y gráficos" : "Preparing images and graphics",
    );
    await Promise.all([
      document.fonts.ready.catch(() => undefined),
      preloadImage(elements.endArt.src),
      waitForRendererWarmup(renderCaps.rendererReadyTimeoutMs),
    ]);
    await waitAnimationFrames(2);
    await dismissBootScreen();
    consumeShellIntent();
  })();
} else {
  void (async () => {
    setBootProgress(
      0.62,
      mapLanguage === "es" ? "Leyendo partidas guardadas" : "Checking saved runs",
    );
    try {
      if (localDevTools) {
        const hydrated = await domainBridge.hydrateFromAuthority();
        if (hydrated && canContinueDomainRun(hydrated.state)) {
          applyDungeonDomainParams(hydrated.state);
          elements.seed.value = hydrated.seed;
          setContinueCandidate(hydrated.state, "", {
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
    setBootProgress(0.8, mapLanguage === "es" ? "Cargando tipografías" : "Loading fonts");
    await document.fonts.ready.catch(() => undefined);
    setBootProgress(0.96, mapLanguage === "es" ? "Abriendo la sala…" : "Opening the hall…");
    await waitAnimationFrames(2);
    if (!shellDescent()) setWelcomeOpen(true);
    await dismissBootScreen();
    consumeShellIntent();
  })();
}
syncThreeRenderLoop();
