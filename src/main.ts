import { pickupSessionEffects } from "./game/PickupSessionEffects";
import { RELICS } from "./game/ItemRules";
import { ItemBreaks } from "./ui/ItemBreaks";
import { createTransit } from "./player/GateTransit";
import { inlay } from "./world/KeyKit";
import { GateWalk } from "./player/GateWalk";
import { runMetal, showMetal } from "./ui/Patina";
import { DeathBlood } from "./systems/DeathBlood";
import { shellDescent } from "./shellRoute";
import { GateCompass } from "./ui/GateCompass";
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
import {
  handTorchBurnFactor,
  handTorchFogMultiplier,
  handTorchLanternMultiplier,
} from "./game/HandTorch";
import { projectLocomotionMods } from "./player/ControlModsProjection";
import {
  difficultyLabel,
  formatRunClock,
  type DifficultySnapshot,
} from "./game/DifficultyDirector";
import { isLocalDevToolsEnabled, readLocalDevToolsEnv } from "./game/LocalDevTools";
import { createLaunchHistory, parseLaunchConfiguration } from "./launch/LaunchConfiguration";
import { FirstPersonController } from "./player/FirstPersonController";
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
import { HeadMotion } from "./player/HeadMotion";
import { PlayView } from "./player/PlayView";
import { mirrorViewActive } from "./game/MirrorCurse";
import { PowerMoment } from "./player/PowerMoment";
import { takeWelcomeGraphics } from "./systems/WelcomeGraphics";
import { PovPostFx } from "./systems/PovPostFx";
import { computeCriticalHealthFeel, CRITICAL_HEALTH_THRESHOLD } from "./systems/CriticalHealthFeel";
import {
  DungeonLoadTraceController,
  type DungeonLoadTerminal,
  type DungeonLoadTrace,
  type DungeonLoadTraceSnapshot,
} from "./systems/DungeonLoadTrace";
import { contactFor, HurtState } from "./systems/HurtState";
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
  shouldStartDeathBlood,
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
import { COPY, keyLabel } from "./ui/copy";
import { BiomeScreenParticles } from "./ui/BiomeScreenParticles";
import { createMinimapDrawInvalidator, createMinimapLayoutScheduler } from "./ui/minimapLayout";
import { PlayRuntime } from "./game/PlayRuntime";
import { shouldAdoptHydratedSeed } from "./game/hydratePolicy";
import { mintCampaignSeed, nextCampaignSeed } from "./game/CampaignSeed";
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
  planGateDescentRestore,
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
import { type RunSource } from "./game/RunSource";
import {
  savePlayerIdentity,
  completeCampaignBiome,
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
  nextBiomeId,
} from "./systems/BiomeCampaign";
import { listBiomeIdentities, type BiomeId } from "./systems/BiomeIdentity";
import { biomeScreenArtSrc, mainScreenBiomeForPlayer } from "./systems/BiomeScreenArt";
import { closeThreshold, holdThreshold, turnMap } from "./ui/Threshold";
import { renderBiomePicker as fillBiomePicker } from "./ui/BiomePicker";
import { DungeonWorld, type WorldUpdate } from "./world/DungeonWorld";
import { FEEL, PACE } from "./game/PaceTuning";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./world/WorldMetrics";
import { createRendererInspector, type RendererDiagnostics } from "./debug/RendererInspector";
import { elements } from "./ui/AppElements";
import { createDisplayPostFxLab } from "./ui/DisplayPostFxLab";
import { PauseSession } from "./ui/PauseSession";
import { movementHint } from "./input/actionNames";
import { input as mapper, controls } from "./ui/Controls";
import { bindSettingsPages } from "./ui/SettingsPages";
import { startMenuInput, startWelcomeInput } from "./ui/MenuInput";
import { bindPlayInput, syncControlLabels } from "./ui/PlayInput";
import { syncWelcomeSaveSummary, type ContinuePresentation } from "./ui/WelcomeSave";
import { setToggleValue } from "./ui/toggleValue";
import { preloadImage, waitAnimationFrames } from "./ui/bootSteps";
import {
  clearObjectiveBannerTimers,
  showObjectiveBanner,
  showPickupFeedback,
} from "./ui/PlayBanners";
import { heart, resetVitalsHud, showResolve } from "./ui/VitalsHud";
import "./styles/editor.css";

const launchConfig = parseLaunchConfiguration(window.location.search);
const launchHistory = createLaunchHistory({
  currentHref: () => window.location.href,
  replaceHref: (href) => window.history.replaceState({}, "", href),
});

const welcomeScreenParticles = new BiomeScreenParticles(elements.welcomeParticles, "ancient", {
  density: 1,
  seedSalt: 17,
});

const TILE_SIZE = WORLD_TILE_SIZE;
const PLAYER_MOVE_SPEED = 5.1;
const PLAYER_SPRINT_MULT = 1.46;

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

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 120);
const renderPathCaps = detectRenderCapabilities({
  overrides: launchConfig.render,
});
const welcomeGraphics = takeWelcomeGraphics();
let playRendererHandle: PlayRendererHandle;
try {
  playRendererHandle =
    welcomeGraphics?.handle ??
    (await createPlayRendererHandle({
      canvas: elements.scene,
      preference: renderPathCaps.requestedRenderer,
      preferDefaultGpu: renderPathCaps.preferDefaultGpu,
      preferWebGpuWhenAuto: resolvePreferWebGpuWhenAuto(WEBGPU_FLIP_POLICY),
    }));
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
const povPost =
  welcomeGraphics?.post ??
  new PovPostFx({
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
    ? (welcomeGraphics?.composite ??
      povPost.compileComposite(renderer).then(
        () => null,
        (error: unknown) => ({ error }),
      ))
    : null;
// Queue the neutral environment before constructing the map. LightingRig
// applies the biome intensity when the mood arrives, regardless of order.
const initialEnvironment = webGlRenderer ? lighting.bindEnvironment(renderer) : undefined;
const itemBreaks = new ItemBreaks(audio);
const powerMoment = new PowerMoment(povPost.power);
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
let hurt = new HurtState();
const deathBlood = new DeathBlood(
  elements.deathBlood,
  (id) => audio.playHurt(id),
  () => showEndOverlay("dead"),
);
window.addEventListener(
  "keydown",
  (event) => {
    if (!deathBlood.running) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (!event.repeat) deathBlood.skip();
  },
  true,
);
const bodySound = (id: "air" | "breath" | "frost") => audio.playHurt(id, id === "frost" ? 0.55 : 1);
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
 * Custom (Custom Run, Undercroft, Map Tools) never ranks.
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
let chargeSpent = false;
function heartbeat(strength: number) {
  audio.pulse(strength);
  if (mapper.usingPad && strength < 1) mapper.rumble(strength * 0.15, strength * 0.09, 62);
}
type EditorSurface = "runtime" | "undercroft";
/** The Undercroft map of the current custom run. Try again and Continue rebuild from it. */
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
    return runtime?.neighbours.constrain(
      runtime.localPlayerPosition(start),
      end,
      push,
      delta,
      eyeHeight,
    );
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
    if (!locked && mapExpanded && !pause.open) {
      toggleMap(false);
      pause.suppressOnUnlock = true;
    }
    if (mapRebuildPending && !walk.active) return;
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
      return walk.active || (!mapRebuildPending && playRuntime.state().runMode === "playing");
    },
    get kicker() {
      return dungeon ? resolveActiveMood(dungeon).label : COPY.pause.kicker;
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
  if (controls.read().profile !== "keyboard-only") controller.requestPointerLock();
});

const playView = new PlayView({
  camera,
  scene,
  maxSpeed: PLAYER_MOVE_SPEED * PLAYER_SPRINT_MULT,
  povPost,
});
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
  if (plan.playerPose) controller.restorePose(plan.playerPose);
  else if (plan.distanceAtSpawn !== undefined) {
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
  if (!dungeon) return false;
  return writeLocalRunSave(
    currentDomainSave(),
    localStorage,
    Date.now(),
    captureLocalRunResume(),
    runSource,
    runSource === "custom" ? (undercroftMap ? "undercroft" : "procedural") : undefined,
    undercroftMap ? exportMap(undercroftMap) : undefined,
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

/** Unlock and count a biome as soon as its last gate is crossed. */
function recordCampaignBiomeClear(biomeId: BiomeId): void {
  if (!playerProfile) return;
  const nextProfile = completeCampaignBiome(playerProfile, biomeId);
  if (nextProfile === playerProfile) return;
  playerProfile = nextProfile;
  writePlayerProfile(nextProfile);
  syncPlayerProfileUi();
  renderBiomePicker();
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
  if (!elements.welcomeBiomePicker.hidden) {
    elements.biomePickerGrid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
    return;
  }
  (playerProfile
    ? continueDomainState
      ? elements.welcomeContinue
      : elements.welcomeNew
    : elements.welcomeProfileName
  ).focus({
    preventScroll: true,
  });
}

let stopWelcomeInput: (() => void) | undefined;
function clearThreat(): void {
  currentThreatDistance = null;
  audio.setThreatDistance(null);
}

function setWelcomeOpen(open: boolean): void {
  if (open) clearThreat();
  stopWelcomeInput?.();
  stopWelcomeInput = open ? startWelcomeInput(elements.welcomeScreen) : undefined;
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
    if (descending()) {
      setMusicBed("descent");
    } else if (playRuntime.state().runMode === "playing") setActiveBiomeMusic();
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

function renderBiomePicker(): void {
  if (playerProfile)
    fillBiomePicker(elements.biomePickerGrid, playerProfile, startNewGameWithBiome);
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
  // Fetch the map drawing while the player picks a biome. A failure here is
  // harmless: the intro asks again and falls back to a plain cover.
  if (!launchConfig.skipRunIntro) void loadUndercroft().catch(() => undefined);
  elements.biomePickerGrid.querySelector<HTMLButtonElement>("button:enabled")?.focus();
}

function startNewGameWithBiome(biomeId: BiomeId): void {
  if (!playerProfile || !isBiomeUnlocked(playerProfile, biomeId)) return;
  if (elements.welcomeScreen.getAttribute("aria-busy") === "true") return;
  document.body.dataset.biomeId = biomeId;
  forcedPlayMoodId = biomeId;
  const seed = nextCampaignSeed(launchConfig.visualQa, makeSeed);
  elements.seed.value = seed;
  setWelcomeTransitionBusy(true, COPY.status.preparingDungeon);
  void startPlayWithSeed(seed, {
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
  if (!welcomeOpen || shellDescent()) return;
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
    elements.runIntroStatus.textContent = statusText || COPY.status.drawingMap;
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
    gateTransitionPending ||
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
    if (request.skip) closeThreshold();
    else holdThreshold(resolveSceneLoaderMoodId());
    void audio.unlock();
    if (request.runSource) setRunSource(request.runSource);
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
    setIntroTheaterRevealed(false);
    setRunIntroActive(true, COPY.status.drawingMap);
    setEditorSurface("undercroft");
    setMapToolsOpen(false);
  },
  setTheaterStatus() {
    setRunIntroStatus(COPY.status.enteringDungeon);
  },
  leaveTheater() {
    setIntroTheaterRevealed(false);
    setRunIntroActive(false);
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
  async startPresentation({ dungeon: map, animate }, signal) {
    const mood = resolveActiveMood(map).id;
    const crossing = holdThreshold(mood);
    try {
      const [{ presentMap }] = await Promise.all([loadUndercroft(), crossing.ready]);
      if (signal.aborted) return { ok: false, reason: "unavailable" };
      const session = presentMap(crossing.surface, map, mood, animate, crossing.shorten);
      playCue("metal");
      return { ok: true, session };
    } catch (error) {
      await crossing.ready;
      console.warn("Could not draw the map intro", error);
      return { ok: false, reason: "unavailable" };
    }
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
    setMusicBed(musicTrackForBiome(mood, { gateOpen: false }));
    await holdThreshold(mood).reveal();
    if (!signal.aborted) closeThreshold();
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
    const { quest } = playRuntime.state();
    if (quest.isRunning && !quest.gateOpen) showRunHint();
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
    closeThreshold();
    finishDungeonLoadTrace(activeRunIntroTrace, "error", message ?? "Run intro recovery");
    delete elements.shell.dataset.runIntroInputGate;
    setIntroTheaterRevealed(false);
    setSceneLoaderVisible(false);
    setRunIntroActive(false);
    setWelcomeOpen(true);
    if (message) setStatus(message);
  },
  resetIntro(destination) {
    closeThreshold();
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
    void setSceneFadeOpaque(false, { instant: true, showLoader: false });
    if (destination === "cancelled") setWelcomeOpen(true);
  },
});

/**
 * Campaign New Game / Hall seed: build the real play map, draw its layout on
 * paper, then fade into first-person Play.
 */
function startPlayWithSeed(
  seed: string,
  options: { runSource?: RunSource } = {},
): Promise<RunIntroResult> {
  audio.startPlayerRun();
  const normalizedSeed = seed.trim() || makeSeed();
  // Both New Game and Hall replays use the biome's campaign layout.
  if (options.runSource === "campaign" && forcedPlayMoodId)
    setGenerationParams(biomeCampaignParams(forcedPlayMoodId));
  const request: RunIntroRequest = {
    seed: normalizedSeed,
    runSource: options.runSource,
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

const { closeEndOverlay, showEndOverlay, focusEndAction, resetCampaignClear } = createRunEndScreen({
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
  if (hallToggleLabel) hallToggleLabel.textContent = "Hall of Escapes";
  if (hallToggleArrow) hallToggleArrow.textContent = "→";
  try {
    const response = await loadLeaderboard();
    if (sequence !== leaderboardLoadSequence) return;
    playerBiomeStars = response.playerBiomeStars ?? {};
    syncWelcomeArt();
    renderLeaderboard(response.entries);
    elements.welcomeHallToggle.hidden = response.entries.length === 0;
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

// Submit decoded material maps in small batches while shaders link.
async function uploadVisibleMaps(
  gl: THREE.WebGLRenderer,
  current: () => boolean,
  uploaded?: Set<THREE.Texture>,
) {
  const maps = new Set<THREE.Texture>();
  const seen = new Set<THREE.Material>();
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (seen.has(material)) continue;
      seen.add(material);
      for (const value of Object.values(material)) {
        if (
          value instanceof THREE.Texture &&
          !value.isRenderTargetTexture &&
          value.image?.width &&
          !uploaded?.has(value) &&
          value.version > 0
        ) {
          maps.add(value);
        }
      }
    }
  });
  if (!maps.size) return;
  if (gateTransitionPending) {
    // TextureLoader reports the image before the browser necessarily decodes
    // it. Do that off the draw path instead of blocking texSubImage2D.
    const images = new Set<HTMLImageElement>();
    for (const { image } of maps) {
      if (image instanceof HTMLImageElement && image.complete) images.add(image);
    }
    await Promise.allSettled(Array.from(images, (image) => image.decode()));
    await waitAnimationFrames(1);
    if (!current()) return;
  }
  let start = performance.now();
  for (const map of maps) {
    // A large atlas upload can take most of a frame budget on its own.
    // Give it a separate task from shader linking and other textures.
    if (
      gateTransitionPending &&
      map.image instanceof HTMLImageElement &&
      map.image.width * map.image.height >= 1024 * 1024
    ) {
      await yieldToEventLoop();
      if (!current()) return;
    }
    gl.initTexture(map);
    uploaded?.add(map);
    if (performance.now() - start > (gateTransitionPending ? 3 : 18)) {
      await yieldMapLoadFrame();
      if (!current()) return;
      start = performance.now();
    }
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
        world.prepareVisibleZone(camera.position);
        world.setPickupEffectsWarmupVisible(true);
        playView.setWarmupVisible(true);
        const drawStartedAt = performance.now();
        await Promise.all([
          initialEnvironment ?? lighting.bindEnvironment(renderer),
          povPost.grainReady,
        ]);
        await yieldMapLoadFrame();
        if (!isCurrentRendererWarmup(sequence, trace)) return;
        if (
          (playRendererHandle.isWebGpuRenderer ||
            (renderCaps.canCompileAsync && renderCaps.allowAsyncShaderWarmup)) &&
          typeof renderer.compileAsync === "function"
        ) {
          const uploaded =
            gateTransitionPending && webGlRenderer ? new Set<THREE.Texture>() : undefined;
          const current = () => isCurrentRendererWarmup(sequence, trace);
          const [composite] = await Promise.all([
            compositeReady,
            gateTransitionPending && webGlRenderer
              ? povPost.compileNextFloor(
                  webGlRenderer,
                  scene,
                  camera,
                  () => waitAnimationFrames(1),
                  () => isCurrentRendererWarmup(sequence, trace),
                )
              : povPost.compileAsync(renderer, scene, camera),
            webGlRenderer && uploadVisibleMaps(webGlRenderer, current, uploaded),
          ]);
          if (composite) throw composite.error;
          // WebGPU shares compile state. Warm the unlit stair separately, using
          // the same offscreen target we will draw into after the final gate.
          if (!gateTransitionPending && current()) {
            const stair = world.previewPassage();
            playView.runner.preview(stair);
            await povPost.compileAsync(renderer, stair, camera);
          }
          // Prop and creature atlases can finish loading while shaders link.
          // Catch them before they all upload in the first scene draw.
          if (uploaded && webGlRenderer && current())
            await uploadVisibleMaps(webGlRenderer, current, uploaded);
        }
        if (!isCurrentRendererWarmup(sequence, trace)) return;
        // Frames during async compilation hide unequipped hands. Restore them
        // for the real depth pass before the first torch pickup.
        playView.setWarmupVisible(true);
        if (gateTransitionPending) {
          // Both composite targets were primed at entry. Only scene data is new.
          await povPost.primeNextFloor(
            renderer,
            scene,
            camera,
            () => waitAnimationFrames(1),
            () => isCurrentRendererWarmup(sequence, trace),
          );
        } else povPost.warmup(renderer, scene, camera);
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
  if (playerProfile && !playerProfile.hasCompletedRun) {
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
  const text = first
    ? `${COPY.objective.intro} · ${movementHint(controls.actionLabel)}`
    : COPY.objective.intro;
  showObjectiveBanner(text, "hunt", first ? 5400 : 3400, 1500);
}

// Dirty-tracking for the quest HUD. syncQuestHud() runs every simulation frame;
// without this guard it rebuilds the full QuestSnapshot + toggles DOM classes even
// when no key/gate state changed. We compare the cheap quest getters instead.

function syncQuestHud(): void {
  if (!runHud.syncQuest(playRuntime.state().quest) || deathBlood.running) return;
  prepareDescent();
  // The fourth key opened the gate: one banner, and a stronger music bed.
  setActiveBiomeMusic();
  showObjectiveBanner(
    openGateLeadsToEscape() ? COPY.objective.openGate : COPY.objective.nextGate,
    "gate",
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
  controller.setSolidColliders(world.getSolidColliders());
  elements.shell.dataset.mode = state.runMode;
  elements.shell.dataset.gateOpen = String(state.quest.gateOpen);
  elements.shell.dataset.keys = String(state.quest.keysFound);
  elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
  runHud.resetQuest(state.quest.gateOpen);
  updateResolve();
  updateObjective();
  if (state.runMode === "playing") closeEndOverlay();
  else showEndOverlay(state.runMode);
}

let mapRebuildPending = false;
let gateTransitionPending = false;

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
  cancelWalk();
  if (engineMode === "play" && !welcomeOpen) setMusicBed("descent");
  controller.setEnabled(false);
  try {
    const cover = deathBlood.running ? { instant: true, showLoader: false } : { durationMs: 180 };
    await setSceneFadeOpaque(true, cover);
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
      if (audio.currentMusic === "descent") {
        if (welcomeOpen) syncWelcomeMusic();
        else setActiveBiomeMusic();
      }
      playInput.finishRebuild();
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
  resetCampaignClear();
  void rebuildDungeonCovered(async () => {
    closeEndOverlay();
    pause.setOpen(false);
    await rebuildCurrentMap();
    setStatus(COPY.pause.restarted);
  });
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
  if (canContinueLocalRun(save)) {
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
  elements.pickupFeedback.classList.toggle("model-label", itemBreaks.ancient);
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

let lastUiHoverAt = 0;
let lastUiHoverTarget: UiSoundTarget | null = null;
let lastUiClickAt = 0;

/** Light global UI SFX so menus, toggles, and pickers feel like a game shell. */
function wireInterfaceSounds(): void {
  document.addEventListener(
    "click",
    (event) => {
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
    if (washKind === "spikes") shotStop = 0.043;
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
  heart.hit();
}

function applyCameraSettings(): void {
  const motion = Number(elements.cameraMotion.value) / 100;
  controller.setCameraMotion(motion);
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

const compass = new GateCompass(document.getElementById("gate-compass")!);
function drawMap(force = false): void {
  if (!dungeon) return;
  const player = controller.getState();
  const exploration = floorExploration.activeView();
  compass.sync(
    dungeon,
    player.position,
    player.lookYaw,
    world.isGateOpen,
    world.mirrorCurseRemaining > 0,
  );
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
      floor: nextDungeon.floor?.number ?? 1,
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
  if (isMapLoadCovered() && !gateTransitionPending) setSceneLoaderVisible(true);
  const warmupSequence = beginRendererWarmup();
  const loadStartedAt = performance.now();
  let sliceStarted = loadStartedAt;
  const yieldIfCovered = async (): Promise<void> => {
    if (gateTransitionPending) {
      if (performance.now() - sliceStarted < 7) return;
      await waitAnimationFrames(1);
      sliceStarted = performance.now();
      return;
    }
    // Several small scene steps fit between paints. Yield once per time
    // budget instead of spending a frame on every generator boundary.
    if (!isMapLoadCovered() || performance.now() - sliceStarted < 12) return;
    await yieldMapLoadFrame();
    sliceStarted = performance.now();
  };

  clearThreat();
  if (!gateTransitionPending) releasePassage();
  dungeon = nextDungeon;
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
  let state = await playRuntime.loadWithYield(
    {
      dungeon,
      mood,
      loadTrace: trace,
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
    atmosphere.setDungeon(dungeon, mood);
  } finally {
    trace?.end("atmosphere");
  }
  const atmosphereMs = performance.now() - atmosphereStartedAt;
  await yieldIfCovered();
  if (trace && !dungeonLoadTraces.isActive(trace)) return getRuntimeState();
  controller.setDungeon(dungeon);
  world.setDestination(openGateLeadsToEscape(), destinationMood());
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
  deathBlood.clear();
  resetVitalsHud();
  chargeSpent = false;
  playView.reset();
  powerMoment.reset();
  if (!gateTransitionPending) itemBreaks.reset(world);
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
    clearObjectiveBannerTimers();
    elements.playObjective.hidden = true;
    elements.playObjective.classList.remove("is-visible", "is-fading");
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
  if (gateTransitionPending) await waitAnimationFrames(1);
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
    prepared?: Promise<DungeonData>;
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
      if (options.prepared) {
        generated = await options.prepared;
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
    const statusMessage = localDevTools
      ? COPY.status.generation(params.profile, mood.label)
      : COPY.status.generationPlayer(mood.label);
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
  resetCampaignClear();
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
  world.setDestination(openGateLeadsToEscape(), destinationMood());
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
    audio.stopWorldAmbience();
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
  audio.setPaused(nextMode !== "play" || (!controller.getState().locked && !pause.pointerFree));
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
    clearObjectiveBannerTimers();
    elements.playObjective.hidden = true;
    elements.playObjective.classList.remove("is-visible", "is-fading");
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
    elements.mapPanel.classList.toggle("is-expanded", mapExpanded);
    turnMap(elements.mapPanel, elements.minimap, from);
    refreshMinimapViewport();
    drawMap(true);
    playCue(mapExpanded ? "uiSelect" : "uiBack");
  }
  elements.mapToggle.setAttribute("aria-expanded", String(mapExpanded));
  mapper.setContext({ mapExpanded });
  syncControlLabels(mapExpanded);
  elements.mapToggle.setAttribute("aria-label", mapExpanded ? "Shrink map" : "Expand map");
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
  elements.runTimer,
  elements.inventory,
  elements.minimap,
  elements.gateCompass,
];
let viewHeight = window.innerHeight;
function resize(): void {
  const height = window.innerHeight;
  viewHeight = height;
  const width = window.innerWidth;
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
  syncLookSensitivityUi();
});
elements.cameraMotion.addEventListener("input", applyCameraSettings);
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
  if (label) label.textContent = expanded ? "Back" : "Hall of Escapes";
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
    setMusicBed("descent");
    setWelcomeTransitionBusy(true, COPY.status.restoringDungeon);
    await setSceneFadeOpaque(true, { instant: true, showLoader: true });
    // Two frames guarantee the busy cover is painted before generation work.
    await waitAnimationFrames(2);
    try {
      setRunSource(runSourceFromLocalSave(validSave));
      undercroftMap = validSave?.customMap ? importMap(validSave.customMap).present.document : null;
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
      setStatus(
        `Continued run · seed ${state.seed}. ${COPY.status.enterPlay(controls.actionLabel)}`,
      );
    } catch (error) {
      syncWelcomeMusic();
      console.warn("Could not restore saved dungeon", error);
      setWelcomeTransitionBusy(false, "Could not restore this run. Try again or start a new game.");
      await setSceneFadeOpaque(false, { instant: true });
    }
  })();
});
elements.welcomeCustom.addEventListener("click", () => {
  void (async () => {
    void audio.unlock();
    setWelcomeTransitionBusy(true, COPY.status.openingUndercroft);
    try {
      await loadUndercroft();
      setWelcomeTransitionBusy(false);
      setWelcomeOpen(false);
      setEngineMode("editor", { hydrate: false, loadEditor: false });
      setEditorSurface("undercroft");
    } catch (error) {
      console.warn("Could not open the Undercroft", error);
      setWelcomeTransitionBusy(false, "Could not open the Undercroft. Try again.");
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

function syncGraphicsOptions(): void {
  povPost.power.volume.fine = userSettings.detailedLight;
  setToggleValue(elements.detailedLightToggle, userSettings.detailedLight, "HIGH", "LOW");
  setToggleValue(elements.textureSmoothingToggle, userSettings.textureSmoothing, "ON", "OFF");
  elements.textureSmoothingToggle.title = userSettings.textureSmoothing
    ? "Use crisp texture filtering"
    : "Use smooth texture filtering";
}

function sensitivityKey() {
  switch (controls.read().profile) {
    case "trackpad":
      return "trackpadSensitivity";
    case "keyboard-only":
      return "keyboardSensitivity";
    case "gamepad":
      return "gamepadSensitivity";
    default:
      return "mouseSensitivity";
  }
}

function syncLookSensitivityUi(): void {
  const settings = controls.read();
  const percent = Math.round(settings[sensitivityKey()] * 100);
  elements.lookSensitivity.value = String(percent);
  elements.lookSensitivityValue.value = String(percent) + "%";
  elements.cameraSensitivity.value = String(Math.round(settings.mouseSensitivity * 100));
  elements.cameraSensitivityLabel.value = elements.cameraSensitivity.value + "%";
}

function applyLookSensitivityInput(): void {
  if (!controls.write({ [sensitivityKey()]: Number(elements.lookSensitivity.value) / 100 }))
    setStatus("Could not save settings.");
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
function syncPlayerLinesToggle() {
  setToggleValue(elements.playerLinesToggle, userSettings.playerLines, "ON", "OFF");
}
elements.playerLinesToggle.addEventListener("click", () => {
  updateUserSettings({ playerLines: !userSettings.playerLines });
  syncPlayerLinesToggle();
});
syncPlayerLinesToggle();
elements.musicVolume.addEventListener("input", applyVolumeInputs);
elements.effectsVolume.addEventListener("input", applyVolumeInputs);
elements.lookSensitivity.addEventListener("input", applyLookSensitivityInput);
elements.effectsVolume.addEventListener("change", () => playCue("uiTick"));
elements.detailedLightToggle.addEventListener("click", () => {
  updateUserSettings({ detailedLight: !userSettings.detailedLight });
  syncGraphicsOptions();
});
elements.textureSmoothingToggle.addEventListener("click", () => {
  const textureSmoothing = !userSettings.textureSmoothing;
  updateUserSettings({ textureSmoothing });
  textureRegistry.setSmoothing(textureSmoothing);
  const textureCount = textureRegistry.diagnostics().registered;
  syncGraphicsOptions();
  setStatus(`Texture smoothing ${textureSmoothing ? "on" : "off"} · ${textureCount} textures.`);
});
syncAudioToggleUi();
syncVolumeControl(elements.musicVolume, elements.musicVolumeValue, userSettings.musicVolume);
syncVolumeControl(elements.effectsVolume, elements.effectsVolumeValue, userSettings.effectsVolume);
bindSettingsPages(syncLookSensitivityUi, setStatus);
syncGraphicsOptions();

elements.retry.addEventListener("click", () => {
  void rebuildDungeonCovered(rebuildCurrentMap);
});
elements.newDungeon.addEventListener("click", () => {
  if (runSource === "custom") {
    setEngineMode("editor", { hydrate: false });
    return;
  }
  elements.seed.value = makeSeed();
  void rebuildDungeonCovered(() => buildDungeon());
});
elements.endHome.addEventListener("click", () => {
  returnToMainScreen();
});
elements.endNextBiome.addEventListener("click", () => {
  if (runSource !== "campaign" || elements.endNextBiome.disabled) return;
  const biomeId = parseDungeonMoodId(elements.endNextBiome.dataset.biomeId);
  if (!biomeId) return;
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
      return mapRebuildPending && !walk.active;
    },
    get playable() {
      return walk.active ? !pause.open : canEnablePlayController();
    },
    get mapExpanded() {
      return mapExpanded;
    },
  },
  devTools: localDevTools,
  closeEditorToolDrawers,
  toggleMap,
  restartCurrentMap,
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

function destinationMood() {
  const mood = resolveActiveMood(dungeon!).id;
  const floor = dungeon!.floor;
  return floor && floor.index + 1 < floor.count ? mood : (nextBiomeId(mood) ?? mood);
}

let preparedDescent: ReturnType<typeof planDescent> | undefined;
let passage: ReturnType<DungeonWorld["enterPassage"]> | undefined;
let nextFloorReady = false;

function planDescent(source: DungeonData) {
  const current = resolveActiveMood(source).id;
  const mood = destinationMood();
  const changingBiome = mood !== current;
  const rootSeed = changingBiome ? makeSeed() : (source.floor?.rootSeed ?? source.seed);
  const activeFloor = changingBiome ? 0 : (source.floor?.index ?? 0) + 1;
  const params = changingBiome ? biomeCampaignParams(mood) : generationParams;
  const transit = createTransit(elements.scene, camera, world.gateTextures(mood), inlay[mood], {
    seed: rootSeed,
    params,
    activeFloor,
    floorCount: biomeCampaignFloorCount(mood),
  });
  return { source, current, mood, rootSeed, activeFloor, params, transit };
}

function prepareDescent() {
  if (
    !dungeon ||
    gateTransitionPending ||
    openGateLeadsToEscape() ||
    preparedDescent?.source === dungeon
  )
    return;
  const plan = planDescent(dungeon);
  preparedDescent = plan;
  void plan.transit.prepared.catch((error) => {
    if (preparedDescent !== plan) return;
    cancelWalk();
    returnToMainScreen();
    console.error("Gate preparation failed", error);
  });
}

// The player has cleared the grille. Only now may the old world be released.
// Keep the stair and its camera independent until the first usable frame.
async function descendFloor() {
  prepareDescent();
  const plan = preparedDescent;
  const resume = captureLocalRunResume();
  if (!plan || !resume) throw new Error("Missing gate descent state");
  const { current, mood, rootSeed, activeFloor, params, transit } = plan;
  const restore = planGateDescentRestore(currentDomainSave(), resume, {
    rootSeed,
    activeFloor,
    campaignBiomeId: mood,
  });
  gateTransitionPending = true;
  mapRebuildPending = true;
  controller.setEnabled(false);
  if (current !== mood) {
    recordCampaignBiomeClear(current);
    forcedPlayMoodId = mood;
  }
  await buildDungeon(rootSeed, { restore, params, prepared: transit.prepared });
  await waitForRendererWarmup(10_000);
}

function releasePassage() {
  preparedDescent?.transit.dispose();
  preparedDescent = undefined;
  passage?.dispose();
  passage = undefined;
  nextFloorReady = false;
  delete elements.shell.dataset.crossing;
}

function cancelWalk() {
  walk.active = false;
  if (passage || preparedDescent) {
    if (gateTransitionPending) mapRebuildPending = gateTransitionPending = false;
    releasePassage();
    elements.sceneFade.style.opacity = "";
    elements.sceneFade.style.background = "";
    void setSceneFadeOpaque(false, { instant: true });
  }
}

function crossed(final: boolean) {
  mapper.releaseAll();
  releasePassage();
  if (!final) {
    gateTransitionPending = false;
    mapRebuildPending = false;
    playInput.finishRebuild();
    controller.setEnabled(canEnablePlayController());
    return;
  }
  const fade = elements.sceneFade;
  void setSceneFadeOpaque(true, { instant: true, showLoader: false });
  fade.style.opacity = "";
  showEndOverlay("won");
  void setSceneFadeOpaque(false, { durationMs: 410 }).finally(() => {
    fade.style.background = "";
  });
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
  getResidentFloorCount: () => (dungeon ? 1 : 0),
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
    if (pickup.kind === "oil") audio.play("torch", pickup.position);
    else if (pickup.kind === "shell" || pickup.kind === "shell-box")
      audio.play("metal", pickup.position);
    else audio.playPickup({ ...pickup, kind: pickup.kind });
  },
  playGate: () => audio.playGate(world.getAudioFrame().gate),
  showPickupFeedback: (label, flags) => {
    if (!world.itemMotion.contact?.shown) showPickupFeedback(label, flags);
  },
  playAnnihilationPulse: (position) => audio.playAnnihilationPulse(position),
  playCullBrandKill: (position) => audio.playCullBrandKill(position),
  playShotgunFire: (position, pump) =>
    audio.playShotgunFire(position, {
      pump,
      last: world.shotgunShells === 0 && world.spareShells === 0,
    }),
  playShotgunDry: (position) => {
    playView.dryShotgun();
    audio.playShotgunDry(position);
  },
  kickShotgun: () => {
    playView.kickShotgun();
    if (mapper.usingPad && !REDUCED_MOTION_QUERY.matches) mapper.rumble(0.98, 0.83, 147);
  },
  confirmShotHit: (hits) => {
    runHud.status.confirmShotHit(hits);
    if (!REDUCED_MOTION_QUERY.matches)
      shotStop = world.closeShot ? 0.068 : hits > 1 ? 0.052 : 0.037;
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
  playChest: (position) => audio.playChest(position),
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
    gateDelta,
    jumpHeight: player.jumpHeight,
    forwardFrom: player.intents.includes("forward") ? movementOrigin : undefined,
  });
  camera.getWorldDirection(audioForward);
  aimScratch.x = audioForward.x;
  aimScratch.y = audioForward.y;
  aimScratch.z = audioForward.z;
  world.itemMotion.fov = camera.fov;
  world.itemMotion.aspect = camera.aspect;
  world.setCombatInput(result, playView.muzzleOffset);
  const storedOil = world.hasOil;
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
    const held = world.itemMotion.hold;
    if (held) {
      const kind = held.pickup?.kind ?? "hand-torch";
      const key = held.pickup?.keyId;
      if (key) showPickupFeedback(keyLabel(key), { keyId: key });
      else if (kind === "resolve") showPickupFeedback(RELICS.resolve[0], { restoreResolve: true });
      else if (kind !== "key") {
        const row = pickupSessionEffects(kind)?.pickup;
        if (row) showPickupFeedback(row.label, row);
      }
      audio.playFootstep(
        kind === "time-freeze" || kind === "oil"
          ? "ice"
          : kind === "key" || kind === "shotgun" || kind === "shell"
            ? "metal"
            : kind === "resolve"
              ? "moss"
              : "stone",
        0.36,
      );
    }
    // The bell breaks when it releases the field. Its later rings and the Phoenix share that field.
    const spent = worldUpdate.collectedPickup?.kind;
    if (spent === "resolve" || spent === "annihilation-pulse") itemBreaks.queue(spent);
    if (itemBreaks.ancient) {
      // The box empties into the reserve. A saved jug lasts until the next torch.
      if (spent === "shell-box") itemBreaks.queue(spent);
      if ((spent === "oil" || storedOil) && !world.hasOil) itemBreaks.queue("oil");
    }
    if (worldUpdate.chestBite) {
      audio.playerMoment("bite");
      audio.play("enemyAttack", worldUpdate.chestSound?.position);
      if (!effects.playEnemyHit) triggerDamageFeedback(worldUpdate.knockback, "enemy", 0, null);
    }
    if (worldUpdate.collectedPickup?.kind === "shotgun") playView.drawShotgun();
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
      for (const mark of [0.32, 0.63, 0.94, 1.25, 1.49])
        if (gateTime < mark && world.gateTime >= mark) audio.play("metal", world.gatePosition);
    }
    const shot = worldUpdate.shotgunFire;
    if (shot?.hits)
      audio.shotgunKill(shot.hits, shot.bigKill, shot.shells === 0 && world.spareShells === 0);
    for (const sound of worldUpdate.enemySounds) audio.playEnemySound(sound);
    syncBiomeEvent(worldUpdate.biomeEvent);
    floorExploration.setMapRevealed(worldUpdate.mapRevealed);
    if (
      result.changedCell ||
      result.slideStarted ||
      result.footstep ||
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
        worldUpdate.shotgunShells === 0,
    });
    elements.interactionPrompt.hidden = interactionPrompt === null;
    if (interactionPrompt) {
      const label = COPY.interaction[interactionPrompt];
      const text = elements.interactionPrompt.querySelector("span");
      if (text) text.textContent = label;
      elements.interactionPrompt.setAttribute("aria-label", label.toLowerCase());
    }
    if (effects.questKeysFound !== undefined) {
      elements.shell.dataset.gateOpen = effects.questGateOpen ? "true" : "false";
      elements.shell.dataset.keys = String(effects.questKeysFound);
      updateObjective();
    }
    runHud.shotgunPumpRemaining = worldUpdate.shotgunPumpRemaining;
    if (effects.sessionChanged) {
      domainBridge.syncSession(playRuntime.snapshot());
      if (effects.endOverlay) localRunSave.flush();
      else localRunSave.schedule();
    }
    if (effects.playEnemyHit || effects.phoenixRevive) {
      elements.shell.dataset.resolve = String(Math.ceil(state.resolve));
    }
    applyPlayStepPresentation(
      collectPlayStepPresentation(worldUpdate, effects, playStepPresentationEvents),
      playStepPresentationHost,
    );
    if (world.itemMotion.contact && spent && !worldUpdate.gateDescent) {
      audio.pickupLine(spent, state.quest.keysFound);
    }
    if (
      effects.damageHit ||
      effects.pickup?.restoreResolve ||
      effects.questKeysFound !== undefined
    ) {
      updateResolve();
    }
    if (shouldStartDeathBlood(effects)) {
      setMusicBed("lose");
      world.getActiveEnemyRuntime()?.projections.hidePlayer();
      deathBlood.start(hurt.source.x);
    } else if (worldUpdate.gateDescent) {
      if (state.runMode !== "won") prepareDescent();
      audio.playerMoment(world.isShotgunEquipped ? "jam" : "exit");
      itemBreaks.cross(world);
      walk.begin(camera, world.gatePosition, world.gateYaw, state.runMode === "won");
      elements.shell.dataset.crossing = "true";
      elements.interactionPrompt.hidden = true;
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

let shotStop = 0;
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
  const handTorchFuel = world.handTorchRemaining;
  lanternMul *= handTorchLanternMultiplier(handTorchFuel) * (1 - 0.74 * torchWall);
  explorationFogMul *= handTorchFogMultiplier(handTorchFuel);
  lighting.update(
    delta,
    playerPosition,
    currentThreatDistance,
    lanternForward,
    explorationFogMul,
    lanternMul * (1 - 0.68 * deathBlood.torchDrop),
    handTorchBurnFactor(handTorchFuel),
    world.reducedMotion,
    world.isFogClearActive,
    gloom ? GLOOM_CURSE_FOG_MULTIPLIER : 1,
    handLight,
  );
  if (deathBlood.torchDrop > 0) lighting.lowerTorch(deathBlood.torchDrop);
  if (hurt.fire > 0 && playRuntime.state().runMode === "playing")
    lighting.burningBody(
      hurt.fire *
        (0.83 + 0.14 * hurt.tick + (world.reducedMotion ? 0 : 0.09 * Math.sin(hurt.clock * 17))),
      playerPosition,
    );
  if (world.shotgunFlash) lighting.flashShotgun(world.shotgunFlash, playerPosition, lanternForward);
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
  const frameDelta = Math.min(Math.max(0, rawFrameGapMs / 1000), 0.05);
  if (REDUCED_MOTION_QUERY.matches) shotStop = 0;
  const pauseTime = Math.min(frameDelta, shotStop);
  shotStop -= pauseTime;
  let delta = (frameDelta - pauseTime) * (deathBlood.falling ? 0.24 : 1);
  lastFrameMs = now;
  smoothedFrameMs = THREE.MathUtils.lerp(smoothedFrameMs, frameDelta * 1000, 0.08);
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
        spinCurseRemaining: world.spinCurseRemaining,
        slowCurseRemaining: world.slowCurseRemaining,
        mobilityBoostRemaining: world.mobilityBoostRemaining,
      },
      locomotionModsScratch,
    ),
  );
  const inputFrame = playInput.update(delta);
  // Finish the visible barrel split on the player camera before the stair takes over.
  if (walk.active && !itemBreaks.breakAge) {
    const running = !pause.open && !document.hidden && !!inputFrame;
    const skip = !!(inputFrame?.actions.jump.pressed || inputFrame?.actions.interact.pressed);
    const { t, clock, cover, step, shut } = walk.step(
      walk.camera,
      running
        ? Math.max(
            0,
            Math.min(
              rawFrameGapMs / 1000,
              gateTransitionPending && !nextFloorReady ? Infinity : 0.22,
            ),
          )
        : 0,
      reducedMotion,
      running && skip,
      walk.final || nextFloorReady,
    );
    if (!passage && t >= 0.2) passage = world.enterPassage();
    const transit = preparedDescent?.transit;
    if (
      passage &&
      !walk.final &&
      t >= 0.45 &&
      transit?.warmed &&
      running &&
      !gateTransitionPending
    ) {
      const current = passage;
      setMusicBed(musicTrackForBiome(destinationMood(), { gateOpen: false }));
      void descendFloor()
        .then(() => {
          if (current === passage) nextFloorReady = true;
        })
        .catch((error) => {
          console.error("Dungeon descent failed", error);
          cancelWalk();
          mapRebuildPending = gateTransitionPending = false;
          returnToMainScreen();
        });
    }
    if (step && !shut) audio.playFootstep(slideFloor, 0.81);
    if (shut) audio.playDoor("close", walk.gate);
    if (passage) {
      if (walk.final) playView.runner.exit(passage.scene, t, reducedMotion, world.heldItem);
      passage.closeBehind(t);
      passage.advance(clock, reducedMotion);
      const fade = elements.sceneFade;
      if (walk.final && cover > 0) {
        fade.hidden = false;
        fade.style.transitionDuration = "0ms";
        fade.style.background = "#f5fbff";
        fade.style.opacity = String(cover);
      }
    } else world.updateSight(walk.camera);
    itemBreaks.frame(running ? delta : 0, world, false, true);
    itemBreaks.present(passage?.scene ?? scene, walk.camera);
    if (gateTransitionPending && transit) {
      transit.present(t, reducedMotion, running, nextFloorReady, cover);
      if (nextFloorReady) {
        playerPosition.copy(camera.position);
        lightView(delta);
        world.updateEffects(delta, playerPosition);
        world.updateSight(camera);
        povPost.render(renderer, scene, camera);
      }
    } else povPost.render(renderer, passage?.scene ?? scene, walk.camera);
    threeRenderCount += 1;
    if (!walk.active) crossed(walk.final);
    return;
  }
  const simulationActive =
    !walk.active &&
    !mapRebuildPending &&
    !pause.open &&
    elements.shell.dataset.runIntroInputGate !== "true" &&
    inputFrame !== null &&
    (controller.getState().locked || pause.pointerFree);
  if (simulationActive && document.visibilityState === "visible" && powerMoment.inhaling) {
    delta = powerMoment.rescueDelta(delta);
    if (powerMoment.inhaling) world.phoenixAge = povPost.power.clock.y - 1;
    else {
      world.applyPhoenixRevive(povPost.power.pyre);
      itemBreaks.queue("phoenix-egg");
      audio.playPhoenixRevive(playerPosition);
      if (!reducedMotion) {
        playView.shake(0.64);
        if (mapper.usingPad) mapper.rumble(0.92, 0.68, 230);
      }
    }
  }
  movementOrigin.copy(controller.position);
  const result = controller.update(delta, simulationActive ? inputFrame : null);
  if ((result.slideStarted || result.dashStarted) && mapper.usingPad) mapper.rumble(0.35, 0.55, 90);
  const player = controller.getState();
  playerPosition.set(player.position.x, player.position.y, player.position.z);
  // Local fog volume follows the player (smooth height gradient around the view).
  atmosphere.update(
    delta,
    playerPosition,
    simulationActive && !world.timeFreezeRemaining,
    world.airLight,
    world.handTorchRemaining > 0 && !world.isShotgunEquipped,
    reducedMotion,
  );
  // Fire LOD + LOS is play-path cost; skip full torch budget work in editor/debug chrome.
  if (engineMode === "play") {
    // Follow the flame in open space and pull the light in before a wall.
    const yaw = player.lookYaw;
    torchWall =
      world.handTorchRemaining > 0 && !world.isShotgunEquipped
        ? world.torchWall(playerPosition, yaw)
        : 0;
    handLight.set(
      playerPosition.x + 0.26 * Math.cos(yaw) - 0.12 * Math.sin(yaw),
      playerPosition.y + 0.08 - PACE.slide.crouch * player.slideDepth,
      playerPosition.z - 0.26 * Math.sin(yaw) - 0.12 * Math.cos(yaw),
    );
    if (world.handTorchRemaining > 0 && !world.isShotgunEquipped)
      playView.placeTorchLight(handLight);
    if (torchWall) {
      handLight.lerp(playerPosition, torchWall);
      handLight.x -= torchWall * (0.24 * Math.cos(yaw) - 0.13 * Math.sin(yaw));
      handLight.z += torchWall * (0.24 * Math.sin(yaw) + 0.13 * Math.cos(yaw));
    }
    const projections = world.getActiveFloorRuntime()?.enemyRuntime?.projections;
    if (projections) {
      projections.player =
        deathBlood.running || playRuntime.state().runMode !== "playing" ? undefined : player;
      projections.held = world.heldItem;
    }
    world.updateEffects(
      delta,
      playerPosition,
      handLight,
      frameDelta,
      yaw,
      playView.shellPort,
      deathBlood.running ? undefined : camera,
    );
    world.airLight.sampleAir(playerPosition.x, playerPosition.z, spill);
    const fire = world.isShotgunEquipped ? 0 : handTorchBurnFactor(world.handTorchRemaining);
    const light = Math.min(1, fire * 0.68 + spill.r + spill.g * 0.35);
    warmth += (light - warmth) * (1 - Math.exp(-frameDelta * 2.4));
    const step = Math.round(warmth * 16);
    if (step !== displayedWarmth) {
      displayedWarmth = step;
      elements.playHud.style.setProperty("--warmth", String(step / 16));
    }
  }

  followExploration(player);

  if (simulationActive !== profileSimulationActive) {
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
    steppedUpdate = stepRun(delta, Math.max(0, rawFrameGapMs / 1000), player, result);
  }
  runHud.syncDanger(currentThreatDistance);
  runHud.syncStatus(steppedUpdate ?? undefined);
  runHud.syncTimer();

  if ((simulationActive || deathBlood.running) && !pause.open)
    heart.step(Math.min(frameDelta, 0.1), currentThreatDistance, reducedMotion, heartbeat);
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
    if (result.slideStarted || result.dashStarted) audio.play("dash");
    if (player.sliding && !reducedMotion)
      world.slideTrail(playerPosition, player.lookYaw, slideFloor, delta);
    if (result.jumped) audio.play(result.wallJumped ? "wallJump" : "jump");
    if (result.landed && player.landingSpeed > 2) audio.play("land");
  }
  if (simulationActive && result.footstep && !result.landed) {
    audio.playFootstep(
      slideFloor,
      player.slideDepth > 0.25
        ? 0.43
        : world.mobilityBoostRemaining > 0
          ? MOBILITY_BOOST_FOOTSTEP_GAIN
          : player.sprinting
            ? 1.22
            : 1,
    );
  }
  deathBlood.step(Math.max(0, Math.min(0.4, rawFrameGapMs / 1000)), reducedMotion);
  if (deathBlood.falling) {
    hurt.age += frameDelta;
    hurt.clock += frameDelta;
    camera.position.copy(playerPosition);
    camera.position.y -= (1.36 + player.jumpHeight) * deathBlood.fall;
    camera.rotation.set(
      player.lookPitch * (1 - deathBlood.fall) - 0.095 * deathBlood.fall,
      player.lookYaw,
      deathBlood.roll * 1.02,
      "YXZ",
    );
    handLight.y -= (1.16 + player.jumpHeight) * deathBlood.torchDrop;
    handLight.x -= Math.sin(player.lookYaw) * deathBlood.torchDrop * 0.88;
    handLight.z -= Math.cos(player.lookYaw) * deathBlood.torchDrop * 0.88;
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
  audio.setPoisoned(walk.active || (simulationActive && alive && hurt.muted));
  const handsActive = !deathBlood.running && !crossing && simulationActive && alive;
  const inWorld = handsActive && !gateTransitionPending && !pause.open;
  const reflected = inWorld && mirrorViewActive(world.mirrorCurseRemaining, reducedMotion);
  // Composite only the play canvas and map. Menus, chips and labels stay readable.
  const scale = reflected ? "-1 1" : "";
  if (elements.scene.style.scale !== scale) {
    elements.scene.style.scale = scale;
    elements.minimap.style.scale = scale;
  }
  world.setMirrorReflection(reflected);
  syncSoundscape(now, delta, simulationActive, reflected);
  audio.syncPlayerLines(
    (inWorld || (crossing && !pause.open)) &&
      userSettings.playerLines &&
      !powerMoment.inhaling &&
      document.visibilityState === "visible",
    result.atExit || crossing,
    hurt.age < 1 && hurt.strength >= 0.7,
  );
  const lanternMul = lightView(delta);
  runHud.status.updateShotFeedback(delta, handsActive);
  powerMoment.step(
    camera,
    world,
    steppedUpdate,
    handsActive ? delta : 0,
    reducedMotion,
    inWorld,
    result,
  );
  itemBreaks.frame(frameDelta, world, handsActive, crossing);
  itemBreaks.present(scene, camera);
  const jam = crossing && itemBreaks.breakAge > 0;
  playView.update({
    delta,
    seconds: now * 0.001,
    active: simulationActive || deathBlood.falling || jam,
    handsActive: handsActive || (jam && !deathBlood.running),
    reducedMotion,
    player,
    justExhausted: result.justExhausted,
    threatDistance: currentThreatDistance,
    itemReach: world.itemMotion.hands,
    itemImpulse: world.itemMotion.impulse,
    torchFuel: world.handTorchRemaining,
    torchWall,
    lantern: lanternMul,
    shotgunEquipped: world.isShotgunEquipped || jam,
    shotgunBreakAge: jam
      ? itemBreaks.breakAge
      : world.isShotgunEquipped && !world.shotgunShells && !world.spareShells
        ? Math.max(0, 0.21 - world.shotgunPumpRemaining)
        : 0,
    shotgunShells: world.shotgunShells,
    shotgunWarmth: world.isShotgunEquipped ? world.shotgunWarmth(playerPosition) : 0,
    shotgunWall: world.isShotgunEquipped ? world.shotgunWall(playerPosition, lanternForward) : 0,
    shotgunPumpRemaining: world.shotgunPumpRemaining,
    mobilityBoostRemaining: world.mobilityBoostRemaining,
    hazardKind: runHud.hazardKind,
    hurt,
    redTint: hurt.vital * (0.34 + 0.42 * hurt.pulse + criticalHealth.redTint * 0.4),
    moodId: simulationActive && dungeon ? resolveActiveMood(dungeon).id : null,
  });
  headMotion.update(delta, playView.handMotion, hurt, world.shotgunFlash, handsActive);
  headMotion.moveHud(movingHud, viewHeight, mapExpanded);
  playView.runner.update(
    player,
    camera,
    handsActive,
    delta,
    reducedMotion,
    lanternMul,
    result.wallJumped,
    result.landed,
  );
  if (engineMode === "play") displayLab.stepAdaptive(smoothedFrameMs);
  const criticalHealthState = String(criticalHealth.active);
  if (elements.shell.dataset.criticalHealth !== criticalHealthState) {
    elements.shell.dataset.criticalHealth = criticalHealthState;
  }
  povPost.setEnabled(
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
  world.updateSight(simulationActive || crossing ? camera : null);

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
window.addEventListener("pagehide", (event) => {
  if (event.persisted || appDisposed) return;
  appDisposed = true;
  releasePassage();
  stopEditorInput?.();
  renderer.setAnimationLoop(null);
  animationFrameId = 0;
  localRunSave.dispose();
  runIntroDirector.dispose();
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
    else if (!elements.endOverlay.hidden) focusEndAction();
  }, 220);
}

function consumeShellIntent(): void {
  const intent = window.__DUNGEON_SHELL_INTENT__;
  delete window.__DUNGEON_SHELL_INTENT__;
  if (!intent) return;
  if (intent.type === "descent") {
    startNewGameWithBiome(intent.biome);
    return;
  }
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
setBootProgress(0.12, "Waking the hall");
// Restore music preference before the welcome bed is requested.
audio.setMusicMuted(readStoredMusicMuted());
syncMusicToggleUi();
// Welcome owns the first choice. New Game starts play; Custom Run opens the Undercroft.
const visualQaState = launchConfig.visualQa.state;
const visualQaEnabled = launchConfig.visualQa.enabled;
setBootProgress(0.28, visualQaEnabled ? "Drawing the QA map…" : "Opening the hall…");
// The welcome screen does not need either WebGL world. Keep the runtime canvas
// empty and the Undercroft unloaded until the player chooses a real route.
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
  setBootProgress(0.55, "Lighting the torches");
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
    setBootProgress(0.8, "Marking the walls");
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
    setBootProgress(0.62, "Checking saved runs");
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
    setBootProgress(0.8, "Hanging the banners");
    await Promise.all([
      document.fonts.ready.catch(() => undefined),
      preloadImage("/assets/ui/biome-screens/ancient-main.webp"),
    ]);
    setBootProgress(0.96, "Opening the hall…");
    await waitAnimationFrames(2);
    if (window.__DUNGEON_SHELL_INTENT__?.type !== "descent") setWelcomeOpen(true);
    await dismissBootScreen();
    consumeShellIntent();
  })();
}
syncThreeRenderLoop();
