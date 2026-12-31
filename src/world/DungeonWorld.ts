import type { PlayWorldLoadOptions } from "../game/PlayRuntime";
import type { GateRhythm } from "./GateRhythm";
import { blockedAtHole } from "./LightOcclusion";
import { FOREGROUND_RADIUS } from "./PowerDeath";
import type { ControllerState, ControllerUpdate } from "../player/FirstPersonController";
import { ancientBreakSample } from "./AncientItems";
import { lightForPickup } from "./PickupLight";
import { ItemMotion } from "./ItemMotion";
import { KeyFlights } from "./KeyFlight";
import { campaignMapIndex } from "../systems/BiomeCampaign";
import { extinguishTakenWallTorch, takeNearbyTorch, torchId } from "./WallTorchTake";
import { FLASK_HEAL, heartSteps } from "../game/Hearts";
import { eyeSeats, type ItemProgress } from "../game/ItemRules";
import { attachEye } from "./AncientScenery";
import { response } from "./PowerReactions";
import { advanceFlesh } from "./FleshPulse";
import { FloorWear, type FloorWearField } from "./FloorWear";
import { LocalLightGrid } from "./LocalLightGrid";
import * as THREE from "three";
import type { EnemySimBody } from "./EnemySim";
import { AcousticMap } from "../audio/AcousticMap";
import type { AudioAnchor, CreatureVoice, DungeonAudioFrame, EnemySound } from "../audio/GameAudio";
import {
  gridToWorld,
  worldToGrid,
  worldToGridInto,
  type WorldCollider,
  type WorldPoint,
} from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import { isPlayerAirborneFromJumpHeight } from "../player/CombatPose";
import { creatureVoiceForEnemy, enemyAudioId, projectDungeonAudioFrame } from "./DungeonAudioFrame";
import {
  canCollectPickup,
  canInteractWithChest,
  horizontalDistance,
  interactionScore,
  inInteractionRange3d,
} from "./InteractionReach";
import { DOOR_DEFAULT_OPEN_DISTANCE, resolveDoorTargetOpen } from "./DoorOpenPolicy";
import { updateDoorLeafPresentation } from "./DoorLeafPresentation";
import { advanceBite, openChest, revealReward, updateChestPresentation } from "./ChestPresentation";
import { updateIdlePickupMotion } from "./PickupMotionPresentation";
import {
  composeDifficultyWithBiomeEvent,
  composeHazardWithBiomeEvent,
} from "../systems/BiomeEventSurface";
import type { ResidentMinimapProjection } from "../ui/projectMinimapFeatures";
import { AssetLibrary } from "./AssetLibrary";
import { createDungeonMaterials, disposeDungeonMaterials } from "./MaterialLibrary";
import {
  createRoomSurfaceMaterials,
  disposeRoomSurfaceMaterials,
  type SceneTextureCloneSink,
} from "./RoomSurfaceMaterials";
import { setPickupDormant } from "./ItemFactory";
import { PickupBurstPool } from "./PickupBurstPool";
import {
  createEnemyContactShadowMaterial,
  disposeEnemyContactShadowMaterial,
} from "./EnemyBillboardMaterial";
import type { DungeonMood } from "../systems/DungeonMood";
import { getDungeonMood } from "../systems/DungeonMood";
import type { DungeonLoadPhaseObserver } from "../systems/DungeonLoadTrace";
import { sampleBiomeEvent, type BiomeEventSnapshot } from "../systems/BiomeEventDirector";
import {
  DEFAULT_DIFFICULTY,
  resolveDifficultySnapshot,
  type DifficultySnapshot,
} from "../game/DifficultyDirector";
import { PACE } from "../game/PaceTuning";
import type { HazardSurfaceEffect } from "./HazardTileSystem";
import { updatePropGaze } from "./PropGaze";
import { hasLowerFloor, stairDrop } from "./FloorStair";
import { PLAYER_COMBAT_EYE_HEIGHT } from "../player/CombatPose";
import { facesGate, entersGate } from "./GatePassage";
import { roomLight } from "../systems/LivingLight";
import { tintVolumetricBeamColor } from "./VolumetricBeam";
import { closeGate, setGateOpen, updateGate } from "./GateKit";
import type { KeyId } from "../ui/copy";
import { KEY_ORDER } from "../ui/copy";
import { ENEMY_ARCHETYPES, vulnerableToPhoenix } from "./EnemyArchetypes";
import type { MinimapFeatures } from "../ui/minimapFeatures";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./WorldMetrics";
import { ThreeResourceDisposer } from "./ThreeResourceDisposer";
import { TimeFreezeVfx } from "./TimeFreezeVfx";
import { EnemyMotionTrailVfx } from "./EnemyMotionTrailVfx";
import {
  activateAnnihilationPulse,
  annihilationPulseHitsEnemy,
  ANNIHILATION_PULSE_RADIUS,
  ANNIHILATION_PULSE_REPEL_RADIUS,
  ANNIHILATION_PULSE_REPEL_SPEED_MULTIPLIER,
} from "../game/AnnihilationPulse";
import { AnnihilationPulseVfx } from "./AnnihilationPulseVfx";
import { handTorchBurnFactor, TORCH_SECONDS } from "../game/HandTorch";
import { EnemyPathField } from "./EnemyPathField";
import { PowerMatter } from "./PowerMatter";
import { SunBlessing } from "./SunBlessing";
import { MobilityBoostVfx } from "./MobilityBoostVfx";
import {
  FRENZY_CURSE_ATTACK_RATE_MULTIPLIER,
  FRENZY_CURSE_DETECTION_MULTIPLIER,
  FRENZY_CURSE_SPEED_MULTIPLIER,
} from "../game/FrenzyCurse";
import { CULL_BRAND_MIN_PHASE_VISIBILITY, tryConsumeCullBrand } from "../game/CullBrand";
import { clampPhoenixCharges, hasPhoenixCharge } from "../game/PhoenixEgg";
import {
  canCollectFireShell,
  FIRE_SHELL_CONE_COS,
  FIRE_SHELL_RANGE,
  shotgunEnemyReach,
  shotgunHitsEnemy,
  shotgunMuzzleWorldOrigin,
  tryFireShotgun,
  reloadShotgun,
  reserveCapacity,
  SHOTGUN_CONE_COS,
  SHOTGUN_RANGE,
  SHOTGUN_ZERO_DISTANCE,
} from "../game/Shotgun";
import {
  applyPickupToRunPowers,
  createRunPowerRuntime,
  isAnnihilationPulseOn,
  isCullBrandOn,
  isFogClearOn,
  isFrenzyCurseOn,
  isGloomCurseOn,
  isHandTorchOn,
  isMirrorCurseOn,
  isMobilityBoostOn,
  isShotgunOn,
  isSlowCurseOn,
  isSpinCurseOn,
  isSwarmCurseOn,
  isTimeFreezeOn,
  resetRunPowerRuntime,
  restoreRunPowerRuntime,
  tickRunPowerRuntime,
  type RunPowerRuntimeProgress,
} from "../game/RunPowerRuntime";
import { CullBrandVfx } from "./CullBrandVfx";
import { ControlCurseVfx } from "./ControlCurseVfx";
import { shotScenery, type ShotgunRoom } from "./ShotgunSurface";
import { ShotgunBlastVfx, shotSurface, type ShotgunImpact, type Blast } from "./ShotgunBlastVfx";
import {
  FirePatchPool,
  FireShellFlamesVfx,
  hasShotLineOfSight,
  planFirePatchSpots,
  type FirePatchLightSample,
  type FirePatchSlot,
} from "./FireShellFlames";
import { StaticResourceCatalog, type StaticResourceCatalogSnapshot } from "./StaticResourceCatalog";
import { type ResidentFloorRuntime, type ResidentFloorRuntimeOwner } from "./ResidentFloorRuntime";
import { ENEMY_ROSTER, enemyAnimationSetsForMood } from "./EnemySpriteAtlas";
import {
  ResidentEnemyRuntimeOwner,
  type ResidentEnemyActivationInput,
  type ResidentEnemyActor,
  type ResidentEnemyRuntime,
} from "./ResidentEnemyRuntime";
import { bodySize, IDLE_ENEMY_SIM_RESULT, type EnemySimResult } from "./EnemySim";

import {
  clearStaticPropTemplateBatchCache,
  StaticDungeonScene,
  type StaticChestActor,
  type StaticDungeonSceneHandles,
  type StaticDungeonSceneStats,
  type StaticFireEffect,
  type StaticPickupActor,
  type ChestRewardKind,
  type StaticPickupKind,
} from "./StaticDungeonScene";
import { createResidentDungeonPlan, type ResidentDungeonPlan } from "./ResidentDungeonPlan";

export { knockbackAwayFrom } from "./knockback";

type EnemyActor = ResidentEnemyActor;

export interface WorldUpdate {
  nearMissSide?: number;
  collectedKeyId: KeyId | null;
  /** Every key bound in this simulation update; prevents world/quest count drift. */
  collectedKeyIds: readonly KeyId[];
  /** Position is kept for the presentation layer that plays the collection source. */
  collectedPickup: {
    kind: StaticPickupKind | "hand-torch";
    keyId?: KeyId;
    abandonedHeart?: boolean;
    route?: WorldPoint[];
    position: { x: number; y: number; z: number };
  } | null;
  /** Contacts before the one used for the session's single pickup notification. */
  earlierPickups?: readonly NonNullable<WorldUpdate["collectedPickup"]>[];
  /** Remaining gameplay seconds in the active time-freeze field. */
  timeFreezeRemaining: number;
  /** Remaining gameplay seconds in the sun blessing window (saved under the original relic key). */
  luminousWardRemaining: number;
  /** Remaining gameplay seconds in the active annihilation pulse field. */
  annihilationPulseRemaining: number;
  /** True after the map pickup reveals fog-of-war for this floor. */
  mapRevealed: boolean;
  /** Active speed/stamina/trap-immunity window. */
  mobilityBoostRemaining: number;
  /** Temporary fog-clear / clarity window (seconds). */
  fogClearRemaining: number;
  /** Map torch time remaining (seconds). */
  handTorchRemaining: number;
  /** Timed player slowdown curse. */
  slowCurseRemaining: number;
  /** Timed enemy frenzy curse. */
  frenzyCurseRemaining: number;
  /** Timed darkness curse. */
  gloomCurseRemaining: number;
  /** Sticky floor swarm pressure (doubles active monster demand). */
  swarmCurseActive: boolean;
  /** Cull brand window remaining (seconds) while a charge is held. */
  cullBrandRemaining: number;
  /** Timed look+move invert curse. */
  mirrorCurseRemaining: number;
  /** Timed yaw-bias disorientation curse. */
  spinCurseRemaining: number;
  /** Pulse ring event; hits are already removed from the enemy seats. */
  annihilationPulse: {
    position: { x: number; y: number; z: number };
    hits: number;
  } | null;
  /** Contact brand spent this tick; seat already reserved. */
  cullBrandKill: {
    position: { x: number; y: number; z: number };
  } | null;
  /** Shotgun blast this tick; hits are already removed from the enemy seats. */
  shotgunFire: {
    position: { x: number; y: number; z: number };
    hits: number;
    bigKill: boolean;
    shells: number;
    pump: boolean;
    fireShell: boolean;
  } | null;
  /** Clicked fire while the tube is pumping. */
  shotgunDryFire: {
    position: { x: number; y: number; z: number };
  } | null;
  /** Equipped shotgun shells remaining after this update. */
  shotgunShells: number;
  /** Incendiary shells loaded at the front of the tube after this update. */
  shotgunFireShells: number;
  chestBite?: boolean;
  /** Armed phoenix charges (0 or 1) after this update. */
  phoenixCharges: number;
  keysFound: number;
  keysTotal: number;
  gateOpen: boolean;
  gateCharged: boolean;
  resolveGain: number;
  heartFound?: boolean;
  damage: number;
  enemySounds: readonly EnemySound[];
  damageSource: {
    position: AudioAnchor;
    voice: CreatureVoice;
  } | null;
  surfaceEffect: HazardSurfaceEffect;
  doorSound: {
    kind: "open" | "close";
    position: { x: number; y: number; z: number };
  } | null;
  chestSound: {
    rewardKind?: StaticPickupKind;
    position: { x: number; y: number; z: number };
  } | null;
  interactionPrompt: "open-chest" | "locked-gate" | null;
  interactionAnchor: THREE.Vector3Like | null;
  /** Remaining shotgun pump seconds after this update. HUD and save read this. */
  shotgunPumpRemaining: number;
  /** Deterministic biome pressure window derived from the run clock. */
  biomeEvent: BiomeEventSnapshot;
  /** Unit XZ push away from the attacker(s); null when no hit this frame. */
  knockback: { x: number; z: number } | null;
  reachedLockedExit: boolean;
  /** Player entered the open gate. Run code decides whether this map is the escape. */
  gateDescent: boolean;
  nearestThreat: number | null;
}

interface DungeonWorldTextureLifecycle {
  active: boolean;
  textureSink?: SceneTextureCloneSink;
}

interface DungeonWorldOptions {
  tileSize?: number;
  wallHeight?: number;
  textureRegistry?: SceneTextureCloneSink;
}

export { creatureVoiceForEnemy } from "./DungeonAudioFrame";

function nearestEnemyDistance(enemies: readonly EnemyActor[], player: THREE.Vector3): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    if (enemy.scaleX <= 0.001 || enemy.scaleY <= 0.001) continue;
    nearest = Math.min(nearest, horizontalDistance(enemy.position, player));
  }
  return nearest;
}

// Only effects with spatial history or a floor-specific seat capacity need a
// new allocation. Player effects and the active shotgun stay with the run.
class FloorEffects {
  readonly root = new THREE.Group();
  readonly enemyMotionTrailVfx = new EnemyMotionTrailVfx();
  timeFreezeVfx?: TimeFreezeVfx;
  matter?: PowerMatter;
  annihilationPulseVfx?: AnnihilationPulseVfx;
  shotgunBlastVfx?: ShotgunBlastVfx;
  pickupBurstPool?: PickupBurstPool;

  warm(visible: boolean, position: THREE.Vector3Like) {
    this.pickupBurstPool?.setWarmupVisible(visible, position);
    this.matter?.warmup(visible);
    this.timeFreezeVfx?.setWarmupVisible(visible);
    this.annihilationPulseVfx?.setWarmupVisible(visible);
    this.shotgunBlastVfx?.setWarmupVisible(visible, position);
  }

  dispose(retirement?: { dispose(): void }[]) {
    this.root.removeFromParent();
    for (const effect of [
      this.enemyMotionTrailVfx,
      this.timeFreezeVfx,
      this.matter,
      this.annihilationPulseVfx,
      this.shotgunBlastVfx,
      this.pickupBurstPool,
    ]) {
      if (!effect) continue;
      if (retirement) retirement.push(effect);
      else effect.dispose();
    }
  }
}

interface PreparedFloor {
  enemies: ResidentEnemyRuntimeOwner;
  effects: FloorEffects;
  wear: FloorWearField;
  keys: ReturnType<typeof KeyFlights.plan>;
  light: ReturnType<LocalLightGrid["prepare"]>;
}

export class DungeonWorld {
  get stats(): StaticDungeonSceneStats {
    return this.staticScene.stats;
  }
  private readonly scene: THREE.Scene;
  private readonly tileSize: number;
  private readonly wallHeight: number;
  private readonly group = new THREE.Group();
  readonly assets: AssetLibrary;
  private readonly materials: ReturnType<typeof createDungeonMaterials>;
  private readonly floorWear = new FloorWear();
  private readonly localLight = new LocalLightGrid();
  get airLight(): Pick<LocalLightGrid, "map" | "transform" | "sampleAir" | "volume"> {
    return this.localLight;
  }
  private readonly handLight = new THREE.Vector3();
  private readonly surfaceMaterials: ReturnType<typeof createRoomSurfaceMaterials>;
  private readonly textureLifecycle: DungeonWorldTextureLifecycle;
  private readonly staticResourceCatalog = new StaticResourceCatalog();
  private staticScene: StaticDungeonScene;
  private nextFloor?: {
    scene: StaticDungeonScene;
    map: DungeonData;
    ready?: PreparedFloor;
    phoenix: boolean;
  };
  private disposed = false;
  private staticHandles: StaticDungeonSceneHandles = StaticDungeonScene.emptyHandles();
  private activeFloorRuntime: ResidentFloorRuntime | null = null;
  private activeEnemyRuntime: ResidentEnemyRuntimeOwner | null = null;
  private readonly enemyShadowMaterial: THREE.MeshBasicMaterial;
  private breakSample?: ReturnType<typeof ancientBreakSample>;
  private effects?: FloorEffects;
  private sunBlessing: SunBlessing | null = null;
  private mobilityBoostVfx: MobilityBoostVfx | null = null;
  private readonly wick = new THREE.Vector3();
  private readonly fireFlames = new FirePatchPool();
  private fireFlamesVfx: FireShellFlamesVfx | null = null;
  private readonly firePatchLightsScratch: FirePatchLightSample[] = [];
  private readonly shotLosTarget = new THREE.Vector3();
  /** The play loop mirrors the system preference here. */
  reducedMotion = false;
  /** The pause menu is open. Flames may flicker behind it, but the flesh holds its beat. */
  paused = false;
  private readonly pickupBurstWarmupPosition = new THREE.Vector3();
  /** Reused only for immediate world-coordinate reads from resident floor roots. */
  private readonly residentWorldPosition = new THREE.Vector3();
  /** Static interact XZ/Y; invalidated on open/take and dungeon clear. */
  private interactAnchorCache = new WeakMap<THREE.Object3D, { x: number; y: number; z: number }>();
  private readonly enemySounds: EnemySound[] = [];
  // The spatial "pain" cue plays the species' attack take.
  private readonly onTell = (body: EnemySimBody) => this.enemySound(body as EnemyActor, "pain");
  private readonly onBodyImpact = (body: EnemySimBody, nx: number, nz: number) => {
    this.enemySound(body as EnemyActor, "impact");
    if (this.shotRoom)
      this.effects?.shotgunBlastVfx?.strike(
        body.kind,
        body.position,
        nx ? -nx : (body.flingX ?? 0),
        nz ? -nz : (body.flingZ ?? 0),
        this.shotRoom,
        this.reducedMotion,
        true,
      );
    if (this.shotRoom && !this.shotRoom.metal)
      this.effects?.shotgunBlastVfx?.bodyImpact(
        body.position,
        nx,
        nz,
        this.shotRoom,
        this.reducedMotion,
      );
  };

  private enemySound(enemy: EnemyActor, kind: EnemySound["kind"]): void {
    const { x, y, z } = enemy.position;
    const death = kind === "death" ? response(enemy).death : undefined;
    this.enemySounds.push({
      kind,
      power: death?.cause && death.ice ? "ice" : death?.cause,
      voice: enemy.kind,
      pursuing: enemy.pursuer?.active,
      id: enemyAudioId(enemy),
      x,
      y: y + (this.activeEnemyRuntime?.floorSlabY ?? 0),
      z,
    });
  }

  private readonly collectedKeyIdsScratch: KeyId[] = [];
  private readonly worldUpdateScratch = {} as WorldUpdate;
  private readonly interactionFoot = new THREE.Vector3();
  private readonly biomeEventScratch = {} as BiomeEventSnapshot;
  private readonly idleEnemySim: EnemySimResult = {
    damage: 0,
    nearestThreat: Number.POSITIVE_INFINITY,
    knockX: 0,
    knockZ: 0,
    knockHits: 0,
    attacker: null,
  };
  private readonly idleHazardSurface: HazardSurfaceEffect = {
    kind: null,
    label: "",
    damage: 0,
    movementScale: 1,
    traction: 1,
  };
  private readonly composedHazardSurface: HazardSurfaceEffect = {
    kind: null,
    label: "",
    damage: 0,
    movementScale: 1,
    traction: 1,
  };
  private readonly shotEye = new THREE.Vector3();
  private crouchOffset = 0;
  private readonly shotDirection = new THREE.Vector3();
  private readonly muzzleOffset = new THREE.Vector3();
  private readonly muzzle = new THREE.Vector3();
  private readonly impactPool: ShotgunImpact[] = Array.from({ length: 10 }, () => ({
    x: 0,
    y: 0,
    z: 0,
  }));
  private readonly shotgunImpactsScratch: ShotgunImpact[] = [];
  private readonly blast: Blast = {
    origin: this.muzzle,
    direction: this.shotDirection,
    impacts: this.shotgunImpactsScratch,
    seed: 0,
  };
  private shotRoom?: ShotgunRoom;
  closeShot = false;
  private readonly victimPose = {
    defeated: false,
    scaleX: 0,
    scaleY: 0,
    baseScaleX: 0,
    baseScaleY: 0,
    phaseVisibility: 0,
    position: new THREE.Vector3(),
  };
  private readonly annihilationPulseScratch: NonNullable<WorldUpdate["annihilationPulse"]> = {
    position: { x: 0, y: 0, z: 0 },
    hits: 0,
  };
  private readonly cullBrandKillScratch: NonNullable<WorldUpdate["cullBrandKill"]> = {
    position: { x: 0, y: 0, z: 0 },
  };
  private readonly damageSourceScratch: NonNullable<WorldUpdate["damageSource"]> = {
    position: { id: "", x: 0, y: 0, z: 0 },
    voice: "carrion",
  };
  private readonly shotgunFireScratch: NonNullable<WorldUpdate["shotgunFire"]> = {
    position: { x: 0, y: 0, z: 0 },
    hits: 0,
    bigKill: false,
    shells: 0,
    pump: false,
    fireShell: false,
  };
  private readonly shotgunDryFireScratch: NonNullable<WorldUpdate["shotgunDryFire"]> = {
    position: { x: 0, y: 0, z: 0 },
  };
  private readonly doorSoundScratch: NonNullable<WorldUpdate["doorSound"]> = {
    kind: "open",
    position: { x: 0, y: 0, z: 0 },
  };
  private readonly knockbackScratch = { x: 0, z: 0 };
  private dashStartedInput = false;
  private dashGuard = 0;
  private readonly idleViewer = { x: 0, y: 1.5, z: 0 };
  private readonly pickupMotionFrame = {
    reduced: false,
    player: new THREE.Vector3(),
    elapsed: 0,
    delta: 0,
  };
  private dungeon: DungeonData | null = null;
  private readonly emptyMinimapFeatures: MinimapFeatures = {
    doors: [],
    fires: [],
    enemies: [],
    keys: [],
    pickups: [],
    spawn: { x: 0, y: 0 },
  };
  private minimapFeatures: MinimapFeatures = this.emptyMinimapFeatures;
  /** Cached projection of the current map. */
  private activeMinimapProjection: ResidentMinimapProjection | null = null;
  private minimapFeatureRevision = 0;
  private readonly collectedKeys = new Set<KeyId>();
  private gateOpen = false;
  private approachFrom: THREE.Vector3Like | null = null;
  private gateDraft = 0;
  get gateTime(): number {
    return this.gateRoot?.userData.travel ?? 0;
  }
  previewPassage() {
    const tunnel: ReturnType<typeof import("./GateTunnel").createPassage> =
      this.gateRoot!.userData.tunnel;
    const stair = tunnel.root.clone();
    stair.visible = true;
    return new THREE.Scene().add(stair);
  }
  enterPassage() {
    const gate = this.gateRoot!;
    const tunnel: ReturnType<typeof import("./GateTunnel").createPassage> = gate.userData.tunnel;
    if (this.localLight.volume) this.localLight.volume.threshold.w = 0;
    return { ...tunnel.enter(gate), closeBehind: (t: number) => closeGate(gate, t) };
  }
  prepareDestination(id: DungeonMood["id"]) {
    // Let the two albedos finish their CPU colour pass during scene assembly.
    this.assets.getPassageMaps(id);
  }
  setDestination(final: boolean, id: DungeonMood["id"]) {
    if (!this.gateRoot) return;
    const surfaces = this.assets.getPassageMaps(id);
    const tunnel: ReturnType<typeof import("./GateTunnel").createPassage> =
      this.gateRoot.userData.tunnel;
    // In the living halls and ironworks the small shaft is an accent.
    // The colour of the air outside the arch belongs to the larger room.
    const tint =
      id === "fungal" || id === "verdant" || id === "iron"
        ? getDungeonMood(id).mistColor
        : roomLight[id].shaft;
    tunnel.configure(id, final, surfaces.wall, surfaces.floor, tint);
    if (this.gateBeam)
      tintVolumetricBeamColor(this.gateBeam.material as THREE.Material, tunnel.light, 1);
  }
  private updateGateBeam(opening: number) {
    if (!this.gateBeam) return;
    const height = Math.min(opening, 2.88);
    this.gateBeam.visible = height > 0;
    this.gateBeam.position.y = height;
    this.gateBeam.scale.y = height;
  }
  private readonly audioFrame: DungeonAudioFrame = {
    fires: [],
    keys: [],
    enemies: [],
    gate: null,
    moodId: null,
    pickupKinds: [],
  };
  private lockedExitCooldown = 0;
  private elapsed = 0;
  private cachedNearestThreat = Number.POSITIVE_INFINITY;
  private nextNearestThreatSampleAt = Number.NEGATIVE_INFINITY;
  readonly itemMotion = new ItemMotion();
  private firstChest?: string;
  readonly powers = createRunPowerRuntime();
  practicePickup?: WorldUpdate["collectedPickup"];
  practice?: { freeze: boolean; ignore: boolean; invincible: boolean };
  private cullBrandVfx: CullBrandVfx | null = null;
  private controlCurseVfx: ControlCurseVfx | null = null;
  private playerAirborne = false;
  private activeMood: DungeonMood = getDungeonMood("ash");
  private decorDensity = 0.6;
  private difficulty = DEFAULT_DIFFICULTY;
  private readonly emptyDifficultyState: DifficultySnapshot = resolveDifficultySnapshot(
    DEFAULT_DIFFICULTY,
    0,
    1,
    0,
    0,
    0,
  );

  constructor(
    scene: THREE.Scene,
    {
      tileSize = WORLD_TILE_SIZE,
      wallHeight = WORLD_WALL_HEIGHT,
      textureRegistry,
    }: DungeonWorldOptions = {},
  ) {
    this.scene = scene;
    this.tileSize = tileSize;
    this.wallHeight = wallHeight;
    this.textureLifecycle = { active: true, textureSink: textureRegistry };
    this.assets = new AssetLibrary(textureRegistry);
    this.materials = createDungeonMaterials({
      compact: typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches,
      textureSink: textureRegistry,
    });
    this.surfaceMaterials = createRoomSurfaceMaterials(this.localLight, this.floorWear);
    this.enemyShadowMaterial = createEnemyContactShadowMaterial(textureRegistry);
    this.group.name = "Dungeon Escape world";
    this.scene.add(this.group);
    this.staticScene = this.makeStaticScene(this.group);
    this.staticHandles = this.staticScene.currentHandles;
  }

  private makeStaticScene(group: THREE.Group) {
    return new StaticDungeonScene({
      group,
      assets: this.assets,
      materials: this.materials,
      surfaceMaterials: this.surfaceMaterials,
      floorWear: this.floorWear,
      lightGrid: this.localLight,
      tileSize: this.tileSize,
      wallHeight: this.wallHeight,
      resourceCatalog: this.staticResourceCatalog,
      textureSink: this.textureLifecycle.textureSink,
    });
  }

  private borrowStaticHandles(
    handles: StaticDungeonSceneHandles,
    light?: PreparedFloor["light"],
  ): void {
    this.staticHandles = handles;
    this.activeFloorRuntime = handles.residentFloors[0] ?? null;
    if (this.activeFloorRuntime && this.dungeon)
      this.localLight.bind(
        this.activeFloorRuntime,
        this.activeMood.id,
        this.dungeon,
        this.tileSize,
        light,
      );
    this.bindActiveMinimapProjection(this.activeFloorRuntime);
  }

  private releaseStaticHandles(): void {
    this.localLight.clear();
    this.activeFloorRuntime = null;
    this.activeEnemyRuntime = null;
    this.activeMinimapProjection = null;
    this.staticHandles = StaticDungeonScene.emptyHandles();
  }

  /** Stable RDL-14 owner seam for consumers that need active-floor state. */
  getActiveFloorRuntime(): ResidentFloorRuntime | null {
    return this.activeFloorRuntime;
  }

  rewardTemplate(kind: ChestRewardKind) {
    return this.staticScene.rewardTemplate(kind);
  }

  /** Stable RDL-15 owner seam for active, floor-local enemy state. */
  getActiveEnemyRuntime(): ResidentEnemyRuntime | null {
    return this.activeEnemyRuntime;
  }

  /** Per-floor build accounting. This allocates only for explicit diagnostics. */
  getResidentEnemyBuildDiagnostics(): readonly {
    floorIndex: number;
    seats: number;
    active: number;
    reserve: number;
    rawBatches: number;
    buildDurationMs: number;
  }[] {
    const runtime = this.activeEnemyRuntime;
    if (!runtime) return [];
    return [
      {
        floorIndex: runtime.floorIndex,
        seats: runtime.seatCount,
        active: runtime.activeCount,
        reserve: runtime.reserveCount,
        rawBatches: runtime.rawBatchCount,
        buildDurationMs: runtime.buildDurationMs,
      },
    ];
  }

  /** Compatibility read views. They always point at the active runtime. */
  private get enemies(): readonly EnemyActor[] {
    return this.activeEnemyRuntime?.actors ?? [];
  }

  get enemyReserve(): readonly EnemyActor[] {
    return this.activeEnemyRuntime?.reserveActors ?? [];
  }

  private get pickups(): StaticPickupActor[] {
    return this.staticHandles.pickups;
  }

  private get fireEffects(): readonly StaticFireEffect[] {
    return this.activeFloorRuntime?.fires ?? [];
  }

  private get solidCells(): Map<string, GridCell> {
    return this.staticHandles.solidCells;
  }

  private get solidColliders(): WorldCollider[] {
    return this.staticHandles.solidColliders;
  }

  private get gateRoot(): THREE.Group | null {
    return this.staticHandles.gateRoot;
  }

  private get exitPosition(): THREE.Vector3 {
    return this.staticHandles.exitPosition;
  }

  private set gateRoot(value: THREE.Group | null) {
    this.staticHandles.gateRoot = value;
  }

  private get gateBeam(): THREE.Mesh | null {
    return this.staticHandles.gateBeam;
  }

  private set gateBeam(value: THREE.Mesh | null) {
    this.staticHandles.gateBeam = value;
  }

  private worldPositionOf(object: THREE.Object3D): THREE.Vector3 {
    return object.getWorldPosition(this.residentWorldPosition);
  }

  private cachedInteractPosition(object: THREE.Object3D): { x: number; y: number; z: number } {
    const cached = this.interactAnchorCache.get(object);
    if (cached) return cached;
    object.getWorldPosition(this.residentWorldPosition);
    const snapshot = {
      x: this.residentWorldPosition.x,
      y: this.residentWorldPosition.y,
      z: this.residentWorldPosition.z,
    };
    this.interactAnchorCache.set(object, snapshot);
    return snapshot;
  }

  private invalidateInteractAnchor(object: THREE.Object3D): void {
    this.interactAnchorCache.delete(object);
  }

  get residentFloorCount() {
    return (this.dungeon ? 1 : 0) + (this.nextFloor ? 1 : 0);
  }

  get hasAdjacentFloor() {
    return this.nextFloor !== undefined;
  }

  private readonly retired: { dispose(): void }[] = [];
  private released = 0;

  // The floor and its simulation are already gone. Only renderer resources
  // remain. Drain before building another slab and on restart or shutdown.
  releaseRetired() {
    if (!this.retired.length) return;
    const start = performance.now();
    while (this.released < this.retired.length) {
      this.retired[this.released++]!.dispose();
      if (performance.now() - start >= 1) return;
    }
    this.released = this.retired.length = 0;
  }

  private cancelFloor() {
    const stage = this.nextFloor;
    this.nextFloor = undefined;
    // A suspended builder owns its partial scene until it unwinds.
    if (stage?.ready) {
      stage.ready.effects.dispose();
      stage.scene.dispose();
    }
  }

  /** One detached slab shares the active biome's textures, never its actors. */
  async prepareFloor(
    map: DungeonData,
    yieldFrame: () => Promise<void>,
    warm?: (floor: ResidentFloorRuntime, current: () => boolean) => Promise<void>,
  ) {
    const source = this.dungeon?.floor;
    if (
      !source ||
      map.floor?.rootSeed !== source.rootSeed ||
      map.floor.index !== source.index + 1 ||
      map.floor.count !== source.count ||
      this.nextFloor
    ) {
      throw new Error("Expected the adjacent floor of the active dungeon");
    }
    const scene = this.makeStaticScene(new THREE.Group());
    const stage: NonNullable<DungeonWorld["nextFloor"]> = {
      scene,
      map,
      phoenix: this.isPhoenixArmed,
    };
    this.nextFloor = stage;
    const effects = new FloorEffects();
    const slice = async () => {
      await yieldFrame();
      if (this.nextFloor !== stage) throw new Error("Superseded floor build");
    };
    try {
      while (this.retired.length) {
        this.releaseRetired();
        await slice();
      }
      scene.legacyMap = this.staticScene.legacyMap;
      scene.setPhoenixArmedForNextBuild(stage.phoenix);
      const handles = await scene.buildWithYield(map, this.activeMood, this.decorDensity, slice);
      await slice();
      if (!handles.stair) throw new Error("Missing stair landing");
      const floor = handles.residentFloors[0]! as ResidentFloorRuntimeOwner;
      const enemies = this.buildResidentEnemyRuntime(map, floor);
      await slice();
      const wear = this.floorWear.prepare(map, floor, this.tileSize, this.activeMood.id);
      let step = wear.next();
      while (!step.done) {
        await slice();
        step = wear.next();
      }
      const build = this.buildFloorEffects(effects, enemies);
      while (!build.next().done) await slice();
      this.prepareEyes(map, floor);
      const keys = KeyFlights.plan(
        { dungeon: map, tile: this.tileSize, props: floor },
        handles.exitPosition,
        handles.gateRoot?.rotation.y ?? 0,
      );
      await slice();
      const light = this.localLight.prepare(floor, map, this.tileSize);
      if (warm) {
        const { anchor, yaw } = handles.stair.landing;
        const view = new THREE.PerspectiveCamera(90, 2);
        view.position.set(anchor.x, PLAYER_COMBAT_EYE_HEIGHT + stairDrop, anchor.z);
        view.rotation.y = yaw;
        scene.sight.update(map, view, this.tileSize, enemies);
        floor.root.add(effects.root);
        try {
          effects.warm(true, view.position);
          await warm(floor, () => this.nextFloor === stage);
        } finally {
          effects.root.removeFromParent();
          effects.warm(false, view.position);
          scene.sight.restore();
        }
        await slice();
      }
      stage.ready = { enemies, effects, keys, light, wear: step.value };
    } catch (error) {
      effects.dispose();
      scene.dispose();
      if (this.nextFloor !== stage) return;
      this.nextFloor = undefined;
      throw error;
    }
  }

  /** A step must actually cross the open plane. Stopping or reversing before
   * it leaves simulation, controls, saves and the four keys on this side. */
  floorAtThreshold(from: THREE.Vector3Like, to: THREE.Vector3Like) {
    const stage = this.nextFloor;
    if (!stage?.ready || !this.gateOpen || this.getLockedGateCollider()) return;
    const gate = this.exitPosition;
    const s = Math.round(Math.sin(this.gateYaw)),
      c = Math.round(Math.cos(this.gateYaw));
    const dx = to.x - gate.x,
      dz = to.z - gate.z;
    if (
      dx * s + dz * c > 0 ||
      (from.x - gate.x) * s + (from.z - gate.z) * c <= 0 ||
      Math.abs(dx * c - dz * s) > 0.9
    )
      return;
    return stage.map;
  }

  enterFloor() {
    const stage = this.nextFloor;
    if (!stage?.ready) throw new Error("The next floor is not ready");
    const gate = this.exitPosition.clone(),
      yaw = this.gateYaw;
    const difficulty = this.getDifficultyState().elapsedSeconds;
    const seen = this.itemMotion.snapshot().seen;
    this.nextFloor = undefined;
    const healing = this.clear(true);
    this.staticScene = stage.scene;
    this.staticScene.mount(this.group);
    this.dungeon = stage.map;
    this.borrowStaticHandles(stage.scene.currentHandles, stage.ready.light);
    this.previousEye = undefined;
    this.lockedExitCooldown = 0;
    this.powers.mapRevealed = false;
    this.powers.swarmCurseActive = false;
    const steps = this.finishDungeonPopulation(stage.map, undefined, stage.ready);
    while (!steps.next().done) {
      /* only active bindings remain */
    }
    this.itemMotion.restoreSeen(seen);
    stage.ready.enemies.restoreDifficultyElapsed(difficulty);
    this.refreshDifficultyState();
    const landing = this.staticHandles.stair!.landing;
    this.activateEnemiesToTarget(landing.anchor, "resume");
    return { gate, yaw, landing, healing };
  }

  /**
   * Replace the active floor. Sync path for tests and callers that already
   * own their own frame scheduling.
   */
  setDungeon(
    dungeon: DungeonData,
    mood: DungeonMood = getDungeonMood("ash"),
    options: PlayWorldLoadOptions = {},
  ): void {
    this.clear();
    this.staticScene.legacyMap = options.legacyMap;
    this.powers.phoenixCharges = options.carryPhoenix ? 1 : 0;
    this.populateDungeon(dungeon, mood, options.loadTrace);
  }

  /**
   * Same as `setDungeon`, but yields after disposing the previous floor so the
   * browser can paint the load cover and reclaim GPU memory before the next
   * architecture + actor build. Used by successive map loads in a long session.
   */
  async setDungeonWithYield(
    dungeon: DungeonData,
    mood: DungeonMood,
    yieldToMain: () => Promise<void>,
    options: PlayWorldLoadOptions = {},
  ): Promise<void> {
    this.clear();
    this.staticScene.legacyMap = options.legacyMap;
    this.powers.phoenixCharges = options.carryPhoenix ? 1 : 0;
    await yieldToMain();
    await Promise.all([
      this.assets.prepareEnemyAtlas(enemyAnimationSetsForMood(mood.id).carrion.movement),
      this.populateDungeonWithYield(dungeon, mood, yieldToMain, options.loadTrace),
    ]);
  }

  private populateDungeon(
    dungeon: DungeonData,
    mood: DungeonMood,
    loadTrace?: DungeonLoadPhaseObserver,
  ): void {
    const residentPlan = this.prepareDungeonPopulation(dungeon, mood, loadTrace);
    loadTrace?.begin("sceneCommit");
    try {
      const staticHandles = this.staticScene.build(dungeon, mood, this.decorDensity, residentPlan);
      this.borrowStaticHandles(staticHandles);
    } finally {
      loadTrace?.end("sceneCommit");
    }
    const steps = this.finishDungeonPopulation(dungeon, loadTrace);
    while (!steps.next().done) {
      // Direct builds complete the same steps synchronously.
    }
  }

  private async populateDungeonWithYield(
    dungeon: DungeonData,
    mood: DungeonMood,
    yieldToMain: () => Promise<void>,
    loadTrace?: DungeonLoadPhaseObserver,
  ): Promise<void> {
    await yieldToMain();
    const residentPlan = this.prepareDungeonPopulation(dungeon, mood, loadTrace);
    await yieldToMain();
    loadTrace?.begin("sceneCommit");
    try {
      const staticHandles = await this.staticScene.buildWithYield(
        dungeon,
        mood,
        this.decorDensity,
        yieldToMain,
        residentPlan,
      );
      this.borrowStaticHandles(staticHandles);
    } finally {
      loadTrace?.end("sceneCommit");
    }
    const steps = this.finishDungeonPopulation(dungeon, loadTrace);
    await yieldToMain();
    try {
      while (!steps.next().done) await yieldToMain();
    } finally {
      steps.return(undefined);
    }
    await yieldToMain();
  }

  private prepareDungeonPopulation(
    dungeon: DungeonData,
    mood: DungeonMood,
    loadTrace?: DungeonLoadPhaseObserver,
  ): ResidentDungeonPlan {
    this.dungeon = dungeon;
    this.activeMood = mood;
    // Skip a second egg if the player already carries a phoenix charge.
    const phoenixArmed = hasPhoenixCharge(this.powers.phoenixCharges);
    this.staticScene.setPhoenixArmedForNextBuild(phoenixArmed);
    this.collectedKeys.clear();
    this.gateOpen = false;
    this.approachFrom = null;
    this.gateDraft = 0;
    this.lockedExitCooldown = 0;
    this.phoenixAge = Infinity;
    this.elapsed = 0;
    this.ambientTime = 0;
    this.previousEye = undefined;
    this.windSpeed = 0;
    this.dashStartedInput = false;
    this.dashGuard = 0;
    this.fireFlames.clear();
    this.effects?.matter?.reset();
    this.playerAirborne = false;
    loadTrace?.begin("plan");
    try {
      const plan = createResidentDungeonPlan([dungeon], undefined, {
        moodId: mood.id,
        decorDensity: this.decorDensity,
        phoenixArmed,
      });
      resetRunPowerRuntime(this.powers, {
        carryPhoenix: true,
        unlimitedShotgun: mood.id === "inferno",
      });
      return plan;
    } finally {
      loadTrace?.end("plan");
    }
  }

  private *finishDungeonPopulation(
    dungeon: DungeonData,
    loadTrace?: DungeonLoadPhaseObserver,
    prepared?: PreparedFloor,
  ): Generator<void> {
    loadTrace?.begin("actors");
    try {
      const floor = this.activeFloorRuntime!;
      const wear =
        prepared?.wear ??
        (yield* this.floorWear.prepare(dungeon, floor, this.tileSize, this.activeMood.id));
      this.floorWear.threshold.copy(this.surfaceMaterials.corridor.floor.color);
      this.floorWear.apply(dungeon, this.tileSize, this.activeMood.id, wear);
      this.activeEnemyRuntime = prepared?.enemies ?? this.buildResidentEnemyRuntime(dungeon, floor);
      // A saved run can spawn pursuers before the first simulation tick.
      this.activeEnemyRuntime.path.setGate(this.getLockedGateCollider());
      this.effects = prepared?.effects ?? new FloorEffects();
      if (!prepared) {
        yield;
        yield* this.buildFloorEffects(this.effects, this.activeEnemyRuntime);
        this.createPlayerPresentation();
        this.prepareEyes(dungeon, floor);
      }
      this.group.add(this.effects.root);
      this.shotRoom = {
        dungeon,
        tile: this.tileSize,
        height: this.wallHeight,
        floor: this.activeEnemyRuntime.floorSlabY,
        props: floor,
        metal: this.activeMood.id === "iron",
        mood: this.activeMood.id,
      };
      this.itemMotion.clear();
      this.itemMotion.keys.prepare(
        prepared?.keys ?? KeyFlights.plan(this.shotRoom, this.exitPosition, this.gateYaw),
      );
      this.firstChest = undefined;
    } catch (error) {
      // Enemy owners are registered before their batches. Roll back the whole
      // static transaction and preserve the construction error for the caller.
      try {
        this.clear();
      } catch {
        // Cleanup is best-effort. The original build error remains authoritative.
      }
      throw error;
    } finally {
      loadTrace?.end("actors");
    }
    this.refreshMinimapFeatures();
    const pickupBurstAnchor = gridToWorld(dungeon, dungeon.spawn, this.tileSize);
    this.pickupBurstWarmupPosition.set(pickupBurstAnchor.x, 0.4, pickupBurstAnchor.z);
    if (this.activeMood.id === "ancient") {
      this.breakSample = ancientBreakSample();
      this.breakSample.position.copy(this.pickupBurstWarmupPosition);
      this.group.add(this.breakSample);
    }
    this.refreshDifficultyState();
    this.stats.pickups = this.pickups.length;
  }

  private buildResidentEnemyRuntime(floor: DungeonData, floorRuntime: ResidentFloorRuntime | null) {
    const floorIndex = floor.floor?.index ?? 0;
    if (!floorRuntime) {
      throw new Error(`Enemy actor build requires resident floor ${floorIndex + 1}.`);
    }
    if (floorRuntime.enemyRuntime) {
      throw new Error(`Resident floor ${floorIndex + 1} already owns enemy actors.`);
    }
    const runtime = new ResidentEnemyRuntimeOwner({
      dungeon: floor,
      floorRuntime,
      assets: this.assets,
      mood: this.activeMood,
      shadowMaterial: this.enemyShadowMaterial,
      textureSink: this.textureLifecycle.textureSink,
      tileSize: this.tileSize,
      wallHeight: this.wallHeight,
      difficulty: this.difficulty,
    });
    (floorRuntime as ResidentFloorRuntimeOwner).attachEnemyRuntime(runtime);
    runtime.build();
    runtime.setActive(true);
    return runtime;
  }

  private detachVfxPointLights(root: THREE.Object3D): void {
    const lights: THREE.PointLight[] = [];
    root.traverse((object) => {
      if (object instanceof THREE.PointLight) lights.push(object);
    });
    for (const light of lights) light.removeFromParent();
  }

  private prepareEyes(dungeon: DungeonData, floor: ResidentFloorRuntime) {
    const chests = floor.chests;
    const eyes = eyeSeats(
      dungeon.seed,
      chests,
      campaignMapIndex(this.activeMood.id, dungeon.floor?.index ?? 0),
    );
    for (const chest of chests)
      if (eyes.includes(chest.id)) chest.eye = attachEye(chest, eyes.indexOf(chest.id));
  }

  private *buildFloorEffects(effects: FloorEffects, runtime: ResidentEnemyRuntimeOwner) {
    const maxSeats = Math.max(1, runtime.seatCount);
    effects.root.add(effects.enemyMotionTrailVfx.root);
    for (const kind of ENEMY_ROSTER) {
      const batch = runtime.animationBatches.get(kind);
      if (!batch) continue;
      const capacity = batch.atlasFrameAttribute.count;
      if (!capacity) continue;
      effects.enemyMotionTrailVfx.registerKind(
        kind,
        this.assets.enemyAnimation(batch.animation),
        batch.animation,
        capacity,
      );
    }
    effects.timeFreezeVfx = new TimeFreezeVfx(maxSeats, this.textureLifecycle.textureSink);
    effects.root.add(effects.timeFreezeVfx.root);
    yield;
    const atlas = this.assets.enemyAnimation(
      enemyAnimationSetsForMood(this.activeMood.id).carrion.movement,
    );
    effects.matter = new PowerMatter(atlas);
    effects.annihilationPulseVfx = new AnnihilationPulseVfx();
    this.detachVfxPointLights(effects.annihilationPulseVfx.root);
    effects.root.add(effects.matter.mesh, effects.annihilationPulseVfx.root);
    yield;
    effects.shotgunBlastVfx = new ShotgunBlastVfx(atlas, this.localLight);
    effects.root.add(effects.shotgunBlastVfx.root);
    yield;
    effects.pickupBurstPool = new PickupBurstPool(1);
    effects.root.add(effects.pickupBurstPool.root);
  }

  private createPlayerPresentation() {
    const atlas = this.assets.enemyAnimation(
      enemyAnimationSetsForMood(this.activeMood.id).carrion.movement,
    );
    this.sunBlessing = new SunBlessing(atlas);
    this.group.add(this.sunBlessing.root);
    this.cullBrandVfx = new CullBrandVfx(this.textureLifecycle.textureSink);
    this.group.add(this.cullBrandVfx.root);
    this.controlCurseVfx = new ControlCurseVfx(this.textureLifecycle.textureSink);
    this.group.add(this.controlCurseVfx.root);
    this.mobilityBoostVfx = new MobilityBoostVfx(undefined, this.textureLifecycle.textureSink);
    this.group.add(this.mobilityBoostVfx.root);
    this.fireFlames.clear();
    this.fireFlamesVfx = new FireShellFlamesVfx();
    this.group.add(this.fireFlamesVfx.root);
  }

  setDecorDensity(value: number): void {
    this.decorDensity = THREE.MathUtils.clamp(value, 0, 1);
  }
  setEnemyDensity(value: number): void {
    this.difficulty = THREE.MathUtils.clamp(value, 0, 1);
    this.refreshDifficultyState();
  }

  private gateDelta?: number;
  setPlayerTraversalState(state: {
    slideDepth?: number;
    jumpHeight: number;
    forwardFrom?: THREE.Vector3Like;
    gateDelta?: number;
  }): void {
    this.crouchOffset = (state.slideDepth ?? 0) * PACE.slide.crouch;
    this.gateDelta = state.gateDelta;
    this.approachFrom = state.forwardFrom ?? null;
    // Ignore the first few centimeters so ordinary ground jitter cannot
    // bypass a trap; a real jump clears the floor trigger.
    this.playerAirborne = isPlayerAirborneFromJumpHeight(state.jumpHeight);
  }

  /** Latch the dash edge and camera-local muzzle before firing. */
  setCombatInput(
    input: { reloadPressed?: boolean; dashStarted?: boolean; slideStarted?: boolean },
    muzzleOffset: THREE.Vector3,
  ): void {
    if (input.reloadPressed) reloadShotgun(this.powers.shotgun);
    this.muzzleOffset.copy(muzzleOffset);
    this.dashStartedInput = input.dashStarted === true || input.slideStarted === true;
  }

  getDifficultyState(): Readonly<DifficultySnapshot> {
    return this.activeEnemyRuntime?.difficultyState ?? this.emptyDifficultyState;
  }

  private refreshDifficultyState(): void {
    const runtime = this.activeEnemyRuntime;
    if (!runtime) {
      this.stats.enemies = 0;
      this.stats.reserveEnemies = 0;
      this.stats.difficultyLevel = this.emptyDifficultyState.pressureLevel;
      return;
    }
    const state = runtime.refreshDifficulty(this.difficulty, this.collectedKeys.size);
    this.stats.enemies = runtime.activeCount;
    this.stats.reserveEnemies = runtime.reserveCount;
    this.stats.difficultyLevel = state.pressureLevel;
  }

  private updateDifficulty(player: { x: number; z: number }): void {
    const runtime = this.activeEnemyRuntime;
    if (!runtime) return;
    const { mode: _mode, ...input } = this.enemyActivationInput("play");
    runtime.updateDifficulty(player, input);
    this.refreshDifficultyState();
  }

  /**
   * opening — only deterministic first-wave seats (cold start).
   * play — reinforce away from the player with LOS filters.
   * resume — refill hidden seats for the restored clock.
   */
  private activateEnemiesToTarget(
    player: { x: number; z: number },
    mode: "opening" | "play" | "resume",
  ): void {
    this.activeEnemyRuntime?.activateEnemiesToTarget(player, this.enemyActivationInput(mode));
    this.refreshDifficultyState();
  }

  private enemyActivationInput(
    mode: ResidentEnemyActivationInput["mode"],
  ): ResidentEnemyActivationInput {
    return {
      mode,
      difficulty: this.difficulty,
      keysFound: this.collectedKeys.size,
      swarmCurseActive: this.powers.swarmCurseActive,
      pulseActive: isAnnihilationPulseOn(this.powers),
      torchActive: false,
      pulseRadius: ANNIHILATION_PULSE_REPEL_RADIUS,
      torchRadius: 0,
    };
  }

  update(
    delta: number,
    player: THREE.Vector3,
    atExit: boolean,
    interactPressed = false,
    firePressed = false,
    aim?: { x: number; y: number; z: number },
    resolve = 100,
  ): WorldUpdate {
    const stair = this.staticHandles.stair;
    if (stair?.door.visible) {
      const lift = THREE.MathUtils.smoothstep(stair.landing.depth(player), 0, 1.46);
      stair.door.position.y = Math.max(stair.door.position.y, lift * 3.1);
      if (lift >= 1) stair.door.visible = false;
    }
    if (this.nextFloor && this.nextFloor.phoenix !== this.isPhoenixArmed) this.cancelFloor();
    const gateDescent = !!(
      this.gateOpen &&
      this.gateRoot &&
      this.gateRoot.userData.access >= PACE.gateOpen &&
      aim &&
      this.approachFrom &&
      !this.playerAirborne &&
      entersGate(this.exitPosition, this.gateYaw, player, aim, this.approachFrom)
    );
    this.approachFrom = null;
    this.lockedExitCooldown = Math.max(0, this.lockedExitCooldown - delta);
    const lit = this.handTorchRemaining > 0;
    const { pulseCount } = tickRunPowerRuntime(this.powers, delta);
    if (lit && !this.handTorchRemaining && !this.isShotgunEquipped && !gateDescent)
      this.effects?.shotgunBlastVfx?.extinguish(this.wick, this.reducedMotion);
    const enemiesFrozen = isTimeFreezeOn(this.powers) || !!this.practice?.freeze;
    const annihilationPulseActive = isAnnihilationPulseOn(this.powers);
    const handTorchActive = isHandTorchOn(this.powers);
    const frenzyActive = isFrenzyCurseOn(this.powers);
    const activeEnemyRuntime = this.activeEnemyRuntime;
    const enemyPlayer = activeEnemyRuntime?.localPlayerPosition(player) ?? player;
    activeEnemyRuntime?.advanceTimers(delta, enemiesFrozen);
    if (!enemiesFrozen && activeEnemyRuntime) this.updateDifficulty(enemyPlayer);
    this.dashGuard = Math.max(0, this.dashGuard - delta);
    if (this.phoenixAge >= 0 && this.phoenixAge < 3.25) this.phoenixAge += delta;
    if (this.dashStartedInput) {
      this.dashGuard = Math.max(this.dashGuard, PACE.dash.guard);
      this.activeFloorRuntime?.life?.disturb(4.5);
    }
    this.dashStartedInput = false;
    let resolveGain = 0;
    let heartFound = false;
    let collectedKeyId: KeyId | null = null;
    this.enemySounds.length = 0;
    this.collectedKeyIdsScratch.length = 0;
    const collectedKeyIds = this.collectedKeyIdsScratch;
    let collectedPickup: WorldUpdate["collectedPickup"] = null;
    let earlierPickups: NonNullable<WorldUpdate["collectedPickup"]>[] | undefined;
    let doorSound: WorldUpdate["doorSound"] = null;
    let chestSound: WorldUpdate["chestSound"] = null;
    let interactionPrompt: WorldUpdate["interactionPrompt"] = null;
    const biomeEvent = sampleBiomeEvent(
      this.activeMood.id,
      activeEnemyRuntime?.difficultyElapsed ?? 0,
      this.dungeon?.seedHash ?? 0,
      activeEnemyRuntime?.biomeEventCycle ?? -1,
      this.biomeEventScratch,
    );
    if (biomeEvent.started) activeEnemyRuntime?.setBiomeEventCycle(biomeEvent.cycle);

    if (this.shotRoom && activeEnemyRuntime && this.sunBlessing) {
      const victim = this.sunBlessing.tick(
        delta,
        this.powers.luminousWardSeconds,
        player,
        this.shotRoom,
        activeEnemyRuntime.actors,
        aim,
      );
      if (victim) {
        this.enemySound(victim, "sunlight");
        activeEnemyRuntime.defeat(victim);
      }
    }

    // Combat + locomotion (sim) separate from instanced matrix writes (view).
    let sim: EnemySimResult;
    if (enemiesFrozen || !activeEnemyRuntime) {
      this.idleEnemySim.damage = IDLE_ENEMY_SIM_RESULT.damage;
      this.idleEnemySim.knockX = IDLE_ENEMY_SIM_RESULT.knockX;
      this.idleEnemySim.knockZ = IDLE_ENEMY_SIM_RESULT.knockZ;
      this.idleEnemySim.knockHits = IDLE_ENEMY_SIM_RESULT.knockHits;
      this.idleEnemySim.attacker = IDLE_ENEMY_SIM_RESULT.attacker;
      this.idleEnemySim.nearestThreat = this.nearestThreatDistance(player);
      sim = this.idleEnemySim;
    } else {
      sim = activeEnemyRuntime.tick({
        ignorePlayer: this.practice?.ignore,
        onBodyImpact: this.onBodyImpact,
        onTell: this.onTell,
        aim,
        delta,
        player: enemyPlayer,
        lockedGate: this.getLockedGateCollider(),
        tileSize: this.tileSize,
        repelRadius: annihilationPulseActive
          ? ANNIHILATION_PULSE_REPEL_RADIUS * Math.min(1, Math.max(0, this.phoenixAge))
          : 0,
        repelSpeedMultiplier: annihilationPulseActive
          ? ANNIHILATION_PULSE_REPEL_SPEED_MULTIPLIER
          : 1,
        moodId: this.activeMood.id,
        difficulty: composeDifficultyWithBiomeEvent(this.difficulty, biomeEvent.enemyPressureScale),
        pursuitSpeedMultiplier: frenzyActive ? FRENZY_CURSE_SPEED_MULTIPLIER : 1,
        attackRateMultiplier: frenzyActive ? FRENZY_CURSE_ATTACK_RATE_MULTIPLIER : 1,
        detectionRangeMultiplier: frenzyActive ? FRENZY_CURSE_DETECTION_MULTIPLIER : 1,
      });
    }
    const sampledSurfaceEffect =
      this.activeFloorRuntime?.hazardTileSystem?.sample(
        delta * biomeEvent.hazardDamageScale,
        player,
        {
          airborne: this.playerAirborne,
          immune: isMobilityBoostOn(this.powers),
        },
      ) ?? this.idleHazardSurface;
    const surfaceEffect: HazardSurfaceEffect = composeHazardWithBiomeEvent(
      sampledSurfaceEffect,
      biomeEvent,
      this.composedHazardSurface,
    );
    let damage = gateDescent ? 0 : sim.damage + surfaceEffect.damage;
    const nearestThreat = sim.nearestThreat;
    let knockX = sim.knockX;
    let knockZ = sim.knockZ;
    let knockHits = sim.knockHits;
    // Resolve protection before the cull brand can spend another charge.
    if (this.phoenixAge < 3.25) {
      damage = 0;
      knockHits = 0;
    }
    // A dash has a short contact guard; hazards remain independent.
    if (damage > surfaceEffect.damage && this.dashGuard > 0) {
      damage = surfaceEffect.damage;
      knockX = 0;
      knockZ = 0;
      knockHits = 0;
    }
    let annihilationPulse: WorldUpdate["annihilationPulse"] = null;
    let cullBrandKill: WorldUpdate["cullBrandKill"] = null;
    let shotgunFire: WorldUpdate["shotgunFire"] = null;
    let shotgunDryFire: WorldUpdate["shotgunDryFire"] = null;
    if (pulseCount > 0) {
      let hits = 0;
      for (let pulse = 0; pulse < pulseCount; pulse += 1) {
        hits += this.applyAnnihilationPulse(player);
      }
      this.annihilationPulseScratch.position.x = player.x;
      this.annihilationPulseScratch.position.y = player.y;
      this.annihilationPulseScratch.position.z = player.z;
      this.annihilationPulseScratch.hits = hits;
      this.effects?.matter?.strike(player, false);
      annihilationPulse = this.annihilationPulseScratch;
    }
    // Contact brand: first hostile strike spends the charge and kills the attacker.
    if (
      sim.attacker &&
      damage > surfaceEffect.damage &&
      isCullBrandOn(this.powers) &&
      (sim.attacker.phaseVisibility ?? 1) >= CULL_BRAND_MIN_PHASE_VISIBILITY &&
      tryConsumeCullBrand(this.powers.cullBrand)
    ) {
      const victim = sim.attacker as EnemyActor;
      response(victim).start("brand", enemyPlayer, 0, 1.38);
      for (const a of this.enemies) {
        const gap = a.position.distanceTo(victim.position);
        if (a !== victim && gap < 5.2)
          response(a).start("flinch", victim.position, 0.04 * gap, 0.66);
      }
      if (this.shotRoom)
        response(victim).death.capture(response(victim), "brand", this.shotRoom, 0);
      activeEnemyRuntime!.defeat(victim);
      damage = surfaceEffect.damage;
      knockX = 0;
      knockZ = 0;
      knockHits = 0;
      const attackerPosition = activeEnemyRuntime!.worldPositionInto(
        sim.attacker.position,
        this.residentWorldPosition,
      );
      this.cullBrandKillScratch.position.x = attackerPosition.x;
      this.cullBrandKillScratch.position.y = attackerPosition.y;
      this.cullBrandKillScratch.position.z = attackerPosition.z;
      cullBrandKill = this.cullBrandKillScratch;
    }
    const warning = activeEnemyRuntime?.consumePursuerWarning();
    if (warning) this.enemySound(warning, "warning");
    const attackerWorldPosition =
      sim.attacker && activeEnemyRuntime
        ? activeEnemyRuntime.worldPositionInto(sim.attacker.position, this.residentWorldPosition)
        : null;
    let damageSource: WorldUpdate["damageSource"] = null;
    if (sim.attacker && damage > surfaceEffect.damage) {
      this.damageSourceScratch.position.id = enemyAudioId(sim.attacker as EnemyActor);
      this.damageSourceScratch.position.x = attackerWorldPosition?.x ?? sim.attacker.position.x;
      this.damageSourceScratch.position.y = attackerWorldPosition?.y ?? sim.attacker.position.y;
      this.damageSourceScratch.position.z = attackerWorldPosition?.z ?? sim.attacker.position.z;
      this.damageSourceScratch.voice = creatureVoiceForEnemy(sim.attacker.kind);
      damageSource = this.damageSourceScratch;
    }
    const speed =
      this.previousEye && delta > 0
        ? Math.min(
            18,
            Math.hypot(player.x - this.previousEye.x, player.z - this.previousEye.z) / delta,
          )
        : 0;
    if (this.previousEye && speed > 0.04)
      this.windDirection
        .set(player.x - this.previousEye.x, player.z - this.previousEye.z)
        .normalize();
    (this.previousEye ??= new THREE.Vector3()).copy(player);
    this.windSpeed = speed;
    for (const actor of this.enemies) {
      const fx = response(actor);
      if (
        this.phoenixAge >= 0 &&
        this.phoenixAge <= 1.06 &&
        !actor.defeated &&
        fx.event !== "fire"
      ) {
        const r = Math.hypot(
          actor.position.x - this.phoenixOrigin.x,
          actor.position.z - this.phoenixOrigin.z,
        );
        if (r <= Math.min(1, this.phoenixAge) * ANNIHILATION_PULSE_REPEL_RADIUS) {
          fx.start("fire", this.phoenixOrigin, 0, 2.63);
          this.enemySound(actor, "pain");
        }
      }
      const age = fx.age;
      // The wind accent belongs to actual contact. Flight already moves the body.
      const shoving = actor.sandalAge !== undefined && actor.stagger;
      if (shoving && this.reducedMotion) actor.roll = 0;
      // Sandals already report the first touch through onBodyImpact. Other
      // launches report only the eventual landing or a collision with stone.
      const pushed = !!actor.stagger && !!actor.pushSource;
      if (pushed && !fx.pushed && !shoving && !actor.defeated) this.pushSpray(actor, enemyPlayer);
      fx.pushed = pushed;
      fx.update(enemyPlayer, this, delta, shoving ? speed : 0, this.reducedMotion);

      if (fx.event === "wind") {
        fx.offset.setScalar(0);
        fx.yaw = fx.roll = fx.bite = 0;
      }
      if (
        fx.event === "fire" &&
        fx.fireSource !== "shell" &&
        !actor.defeated &&
        age < 0.74 &&
        fx.age >= 0.74 &&
        !actor.pursuer &&
        vulnerableToPhoenix(actor.kind, this.activeMood.id) &&
        fx.distance <= ANNIHILATION_PULSE_RADIUS
      ) {
        if (this.shotRoom) fx.death.capture(fx, "fire", this.shotRoom, this.fireCount++);
        activeEnemyRuntime!.defeat(actor);
      }
      if (fx.death.cause && fx.death.update(fx, this)) {
        if (!this.reducedMotion && (fx.death.ice || fx.death.cause === "fire")) {
          const wound = this.residentWorldPosition.copy(fx.death.center);
          wound.y += activeEnemyRuntime!.floorSlabY;
          this.effects?.annihilationPulseVfx?.triggerEnemyBurst(
            wound,
            fx.death.ice ? "frost" : "molten",
            actor.phase,
          );
        }
        this.enemySound(actor, "death");
      }
    }
    this.fireFlames.step(
      delta,
      this.shotRoom,
      activeEnemyRuntime ? activeEnemyRuntime.actors : [],
      (enemy) => Boolean(enemy.pursuer) || bodySize(enemy.kind) === "large",
      {
        onIgnite: (enemy, patch) => {
          this.enemySound(enemy, "pain");
          response(enemy).start("fire", patch, 0, 1.45, "shell");
        },
        onBurnKill: (enemy) => {
          if (enemy.defeated || !activeEnemyRuntime) return;
          const fx = response(enemy);
          if (this.shotRoom) fx.death.capture(fx, "fire", this.shotRoom, this.fireCount++);
          activeEnemyRuntime.defeat(enemy);
        },
      },
    );
    activeEnemyRuntime?.present({
      handTorchBurn: this.handTorchBurn,
      player: enemyPlayer,
      revealSeconds: activeEnemyRuntime.difficultyState.revealSeconds,
      frozen: enemiesFrozen,
      delta,
      moodId: this.activeMood.id,
      trail: this.effects?.enemyMotionTrailVfx ?? null,
    });

    const activeFloorRuntime = this.activeFloorRuntime;
    if (activeFloorRuntime) {
      for (const door of activeFloorRuntime.doors) {
        const doorPosition = this.cachedInteractPosition(door.root);
        const distance = horizontalDistance(doorPosition, player);
        const verticalDelta = Math.abs(player.y - doorPosition.y);
        const openDistance =
          (door.root.userData.openDistance as number) ?? DOOR_DEFAULT_OPEN_DISTANCE;
        let approach = verticalDelta <= 2.2 ? distance : Number.POSITIVE_INFINITY;
        if (!door.targetOpen) approach = this.itemMotion.keys.doorDistance(doorPosition, approach);
        if (!door.targetOpen && approach >= openDistance) {
          for (const actor of this.enemies) {
            if (actor.defeated || !actor.moving || actor.phaseVisibility < 0.2) continue;
            approach = Math.min(approach, horizontalDistance(door.root.position, actor.position));
          }
        }
        const targetOpen = resolveDoorTargetOpen(door.targetOpen, approach, openDistance);
        if (targetOpen !== door.targetOpen) {
          door.targetOpen = targetOpen;
          if (!doorSound && verticalDelta <= 2.2) {
            this.doorSoundScratch.kind = targetOpen ? "open" : "close";
            this.doorSoundScratch.position.x = doorPosition.x;
            this.doorSoundScratch.position.y = doorPosition.y + 1.2;
            this.doorSoundScratch.position.z = doorPosition.z;
            doorSound = this.doorSoundScratch;
          }
        }
        updateDoorLeafPresentation(door, delta);
      }
    }

    // Choose once so the prompt and the action always refer to the same object.
    let targetChest: StaticChestActor | null = null;
    let chestBite = false;
    let bestScore = -Infinity;
    if (
      this.gateRoot &&
      !this.gateOpen &&
      aim &&
      facesGate(this.exitPosition, this.gateYaw, player, aim) &&
      inInteractionRange3d(player, this.exitPosition, 2.55)
    ) {
      bestScore = interactionScore(
        player,
        aim,
        this.exitPosition,
        1.55,
        horizontalDistance(player, this.exitPosition),
      );
      if (bestScore > -Infinity) interactionPrompt = "locked-gate";
    }
    if (activeFloorRuntime) {
      for (const chest of activeFloorRuntime.chests) {
        const chestPosition = this.cachedInteractPosition(chest.root);
        const distance = horizontalDistance(chestPosition, player);
        const verticalDelta = player.y - chestPosition.y;
        if (chest.eye) {
          if (chest.opened && chest.eye.age >= 0) {
            if (advanceBite(chest, delta, this.reducedMotion)) {
              chestBite = true;
              knockX += player.x - chestPosition.x;
              knockZ += player.z - chestPosition.z;
              knockHits++;
              chestSound = {
                rewardKind: chest.reward.kind,
                position: { x: chestPosition.x, y: chestPosition.y + 0.72, z: chestPosition.z },
              };
            }
            continue;
          }
          if (!chest.opened) {
            chest.eye.eye.visible = !!this.firstChest && chest.id !== this.firstChest;
          }
          if (chest.eye.eye.visible && distance < 9)
            chest.eye.watch(player, delta, handTorchActive, this.reducedMotion);
        }
        if (canInteractWithChest(distance, chest.opened, verticalDelta)) {
          const score = interactionScore(player, aim, chestPosition, 0.72, distance);
          if (score > bestScore) {
            bestScore = score;
            targetChest = chest;
            interactionPrompt = "open-chest";
          }
        }
        updateChestPresentation(chest, delta, player, this.reducedMotion);
      }
    }
    if (targetChest && !this.firstChest) this.firstChest = targetChest.id;
    if (interactPressed && interactionPrompt === "open-chest" && targetChest) {
      openChest(targetChest);
      this.itemMotion.reserve(targetChest.reward, targetChest);
      this.invalidateInteractAnchor(targetChest.root);
      if (!targetChest.eye || targetChest.eye.age < 0) {
        const chestPosition = this.cachedInteractPosition(targetChest.root);
        chestSound = {
          rewardKind: targetChest.reward.kind,
          position: {
            x: chestPosition.x,
            y: chestPosition.y + 0.72,
            z: chestPosition.z,
          },
        };
      }
      interactionPrompt = null;
    }

    const trigger = firePressed && isShotgunOn(this.powers);
    if (trigger) {
      if (tryFireShotgun(this.powers.shotgun)) {
        const fireShell = this.powers.shotgun.lastShotKind === "fire";
        const aimLength = aim ? Math.hypot(aim.x, aim.y, aim.z) : 0;
        const direction = this.shotDirection;
        if (aim && aimLength > 1e-6) direction.copy(aim).multiplyScalar(1 / aimLength);
        else direction.set(0, 0, -1);
        const eye = this.shotEye.copy(player);
        eye.y -= this.crouchOffset;
        const hits = this.applyShotgunBlast(eye, direction, fireShell);
        const muzzle = shotgunMuzzleWorldOrigin(eye, direction, this.muzzleOffset, this.muzzle);
        // Keep the effect on the viewer's side of a wall at point blank range.
        if (this.shotRoom) {
          const distance = shotSurface(this.shotRoom, eye, direction, 0.56, this.shotNormal);
          if (Number.isFinite(distance)) {
            const scale = Math.max(0, (distance - 0.06) / 0.56);
            muzzle.x = eye.x + (muzzle.x - eye.x) * scale;
            muzzle.y = eye.y + (muzzle.y - eye.y) * scale;
            muzzle.z = eye.z + (muzzle.z - eye.z) * scale;
          }
        }
        // Hitscan already used the aim ray. Converge only the visible trails.
        direction.multiplyScalar(SHOTGUN_ZERO_DISTANCE).add(eye).sub(muzzle).normalize();
        this.blast.eye = eye;
        this.blast.reduced = this.reducedMotion;
        this.blast.room = this.shotRoom;
        this.blast.fireShell = fireShell;
        this.blast.seed = this.elapsed * 17.13 + player.x * 3.1 + player.z;
        this.effects?.shotgunBlastVfx?.triggerBlast(this.blast);
        // Input follows the effects tick. Light the stone on the first flash
        // frame unless the caller runs syncLocalLight once after stepRun.
        if (!this.localLightDeferred) this.updateLocalLight(player);
        this.shotgunFireScratch.position.x = muzzle.x;
        this.shotgunFireScratch.position.y = muzzle.y;
        this.shotgunFireScratch.position.z = muzzle.z;
        this.shotgunFireScratch.hits = hits;
        this.shotgunFireScratch.shells = this.powers.shotgun.shells;
        this.shotgunFireScratch.pump = true;
        this.shotgunFireScratch.fireShell = fireShell;
        shotgunFire = this.shotgunFireScratch;
        this.activeFloorRuntime?.life?.disturb(fireShell ? 12 : 9);
      } else if (!this.powers.shotgun.load && !this.powers.shotgun.pumpSeconds) {
        this.shotgunDryFireScratch.position.x = player.x;
        this.shotgunDryFireScratch.position.y = player.y;
        this.shotgunDryFireScratch.position.z = player.z;
        shotgunDryFire = this.shotgunDryFireScratch;
      }
    }

    this.pickupMotionFrame.player = player;
    this.pickupMotionFrame.reduced = this.reducedMotion;
    this.pickupMotionFrame.elapsed = this.elapsed;
    this.pickupMotionFrame.delta = delta;
    const pickupMotionFrame = this.pickupMotionFrame;
    if (activeFloorRuntime) {
      for (const pickup of activeFloorRuntime.pickups) {
        if (pickup.collected && pickup.luminousWardSignal) pickup.collectTime += delta;
        if (pickup.collected || !pickup.available || pickup.reserved) continue;
        updateIdlePickupMotion(pickup, pickupMotionFrame);
        if (
          (pickup.kind === "shell" || pickup.kind === "shell-box") &&
          this.powers.shotgun.spare + this.itemMotion.reservedShells >=
            reserveCapacity(this.powers.shotgun)
        )
          continue;
        if (pickup.kind === "fire-shell" && !canCollectFireShell(this.powers.shotgun)) continue;
        const pickupPosition = this.worldPositionOf(pickup.object);
        if (
          !canCollectPickup(
            horizontalDistance(pickupPosition, player),
            pickup.autoCollect,
            pickup.kind,
            player.y - pickupPosition.y,
          )
        )
          continue;
        this.itemMotion.reserve(pickup, undefined, this.collectedKeys.size + 1);
        if (pickup.keyId) {
          // Claim it now, even if the hands are still busy with another pickup.
          pickup.collected = true;
          this.collectedKeys.add(pickup.keyId);
          collectedKeyId = pickup.keyId;
          collectedKeyIds.push(pickup.keyId);
          collectedPickup = {
            kind: "key",
            keyId: pickup.keyId,
            position: { x: pickupPosition.x, y: pickupPosition.y, z: pickupPosition.z },
          };
          this.refreshDifficultyState();
          this.activateEnemiesToTarget(player, "play");
          if (this.collectedKeys.size >= KEY_ORDER.length) this.setGateState(true);
        }
      }
      const settle = damage >= resolve || gateDescent;
      this.itemMotion.keys.step(delta, this.reducedMotion, settle, player);
      const urgent = nearestThreat < 4 || damage > 0 || this.dashGuard > 0 || !!shotgunFire;
      const contacts = this.itemMotion.step(
        delta,
        player,
        aim,
        this.shotRoom,
        this.reducedMotion,
        urgent,
        settle,
      );
      for (const { pickup } of contacts) {
        const pickupPosition = this.worldPositionOf(pickup.object);
        pickup.collected = true;
        pickup.collectTime = 0;
        pickup.collectOriginX = pickup.object.position.x;
        pickup.collectOriginY = pickup.object.position.y;
        pickup.collectOriginZ = pickup.object.position.z;
        if (
          aim &&
          !this.reducedMotion &&
          (this.activeMood.id === "ancient" || pickup.kind === "shotgun")
        )
          this.effects?.pickupBurstPool?.attract(player, aim, lightForPickup(pickup.kind)[0]);
        if (collectedPickup) (earlierPickups ??= []).push(collectedPickup);
        collectedPickup = {
          kind: pickup.kind,
          abandonedHeart: pickup.abandonedHeart,
          position: {
            x: pickupPosition.x,
            y: pickupPosition.y,
            z: pickupPosition.z,
          },
        };
        if (pickup.kind === "map" && activeEnemyRuntime) {
          const { dungeon, colliders } = activeEnemyRuntime;
          const flow = new EnemyPathField(dungeon, this.tileSize, colliders);
          flow.aimAt(this.exitPosition);
          const route = [{ x: player.x, z: player.z }];
          while (route.length < 12) {
            const next = { x: 0, z: 0 };
            if (!flow.nextStepInto(route[route.length - 1]!, next)) break;
            route.push(next);
          }
          collectedPickup.route = route;
        }
        if (pickup.kind === "resolve") {
          heartFound ||= !!pickup.abandonedHeart;
          resolveGain += FLASK_HEAL;
        } else if (applyPickupToRunPowers(this.powers, pickup.kind)) {
          if (pickup.timeFreezeSignal) pickup.timeFreezeSignal.light.intensity = 0;
          if (pickup.annihilationPulseSignal) pickup.annihilationPulseSignal.light.intensity = 0;
          if (pickup.cullBrandSignal) pickup.cullBrandSignal.light.intensity = 0;
          if (pickup.shotgunSignal) pickup.shotgunSignal.light.intensity = 0;
          if (pickup.phoenixEggSignal) pickup.phoenixEggSignal.light.intensity = 0;
          if (pickup.luminousWardSignal) pickup.luminousWardSignal.light.intensity = 0;
          if (pickup.fireShellSignal) pickup.fireShellSignal.light.intensity = 0;
          if (pickup.kind === "swarm-curse") {
            this.refreshDifficultyState();
            this.activateEnemiesToTarget(player, "play");
          }
        }
      }
    }

    this.effects?.pickupBurstPool?.update(delta, player);

    this.staticHandles.entryHatch?.close(this.elapsed);
    let gateCharged = false;
    if (this.gateRoot) {
      const charged = this.gateRoot.userData.charged;
      updateGate(
        this.gateRoot,
        this.gateDelta ?? delta,
        this.reducedMotion,
        player,
        handTorchActive,
        this.itemMotion.keys.arrived,
      );
      gateCharged = !charged && !!this.gateRoot.userData.charged;
      if (gateCharged) this.effects?.matter?.lift(this.gatePosition, this.gateYaw);
      this.updateGateBeam(this.gateRoot.userData.opening);
      this.staticScene.updateEyes(
        delta,
        player,
        handTorchActive,
        this.reducedMotion,
        this.collectedKeys.size,
      );
      this.gateDelta = undefined;
      if (this.gateRoot.visible && this.gateOpen)
        this.gateRoot.userData.tunnel.advance?.(this.elapsed, this.reducedMotion);
      this.gateDraft = this.reducedMotion
        ? 0
        : Math.max(0, 1 - Math.abs(this.gateTime - 1.99) * 2.1);
    }

    const reachedLockedExit =
      (atExit || interactPressed) &&
      interactionPrompt === "locked-gate" &&
      !this.gateOpen &&
      this.lockedExitCooldown === 0;
    if (reachedLockedExit) this.lockedExitCooldown = 1.5;
    let knockback: WorldUpdate["knockback"] = null;
    if (knockHits > 0) {
      const len = Math.hypot(knockX, knockZ);
      if (len > 1e-4) {
        this.knockbackScratch.x = knockX / len;
        this.knockbackScratch.z = knockZ / len;
      } else {
        this.knockbackScratch.x = 0;
        this.knockbackScratch.z = 1;
      }
      knockback = this.knockbackScratch;
    }
    const out = this.worldUpdateScratch;
    out.collectedKeyId = collectedKeyId;
    out.collectedKeyIds = collectedKeyIds;
    out.gateCharged = gateCharged;
    const dodge = this.dashGuard && sim.damage ? sim.attacker : sim.nearMiss;
    out.nearMissSide =
      dodge && aim && !damage && !gateDescent
        ? Math.sign((dodge.position.z - player.z) * aim.x - (dodge.position.x - player.x) * aim.z)
        : undefined;
    if (!collectedPickup && this.practicePickup) {
      collectedPickup = this.practicePickup;
      if (collectedPickup.kind === "resolve") resolveGain += FLASK_HEAL;
      this.practicePickup = undefined;
    }
    if (
      this.dungeon &&
      !gateDescent &&
      !trigger &&
      !collectedPickup &&
      !this.itemMotion.waiting &&
      resolve > heartSteps(damage)
    ) {
      const torch = takeNearbyTorch(this.powers, this.fireEffects, this.dungeon, enemyPlayer);
      if (torch) {
        this.removeTorchMarker(torch);
        if (aim && !this.reducedMotion)
          this.effects?.pickupBurstPool?.attract(player, aim, 0xffac43);
        const { x, y, z } = this.worldPositionOf(torch.root);
        collectedPickup = { kind: "hand-torch", position: { x, y, z } };
      }
    }
    if (collectedPickup) this.effects?.matter?.aura.wake.take(collectedPickup.kind);
    out.collectedPickup = collectedPickup;
    out.earlierPickups = earlierPickups;
    out.timeFreezeRemaining = this.powers.timeFreezeSeconds;
    out.luminousWardRemaining = this.powers.luminousWardSeconds;
    out.annihilationPulseRemaining = this.powers.annihilationPulse.remaining;
    out.mapRevealed = this.powers.mapRevealed;
    out.mobilityBoostRemaining = this.powers.mobilityBoostSeconds;
    out.fogClearRemaining = this.powers.fogClearSeconds;
    out.handTorchRemaining = this.powers.handTorchSeconds;
    out.slowCurseRemaining = this.powers.slowCurseSeconds;
    out.frenzyCurseRemaining = this.powers.frenzyCurseSeconds;
    out.gloomCurseRemaining = this.powers.gloomCurseSeconds;
    out.swarmCurseActive = this.powers.swarmCurseActive;
    out.cullBrandRemaining = this.powers.cullBrand.remaining;
    if (gateDescent && activeEnemyRuntime) {
      const near = this.enemies.find(
        (e) => !e.defeated && horizontalDistance(e.position, player) < 6,
      );
      if (near) this.enemySound(near, "pain");
    }
    out.enemySounds = this.enemySounds;
    out.shotgunFire = shotgunFire;
    out.shotgunDryFire = shotgunDryFire;
    out.shotgunShells = this.powers.shotgun.shells;
    out.shotgunFireShells = this.powers.shotgun.fireLoaded;
    out.shotgunPumpRemaining = this.powers.shotgun.pumpSeconds;
    out.mirrorCurseRemaining = this.powers.mirrorCurseSeconds;
    out.spinCurseRemaining = this.powers.spinCurseSeconds;
    out.annihilationPulse = annihilationPulse;
    out.cullBrandKill = cullBrandKill;
    out.phoenixCharges = this.powers.phoenixCharges;
    out.keysFound = this.collectedKeys.size;
    out.keysTotal = KEY_ORDER.length;
    out.gateOpen = this.gateOpen;
    out.resolveGain = resolveGain;
    out.heartFound = heartFound;
    out.damage = this.practice?.invincible ? 0 : damage;
    out.damageSource = damageSource;
    out.surfaceEffect = surfaceEffect;
    out.doorSound = doorSound;
    out.chestBite = !this.practice?.invincible && chestBite;
    out.chestSound = chestSound;
    out.interactionPrompt = interactionPrompt;
    out.interactionAnchor = interactionPrompt === "locked-gate" ? this.exitPosition : null;
    if (interactionPrompt === "open-chest" && targetChest) {
      // Intersect the player's sight line with the near edge of the chest footprint.
      const foot = targetChest.root.worldToLocal(this.interactionFoot.copy(player));
      foot.y = 0;
      const depth = Math.abs(targetChest.lid.position.z);
      foot.multiplyScalar(Math.min(1, 0.62 / Math.abs(foot.x), depth / Math.abs(foot.z)));
      foot.y = 0.24;
      out.interactionAnchor = targetChest.root.localToWorld(foot);
    }
    out.biomeEvent = biomeEvent;
    out.knockback = gateDescent ? null : knockback;
    out.reachedLockedExit = reachedLockedExit;
    out.gateDescent = gateDescent;
    out.nearestThreat = Number.isFinite(nearestThreat) ? nearestThreat : null;
    return out;
  }

  private nearestThreatDistance(player: THREE.Vector3): number {
    if (this.elapsed >= this.nextNearestThreatSampleAt) {
      this.cachedNearestThreat = nearestEnemyDistance(this.enemies, player);
      this.nextNearestThreatSampleAt = this.elapsed + 0.15;
    }
    return this.cachedNearestThreat;
  }

  private previousEye?: THREE.Vector3;
  private fireCount = 0;
  phoenixAge = Infinity;
  private readonly phoenixOrigin = new THREE.Vector3();
  windSpeed = 0;
  readonly spinCenter = new THREE.Vector2();
  readonly windDirection = new THREE.Vector2(0, 1);
  /** Floor-local wound and outward direction. Force and amount are multipliers. */
  fluidImpact(
    kind: EnemyActor["kind"],
    point: THREE.Vector3Like,
    direction: THREE.Vector3Like,
    force = 1,
    amount = 1,
  ) {
    if (this.shotRoom)
      this.effects?.shotgunBlastVfx?.fluidImpact(
        kind,
        point,
        direction,
        force,
        amount,
        this.shotRoom,
        this.reducedMotion,
      );
  }

  private pushSpray(actor: EnemyActor, origin: THREE.Vector3Like) {
    if (!this.shotRoom) return;
    const fx = response(actor);
    const point = this.residentWorldPosition.copy(actor.position).add(fx.offset);
    const fling = actor.flingX || actor.flingZ;
    this.effects?.shotgunBlastVfx?.strike(
      actor.kind,
      point,
      fling ? (actor.flingX ?? 0) : point.x - origin.x,
      fling ? (actor.flingZ ?? 0) : point.z - origin.z,
      this.shotRoom,
      this.reducedMotion,
      true,
    );
  }

  private defeatEnemySeat(enemy: EnemyActor): void {
    const runtime = this.activeEnemyRuntime;
    if (!runtime) return;
    this.enemySound(enemy, "death");
    runtime.defeat(enemy);
  }

  private applyAnnihilationPulse(origin: THREE.Vector3): number {
    const runtime = this.activeEnemyRuntime;
    if (!runtime) return 0;
    const localOrigin = runtime.localPlayerPosition(origin);
    let hits = 0;
    let closeHits = 0;
    for (const enemy of runtime.actors) {
      if (
        !annihilationPulseHitsEnemy(localOrigin, {
          defeated: enemy.defeated,
          scaleX: enemy.scaleX,
          scaleY: enemy.scaleY,
          phaseVisibility: enemy.phaseVisibility,
          position: enemy.position,
          baseScaleX: enemy.baseScale.x,
          baseScaleY: enemy.baseScale.y,
        })
      ) {
        continue;
      }

      const fx = response(enemy);
      fx.start(
        "blast",
        localOrigin,
        0.054 * enemy.position.distanceTo(localOrigin) +
          0.066 * fx.variation +
          Math.min(0.37, hits * 0.017),
        1.38,
      );
      if (fx.distance < FOREGROUND_RADIUS) closeHits++;
      if (this.shotRoom) fx.death.capture(fx, "blast", this.shotRoom, hits);
      runtime.defeat(enemy);
      hits += 1;
    }
    for (const a of runtime.actors) {
      if (a.defeated) {
        const fx = response(a);
        fx.death.sharePulse(fx, hits, closeHits);
        continue;
      }
      const d = a.position.distanceTo(localOrigin);
      if (d < 12) response(a).start("flinch", localOrigin, 0.045 * d, 0.76);
    }
    return hits;
  }

  private applyShotgunBlast(
    origin: THREE.Vector3,
    direction: { x: number; y: number; z: number },
    fireShell = false,
  ): number {
    const runtime = this.activeEnemyRuntime;
    const impacts = this.shotgunImpactsScratch;
    this.closeShot = false;
    this.shotgunFireScratch.bigKill = false;
    if (!runtime) {
      impacts.length = 0;
      return 0;
    }
    const localOrigin = runtime.localPlayerPosition(origin);
    const range = fireShell ? FIRE_SHELL_RANGE : SHOTGUN_RANGE;
    const coneCos = fireShell ? FIRE_SHELL_CONE_COS : SHOTGUN_CONE_COS;
    let hits = 0;
    for (const enemy of runtime.actors) {
      if (enemy.defeated) continue;
      const pose = this.victimPose;
      pose.defeated = enemy.defeated;
      pose.scaleX = enemy.scaleX;
      pose.scaleY = enemy.scaleY;
      const top = 0.5 - (enemy.topPaddingRatio ?? 0);
      const bottom = 0.5 - (enemy.bottomPaddingRatio ?? 0);
      pose.baseScaleX = enemy.baseScale.x * (enemy.projectedWidth ?? 1);
      pose.baseScaleY = enemy.baseScale.y * (top + bottom);
      pose.phaseVisibility = enemy.phaseVisibility;
      pose.position.copy(enemy.position);
      pose.position.y += (top - bottom) * enemy.scaleY * 0.5;
      if (!shotgunHitsEnemy(localOrigin, direction, pose, range, coneCos)) continue;
      if (
        runtime.dungeon.hiddenRoom &&
        blockedAtHole(runtime.dungeon, localOrigin, pose.position, this.tileSize)
      )
        continue;
      if (this.shotRoom) {
        const target = runtime.worldPositionInto(pose.position, this.shotLosTarget);
        const clearance = Math.min(0.24, shotgunEnemyReach(pose) * 0.6);
        if (!hasShotLineOfSight(this.shotRoom, origin, target, clearance)) continue;
      }
      if (enemy.pursuer || bodySize(enemy.kind) === "large") this.shotgunFireScratch.bigKill = true;
      if (localOrigin.distanceToSquared(enemy.position) < 16) this.closeShot = true;
      const worldPosition = runtime.worldPositionInto(enemy.position, this.residentWorldPosition);
      const impact = this.impactPool[hits];
      if (impact) {
        impact.x = worldPosition.x;
        impact.y = worldPosition.y;
        impact.z = worldPosition.z;
        impact.kind = enemy.kind;
        impact.actor = enemy;
        impact.pursuer = !!enemy.pursuer;
        impacts[hits] = impact;
      }
      if (fireShell && !this.reducedMotion) {
        this.effects?.annihilationPulseVfx?.triggerEnemyBurst(worldPosition, "molten", enemy.phase);
      }
      this.defeatEnemySeat(enemy);
      hits += 1;
    }
    impacts.length = Math.min(hits, this.impactPool.length);
    if (fireShell && this.shotRoom) {
      const spots = planFirePatchSpots(this.shotRoom, origin, direction, impacts);
      if (spots.length > 0) this.fireFlames.ignite(spots);
    }
    return hits;
  }

  updateSight(camera: THREE.PerspectiveCamera | null, body?: THREE.Vector3): void {
    const d = this.dungeon;
    if (!camera || !d || camera.position.y <= 0 || camera.position.y >= this.wallHeight) {
      this.staticScene.sight.restore();
      return;
    }
    this.gateRoot?.userData.tunnel.project(camera.position, this.gateRoot, body);
    this.staticScene.sight.update(d, camera, this.tileSize, this.activeEnemyRuntime);
  }

  private ambientTime = 0;
  private localLightDeferred = false;

  syncLocalLight(viewerPosition?: THREE.Vector3Like, camera?: THREE.PerspectiveCamera): void {
    this.localLightDeferred = false;
    // Present the captured pose on the same frame that removes the victim.
    this.sunBlessing?.update(
      this.powers.luminousWardSeconds,
      this.reducedMotion,
      camera,
      this.staticHandles.stair?.landing,
      this.activeEnemyRuntime?.path.clearance,
      this.staticHandles.stair?.door,
    );
    this.updateLocalLight(viewerPosition ?? this.idleViewer, camera);
  }

  updatePowerMatter(delta: number, viewer: THREE.Vector3Like, player: ControllerState): void {
    this.effects?.matter?.update(
      delta,
      viewer,
      this.isSwarmCurseActive,
      this.reducedMotion,
      this.enemies,
      this,
      player,
      this.shotRoom,
    );
  }

  updateEffects(
    delta: number,
    viewerPosition?: THREE.Vector3Like,
    handLight?: THREE.Vector3Like,
    frameDelta = delta,
    viewYaw = 0,
    shellPort?: THREE.Object3D,
    camera?: THREE.PerspectiveCamera,
    player?: ControllerState,
    deferLight = false,
  ): void {
    this.elapsed += delta;
    const ambientDelta = this.powers.timeFreezeSeconds > 0 ? 0 : delta;
    this.ambientTime += ambientDelta;
    advanceFlesh(this.paused ? 0 : ambientDelta, this.reducedMotion);
    const viewer = viewerPosition ?? this.idleViewer;
    this.effects?.timeFreezeVfx?.update(
      this.powers.timeFreezeSeconds,
      this.reducedMotion ? 0 : this.elapsed,
      this.activeEnemyRuntime?.actors ?? [],
    );
    const dustTime = this.reducedMotion ? 0 : this.elapsed;
    this.mobilityBoostVfx?.update(
      this.reducedMotion ? 0 : this.powers.mobilityBoostSeconds,
      dustTime,
      viewer,
      delta,
      this.windSpeed,
      player?.jumpHeight,
    );
    // Keep the enemy death debris. The field itself is depth shaded.
    this.effects?.annihilationPulseVfx?.update(delta, this.activeMood.id);
    this.cullBrandVfx?.update(
      this.powers.cullBrand.remaining,
      dustTime,
      viewer,
      player?.jumpHeight,
    );
    this.controlCurseVfx?.update(this.powers.spinCurseSeconds, dustTime, viewer, this.enemies);
    if (handLight && this.handTorchRemaining > 0) this.wick.copy(handLight);
    this.effects?.shotgunBlastVfx?.update(
      delta,
      viewer,
      frameDelta,
      this.effects?.shotgunBlastVfx?.moving ? this.shotgunWarmth(this.warmthEye.copy(viewer)) : 0,
      shellPort,
      camera,
    );
    this.fireFlamesVfx?.sync(this.fireFlames, this.elapsed, this.reducedMotion);
    const runtime = this.activeFloorRuntime;
    // Gameplay and decorative state advance only on the active slab. Nearby
    // roots remain visible for floor continuity but are intentionally inert.
    if (runtime) {
      updatePropGaze(runtime.root, viewer, ambientDelta);
      runtime.hazardTileSystem?.update(delta, viewer);
      runtime.fixedSceneEffects.update({
        airborne: this.playerAirborne,
        hand: this.handTorchRemaining > 0 ? handLight : undefined,
        floorY: runtime.root.position.y,
        yaw: viewYaw,
        actors: this.activeEnemyRuntime?.actors,
        pickups: this.pickups,
        shot: this.shotgunFlash,
        reducedMotion: this.reducedMotion,
        moodId: this.activeMood.id,
        delta: ambientDelta,
        phoenixAge: this.reducedMotion ? undefined : this.phoenixAge,
        vortex: this.reducedMotion ? 0 : this.powers.spinCurseSeconds,
        elapsed: this.ambientTime,
        viewerPosition,
        dungeon: this.dungeon,
        tileSize: this.tileSize,
        ceilingSprites: runtime.ceilingBiomeSprites,
        uncannyWallRuntime: runtime.uncannyWallRuntime,
        fires: runtime.fires,
        // The gate is one global objective. It is passed through exactly this
        // active update, never once for every resident runtime.
        gateDraft: this.gateDraft,
        gateBeam: this.gateBeam,
        keyBeams: runtime.keyBeams,
        ambientBeams: runtime.ambientBeams,
        liquidSurfaces: runtime.liquidKit?.surfaces ?? null,
      });
      this.handLight.copy(handLight ?? viewer);
      this.localLightDeferred = deferLight;
      if (!deferLight) this.syncLocalLight(viewer, camera);
    }
  }

  private updateLocalLight(viewer: THREE.Vector3Like, camera?: THREE.PerspectiveCamera): void {
    if (!this.dungeon || !this.activeFloorRuntime) return;
    this.localLight.update(
      this.activeFloorRuntime,
      this.dungeon,
      this.tileSize,
      viewer,
      this.elapsed,
      this.reducedMotion,
      this.timeFreezeRemaining > 0,
      this.handTorchBurn,
      this.handLight,
      this.shotgunFlash,
      this.mirrorLight,
      this.gateRoot,
      camera,
      this.sunBlessing,
      this.effects?.matter?.aura,
      this.fireFlames.sampleLights(this.firePatchLightsScratch),
    );
  }

  /** Apply distance/billboard visibility before shader warmup sees the scene. */
  prepareVisibleZone(viewerPosition: THREE.Vector3Like): void {
    const runtime = this.activeFloorRuntime;
    if (!runtime) return;
    runtime.fixedSceneEffects.update({
      delta: 0,
      elapsed: this.elapsed,
      viewerPosition,
      dungeon: this.dungeon,
      tileSize: this.tileSize,
      ceilingSprites: runtime.ceilingBiomeSprites,
      uncannyWallRuntime: runtime.uncannyWallRuntime,
      fires: runtime.fires,
      gateBeam: this.gateBeam,
      keyBeams: runtime.keyBeams,
      ambientBeams: runtime.ambientBeams,
      liquidSurfaces: runtime.liquidKit?.surfaces ?? null,
    });
  }

  setPickupEffectsWarmupVisible(visible: boolean): void {
    if (this.breakSample) this.breakSample.visible = visible;
    this.effects?.warm(visible, this.pickupBurstWarmupPosition);
    this.sunBlessing?.setWarmupVisible(visible);
    this.fireFlamesVfx?.setWarmupVisible(visible, this.pickupBurstWarmupPosition);
    this.controlCurseVfx?.setWarmupVisible(visible, this.pickupBurstWarmupPosition);
    this.cullBrandVfx?.setWarmupVisible(visible, this.pickupBurstWarmupPosition);
    this.mobilityBoostVfx?.setWarmupVisible(visible, {
      x: this.pickupBurstWarmupPosition.x,
      y: 1.5,
      z: this.pickupBurstWarmupPosition.z,
    });
    // Reward clones share their template geometry/materials. Compile one visible
    // representative per active reward kind instead of drawing every dormant
    // copy during the blocking first-frame warmup.
    for (const chest of this.activeFloorRuntime?.chests ?? []) {
      if (!chest.eye) continue;
      chest.eye.eye.visible =
        visible ||
        chest.eye.bitten ||
        (!chest.opened && !!this.firstChest && chest.id !== this.firstChest);
      chest.eye.reveal(visible || chest.eye.bitten);
    }
    const warmupRepresentatives = new Set<string>();
    for (const pickup of this.pickups) {
      if (pickup.keySignal) pickup.keySignal.burst.root.visible = visible;
      if (!visible) {
        setPickupDormant(
          pickup.object,
          (pickup.collected && !pickup.keySignal) || !pickup.available,
        );
        continue;
      }
      const floorVisible = this.activeFloorRuntime?.root.visible === true;
      // The loose heart and the glass flask both heal, but they do not
      // share geometry or shaders. The flask may first appear through the gap.
      const key = pickup.abandonedHeart
        ? "abandoned-heart"
        : pickup.kind === "key"
          ? `key:${pickup.keyId ?? pickup.id}`
          : pickup.kind;
      const representative = floorVisible && !warmupRepresentatives.has(key);
      if (representative) warmupRepresentatives.add(key);
      setPickupDormant(pickup.object, !representative);
    }
    // The stair appears behind the bars with the first key, the beam at lift.
    if (this.gateRoot) {
      const data = this.gateRoot.userData;
      data.tunnel.root.visible = visible || data.keyCharge > 0;
      if (this.gateBeam) this.gateBeam.visible = visible || data.opening > 0;
    }
  }

  get keysFound(): number {
    return this.collectedKeys.size;
  }
  get keysTotal(): number {
    return KEY_ORDER.length;
  }
  get gateRhythm(): GateRhythm | undefined {
    return this.gateRoot?.userData.rhythm;
  }
  get gateYaw(): number {
    return this.gateRoot?.rotation.y ?? 0;
  }
  get gatePosition(): THREE.Vector3Like {
    return this.exitPosition;
  }

  get isGateOpen(): boolean {
    return this.gateOpen;
  }

  get timeFreezeRemaining(): number {
    return this.powers.timeFreezeSeconds;
  }

  get sunPhase() {
    return this.sunBlessing?.sunPhase ?? "idle";
  }

  get sunCharging(): boolean {
    return !!this.sunBlessing?.charging;
  }

  get luminousWardRemaining(): number {
    return this.powers.luminousWardSeconds;
  }

  get annihilationPulseRemaining(): number {
    return this.powers.annihilationPulse.remaining;
  }

  get cullBrandRemaining(): number {
    return this.powers.cullBrand.remaining;
  }

  get isCullBrandActive(): boolean {
    return isCullBrandOn(this.powers);
  }

  confirmKill(streak: number) {
    if (!this.reducedMotion)
      this.effects?.shotgunBlastVfx?.confirm(this.shotgunImpactsScratch, streak, this.shotRoom);
  }

  set completionLight(amount: number) {
    if (this.gateRoot) this.gateRoot.userData.completionLight = amount;
  }

  finishGateSparks(dt: number, viewer: THREE.Vector3) {
    this.effects?.shotgunBlastVfx?.update(0, viewer, dt);
  }

  gateBeat(exit: boolean) {
    if (!this.reducedMotion)
      this.effects?.shotgunBlastVfx?.gateBeat(this.gatePosition, this.gateYaw, exit);
  }

  footfall(
    eye: THREE.Vector3,
    yaw: number,
    floor: string,
    phase: number,
    force: number,
    from: THREE.Vector3,
  ) {
    if (!this.reducedMotion)
      this.effects?.shotgunBlastVfx?.footfall(
        eye,
        yaw,
        floor,
        // RunnerLegs uses local X with its root turned half a turn from the camera.
        Math.floor(phase / Math.PI) % 2 ? 1 : -1,
        this.activeEnemyRuntime?.floorSlabY ?? 0,
        force,
        from,
      );
  }

  contactEffects(player: ControllerState, result: ControllerUpdate, floor: string) {
    const fx = this.effects?.shotgunBlastVfx;
    if (
      fx &&
      this.shotRoom &&
      fx.contacts.update(
        player,
        result,
        this.shotRoom,
        this.reducedMotion,
        floor,
        this.crouchOffset,
      )
    )
      fx.root.visible = true;
  }

  slideTrail(eye: THREE.Vector3, yaw: number, surface: string, dt: number) {
    this.effects?.shotgunBlastVfx?.slideTrail(
      eye,
      yaw,
      surface,
      dt,
      this.activeEnemyRuntime?.floorSlabY ?? 0,
    );
  }
  get shotSpray() {
    return this.effects?.shotgunBlastVfx?.backsplash;
  }
  takeFluidContact() {
    return this.effects?.shotgunBlastVfx?.takeContact();
  }
  get shotBounce() {
    const bounce = this.effects?.shotgunBlastVfx?.bounce;
    return bounce?.gain && !this.reducedMotion && !this.handTorchBurn ? bounce : undefined;
  }
  get shotgunFlash() {
    return this.effects?.shotgunBlastVfx?.illumination ?? 0;
  }
  shotgunWarmth(player: THREE.Vector3) {
    let warmth = 0.82 * this.handTorchBurn;
    const runtime = this.activeFloorRuntime;
    if (!runtime) return warmth;
    const local = this.activeEnemyRuntime?.localPlayerPosition(player) ?? player;
    for (const fire of runtime.fires) {
      if (fire.taken || !fire.losOpen) continue;
      const p = fire.root.position;
      const d2 = (p.x - local.x) ** 2 + (p.z - local.z) ** 2;
      if (d2 < 36) warmth = Math.max(warmth, 1 - THREE.MathUtils.smoothstep(d2, 1, 36));
    }
    return warmth;
  }
  private readonly warmthEye = new THREE.Vector3();
  private readonly handRay = new THREE.Vector3();
  torchWall(eye: THREE.Vector3, yaw: number) {
    const room = this.shotRoom;
    if (!room) return 0;
    const nearGate = this.gateRoot && eye.distanceToSquared(this.exitPosition) < 20;
    // Probe the basket and the right elbow before a lateral dash reaches stone.
    const x = Math.cos(yaw),
      z = -Math.sin(yaw);
    let distance = Infinity;
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 0.25;
      const ray = this.handRay.set(
        x * Math.sin(angle) + z * Math.cos(angle),
        0,
        z * Math.sin(angle) - x * Math.cos(angle),
      );
      distance = Math.min(distance, shotSurface(room, eye, ray, 1.18, this.shotNormal));
      // The gate occupies a floor tile. Grid rays miss its jambs and rear wall.
      if (nearGate)
        distance = Math.min(distance, shotScenery(room, eye, ray, 1.18, this.shotNormal));
    }
    return 1 - THREE.MathUtils.smoothstep(distance, 0.4, 1.18);
  }
  private readonly shotNormal = new THREE.Vector3();
  shotgunWall(player: THREE.Vector3, direction: THREE.Vector3) {
    if (!this.shotRoom) return 0;
    let distance = shotSurface(this.shotRoom, player, direction, 1.22, this.shotNormal);
    if (this.gateRoot && player.distanceToSquared(this.exitPosition) < 20)
      distance = Math.min(
        distance,
        shotScenery(this.shotRoom, player, direction, 1.22, this.shotNormal),
      );
    return 1 - THREE.MathUtils.smoothstep(distance, 0.36, 1.22);
  }

  get unlimitedShells() {
    return this.powers.shotgun.unlimited === true;
  }

  get spareShells() {
    return this.powers.shotgun.spare;
  }
  get fireSpareShells() {
    return this.powers.shotgun.fireSpare;
  }
  get itemProgress(): ItemProgress {
    const floor = this.activeFloorRuntime;
    return {
      spare: this.spareShells,
      ...(this.fireSpareShells > 0 ? { fireSpare: this.fireSpareShells } : {}),
      armed: this.isShotgunEquipped,
      load: this.powers.shotgun.load,
      firstChest: this.firstChest,
      ...this.itemMotion.snapshot(),
      bitten: floor?.chests.filter((c) => c.eye?.bitten).map((c) => c.id) ?? [],
      collected: [
        ...(floor?.pickups.flatMap((p) =>
          p.collected && p.id && p.kind !== "key" ? [p.id] : [],
        ) ?? []),
        ...this.fireEffects.flatMap((fire) => (fire.taken ? [torchId(fire)] : [])),
      ],
    };
  }

  get shotgunShells(): number {
    return this.powers.shotgun.shells;
  }

  get shotgunFireShells(): number {
    return this.powers.shotgun.fireLoaded;
  }

  get shotgunLoadingFire(): boolean {
    return (
      this.powers.shotgun.pumpSeconds <= 0 &&
      this.powers.shotgun.load > 0 &&
      this.powers.shotgun.loadingFire === true
    );
  }

  get activeFirePatchCount(): number {
    return this.fireFlames.activeCount;
  }

  getFirePatches(): readonly FirePatchSlot[] {
    return this.fireFlames.slots;
  }

  get shotgunLoadRemaining(): number {
    return this.powers.shotgun.pumpSeconds > 0 ? 0 : this.powers.shotgun.load;
  }

  get shotgunPumpRemaining(): number {
    return this.powers.shotgun.pumpSeconds;
  }

  get heldItem() {
    return this.isShotgunEquipped ? "shotgun" : this.handTorchRemaining > 0 ? "torch" : "empty";
  }

  get isShotgunEquipped(): boolean {
    return isShotgunOn(this.powers);
  }

  get phoenixChargeCount(): number {
    return this.powers.phoenixCharges;
  }

  get isPhoenixArmed(): boolean {
    return hasPhoenixCharge(this.powers.phoenixCharges);
  }

  /** Release the wave once the real-time intake has finished. */
  applyPhoenixRevive(viewer: THREE.Vector3): void {
    this.fireCount = 0;
    this.phoenixAge = 0;
    this.phoenixOrigin.copy(viewer);
    this.effects?.matter?.strike(viewer, true);
    activateAnnihilationPulse(this.powers.annihilationPulse);
  }

  /** Keep world charges aligned when session reports remaining charges. */
  setPhoenixCharges(charges: number): void {
    this.powers.phoenixCharges = clampPhoenixCharges(charges);
  }

  get isMapRevealed(): boolean {
    return this.powers.mapRevealed;
  }

  get heroAura() {
    return this.effects?.matter?.aura;
  }

  get mobilityBoostRemaining(): number {
    return this.powers.mobilityBoostSeconds;
  }

  get fogClearRemaining(): number {
    return this.powers.fogClearSeconds;
  }

  get isFogClearActive(): boolean {
    return isFogClearOn(this.powers);
  }

  get handTorchDuration(): number {
    return TORCH_SECONDS;
  }

  get handTorchBurn(): number {
    return handTorchBurnFactor(this.handTorchRemaining, this.reducedMotion);
  }

  get handTorchRemaining(): number {
    return this.powers.handTorchSeconds;
  }

  get isHandTorchActive(): boolean {
    return isHandTorchOn(this.powers);
  }

  get slowCurseRemaining(): number {
    return this.powers.slowCurseSeconds;
  }

  get isSlowCurseActive(): boolean {
    return isSlowCurseOn(this.powers);
  }

  get frenzyCurseRemaining(): number {
    return this.powers.frenzyCurseSeconds;
  }

  get isFrenzyCurseActive(): boolean {
    return isFrenzyCurseOn(this.powers);
  }

  private mirrorLight = 0;
  setMirrorReflection(active: boolean) {
    this.mirrorLight = active ? this.mirrorCurseRemaining : 0;
    this.effects?.enemyMotionTrailVfx?.setMirror(active && !this.reducedMotion);
  }

  get mirrorCurseRemaining(): number {
    return this.powers.mirrorCurseSeconds;
  }

  get isMirrorCurseActive(): boolean {
    return isMirrorCurseOn(this.powers);
  }

  get spinCurseRemaining(): number {
    return this.powers.spinCurseSeconds;
  }

  get isSpinCurseActive(): boolean {
    return isSpinCurseOn(this.powers);
  }

  get gloomCurseRemaining(): number {
    return this.powers.gloomCurseSeconds;
  }

  get isGloomCurseActive(): boolean {
    return isGloomCurseOn(this.powers);
  }

  get isSwarmCurseActive(): boolean {
    return isSwarmCurseOn(this.powers);
  }

  restoreSession(foundKeyIds: readonly KeyId[]): void {
    const restored = new Set(foundKeyIds.filter((id) => KEY_ORDER.includes(id)));
    this.collectedKeys.clear();
    this.itemMotion.keys.reset();
    for (const id of restored) {
      this.collectedKeys.add(id);
      this.itemMotion.keys.arrived.add(id);
    }
    for (const pickup of this.pickups) {
      if (pickup.kind !== "key" || !pickup.keyId) continue;
      const collected = restored.has(pickup.keyId);
      pickup.collected = collected;
      pickup.collectTime = 0;
      pickup.object.position.y = pickup.baseY;
      if (pickup.keySignal) {
        const {
          keyAssembly,
          light,
          baseLightIntensity,
          beam,
          burst,
          glow,
          baseGlowOpacity,
          finish,
        } = pickup.keySignal;
        keyAssembly.visible = !collected;
        burst.root.visible = false;
        keyAssembly.position.set(0, 1.39, 0);
        keyAssembly.rotation.set(0, pickup.keySignal.restYaw, 0);
        keyAssembly.scale.setScalar(1);
        glow.visible = !collected;
        glow.scale.y = 0.01;
        finish.emissiveIntensity = collected ? 0.42 : 1.85;
        glow.material.opacity = collected ? 0 : baseGlowOpacity;
        if (beam) beam.visible = !collected;
        light.intensity = collected ? 0 : baseLightIntensity;
      }
    }
    this.setGateState(restored.size === KEY_ORDER.length);
    if (this.gateRoot) this.gateRoot.userData.charged = this.gateOpen;
  }

  /**
   * Resume the run clock and active power timers after a continue. Catch-up
   * enemy activation uses the restored player seat so pressure matches time.
   */
  restoreRuntimeProgress(
    progress: RunPowerRuntimeProgress & {
      difficultyElapsed: number;
    },
    player: { x: number; z: number },
  ): void {
    this.activeEnemyRuntime?.restoreDifficultyElapsed(progress.difficultyElapsed);
    this.fireFlames.clear();
    restoreRunPowerRuntime(this.powers, progress);
    const items = progress.items;
    const floor = this.activeFloorRuntime;
    if (items && floor) {
      for (const fire of floor.fires) {
        if (fire.takeable && !fire.taken && items.collected.includes(torchId(fire))) {
          extinguishTakenWallTorch(fire);
          this.removeTorchMarker(fire);
        }
      }
      this.firstChest = items.firstChest;
      this.itemMotion.restoreSeen(items.seen ?? []);
      for (const pickup of floor.pickups) {
        if (!pickup.id || !items.collected.includes(pickup.id)) continue;
        pickup.collected = true;
        pickup.collectTime = 10;
        setPickupDormant(pickup.object, true);
        pickup.object.traverse((o) => {
          if (o instanceof THREE.PointLight) o.intensity = 0;
        });
      }
      for (const chest of floor.chests) {
        const bitten = items.bitten.includes(chest.id);
        if (!chest.reward.collected && !bitten) continue;
        chest.opened = true;
        if (chest.eye) {
          chest.eye.bitten = bitten;
          chest.eye.eye.visible = bitten;
          chest.eye.reveal(bitten);
        }
        if (!chest.reward.collected) {
          chest.reward.autoCollect = true;
          revealReward(chest);
        }
        updateChestPresentation(chest, 2);
      }
      for (const id of items.reserved ?? []) {
        const pickup = floor.pickups.find((p) => p.id === id);
        if (!pickup || pickup.collected) continue;
        const chest = floor.chests.find((c) => c.reward === pickup);
        if (chest && !chest.opened) {
          if (chest.eye) chest.eye.eye.visible = chest.id !== this.firstChest;
          openChest(chest);
        }
        this.itemMotion.reserve(pickup, chest);
      }
    }
    this.refreshDifficultyState();
    this.activateEnemiesToTarget(player, "resume");
  }

  getSolidCells(): GridCell[] {
    return [...this.solidCells.values()].map((cell) => ({ ...cell }));
  }

  private readonly gateBounds: WorldCollider = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  getLockedGateCollider(): WorldCollider | null {
    const gate = this.gateRoot;
    if (
      !gate ||
      (gate.userData.access >= PACE.gateOpen &&
        (!this.dungeon || !hasLowerFloor(this.dungeon) || this.nextFloor?.ready))
    )
      return null;
    // Once the grille has risen, wait inside the jambs. A slightly oblique
    // held step must not slide sideways along the entire closed gate while
    // the last resources arrive.
    const depth = gate.userData.access >= PACE.gateOpen ? 0.04 : 0.49;
    const sideways = Math.abs(Math.sin(gate.rotation.y)) > 0.5;
    const halfX = sideways ? depth : 1.77;
    const halfZ = sideways ? 1.77 : depth;
    const bounds = this.gateBounds;
    bounds.minX = this.exitPosition.x - halfX;
    bounds.maxX = this.exitPosition.x + halfX;
    bounds.minZ = this.exitPosition.z - halfZ;
    bounds.maxZ = this.exitPosition.z + halfZ;
    return bounds;
  }

  getSolidColliders(): WorldCollider[] {
    return this.solidColliders.map((collider) => ({ ...collider }));
  }

  /** Bind the projection built with the current map. */
  private bindActiveMinimapProjection(runtime: ResidentFloorRuntime | null): void {
    this.activeMinimapProjection = runtime?.minimapProjection ?? null;
    this.minimapFeatures = this.activeMinimapProjection?.features ?? this.emptyMinimapFeatures;
    this.minimapFeatureRevision += 1;
  }

  private removeTorchMarker(torch: StaticFireEffect): void {
    if (!this.dungeon) return;
    const { x, y } = worldToGrid(this.dungeon, torch.root.position, this.tileSize);
    const markers = this.minimapFeatures.fires;
    const index = markers.findIndex((cell) => cell.x === x && cell.y === y);
    if (index >= 0) {
      markers.splice(index, 1);
      this.minimapFeatureRevision++;
    }
  }

  private refreshMinimapFeatures(): void {
    let changed = this.activeMinimapProjection?.refreshPickups() ?? false;
    changed = this.refreshActiveEnemyMarkers() || changed;
    if (changed) this.minimapFeatureRevision += 1;
  }

  /**
   * Enemy cells are a dynamic overlay on the active cached static projection.
   * Rebinds never rebuild or mutate another floor projection.
   */
  private refreshActiveEnemyMarkers(): boolean {
    const runtime = this.activeFloorRuntime;
    const enemyRuntime = this.activeEnemyRuntime;
    const dungeon = this.dungeon;
    const markers = this.minimapFeatures.enemies;
    if (!runtime || !enemyRuntime || !dungeon || runtime.floorIndex !== enemyRuntime.floorIndex) {
      if (markers.length === 0) return false;
      markers.length = 0;
      return true;
    }

    let changed = false;
    let writeIndex = 0;
    for (const enemy of enemyRuntime.actors) {
      if (enemy.scaleX <= 0.001 || enemy.scaleY <= 0.001) continue;
      let marker = this.minimapFeatures.enemies[writeIndex];
      if (!marker) {
        marker = { cell: { x: 0, y: 0 }, tier: enemy.tier };
        this.minimapFeatures.enemies.push(marker);
        changed = true;
      }
      const previousX = marker.cell.x;
      const previousY = marker.cell.y;
      const previousTier = marker.tier;
      const previousHeight = marker.height;
      marker.height = ENEMY_ARCHETYPES[enemy.kind].height;
      enemyRuntime.worldPositionInto(enemy.position, this.residentWorldPosition);
      worldToGridInto(dungeon, this.residentWorldPosition, this.tileSize, marker.cell);
      marker.tier = enemy.tier;
      if (
        marker.cell.x !== previousX ||
        marker.cell.y !== previousY ||
        marker.height !== previousHeight ||
        marker.tier !== previousTier
      ) {
        changed = true;
      }
      writeIndex += 1;
    }
    if (this.minimapFeatures.enemies.length !== writeIndex) {
      markers.length = writeIndex;
      changed = true;
    }
    return changed;
  }

  /**
   * Stable minimap snapshot. Static markers are projected once per floor;
   * moving enemy cells update in place and pickup changes rebuild on demand.
   */
  getMinimapFeatures(): MinimapFeatures {
    this.refreshMinimapFeatures();
    return this.minimapFeatures;
  }

  getMinimapFeatureRevision(): number {
    return this.minimapFeatureRevision;
  }

  /** Safe cache accounting for resident-world diagnostics; no Three resource is exposed. */
  getStaticResourceCatalogSnapshot(): StaticResourceCatalogSnapshot {
    return this.staticResourceCatalog.snapshot();
  }

  /** Positions for HRTF sound placement; no simulation state leaves this adapter. */
  getAudioFrame(): DungeonAudioFrame {
    const floor = this.activeFloorRuntime;
    if (this.dungeon && floor && this.audioFrame.space?.map !== this.dungeon) {
      this.audioFrame.space = new AcousticMap(
        this.dungeon,
        this.tileSize,
        floor.doors.map((leaf) => ({
          leaf,
          center: this.cachedInteractPosition(leaf.root),
          acrossX: Math.abs(Math.sin(leaf.root.rotation.y)) > 0.5,
        })),
        floor.liquidKit?.masks,
        this.activeEnemyRuntime?.floorSlabY ?? 0,
        floor.hangingIron.map(({ x, y, z }) => ({
          x,
          y: y + (this.activeEnemyRuntime?.floorSlabY ?? 0),
          z,
        })),
        floor.life?.hearth(this.activeEnemyRuntime?.floorSlabY ?? 0),
      );
    }
    const gatePosition = this.gateRoot ? this.worldPositionOf(this.gateRoot) : null;
    this.audioFrame.drip = floor?.life?.takeDrip();
    return projectDungeonAudioFrame(this.audioFrame, {
      fires: this.fireEffects,
      pickups: this.activeFloorRuntime?.pickups ?? [],
      enemies: this.enemies,
      enemyWorldYOffset: this.activeEnemyRuntime?.floorSlabY ?? 0,
      gate: gatePosition
        ? {
            position: {
              x: gatePosition.x,
              y: gatePosition.y,
              z: gatePosition.z,
            },
          }
        : null,
      moodId: this.activeMood.id,
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.textureLifecycle.active = false;
    this.clear();
    this.staticScene.dispose();
    this.staticResourceCatalog.dispose();
    this.localLight.map.dispose();
    this.localLight.reflection.dispose();
    this.floorWear.dispose();
    disposeRoomSurfaceMaterials(this.surfaceMaterials);
    disposeDungeonMaterials(this.materials);
    // Geometry cache pins material refs from createStaticPropTemplateBatches.
    clearStaticPropTemplateBatchCache();
    disposeEnemyContactShadowMaterial(this.enemyShadowMaterial, this.textureLifecycle.textureSink);
    this.assets.dispose();
    this.textureLifecycle.textureSink = undefined;
    this.scene.remove(this.group);
  }

  /**
   * Extra room dressing from the generated six-frame biome atlas. Each frame
   * declares whether it is a wall decal, a horizontal floor mark, an upright
   * floor card, or a corner card with a bounded yaw.
   */
  private setGateState(open: boolean): void {
    this.gateOpen = open;
    if (this.gateBeam) this.gateBeam.visible = false;
    if (this.gateRoot) setGateOpen(this.gateRoot, open);
  }

  private clear(continuing = false) {
    this.cancelFloor();
    this.audioFrame.space = undefined;
    this.interactAnchorCache = new WeakMap();
    if (!continuing) resetRunPowerRuntime(this.powers);
    this.playerAirborne = false;
    this.activeEnemyRuntime = null;
    this.activeMinimapProjection = null;
    this.minimapFeatures = this.emptyMinimapFeatures;
    this.minimapFeatureRevision += 1;
    if (this.breakSample) {
      this.breakSample.removeFromParent();
      this.breakSample.material.dispose();
      this.breakSample = undefined;
    }
    const retirement = continuing ? this.retired : undefined;
    if (!continuing) while (this.retired.length) this.releaseRetired();
    this.effects?.dispose(retirement);
    this.effects = undefined;
    this.shotRoom = this.blast.room = undefined;
    for (const impact of this.impactPool) impact.actor = undefined;
    this.fireFlames.clear();
    if (continuing) {
      this.sunBlessing?.leaveFloor();
      this.fireFlamesVfx?.sync(this.fireFlames, this.elapsed, this.reducedMotion);
    } else {
      if (this.sunBlessing) {
        this.group.remove(this.sunBlessing.root);
        this.sunBlessing.dispose();
        this.sunBlessing = null;
      }
      if (this.mobilityBoostVfx) {
        this.group.remove(this.mobilityBoostVfx.root);
        this.mobilityBoostVfx.dispose();
        this.mobilityBoostVfx = null;
      }
      if (this.cullBrandVfx) {
        this.group.remove(this.cullBrandVfx.root);
        this.cullBrandVfx.dispose();
        this.cullBrandVfx = null;
      }
      if (this.controlCurseVfx) {
        this.group.remove(this.controlCurseVfx.root);
        this.controlCurseVfx.dispose();
        this.controlCurseVfx = null;
      }
      if (this.fireFlamesVfx) {
        this.group.remove(this.fireFlamesVfx.root);
        this.fireFlamesVfx.dispose();
        this.fireFlamesVfx = null;
      }
    }
    // The facade must release its borrowed build handles before the static
    // owner removes or disposes their scene nodes.
    const healing = this.itemMotion.clear(continuing ? this.powers : undefined);
    this.releaseStaticHandles();
    if (continuing) this.staticScene.dispose(retirement);
    else this.staticScene.clear();
    this.collectedKeys.clear();
    this.gateOpen = false;
    this.approachFrom = null;
    this.gateDraft = 0;
    if (continuing) return healing;
    const resourceDisposer = new ThreeResourceDisposer((geometry) =>
      this.staticScene.isBorrowedGeometry(geometry),
    );
    while (this.group.children.length > 0) {
      const child = this.group.children[0] as THREE.Object3D;
      this.group.remove(child);
      resourceDisposer.dispose(child);
    }
  }
}
