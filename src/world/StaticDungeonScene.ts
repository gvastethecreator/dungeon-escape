import type { LegacyMap } from "../game/LocalRunSave";
import { breachFinish } from "./BreachFinish";
import { brokenWall } from "./BrokenWall";
import { hiddenCell } from "../dungeon/HiddenRoom";
import { dressFloor } from "./FloorScenes";
import { mineralCrown } from "./ObsidianVeins";
import { forgePlate } from "./IronPost";
import { bindArchive } from "./ArchiveBindings";
import {
  gallerySubject,
  galleryRelief,
  fittingGeometry,
  temperFitting,
  cleatGeometry,
  wallArtworkSlot,
  wallCleatSpan,
  ceilingSocketEnabled,
} from "./FittingGeometry";
import { livery, pitIron, RAIL_HEIGHT, seatStandard } from "./Livery";
import { addPassageLights } from "./PassageLights";
import { ashOpening } from "./AshBanks";
import { coldOpenings } from "./ColdOpenings";
import { hangingIce } from "./FrostDetail";
import { pierFinish, reclaimed } from "./RoomGroups";
import { grimPillar, stainOssuaries } from "./GrimPillar";
import { ballast, officeModel, paintArchive, slippedLight } from "./OfficeFittings";
import { salvageMaterial } from "./AbandonedPlaces";
import { litterMaterial } from "./FloorLitter";
import {
  abandonedHeartModel,
  addRelicSignal,
  ancientItemModel,
  isAncientItem,
  supplyModel,
} from "./AncientItems";
import {
  addFireShellSignal,
  FIRE_SHELL_PICKUP_GLOW_OPACITY,
  FIRE_SHELL_PICKUP_LIGHT_INTENSITY,
} from "./Cartridge";
import { carvedOak, ancientChest, ancientFurniture, fitAncientFootprint } from "./AncientScenery";
import { heartSeat } from "./AbandonedHeart";
import { isSupply, type Supply } from "../game/ItemRules";
import { CloseLightMaterial, softenCloseLight } from "./CloseLight";
import { stockChests } from "./ChestAmmunition";
import { roomLight } from "../systems/LivingLight";
import * as THREE from "three";
import { deposit, wallBelow, weatherContact } from "./SurfaceWear";
import { registerPainting, registerSkulls } from "./PropGaze";
import {
  WallSoot,
  buildResidentShell,
  surfaceThemeForCell,
  CARDINAL_NEIGHBORS,
  collectBoundaryWalls,
} from "./ResidentShell";
import {
  applyBiomeDecorAtlasUv,
  biomeDecorMotion,
  corridorHangerFacing,
} from "./ResidentDecoration";
import { createStaticContactShadowTexture, tintResidentLights } from "./ResidentLighting";
import {
  createStaticPropTemplateBatches,
  disposeTemplateGeometries,
  type StaticPropTemplateBatch,
} from "./ResidentPropBatching";
export {
  dungeonFloorUvOffset,
  dungeonWallUvOffset,
  dungeonCeilingUvOffset,
  DUNGEON_SURFACE_TILE_SCALE,
} from "./ResidentShell";
export { biomeTintedLightColor } from "./ResidentLighting";
export {
  createStaticPropTemplateBatches,
  clearStaticPropTemplateBatchCache,
  staticPropTemplateBatchCacheSize,
  type StaticPropTemplateBatchOptions,
} from "./ResidentPropBatching";

import { createSeededRandom } from "../core/random";
import { FloorSight } from "./FloorSight";
import type { FloorWear } from "./FloorWear";
import { FLOOR, WALL } from "../dungeon/generateDungeon";
import {
  gridToWorld,
  groupBySpatialChunk,
  spatialChunkKey,
  worldToGrid,
  type WorldCollider,
} from "../dungeon/gridCollision";
import type {
  Decoration,
  LiquidMasks,
  DungeonData,
  DungeonDoorway,
  DungeonRoom,
  GridCell,
} from "../dungeon/types";
import { hasGridLineOfSight } from "./LightOcclusion";
import type { ScenePlace } from "./ScenePlaces";
import { RoomLife } from "./RoomLife";
import { FireTraces } from "./FireTraces";
import { ceramicFlues } from "./FireJoinery";
import type { LocalLightGrid } from "./LocalLightGrid";
import { AssetLibrary, spriteRelief } from "./AssetLibrary";
import {
  lightRoomProp,
  createBiomeFloorSpriteMaterial,
  createBiomeWallDecalMaterial,
  createWallSpriteMaterial,
  type BiomeDecorMaterial,
} from "./BiomeDecorMaterial";
import { createVolumetricBeam } from "./VolumetricBeam";
import { createLightingPropBase } from "./LightingPropFactory";
import {
  createNoiseFlame,
  FROST_NOISE_FLAME_PALETTE,
  WARM_NOISE_FLAME_PALETTE,
} from "./ProceduralFlameVfx";
import { createFloorCampfire } from "./FloorCampfireFactory";
import { selectTorchSeats } from "./WallTorchTake";
import { createWallLantern, createWallTorch } from "./WallTorchFactory";
import {
  applyBiomeMapsToDungeonMaterials,
  applyMoodToDungeonMaterials,
  getDungeonMaterialVariant,
  type DungeonMaterials,
} from "./MaterialLibrary";
import { createDungeonDoor, doorwayPlacement, type DoorwayPlacement } from "./DoorFactory";
import { addChestHardware, weatherChest } from "./ChestHardware";
import { ChestSeatPlanner, clearChestLanes } from "./ChestPlacement";
import { rotationToNearestDoor } from "./PropPlacement";
import {
  applyBiomeMaps,
  applyMoodToSurfaceMaterials,
  type RoomSurfaceSet,
  type SceneTextureCloneSink,
  type SurfaceTheme,
} from "./RoomSurfaceMaterials";
import {
  serviceColumn,
  createRoomProp,
  getRoomPropScale,
  createChest,
  type ChestKit,
} from "./RoomPropFactory";
import {
  batchDoorFramesForRuntime,
  batchChestForRuntime,
  batchChestsForRuntime,
  batchWallFireFixturesForRuntime,
  type RuntimeModelBatchingGeometryStrategy,
  type RuntimeWallFireFixture,
  type RuntimeWallFireFixtureHandle,
} from "./RuntimeModelBatching";
import {
  createResolveFlask,
  createSunMedallion,
  createCurseVessel,
  ANNIHILATION_PULSE_PICKUP_GLOW_OPACITY,
  ANNIHILATION_PULSE_PICKUP_LIGHT_INTENSITY,
  CULL_BRAND_PICKUP_GLOW_OPACITY,
  CULL_BRAND_PICKUP_LIGHT_INTENSITY,
  LUMINOUS_WARD_PICKUP_GLOW_OPACITY,
  LUMINOUS_WARD_PICKUP_LIGHT_INTENSITY,
  PHOENIX_EGG_PICKUP_GLOW_OPACITY,
  PHOENIX_EGG_PICKUP_LIGHT_INTENSITY,
  preparePickupOpacity,
  markPickupMaterialsShared,
  setPickupDormant,
  TIME_FREEZE_PICKUP_LIGHT_INTENSITY,
} from "./ItemFactory";
import {
  createShotgunPickup,
  SHOTGUN_PICKUP_GLOW_OPACITY,
  SHOTGUN_PICKUP_LIGHT_INTENSITY,
} from "./ShotgunFactory";
import { spreadDepthFractions, type FloorFreePowerKind } from "../game/BiomeLootPlan";
import { addBoltedCeilingMount } from "./ImageSculptedHangingKit";
import {
  createBonePile,
  createCobwebGeometry,
  createCobwebMaterial,
  createHanging,
} from "./AtmospherePropsKit";
import type { DungeonMood } from "../systems/DungeonMood";
import { getDungeonMood } from "../systems/DungeonMood";
import { FIRE_LIGHT_TUNING, MAX_DYNAMIC_FIRE_LIGHTS } from "../systems/LightTuning";
import { HazardTileSystem } from "./HazardTileSystem";

import {
  collectRoomInteriorSeats,
  collectRoomWallSeats,
  facingRotation,
  isProtectedTraversalCell,
  pickSpreadSeats,
  selectPhoenixEggSeat,
  wallHugWorldOffset,
} from "./PropPlacement";
import {
  collectCorridorFloorSeats,
  collectCorridorPickupSeats,
  selectShotgunFloorSeats,
} from "./CorridorLootPlacement";
import { createKey } from "./KeyKit";
import { placeWatchers } from "./WatchingStone";
import { growDoorways, growThroat, growTissue, type FleshMount } from "./FleshTissue";
import { createFleshMaterial } from "./FleshMaterial";
import { inferno } from "./Inferno";
import { createEntryHatch, createGate } from "./GateKit";
import {
  buildFloorStair,
  hasLowerFloor,
  stairLanding,
  stairDrop,
  type StairLanding,
} from "./FloorStair";
import { gateMasonry, gateApproach } from "./GatePassage";
import {
  hasValidKeyPlacementContract,
  hasValidGatePlacementContract,
  keyClearanceCells,
  type KeyPlacement,
} from "./KeyPlacement";
import { createLiquidSectionKit, type LiquidSectionKit } from "./LiquidSectionKit";
import { getBiomeDecorationProfile } from "./BiomeDecorationProfile";
import { AncientProps, ancientRoomLimit, ancientRooms } from "./AncientProps";
import { biomeSpriteDecorCatalog } from "./BiomeSpriteDecorCatalogs.generated";
import {
  type BiomeSpriteDecorDefinition,
  type BiomeSpriteDecorPlacement,
} from "./BiomeSpriteDecorContract";
import {
  balancedBiomeDecorItem,
  selectFairBiomeDecorPlacements,
} from "./BiomeSpriteDecorDistribution";
import { hasTaggedOwnedMaterialTextures, ThreeResourceDisposer } from "./ThreeResourceDisposer";
import { StaticResourceCatalog } from "./StaticResourceCatalog";
import { ResidentFloorRuntimeOwner, type ResidentFloorRuntime } from "./ResidentFloorRuntime";
import {
  createResidentMinimapProjection,
  type ResidentMinimapPickupBinding,
} from "../ui/projectMinimapFeatures";
import type {
  ChestRewardKind,
  StaticChestActor,
  StaticDoorActor,
  StaticPickupActor,
} from "./StaticDungeonActorTypes";
export type {
  ChestRewardKind,
  StaticChestActor,
  StaticDoorActor,
  StaticPickupActor,
  StaticPickupKind,
} from "./StaticDungeonActorTypes";
import {
  FloorOccupancyOverlay,
  createFloorOccupancyReport,
  FloorOccupancyBit,
  FloorOccupancyGrid,
  type CellOccupancyQuery,
  type FloorOccupancyReport,
} from "./FloorOccupancyGrid";
import {
  createResidentDungeonPlan,
  type ResidentDungeonFloorPlan,
  type ResidentDungeonPlan,
  type ResidentDungeonFreePickupPlan,
} from "./ResidentDungeonPlan";
import {
  ResidentDungeonRenderer,
  type ResidentDungeonRenderReceipt,
} from "./ResidentDungeonRenderer";

export interface StaticDungeonSceneStats {
  floorTiles: number;
  wallTiles: number;
  ceilingTiles: number;
  enemies: number;
  reserveEnemies: number;
  difficultyLevel: number;
  hazardTiles: number;
  pickups: number;
  beams: number;
  lights: number;
  props: number;
}

export interface StaticFireEffect {
  root: THREE.Group;
  flame: THREE.Mesh;
  flameDetails: THREE.Object3D[];
  halos: THREE.Object3D[];
  light: THREE.PointLight | null;
  baseIntensity: number;
  baseY: number;
  baseFlameScaleY: number;
  currentLightFactor: number;
  cutoffDistance: number;
  phase: number;
  losOpen: boolean;
  losAge: number;
  /** Removable torches leave their iron bracket behind. */
  takeable?: boolean;
  /** True after the sconce flame was grabbed; stays extinguished. */
  taken?: boolean;
  runtimeFixture?: RuntimeWallFireFixtureHandle;
  audio?: boolean;
}

export interface StaticCeilingBiomeSprite {
  mesh: THREE.Mesh;
  material: BiomeDecorMaterial;
  baseOpacity: number;
  x: number;
  z: number;
  baseYaw: number;
  /** When set, yaw toward the player stays inside this masonry-safe window. */
  maxWallTurn?: number;
  maxDistance: number;
  hysteresis: number;
  sharedMaterial?: boolean;
  animationPhase: number;
  animationSpeed: number;
  swayAmplitude: number;
  swing?: number;
  speed?: number;
}

export interface StaticDungeonSceneHandles {
  doors: StaticDoorActor[];
  pickups: StaticPickupActor[];
  chests: StaticChestActor[];
  fireEffects: StaticFireEffect[];
  solidCells: Map<string, GridCell>;
  objectOccupiedCells: Set<string>;
  solidColliders: WorldCollider[];
  objectiveClearanceCells: Set<string>;
  /** Active-floor compatibility alias. Read `allHazardCells` only for diagnostics. */
  hazardCells: ReadonlySet<string>;
  /** Aggregate diagnostic only; never a gameplay or placement source. */
  allHazardCells: Set<string>;
  ceilingBiomeSprites: StaticCeilingBiomeSprite[];
  wallSpriteOccupiedCells: Set<string>;
  exitPosition: THREE.Vector3;
  entryHatch: ReturnType<typeof createEntryHatch> | null;
  stair?: { landing: StairLanding; door: THREE.Mesh };
  gateRoot: THREE.Group | null;
  gateBeam: THREE.Mesh | null;
  keyBeams: THREE.Mesh[];
  ambientBeams: THREE.Object3D[];
  liquidKit: LiquidSectionKit | null;
  hazardTiles: HazardTileSystem | null;
  keyPlacements: KeyPlacement[];
  /** Resident floor owners. Aggregate actor handles remain transitional adapters. */
  readonly residentFloors: readonly ResidentFloorRuntime[];
  /** Dense dungeon-local occupancy state, one grid for every resident floor. */
  readonly floorOccupancyGrids: readonly FloorOccupancyGrid[];
  /** Optional build diagnostics; no logging happens on the production path. */
  readonly occupancyReport: FloorOccupancyReport;
}

export interface StaticDungeonSceneOptions {
  group: THREE.Group;
  assets: AssetLibrary;
  materials: DungeonMaterials;
  surfaceMaterials: Record<SurfaceTheme, RoomSurfaceSet>;
  lightGrid?: LocalLightGrid;
  floorWear?: FloorWear;
  tileSize: number;
  wallHeight: number;
  resourceCatalog?: StaticResourceCatalog;
  textureSink?: SceneTextureCloneSink;
}

interface MutableStaticDungeonSceneHandles extends Omit<
  StaticDungeonSceneHandles,
  "residentFloors" | "floorOccupancyGrids" | "occupancyReport"
> {
  residentFloors: ResidentFloorRuntime[];
  floorOccupancyGrids: FloorOccupancyGrid[];
  occupancyReport: FloorOccupancyReport;
}

interface FloorBuildContext {
  floorIndex: number;
  runtime: ResidentFloorRuntimeOwner;
  occupancy: FloorOccupancyGrid;
  plan: ResidentDungeonFloorPlan;
}

type RoomWallSeat = { cell: GridCell; intoDx: number; intoDy: number };

interface PendingChestBatch {
  kit: ChestKit;
  chest: StaticChestActor;
}

function createHandles(): MutableStaticDungeonSceneHandles {
  return {
    doors: [],
    pickups: [],
    chests: [],
    fireEffects: [],
    solidCells: new Map(),
    objectOccupiedCells: new Set(),
    solidColliders: [],
    objectiveClearanceCells: new Set(),
    hazardCells: new Set(),
    allHazardCells: new Set(),
    ceilingBiomeSprites: [],
    wallSpriteOccupiedCells: new Set(),
    exitPosition: new THREE.Vector3(),
    entryHatch: null,
    gateRoot: null,
    gateBeam: null,
    keyBeams: [],
    ambientBeams: [],
    liquidKit: null,
    hazardTiles: null,
    keyPlacements: [],
    residentFloors: [],
    floorOccupancyGrids: [],
    occupancyReport: createFloorOccupancyReport([]),
  };
}

export class StaticDungeonScene {
  readonly stats: StaticDungeonSceneStats = {
    floorTiles: 0,
    wallTiles: 0,
    ceilingTiles: 0,
    enemies: 0,
    reserveEnemies: 0,
    difficultyLevel: 1,
    hazardTiles: 0,
    pickups: 0,
    beams: 0,
    lights: 0,
    props: 0,
  };

  private group: THREE.Group;

  mount(group: THREE.Group) {
    this.group = group;
    for (const floor of this.handles.residentFloors) group.add(floor.root);
  }
  private readonly assets: AssetLibrary;
  private readonly materials: DungeonMaterials;
  private readonly lightGrid?: LocalLightGrid;
  private readonly floorWear?: FloorWear;
  private readonly litProps = new Map<string, THREE.Material>();
  private readonly surfaceMaterials: Record<SurfaceTheme, RoomSurfaceSet>;
  private readonly tileSize: number;
  private readonly wallHeight: number;
  private readonly resourceCatalog: StaticResourceCatalog;
  private readonly ownsResourceCatalog: boolean;
  private readonly textureSink?: SceneTextureCloneSink;
  private staticContactShadowTexture: THREE.Texture | null = null;
  private readonly buildRoots: THREE.Object3D[] = [];
  private readonly biomeWallDecalMaterials = new Map<string, BiomeDecorMaterial>();
  private readonly biomeFloorSpriteMaterials = new Map<string, BiomeDecorMaterial>();
  private readonly staticContactShadowPlacementsByRuntime = new Map<
    ResidentFloorRuntimeOwner,
    Array<{
      x: number;
      z: number;
      width: number;
      depth: number;
      shadowOnly?: boolean;
    }>
  >();
  /** Seat topology is immutable for a generated dungeon; reuse it across
   * doors, objectives and atmosphere passes instead of rescanning each room. */
  private readonly roomWallSeatCache = new WeakMap<
    DungeonData,
    Map<number, readonly RoomWallSeat[]>
  >();
  private readonly roomInteriorSeatCache = new WeakMap<
    DungeonData,
    Map<number, readonly GridCell[]>
  >();
  private handles = createHandles();
  private activeMood: DungeonMood = getDungeonMood("ash");
  private decorDensity = 0.6;
  private disposed = false;
  /** Dense occupancy for the floor currently passing through the build seams. */
  private activeFloorOccupancy: FloorOccupancyGrid | null = null;
  /** Stable canonical lookup for resident floors. Never use adapter array scans at runtime. */
  private readonly residentFloorsByIndex = new Map<number, ResidentFloorRuntimeOwner>();
  readonly sight = new FloorSight();
  private currentResidentFloor: ResidentFloorRuntimeOwner | null = null;
  /** Last logical active floor, retained without scanning aggregate adapters. */
  private activeResidentFloor: ResidentFloorRuntimeOwner | null = null;
  /** Pure topology contract captured before Three.js commit. */
  private residentDungeonPlan: ResidentDungeonPlan | null = null;
  /** Scalar receipt proving the committed dungeon still matches the plan. */
  private residentDungeonRenderReceipt: ResidentDungeonRenderReceipt | null = null;
  /** Compatibility adapter while callers still inspect render groups directly. */
  private readonly floorRenderGroups: THREE.Group[] = [];
  private currentFloorRenderGroup: THREE.Group | null = null;
  private readonly tempPosition = new THREE.Vector3();
  private readonly tempScale = new THREE.Vector3();
  private readonly tempQuaternion = new THREE.Quaternion();
  private readonly tempEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly tempMatrix = new THREE.Matrix4();
  /** Pending source trees are committed only with other actors from their floor. */
  private readonly pendingChestBatchesByRuntime = new Map<
    ResidentFloorRuntimeOwner,
    PendingChestBatch[]
  >();
  private readonly pendingDoorActorsByRuntime = new Map<
    ResidentFloorRuntimeOwner,
    StaticDoorActor[]
  >();
  private runtimeChestTemplate: ChestKit | null = null;
  private readonly runtimeChestTemplateBounds = new THREE.Box3();
  private readonly runtimeBoundsScratch = new THREE.Box3();
  private readonly runtimeDoorTemplates = new Map<string, THREE.Group>();
  private readonly runtimeDoorTemplateGeometries = new Set<THREE.BufferGeometry>();
  private readonly mapProps = new Map<
    string,
    { bounds: THREE.Box3; batches: readonly StaticPropTemplateBatch[] }
  >();
  private readonly runtimeRewardTemplates = new Map<string, THREE.Object3D>();
  /** Atmosphere templates/batches are world-owned, so later resident floors
   * skip repeated merge and normalization work for identical prop families. */
  private readonly runtimeAtmosphereTemplates = new Map<string, THREE.Group>();
  private readonly runtimeAtmosphereBatches = new Map<string, readonly StaticPropTemplateBatch[]>();
  private readonly runtimeModelBatchingGeometryStrategy: RuntimeModelBatchingGeometryStrategy;
  private readonly pendingWallFireFixtures: Array<{
    fixture: RuntimeWallFireFixture;
    effect: StaticFireEffect;
  }> = [];

  private getRoomWallSeats(dungeon: DungeonData, room: DungeonRoom): readonly RoomWallSeat[] {
    let byRoom = this.roomWallSeatCache.get(dungeon);
    if (!byRoom) {
      byRoom = new Map();
      this.roomWallSeatCache.set(dungeon, byRoom);
    }
    const cached = byRoom.get(room.id);
    if (cached) return cached;
    const seats = collectRoomWallSeats(dungeon, room);
    byRoom.set(room.id, seats);
    return seats;
  }

  private getRoomInteriorSeats(dungeon: DungeonData, room: DungeonRoom): readonly GridCell[] {
    let byRoom = this.roomInteriorSeatCache.get(dungeon);
    if (!byRoom) {
      byRoom = new Map();
      this.roomInteriorSeatCache.set(dungeon, byRoom);
    }
    const cached = byRoom.get(room.id);
    if (cached) return cached;
    const seats = collectRoomInteriorSeats(dungeon, room);
    byRoom.set(room.id, seats);
    return seats;
  }

  constructor(options: StaticDungeonSceneOptions) {
    this.group = options.group;
    this.assets = options.assets;
    this.materials = options.materials;
    this.surfaceMaterials = options.surfaceMaterials;
    this.lightGrid = options.lightGrid;
    this.floorWear = options.floorWear;
    this.tileSize = options.tileSize;
    this.wallHeight = options.wallHeight;
    this.resourceCatalog = options.resourceCatalog ?? new StaticResourceCatalog();
    this.ownsResourceCatalog = options.resourceCatalog === undefined;
    this.textureSink = options.textureSink;
    this.runtimeModelBatchingGeometryStrategy = {
      borrowGeometry: (stableKey, factory, resourceType) =>
        this.resourceCatalog.borrowGeometry(stableKey, factory, resourceType),
      isBorrowedGeometry: (geometry) => this.isBorrowedStaticGeometry(geometry),
      materialKey: (material) => this.staticMaterialKey(material),
    };
  }

  private getStaticContactShadowTexture(): THREE.Texture {
    if (!this.staticContactShadowTexture) {
      this.staticContactShadowTexture = createStaticContactShadowTexture();
      if (this.staticContactShadowTexture.image) {
        weatherContact(this.staticContactShadowTexture);
        this.staticContactShadowTexture.userData.environmentPropLinear = true;
        this.staticContactShadowTexture.generateMipmaps = true;
        this.staticContactShadowTexture.magFilter = THREE.LinearFilter;
        this.staticContactShadowTexture.minFilter = THREE.LinearMipmapLinearFilter;
        this.textureSink?.register(this.staticContactShadowTexture);
      }
    }
    return this.staticContactShadowTexture;
  }

  private isBorrowedStaticGeometry(geometry: THREE.BufferGeometry): boolean {
    if (
      this.resourceCatalog.ownsGeometry(geometry) ||
      this.runtimeDoorTemplateGeometries.has(geometry)
    ) {
      return true;
    }
    return false;
  }

  isBorrowedGeometry(geometry: THREE.BufferGeometry): boolean {
    return this.isBorrowedStaticGeometry(geometry);
  }

  static emptyHandles(): StaticDungeonSceneHandles {
    return createHandles();
  }

  get currentHandles(): StaticDungeonSceneHandles {
    return this.handles;
  }

  get floorOccupancyReport(): FloorOccupancyReport {
    return this.handles.occupancyReport;
  }

  /** Register the owner before any floor content can allocate or mount roots. */
  private createFloorBuildContext(
    dungeon: DungeonData,
    plan: ResidentDungeonFloorPlan,
  ): FloorBuildContext {
    const floorIndex = dungeon.floor?.index ?? 0;
    if (this.residentFloorsByIndex.has(floorIndex)) {
      throw new Error("StaticDungeonScene cannot build two resident runtimes for one floor.");
    }
    const runtime = new ResidentFloorRuntimeOwner(floorIndex, dungeon.width, dungeon.height);
    this.group.add(runtime.root);
    this.residentFloorsByIndex.set(floorIndex, runtime);
    this.pendingChestBatchesByRuntime.set(runtime, []);
    this.pendingDoorActorsByRuntime.set(runtime, []);
    this.handles.residentFloors.push(runtime);
    this.handles.floorOccupancyGrids.push(runtime.occupancy);
    this.floorRenderGroups.push(runtime.root);
    return {
      floorIndex,
      runtime,
      occupancy: runtime.occupancy,
      plan,
    };
  }

  private refreshOccupancyReport(): void {
    this.handles.occupancyReport = createFloorOccupancyReport(this.handles.floorOccupancyGrids);
  }

  /**
   * A failed construction must leave this reusable scene in the same empty state
   * as a completed clear. Cleanup is deliberately best-effort here: a disposal
   * failure cannot replace the construction error that the caller needs to see.
   */
  private abortFailedBuild(): void {
    try {
      this.clear();
    } catch {
      // Preserve the original construction error even if best-effort cleanup fails.
    }
  }

  build(
    dungeon: DungeonData,
    mood: DungeonMood,
    decorDensity: number,
    preparedPlan?: ResidentDungeonPlan,
  ): StaticDungeonSceneHandles {
    const steps = this.buildSteps(dungeon, mood, decorDensity, preparedPlan);
    let result = steps.next();
    while (!result.done) result = steps.next();
    return result.value;
  }

  async buildWithYield(
    dungeon: DungeonData,
    mood: DungeonMood,
    decorDensity: number,
    yieldToMain: () => Promise<void>,
    preparedPlan?: ResidentDungeonPlan,
  ): Promise<StaticDungeonSceneHandles> {
    const steps = this.buildSteps(dungeon, mood, decorDensity, preparedPlan);
    try {
      // Test the budget between individual props. A floor can contain hundreds
      // of them, so avoid both a single long task and a whole frame per prop.
      let deadline = performance.now() + 2;
      let result = steps.next();
      while (!result.done) {
        if (performance.now() >= deadline) {
          await yieldToMain();
          deadline = performance.now() + 2;
        }
        result = steps.next();
      }
      return result.value;
    } catch (error) {
      steps.return(this.handles);
      throw error;
    }
  }

  private *buildSteps(
    dungeon: DungeonData,
    mood: DungeonMood,
    decorDensity: number,
    preparedPlan?: ResidentDungeonPlan,
  ): Generator<void, StaticDungeonSceneHandles, void> {
    if (this.disposed) throw new Error("StaticDungeonScene has been disposed.");
    const residentPlan =
      preparedPlan ??
      createResidentDungeonPlan([dungeon], undefined, {
        moodId: mood.id,
        decorDensity,
        phoenixArmed: this.pendingPhoenixArmed,
      });
    const residentReceipt = new ResidentDungeonRenderer(residentPlan).confirm([dungeon]);
    this.clear();
    let built = false;
    try {
      this.residentDungeonPlan = residentPlan;
      this.residentDungeonRenderReceipt = residentReceipt;
      this.applyMoodMaterials(mood, decorDensity);
      const floorPlan = residentPlan.floors[0];
      if (!floorPlan) throw new Error("StaticDungeonScene build lost its resident floor plan.");
      const floorBuild = this.createFloorBuildContext(dungeon, floorPlan);
      this.currentResidentFloor = floorBuild.runtime;
      this.currentFloorRenderGroup = floorBuild.runtime.root;
      yield* this.buildFloorContents(dungeon, mood, floorBuild);
      this.currentResidentFloor = null;
      this.currentFloorRenderGroup = null;
      this.commitResidentInteractiveBatches();
      const runtime = floorBuild.runtime;
      this.activeResidentFloor = runtime;
      runtime.setPointLightsActive(true);
      this.handles.hazardTiles = runtime.hazardTileSystem;
      this.handles.hazardCells = runtime.hazardCells;
      this.handles.liquidKit = runtime.liquidKit;
      this.sight.bind(runtime.root, this.gateRoot);
      this.refreshOccupancyReport();
      built = true;
      return this.handles;
    } finally {
      this.currentResidentFloor = null;
      this.currentFloorRenderGroup = null;
      if (!built) this.abortFailedBuild();
    }
  }

  private applyMoodMaterials(mood: DungeonMood, decorDensity: number): void {
    // The same world can cross from one chest topology to the other.
    if ((this.activeMood.id === "ancient") !== (mood.id === "ancient"))
      this.runtimeChestTemplate = null;
    this.activeMood = mood;
    this.decorDensity = decorDensity;
    const biomeSurfaces = this.assets.getBiomeSurfaces(mood.id);
    applyBiomeMaps(this.surfaceMaterials, biomeSurfaces, mood.id);
    applyBiomeMapsToDungeonMaterials(this.materials, biomeSurfaces, mood.id);
    applyMoodToSurfaceMaterials(
      this.surfaceMaterials,
      mood.surfaceTint,
      mood.surfaceStrength * 0.42,
      mood.albedoGain,
    );
    applyMoodToDungeonMaterials(
      this.materials,
      mood.surfaceTint,
      0.9 + mood.surfaceStrength * 0.25,
    );
    this.materials.wood.emissiveIntensity = 0.018;
  }

  private *buildFloorContents(
    dungeon: DungeonData,
    mood: DungeonMood,
    floorBuild: FloorBuildContext,
  ): Generator<void, { floorCells: number; wallCells: number }, void> {
    const previousOccupancy = this.activeFloorOccupancy;
    this.activeFloorOccupancy = floorBuild.occupancy;
    try {
      if (!hasValidGatePlacementContract(dungeon)) {
        throw new Error("Dungeon cannot start Play without a reachable descent gate seat.");
      }
      const roomById = new Map(dungeon.rooms.map((room) => [room.id, room]));
      const keyPlacements: KeyPlacement[] = floorBuild.plan.objectives.map((objective) => {
        const room = roomById.get(objective.roomId);
        if (!room) {
          throw new Error(`Resident dungeon plan lost objective room ${objective.roomId}.`);
        }
        return {
          keyId: objective.keyId,
          room,
          cell: { ...objective.cell },
          offsetX: objective.offsetX,
          offsetZ: objective.offsetZ,
        };
      });
      if (!hasValidKeyPlacementContract(dungeon, keyPlacements)) {
        throw new Error("Dungeon cannot start Play without four distinct reachable keys.");
      }
      this.handles.keyPlacements.push(...keyPlacements);
      for (const cell of keyClearanceCells(dungeon, keyPlacements))
        this.reserveObjectiveClearanceCell(cell);
      if (dungeon.shotgunSeat) this.reserveObjectiveClearanceCell(dungeon.shotgunSeat);
      if (dungeon.floor?.index) {
        const landing = stairLanding(dungeon);
        this.reserveObjectiveClearanceCell(landing.cell, FloorOccupancyBit.Object);
        const maps = this.assets.getPassageMaps(mood.id);
        const material = (map: THREE.Texture) =>
          new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false });
        const stair = buildFloorStair(material(maps.wall), material(maps.floor));
        stair.root.position.set(landing.anchor.x, stairDrop, landing.anchor.z);
        stair.root.rotation.y = landing.yaw;
        this.add(stair.root);
        this.addSolidColliders(...landing.colliders);
        this.handles.stair = { landing, door: stair.door };
      }
      // Keep both axes of the circuit clear of chests, hazards and props.
      if (dungeon.options.circuit) {
        for (const room of dungeon.rooms) {
          if (room.role === "entrance") continue;
          for (let x = room.x; x < room.x + room.width; x++)
            this.reserveObjectiveClearanceCell({ x, y: room.center.y });
          for (let y = room.y; y < room.y + room.height; y++)
            this.reserveObjectiveClearanceCell({ x: room.center.x, y });
        }
      }
      const hole = dungeon.hiddenRoom;
      if (hole) {
        for (const cell of [...hole.cells, hole.approach, hiddenCell(hole, -1)])
          this.reserveObjectiveClearanceCell(cell);
      }
      const floorCells: GridCell[] = [];
      for (let y = 0; y < dungeon.height; y += 1) {
        for (let x = 0; x < dungeon.width; x += 1) {
          if (dungeon.grid[y]?.[x] === FLOOR) floorCells.push({ x, y });
        }
      }
      const wallCells = collectBoundaryWalls(dungeon);
      const soot = new WallSoot();
      yield;
      yield* this.addArchitecture(dungeon, floorCells, wallCells, soot);
      yield;
      if (hole) {
        const { room, backing } = brokenWall(
          dungeon,
          this.tileSize,
          this.wallHeight,
          this.surfaceMaterials[surfaceThemeForCell(dungeon, hole.approach)].wall,
          (k) =>
            k === "break"
              ? this.litProp(breachFinish)
              : this.litProp(this.materials[k], false, "fittings"),
        );
        this.add(room);
        this.addSolidColliders(backing);
        yield;
      }
      this.addMapSurfaces(dungeon, floorBuild.runtime);
      yield;
      const hazardExclusions = this.createHazardExclusionQuery(dungeon, floorBuild.occupancy);
      const hazardTiles = new HazardTileSystem(
        dungeon,
        mood,
        this.tileSize,
        hazardExclusions,
        this.textureSink,
      );
      floorBuild.runtime.setHazardTileSystem(hazardTiles);
      hazardTiles.placements.forEach((placement) => {
        const key = `${placement.cell.x},${placement.cell.y}`;
        floorBuild.runtime.registerHazardCell(key);
        this.handles.allHazardCells.add(key);
        this.reserveObjectiveClearanceCell(placement.cell, FloorOccupancyBit.Hazard);
      });
      // These instance matrices, including the moving spikes, are floor-local.
      const litMetal = new Set<THREE.Material>();
      hazardTiles.root.traverse((part) => {
        if (!(part instanceof THREE.InstancedMesh)) return;
        part.userData.floorSightInstances = true;
        const metal = part.material;
        if (
          this.lightGrid &&
          metal instanceof THREE.MeshStandardMaterial &&
          metal.userData.materialRole &&
          !litMetal.has(metal)
        ) {
          litMetal.add(metal);
          if (part.userData.nominalHeight) {
            metal.roughness = 0.59;
            metal.metalness = 0.56;
            metal.envMapIntensity = 0.58;
            metal.color.setRGB(0.43, 0.48, 0.57);
          } else metal.color.multiplyScalar(0.36);
          metal.emissiveIntensity *= 0.48;
          lightRoomProp(metal, this.lightGrid, false);
        }
      });
      this.add(hazardTiles.root);
      this.stats.hazardTiles += hazardTiles.placements.length;
      // Practical lights own their planned wall anchors. Claim them before
      // decorative atlas props so prioritising generated assets never
      // silently lowers the fire/light budget.
      yield;
      yield* this.addLightProps(dungeon, floorBuild.plan);
      const torches = this.addWallTorches(dungeon, soot, floorBuild.plan);
      const furnishFirst = mood.id === "backrooms" && this.decorDensity > 0;
      if (!furnishFirst) yield* torches;
      const heart = heartSeat(dungeon, keyPlacements, floorBuild.occupancy);
      this.reserveObjectiveClearanceCell(heart);
      yield;
      yield* this.addDoorsAndRoomProps(dungeon, floorBuild, floorBuild.plan);
      yield;
      // Gameplay, doors, practical lights, and authored furniture keep first
      // claim on their seats. The biome pass then fills every remaining room
      // from a much larger candidate pool without deleting playable content.
      if (!furnishFirst) this.commitWallFireBatches();
      yield;
      this.addAmbientGodrays(dungeon, mood, floorBuild.plan);
      const ice = mood.id === "frost";
      const floodedGate = mood.id === "sunken" && dungeon.options.circuit === "campaign";
      if ((ice || floodedGate) && this.decorDensity >= 0.18) {
        const beams = floorBuild.runtime.ambientBeams;
        coldOpenings(dungeon, ice, this.tileSize, this.wallHeight, beams, (beam) => {
          this.addLightSource(beam, mood, false);
          this.registerAmbientBeam(beam);
          this.add(beam);
          this.stats.beams++;
        });
      }
      if (this.decorDensity >= 0.18) {
        const floor = this.requireCurrentResidentFloor("Room life");
        floor.life = new RoomLife(mood.id, floor.ambientBeams, this.wallHeight);
        this.add(floor.life.mesh);
      }
      yield;
      this.addMarkers(dungeon, mood, floorBuild.plan);
      yield;
      const placeSupplies = yield* this.addStaticObjectives(
        dungeon,
        keyPlacements,
        floorBuild.plan,
        heart,
      );
      yield;
      yield* this.addAtmosphereProps(dungeon, floorBuild.plan);
      yield;
      // Decorative density is resolved only after every playable object has
      // claimed its cell. The enlarged candidate pools still complete all 84
      // placements without trading away doors, objectives, or furniture.
      this.scatterBiomeSpriteProps(dungeon);
      placeSupplies();
      if (!this.gateRoot) {
        throw new Error("Dungeon completeness failed: descent gate was not created.");
      }
      this.watchers =
        mood.id === "inferno"
          ? inferno(
              dungeon,
              floorCells,
              floorBuild.occupancy,
              keyPlacements,
              this.gateRoot,
              this.surfaceMaterials.corridor.wall,
              this.lightGrid,
              this.tileSize,
              this.wallHeight,
              this.materials.bone,
            )
          : placeWatchers(
              dungeon,
              mood.id,
              keyPlacements[1]!.cell,
              this.gateRoot.rotation.y,
              this.materials,
              floorCells,
              floorBuild.occupancy,
              this.surfaceMaterials,
              this.tileSize,
              this.wallHeight,
              !!this.legacyMap,
            );
      if (this.watchers) {
        this.add(this.watchers.group);
        floorBuild.runtime.fixedSceneEffects.eyePositions = this.watchers.positions;
      }
      if (this.decorDensity > 0) {
        const litter = this.litProp(litterMaterial);
        litter.aoMap = this.surfaceMaterials.corridor.floor.aoMap;
        litter.aoMapIntensity = 0.94;
        floorBuild.runtime.fixedSceneEffects.floorScenes = yield* dressFloor({
          dungeon,
          mood: mood.id,
          cells: floorCells,
          tile: this.tileSize,
          occupancy: floorBuild.occupancy,
          pickups: floorBuild.runtime.pickups,
          chests: floorBuild.runtime.chests,
          colliders: floorBuild.runtime.colliders,
          life: floorBuild.runtime.life,
          fires: floorBuild.runtime.fires,
          officeTorches: furnishFirst ? torches : undefined,
          materials: this.materials,
          height: this.wallHeight,
          cloth:
            mood.id === "ancient"
              ? this.litProp(this.materials.cloth, false, "fittings")
              : undefined,
          office: mood.id === "backrooms" ? floorBuild.runtime.life : undefined,
          hangings: floorBuild.runtime.fixedSceneEffects.hangings,
          carpentry: this.litProp(livery, false, "fittings"),
          furnishing: this.litProp(
            mood.id === "backrooms" ? this.materials.wood : carvedOak,
            false,
            "fittings",
          ),
          joinery:
            mood.id === "ash" || mood.id === "molten"
              ? this.litProp(
                  mood.id === "ash" ? this.materials.wood : this.materials.iron,
                  false,
                  "fittings",
                )
              : undefined,
          vault:
            floorBuild.runtime.life && (mood.id === "frost" || mood.id === "sunken")
              ? {
                  life: floorBuild.runtime.life,
                  sluice:
                    mood.id === "sunken"
                      ? {
                          stone: this.litProp(this.materials.stone, false, "fittings"),
                          iron: this.litProp(this.materials.iron, false, "fittings"),
                        }
                      : undefined,
                  material: this.litProp(
                    mood.id === "frost" ? this.materials.ice : this.materials.wood,
                    false,
                    "fittings",
                  ),
                }
              : undefined,
          bays:
            (mood.id === "iron" || mood.id === "obsidian") && floorBuild.runtime.life
              ? {
                  life: floorBuild.runtime.life,
                  material: this.litProp(
                    mood.id === "iron"
                      ? forgePlate(this.materials.iron, this.surfaceMaterials.corridor.wall)
                      : this.materials.stone,
                    false,
                    "fittings",
                  ),
                }
              : undefined,
          salvage: this.litProp(salvageMaterial),
          litter,
          rim: (x, z, yaw) => floorBuild.runtime.life?.rim(x, z, yaw),
          site: (site, object) => {
            floorBuild.runtime.life?.registerPlace(site, object);
            this.addSceneOpening(site, floorBuild.runtime);
          },
          contact: this.getStaticContactShadowTexture(),
          add: (mesh) => {
            if (mesh instanceof THREE.InstancedMesh && mesh.name === "Loose chips")
              floorBuild.runtime.life?.registerChips(mesh);
            this.add(mesh);
          },
          solid: (bounds, cell) => this.registerSolidBounds(bounds, cell),
        });
        if (furnishFirst) this.commitWallFireBatches();
      }
      const life = floorBuild.runtime.life;
      if (life && (mood.id === "verdant" || mood.id === "fungal"))
        floorBuild.runtime.fixedSceneEffects.floorScenes?.growth?.mount(life);
      if (
        life &&
        (mood.id === "obsidian" ||
          // Furnished iron floors place the vents while batching their frames.
          (mood.id === "iron" && !floorBuild.runtime.fixedSceneEffects.floorScenes) ||
          mood.id === "sunken" ||
          mood.id === "frost")
      )
        addPassageLights(mood.id, life, dungeon, this.tileSize, floorBuild.occupancy);
      if ((mood.id === "molten" || mood.id === "ash") && life)
        life.fire = new FireTraces(
          mood.id,
          dungeon,
          this.tileSize,
          floorCells,
          floorBuild.occupancy,
          life.sites,
          this.wallHeight,
          floorBuild.runtime.fixedSceneEffects.floorScenes?.heat,
        );
      if (mood.id === "inferno") {
        const flesh = createFleshMaterial(this.lightGrid, this.floorWear);
        const mounts = this.fleshMounts(dungeon, floorBuild);
        const { tileSize, wallHeight } = this;
        const tissue = yield* growTissue(dungeon, tileSize, wallHeight, mounts, flesh);
        const doors = floorBuild.runtime.doors.map(({ root }) => ({
          x: root.position.x,
          z: root.position.z,
          yaw: root.rotation.y,
        }));
        const rings = yield* growDoorways(dungeon, tileSize, wallHeight, doors, flesh);
        for (const ring of rings) tissue.add(ring);
        if (dungeon.hiddenRoom) {
          const den = yield* growTissue(dungeon, tileSize, wallHeight, mounts, flesh, true);
          tissue.add(...den.children, yield* growThroat(dungeon, tileSize, flesh));
        }
        this.add(tissue);
      }
      this.commitStaticContactShadows();
      yield;
      tintResidentLights(
        mood,
        this.currentResidentFloor?.root ?? this.group,
        this.currentResidentFloor?.fires ?? this.fireEffects,
      );
      this.cacheResidentMinimapProjection(dungeon, floorBuild.runtime);
      const keyPickups = this.pickups.filter((pickup) => pickup.kind === "key");
      // Every generated map owns exactly four keys and one descent gate.
      if (keyPickups.length !== keyPlacements.length) {
        throw new Error(
          `Dungeon completeness failed: expected ${keyPlacements.length} key pickups, built ${keyPickups.length}.`,
        );
      }
      this.stats.floorTiles = floorCells.length;
      this.stats.wallTiles = wallCells.length;
      this.stats.ceilingTiles = floorCells.length;
      this.stats.pickups = this.pickups.length;
      return { floorCells: floorCells.length, wallCells: wallCells.length };
    } finally {
      this.activeFloorOccupancy = previousOccupancy;
    }
  }

  clear(retirement?: { dispose(): void }[]): void {
    this.watchers = undefined;
    this.sight.bind(null);
    const expired = this.handles;
    const resourceDisposer = new ThreeResourceDisposer(
      (geometry) => this.isBorrowedStaticGeometry(geometry),
      retirement,
    );
    let cleanupError: unknown;
    let hasCleanupError = false;
    const clean = (operation: () => void): void => {
      try {
        operation();
      } catch (error) {
        if (!hasCleanupError) {
          hasCleanupError = true;
          cleanupError = error;
        }
      }
    };
    this.currentFloorRenderGroup = null;
    this.currentResidentFloor = null;
    this.activeResidentFloor = null;
    this.residentDungeonPlan = null;
    this.residentDungeonRenderReceipt = null;
    this.activeFloorOccupancy = null;
    for (const runtime of this.residentFloorsByIndex.values()) {
      clean(() => runtime.dispose(resourceDisposer));
    }
    this.residentFloorsByIndex.clear();
    this.floorRenderGroups.length = 0;
    for (const root of this.buildRoots.splice(0)) {
      root.parent?.remove(root);
      clean(() => resourceDisposer.dispose(root));
    }
    for (const material of this.biomeWallDecalMaterials.values()) {
      clean(() => resourceDisposer.disposeOwnedMaterial(material));
    }
    for (const material of this.biomeFloorSpriteMaterials.values()) {
      clean(() => resourceDisposer.disposeOwnedMaterial(material));
    }
    this.biomeWallDecalMaterials.clear();
    this.biomeFloorSpriteMaterials.clear();
    expired.doors.length = 0;
    expired.pickups.length = 0;
    expired.chests.length = 0;
    expired.fireEffects.length = 0;
    expired.solidCells.clear();
    expired.objectOccupiedCells.clear();
    expired.solidColliders.length = 0;
    expired.objectiveClearanceCells.clear();
    expired.allHazardCells.clear();
    expired.hazardTiles = null;
    expired.hazardCells = new Set();
    expired.liquidKit = null;
    expired.ceilingBiomeSprites.length = 0;
    expired.wallSpriteOccupiedCells.clear();
    expired.exitPosition.set(0, 0, 0);
    expired.entryHatch = null;
    expired.stair = undefined;
    expired.gateRoot = null;
    expired.gateBeam = null;
    expired.keyBeams.length = 0;
    expired.ambientBeams.length = 0;
    expired.keyPlacements.length = 0;
    // Runtime disposal clears the grids and collider arrays. The aggregate
    // arrays are compatibility adapters, so clear them only after their owners.
    expired.residentFloors.length = 0;
    expired.floorOccupancyGrids.length = 0;
    this.staticContactShadowPlacementsByRuntime.clear();
    this.pendingChestBatchesByRuntime.clear();
    this.pendingDoorActorsByRuntime.clear();
    this.pendingWallFireFixtures.length = 0;
    this.resetStats();
    this.handles = createHandles();
    if (hasCleanupError) throw cleanupError;
  }

  dispose(retirement?: { dispose(): void }[]): void {
    if (this.disposed) return;
    this.clear(retirement);
    const resourceDisposer = new ThreeResourceDisposer(
      (geometry) => this.isBorrowedStaticGeometry(geometry),
      retirement,
    );
    for (const template of this.runtimeRewardTemplates.values()) {
      resourceDisposer.dispose(template);
      template.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) resourceDisposer.disposeOwnedMaterial(material);
      });
    }
    this.runtimeRewardTemplates.clear();
    for (const { batches } of this.mapProps.values()) {
      for (const batch of batches) {
        for (const material of Array.isArray(batch.material) ? batch.material : [batch.material]) {
          if (material.userData.mapPropOwner) resourceDisposer.disposeOwnedMaterial(material);
        }
      }
    }
    this.mapProps.clear();
    for (const material of this.litProps.values()) material.dispose();
    this.litProps.clear();
    for (const template of this.runtimeAtmosphereTemplates.values()) {
      disposeTemplateGeometries(template);
    }
    this.runtimeAtmosphereTemplates.clear();
    this.runtimeAtmosphereBatches.clear();

    this.disposeRuntimeDoorTemplates();
    this.runtimeChestTemplate = null;
    this.runtimeChestTemplateBounds.makeEmpty();
    if (this.staticContactShadowTexture) {
      const texture = this.staticContactShadowTexture;
      this.textureSink?.unregister(texture);
      texture.dispose();
    }
    this.staticContactShadowTexture = null;
    if (this.ownsResourceCatalog) this.resourceCatalog.dispose();
    this.disposed = true;
  }

  getResidentFloorRuntime(floorIndex: number): ResidentFloorRuntime | null {
    return this.residentFloorsByIndex.get(floorIndex) ?? null;
  }

  get residentPlan(): ResidentDungeonPlan | null {
    return this.residentDungeonPlan;
  }

  get residentRenderReceipt(): ResidentDungeonRenderReceipt | null {
    return this.residentDungeonRenderReceipt;
  }

  getFloorOccupancyGrid(floorIndex: number): FloorOccupancyGrid | null {
    return this.getResidentFloorRuntime(floorIndex)?.occupancy ?? null;
  }

  isObjectiveClearanceCell(cell: GridCell, floorIndex?: number): boolean {
    const occupancy = this.occupancyForQuery(floorIndex);
    return occupancy?.hasAny(cell.x, cell.y, FloorOccupancyBit.Objective) ?? false;
  }

  /**
   * Local bounding sphere + frustum culling for one spatial chunk batch.
   */
  private finalizeSpatialInstancedBatch(
    batch: THREE.InstancedMesh,
    chunkKey: string,
    role: "structure" | "dressing",
  ): void {
    batch.frustumCulled = true;
    batch.userData.spatialChunkKey = chunkKey;
    batch.userData.spatialChunkRole = role;
    // All placement lives in instanceMatrix. The batch itself never moves.
    batch.matrixAutoUpdate = false;
    // WebGPU can reuse object bindings for rigid masonry. Camera and scene
    // uniforms remain shared, while animated dressing still gets full updates.
    batch.static = role === "structure";
    batch.computeBoundingBox();
    batch.computeBoundingSphere();
  }

  isObjectOccupiedCell(cell: GridCell, floorIndex?: number): boolean {
    const occupancy = this.occupancyForQuery(floorIndex);
    return (
      occupancy?.hasAny(
        cell.x,
        cell.y,
        FloorOccupancyBit.Object | FloorOccupancyBit.Solid | FloorOccupancyBit.WallDecoration,
      ) ?? false
    );
  }

  private resetStats(): void {
    this.stats.floorTiles = 0;
    this.stats.wallTiles = 0;
    this.stats.ceilingTiles = 0;
    this.stats.enemies = 0;
    this.stats.reserveEnemies = 0;
    this.stats.difficultyLevel = 1;
    this.stats.hazardTiles = 0;
    this.stats.pickups = 0;
    this.stats.beams = 0;
    this.stats.lights = 0;
    this.stats.props = 0;
  }

  private add(...objects: THREE.Object3D[]): void {
    const runtime = this.currentResidentFloor;
    (this.currentFloorRenderGroup ?? runtime?.root ?? this.group).add(...objects);
    if (!runtime) this.buildRoots.push(...objects);
  }

  // Keep a narrow pool over the tally marks and the abandoned tools.
  private addSceneOpening(site: ScenePlace, floor: ResidentFloorRuntimeOwner) {
    const mood = this.activeMood;
    const vent = mood.id === "iron" && site.kind === "workshop";
    if (!vent && !(mood.id === "ancient" && site.kind === "cell")) return;
    const beam = new THREE.Group();
    beam.name = vent ? "Workshop vent" : "Cell skylight";
    beam.position.set(
      site.x + 0.88 * Math.sin(site.yaw),
      vent ? 0.03 : this.wallHeight * 1.05,
      site.z + 0.88 * Math.cos(site.yaw),
    );
    if (floor.ambientBeams.some((other) => other.position.distanceToSquared(beam.position) < 6.25))
      return;
    beam.userData.sourceRadius = vent ? 0.2 : 0.31;
    beam.userData.leak = true;
    this.addLightSource(beam, mood, vent);
    this.registerAmbientBeam(beam);
    this.add(beam);
    this.stats.beams++;
  }
  /** Publish one collider reference to its owner and the compatibility adapter. */
  private addSolidColliders(...colliders: WorldCollider[]): void {
    const runtime = this.requireCurrentResidentFloor("Collider registration");
    runtime.addColliders(colliders);
    this.handles.solidColliders.push(...colliders);
  }

  private requireCurrentResidentFloor(consumer: string): ResidentFloorRuntimeOwner {
    const runtime = this.currentResidentFloor;
    if (!runtime) throw new Error(`${consumer} requires a resident floor runtime.`);
    return runtime;
  }

  private markActiveFloorOccupancy(cell: GridCell, bits: number): void {
    this.activeFloorOccupancy?.mark(cell.x, cell.y, bits);
  }

  private reserveObjectiveClearanceCell(cell: GridCell, extraBit?: FloorOccupancyBit): void {
    // Legacy aggregate handles remain a public output only. Placement reads
    // below always query the active per-floor grid.
    this.handles.objectiveClearanceCells.add(`${cell.x},${cell.y}`);
    this.markActiveFloorOccupancy(cell, FloorOccupancyBit.Objective | (extraBit ?? 0));
  }

  private createHazardExclusionQuery(
    dungeon: DungeonData,
    occupancy: FloorOccupancyGrid,
  ): CellOccupancyQuery {
    const explicitExclusions = new FloorOccupancyOverlay(dungeon.width, dungeon.height);
    explicitExclusions.mark(dungeon.spawn.x, dungeon.spawn.y, FloorOccupancyBit.Object);
    explicitExclusions.mark(dungeon.exit.x, dungeon.exit.y, FloorOccupancyBit.Object);
    const reservationBits =
      FloorOccupancyBit.Objective | FloorOccupancyBit.Object | FloorOccupancyBit.Solid;
    return {
      isOccupied: (x, y) =>
        explicitExclusions.isOccupied(x, y) || occupancy.hasAny(x, y, reservationBits),
    };
  }

  private reserveObjectCell(cell: GridCell): void {
    this.handles.objectOccupiedCells.add(`${cell.x},${cell.y}`);
    this.markActiveFloorOccupancy(cell, FloorOccupancyBit.Object);
  }

  private reserveWallObjectCell(cell: GridCell, occupiesFloor = true): void {
    this.handles.wallSpriteOccupiedCells.add(`${cell.x},${cell.y}`);
    this.markActiveFloorOccupancy(cell, FloorOccupancyBit.WallDecoration);
    if (occupiesFloor) this.reserveObjectCell(cell);
  }

  private reserveCeilingObjectCell(cell: GridCell): void {
    this.markActiveFloorOccupancy(cell, FloorOccupancyBit.CeilingDecoration);
    this.reserveObjectCell(cell);
  }

  private occupancyForQuery(floorIndex?: number): FloorOccupancyGrid | null {
    if (floorIndex !== undefined) return this.getFloorOccupancyGrid(floorIndex);
    return this.activeFloorOccupancy ?? this.activeResidentFloor?.occupancy ?? null;
  }

  private requireActiveFloorOccupancy(consumer: string): FloorOccupancyGrid {
    if (this.activeFloorOccupancy) return this.activeFloorOccupancy;
    throw new Error(`${consumer} requires an active floor occupancy grid.`);
  }

  private get doors(): StaticDoorActor[] {
    return this.handles.doors;
  }

  private get pickups(): StaticPickupActor[] {
    return this.handles.pickups;
  }

  private get chests(): StaticChestActor[] {
    return this.handles.chests;
  }

  private get fireEffects(): StaticFireEffect[] {
    return this.handles.fireEffects;
  }

  /** Publish a floor-owned fire and retain the legacy aggregate as output only. */
  private registerFireEffect(effect: StaticFireEffect): void {
    // Direct scene-kit probes may build one fire without a resident slab. The
    // production build path always has an owner; keep this compatibility seam
    // isolated from scene ownership rather than fabricating a floor runtime.
    this.currentResidentFloor?.registerFire(effect);
    this.fireEffects.push(effect);
  }

  private get ceilingBiomeSprites(): StaticCeilingBiomeSprite[] {
    return this.handles.ceilingBiomeSprites;
  }

  private registerCeilingBiomeSprite(sprite: StaticCeilingBiomeSprite): void {
    this.requireCurrentResidentFloor(
      "Ceiling biome sprite registration",
    ).registerCeilingBiomeSprite(sprite);
    this.ceilingBiomeSprites.push(sprite);
  }

  private get exitPosition(): THREE.Vector3 {
    return this.handles.exitPosition;
  }

  private get gateRoot(): THREE.Group | null {
    return this.handles.gateRoot;
  }

  private set gateRoot(value: THREE.Group | null) {
    this.handles.gateRoot = value;
  }

  private get gateBeam(): THREE.Mesh | null {
    return this.handles.gateBeam;
  }

  private set gateBeam(value: THREE.Mesh | null) {
    this.handles.gateBeam = value;
  }

  private get keyBeams(): THREE.Mesh[] {
    return this.handles.keyBeams;
  }

  private registerKeyBeam(beam: THREE.Mesh): void {
    this.requireCurrentResidentFloor("Key beam registration").registerKeyBeam(beam);
    this.keyBeams.push(beam);
  }

  private get ambientBeams(): THREE.Object3D[] {
    return this.handles.ambientBeams;
  }

  private registerAmbientBeam(beam: THREE.Object3D): void {
    this.requireCurrentResidentFloor("Ambient beam registration").registerAmbientBeam(beam);
    this.ambientBeams.push(beam);
  }

  /**
   * Build one minimap layer while actor positions are still resident-local.
   * Rebinding later swaps this object; it never projects every floor again.
   */
  private cacheResidentMinimapProjection(
    dungeon: DungeonData,
    runtime: ResidentFloorRuntimeOwner,
  ): void {
    const toCell = (position: THREE.Vector3Like): GridCell =>
      worldToGrid(dungeon, { x: position.x, z: position.z }, this.tileSize);
    const pickups: ResidentMinimapPickupBinding[] = runtime.pickups.map((pickup) => ({
      source: pickup,
      cell: toCell(pickup.object.position),
    }));
    runtime.setMinimapProjection(
      createResidentMinimapProjection({
        doors: runtime.doors.map((door) => toCell(door.root.position)),
        fires: runtime.fires.map((fire) => toCell(fire.root.position)),
        hazards: runtime.hazardTileSystem?.placements.map((hazard) => ({ ...hazard.cell })) ?? [],
        pickups,
        spawn: { ...dungeon.spawn },
      }),
    );
  }

  private addArchitecture(
    dungeon: DungeonData,
    floorCells: readonly GridCell[],
    wallCells: readonly GridCell[],
    soot: WallSoot,
  ) {
    return buildResidentShell(
      {
        soot,
        mood: this.activeMood.id,
        tileSize: this.tileSize,
        wallHeight: this.wallHeight,
        surfaceMaterials: this.surfaceMaterials,
        stone: this.materials.stone,
        add: (batch, key) => {
          this.finalizeSpatialInstancedBatch(batch, key, "structure");
          this.add(batch);
        },
      },
      dungeon,
      floorCells,
      wallCells,
    );
  }

  private addMapSurfaces(dungeon: DungeonData, runtime: ResidentFloorRuntimeOwner): void {
    const size = dungeon.width * dungeon.height;
    let liquids: LiquidMasks | undefined;
    for (const cell of dungeon.decoration ?? []) {
      // Reserve before hazards, wall fixtures and loot.
      this.reserveObjectCell(cell);
      if (cell.kind !== "pool" && cell.kind !== "lake") continue;
      liquids ??= { pools: new Uint8Array(size), lakes: new Uint8Array(size) };
      const mask = cell.kind === "pool" ? liquids.pools : liquids.lakes;
      mask[cell.y * dungeon.width + cell.x] = 1;
    }
    if (!liquids) return;
    const kit = createLiquidSectionKit(
      dungeon,
      liquids,
      this.surfaceMaterials.corridor.floor,
      this.tileSize,
      this.textureSink,
      this.activeMood.id,
      this.surfaceMaterials.corridor.wall.map,
    );
    if (kit) {
      runtime.setLiquidKit(kit);
      this.add(kit.root);
    }
  }

  private registerDoor(
    door: THREE.Group,
    position: DoorwayPlacement,
    circuit: DungeonData["options"]["circuit"],
    outside: GridCell,
  ): void {
    const left = door.getObjectByName("Door leaf hinge");
    const right = door.getObjectByName("Right door leaf hinge");
    if (!(left instanceof THREE.Group) || !(right instanceof THREE.Group)) return;
    door.position.set(position.x, 0, position.z);
    door.rotation.y = position.rotation;
    const runtime = this.requireCurrentResidentFloor("Door registration");
    const open = !!circuit;
    const actor: StaticDoorActor = {
      root: door,
      left,
      right,
      openness: open ? 1 : 0,
      targetOpen: open,
      runtimeBatch: null,
    };
    if (open) {
      if (circuit === "campaign" && this.activeMood.id === "ancient") {
        // The campaign leaves never swing shut. Hang them just clear of the
        // stone reveal (0.34 m plus the hinge lip), room-side if a sconce
        // already occupies the corridor. Keep the centre of the tile walkable.
        const side = this.isObjectOccupiedCell(outside) ? 1 : -1;
        door.updateWorldMatrix(false, false);
        for (const leaf of [left, right]) {
          const angle = side * Math.sign(leaf.position.x) * (Math.PI / 2);
          leaf.position.z = side * 0.38;
          leaf.userData.openRotation = angle;
          leaf.userData.socket.limit = angle < 0 ? [angle, 0] : [0, angle];
          leaf.rotation.y = angle;
          const { min, max } = this.runtimeBoundsScratch.setFromObject(leaf);
          this.addSolidColliders({
            minX: min.x,
            maxX: max.x,
            minY: min.y,
            maxY: max.y,
            minZ: min.z,
            maxZ: max.z,
            doorLeaf: true,
          });
        }
      } else {
        left.rotation.y = left.userData.openRotation;
        right.rotation.y = right.userData.openRotation;
      }
      door.userData.passable = true;
      door.userData.closed = false;
    }
    runtime.registerDoor(actor);
    this.doors.push(actor);
    const pending = this.pendingDoorActorsByRuntime.get(runtime);
    if (!pending) throw new Error("Door registration requires a pending resident batch.");
    pending.push(actor);
    this.add(door);
  }

  // These roles are also used by pickups and the gate. Keep their shared
  // finishes intact and bind room bounce only to the architectural batches.
  private litProp<T extends THREE.Material>(
    source: T,
    chest = false,
    surface:
      | "fittings"
      | "ice"
      | "pendant"
      | "display"
      | "enamel"
      | "hardware"
      | undefined = undefined,
  ): T {
    if (
      !this.lightGrid ||
      !(source instanceof THREE.MeshStandardMaterial) ||
      (source.emissiveIntensity >= 1 && !source.emissiveMap && source.emissive.getHex() !== 0)
    )
      return source;
    // Apply the same near-torch response to stone, furniture and loose pieces
    // after the grid material has copied the maps.
    const key = (chest ? "chest" : (surface ?? "")) + source.uuid;
    let lit = this.litProps.get(key);
    if (!lit) {
      const finish = lightRoomProp(source, this.lightGrid, true, chest);
      // The varnished oak is much paler than the structural wood. Keep
      // the iron cool and the grain visible in the warm core of the beam.
      if (source === livery) {
        finish.color.setRGB(0.47, 0.61, 0.75);
        softenCloseLight(finish, new THREE.Uniform(0.38));
      } else softenCloseLight(finish);
      finish.fog = true;
      if (chest) {
        finish.roughness = Math.max(0.66, finish.roughness);
        finish.metalness = Math.min(0.48, finish.metalness);
        // Keep the grain and worn edges legible when the hand torch crosses the rim.
        if (source.map && !source.userData.chestHasp) {
          finish.emissiveMap = source.map;
          finish.emissive.setRGB(0.19, 0.14, 0.1);
          finish.emissiveIntensity = 0.62;
        }
      }
      lit = finish;
      // Local model previews bake in white fill to show the grain. In play
      // the room grid supplies it, including on suspended roots and cloth.
      if (!chest && source.userData.indirectFill !== undefined && "emissiveIntensity" in lit)
        lit.emissiveIntensity = 0;
      // The biome tint and the baked oak colour otherwise multiply down
      // to a nearly solid silhouette. Retain the grain through the bounce.
      if (source.map && source.userData.baseDungeonColor !== undefined) {
        finish.color.lerp(new THREE.Color(0xffffff), 0.26);
        finish.normalScale.multiplyScalar(1.24);
        finish.roughness = Math.max(0.68, finish.roughness);
      }
      if (chest) weatherChest(finish, source, this.materials, this.activeMood);
      if (source.userData.excavated) {
        finish.color.multiply(
          new THREE.Color(this.activeMood.surfaceTint).lerp(new THREE.Color(0xffffff), 0.44),
        );
      }
      // The grid samples the floor. Keep some cool reflected colour on
      // the upper ironwork and on the dark side of the furniture.
      if (
        (surface === "pendant" || surface === "display" || surface === "enamel") &&
        source.map &&
        (source.emissiveIntensity < 0.8 || source.emissive.getHex() === 0)
      ) {
        finish.emissiveMap = source.map;
        finish.emissive.setRGB(0.29, 0.31, 0.35);
        finish.emissiveIntensity = surface === "pendant" ? 1.7 : 0.88;
        if (surface === "pendant" && source === livery) {
          // Keep only a trace of cool bounce on the iron. Direct light
          // catches the battered edges and leaves the lower faces dark.
          finish.vertexColors = true;
          finish.color.setRGB(0.54, 0.61, 0.69);
          finish.normalScale.setScalar(1.28);
          finish.emissiveIntensity = 0.18;
        }
        if (surface === "pendant" && source.userData.materialRole === "readable-root-bark") {
          finish.emissive.setRGB(0.32, 0.39, 0.34);
          finish.emissiveIntensity = 2.1;
          finish.normalScale.setScalar(1.2);
        }
        if (surface === "enamel") {
          finish.vertexColors = true;
          finish.color.setRGB(1, 1, 1);
          finish.emissiveIntensity = 0.78;
        }
      }
      if (surface === "display" && source === carvedOak) {
        finish.vertexColors = true;
        finish.emissive.setRGB(0.13, 0.15, 0.18);
        finish.normalScale.setScalar(0.98);
      }
      if (surface === "ice") {
        finish.vertexColors = true;
        finish.transparent = true;
        finish.side = THREE.DoubleSide;
        finish.emissiveIntensity = 0;
        finish.color.setRGB(0.56, 0.54, 0.48);
        finish.roughness = 0.36;
        finish.normalScale.setScalar(0.4);
      }
      if (surface === "fittings") {
        finish.vertexColors = true;
        finish.emissiveMap = finish.map;
        if (source === this.materials.ice) {
          finish.emissive.setRGB(0.012, 0.025, 0.035);
          finish.roughness = 0.31;
        } else if (
          source === livery ||
          source === this.materials.cloth ||
          (this.activeMood.id === "backrooms" && source === this.materials.wood)
        )
          finish.emissive.setRGB(0.18, 0.17, 0.16);
        else finish.emissive.setRGB(0.063, 0.054, 0.042);
        finish.emissiveIntensity = 1;
      }
      if (surface === "hardware") {
        finish.color.setRGB(0.36, 0.35, 0.34);
        finish.emissive.setRGB(0.14, 0.13, 0.12);
        finish.emissiveIntensity = 0.16;
        finish.roughness = 0.88;
        finish.metalness = 0.52;
      }
      lit.userData.sharedDungeonMaterial = true;
      this.litProps.set(key, lit);
    }
    return lit as T;
  }

  private createDoorAppearance() {
    if (this.activeMood.id === "ancient")
      return {
        ancient: true,
        style: "dungeon" as const,
        curvedArch: true,
        frameMaterial: this.surfaceMaterials.corridor.wall,
      };
    const profile = getBiomeDecorationProfile(this.activeMood.id);
    const doorSurface = this.assets.biomeDoorSurface?.(this.activeMood.id) ?? {
      albedo: this.assets.biomeDoor(this.activeMood.id),
      normal: null,
      roughness: null,
      metalness: null,
    };
    const leafMaterial = getDungeonMaterialVariant(
      this.materials.wood,
      `door-leaf:${this.activeMood.id}:${profile.doorRoughness}`,
      (material) => {
        // Door plates replace wood role maps completely (albedo + PBR stack).
        material.map = doorSurface.albedo;
        material.normalMap = doorSurface.normal;
        material.roughnessMap = doorSurface.roughness;
        material.metalnessMap = doorSurface.metalness;
        material.bumpMap = null;
        material.aoMap = doorSurface.roughness;
        material.aoMapIntensity = 0.64;
        // A dim reflected lantern tint keeps the opening legible past the beam.
        material.emissiveMap = doorSurface.albedo;
        material.emissive.setHex(this.activeMood.lanternColor);
        material.emissiveIntensity = 0.19;
        material.normalScale.setScalar(this.activeMood.id === "backrooms" ? 2.8 : 0.72);
        material.color.setHex(this.activeMood.id === "obsidian" ? 0x686b72 : 0xffffff);
        if (this.activeMood.id === "backrooms") material.color.multiplyScalar(0.46);
        material.roughness = doorSurface.roughness ? 1 : profile.doorRoughness;
        // Deep red keeps one channel of the plate, so its pale stripes read as muscle.
        // Without the oak base, litProp does not mix white back into the tint.
        if (this.activeMood.id === "inferno") {
          delete material.userData.baseDungeonColor;
          material.color.setHex(0x8e1a14);
          material.emissive.setHex(0x8e1a14);
          material.emissiveIntensity = 0.12;
          material.roughness = 0.42;
        }
        material.metalness = doorSurface.metalness
          ? 1
          : this.activeMood.id === "iron"
            ? 0.42
            : 0.03;
        material.envMapIntensity = this.activeMood.id === "iron" ? 0.78 : 0.34;
        material.userData.sharedDungeonMaterial = false;
        material.userData.doorLeaf = true;
      },
    );
    return {
      ancient: true,
      biomeFinish: true,
      style: "dungeon" as const,
      curvedArch: true,
      frameMaterial: this.surfaceMaterials.corridor.wall,
      surroundMaterial: this.materials.stone,
      leafMaterial,
    };
  }

  private staticMaterialKey(material: THREE.Material): string {
    for (const [role, candidate] of Object.entries(this.materials)) {
      if (candidate === material) return `role:${role}`;
    }
    for (const [theme, surfaces] of Object.entries(this.surfaceMaterials)) {
      for (const [surface, candidate] of Object.entries(surfaces)) {
        if (candidate === material) return `surface:${theme}:${surface}`;
      }
    }
    const variantKey = material.userData.variantKey;
    if (typeof variantKey === "string") {
      const separator = variantKey.indexOf("::");
      return `variant:${separator >= 0 ? variantKey.slice(separator + 2) : variantKey}`;
    }
    const standard = material as THREE.MeshStandardMaterial;
    const color = standard.color instanceof THREE.Color ? standard.color.getHexString() : "none";
    return [
      "material",
      material.type,
      material.name || "unnamed",
      color,
      Number.isFinite(standard.roughness) ? standard.roughness.toFixed(4) : "na",
      Number.isFinite(standard.metalness) ? standard.metalness.toFixed(4) : "na",
      material.transparent ? "transparent" : "opaque",
    ].join(":");
  }

  private runtimeChestCatalogKey(): string {
    if (this.activeMood.id === "ancient")
      return "rigid-prop/v2:family:chest:topology:ancient-oak-v3:bake:normalized";
    return "rigid-prop/v2:family:chest:topology:image-sculpted-iron-bound-treasure-chest-v5:bake:normalized";
  }

  private registerRuntimeDoorTemplateGeometry(template: THREE.Object3D): void {
    template.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        this.runtimeDoorTemplateGeometries.add(object.geometry);
      }
    });
  }

  private disposeRuntimeDoorTemplates(): void {
    for (const geometry of this.runtimeDoorTemplateGeometries) geometry.dispose();
    this.runtimeDoorTemplateGeometries.clear();
    this.runtimeDoorTemplates.clear();
  }

  private createRuntimeDoor(width: number): THREE.Group {
    const appearance = this.createDoorAppearance();
    const topology = [
      "ancient-arch/v1",
      `style:${appearance.style}`,
      `curved:${Number(appearance.curvedArch)}`,
      `width:${width.toFixed(4)}`,
      `height:${this.wallHeight.toFixed(4)}`,
      "opening:2.3500",
      "depth:0.4200",
    ].join(":");
    const key = `${this.activeMood.id}:${topology}`;
    let template = this.runtimeDoorTemplates.get(key);
    if (!template) {
      template = createDungeonDoor(this.materials, width, this.wallHeight, appearance);
      template.traverse((part) => {
        if (part instanceof THREE.Mesh && part.material !== appearance.frameMaterial)
          part.material = this.litProp(part.material);
      });
      // Living lips cover both faces. Only a thin core of the masonry stays inside.
      if (this.activeMood.id === "inferno")
        template.getObjectByName("Joined stone door frame")!.scale.z = 0.2;
      template.userData.staticDoorFrameTopology = topology;
      this.registerRuntimeDoorTemplateGeometry(template);
      this.runtimeDoorTemplates.set(key, template);
    }
    return template.clone(true);
  }

  private *addDoorsAndRoomProps(
    dungeon: DungeonData,
    floorBuild?: FloorBuildContext,
    floorPlan?: ResidentDungeonFloorPlan,
  ): Generator<void> {
    const session = this.createRoomBuildSession(dungeon, floorBuild, floorPlan);
    for (const room of dungeon.rooms) {
      session.dressRoom(room);
      yield;
    }
    session.commit();
  }

  private createRoomBuildSession(
    dungeon: DungeonData,
    floorBuild?: FloorBuildContext,
    floorPlan?: ResidentDungeonFloorPlan,
  ): {
    dressRoom(room: DungeonRoom): void;
    commit(): void;
  } {
    const occupancy = floorBuild?.occupancy ?? this.activeFloorOccupancy;
    if (!occupancy) throw new Error("Room construction requires an active floor occupancy grid.");
    const byRoom = new Map<number, Decoration[]>();
    for (const item of dungeon.decoration ?? []) {
      if (item.kind === "pool" || item.kind === "lake" || item.kind === "chest") continue;
      const entries = byRoom.get(item.roomId) ?? [];
      entries.push(item);
      byRoom.set(item.roomId, entries);
    }
    const doorwaysByRoom = new Map<number, DungeonDoorway[]>();
    for (const doorway of floorPlan?.doorways ?? dungeon.topology?.doorways ?? []) {
      const roomDoorways = doorwaysByRoom.get(doorway.roomId) ?? [];
      roomDoorways.push(doorway);
      doorwaysByRoom.set(doorway.roomId, roomDoorways);
    }
    const placements = new Map<
      string,
      Array<{ kind: string; cell: GridCell; matrix: THREE.Matrix4 }>
    >();
    const rails = new Map<GridCell, THREE.Matrix4>();
    let iceIndex = 0,
      bannerIndex = 0;
    const classicWallArtPlacements = new Map<
      number,
      Array<{ cell: GridCell; matrix: THREE.Matrix4 }>
    >();
    const plannedWallArtByRoom = new Map(
      (floorPlan?.roomWallArt ?? []).map((placement) => [placement.roomId, placement]),
    );

    const dressRoom = (room: DungeonRoom): void => {
      const wallSeats = this.getRoomWallSeats(dungeon, room);
      const candidates = doorwaysByRoom.get(room.id) ?? [];
      for (const doorway of candidates) {
        // A one-tile arch needs masonry on both sides. Leave the full width
        // of the gate approach, bridge and nave open.
        if (dungeon.options.circuit === "campaign") {
          const { outside, outDx, outDy } = doorway;
          if (
            dungeon.grid[outside.y + outDx]?.[outside.x + outDy] ||
            dungeon.grid[outside.y - outDx]?.[outside.x - outDy]
          )
            continue;
        }
        if ((occupancy.getMask(doorway.cell.x, doorway.cell.y) & FloorOccupancyBit.Object) !== 0) {
          continue;
        }
        const cellWorld = gridToWorld(dungeon, doorway.cell, this.tileSize);
        const placement = doorwayPlacement(cellWorld, doorway.outDx, doorway.outDy, this.tileSize);
        // Slightly wider than one tile so posts bite into the side masonry.
        const door = this.createRuntimeDoor(this.tileSize * 1.12);
        door.userData.roomId = room.id;
        door.userData.edgeIndex = doorway.edgeIndex;
        door.userData.connectedRoomId = doorway.connectedRoomId;
        // Open arches keep the locked gate and shrines in view from the junctions.
        this.registerDoor(door, placement, dungeon.options.circuit, doorway.outside);
        occupancy.mark(doorway.cell.x, doorway.cell.y, FloorOccupancyBit.Object);
        this.stats.props += 1;
      }

      const hangsArt =
        this.activeMood.id !== "inferno" &&
        room.role !== "entrance" &&
        room.width >= 5 &&
        room.height >= 5;
      if (hangsArt && room.id % 2 === 0) {
        // Paintings share a shallow real frame and one instanced batch per map.
        const plannedWall = plannedWallArtByRoom.get(room.id);
        const north = { x: room.center.x, y: room.y - 1 };
        const south = { x: room.center.x, y: room.y + room.height };
        const west = { x: room.x - 1, y: room.center.y };
        const wall = plannedWall
          ? {
              cell: plannedWall.wall,
              angle: plannedWall.angle,
              offsetX: plannedWall.angle === Math.PI / 2 ? this.tileSize * 0.505 : 0,
              offsetZ:
                plannedWall.angle === 0
                  ? this.tileSize * 0.505
                  : plannedWall.angle === Math.PI
                    ? -this.tileSize * 0.505
                    : 0,
            }
          : dungeon.grid[north.y]?.[north.x] === WALL
            ? {
                cell: north,
                angle: 0,
                offsetX: 0,
                offsetZ: this.tileSize * 0.505,
              }
            : dungeon.grid[south.y]?.[south.x] === WALL
              ? {
                  cell: south,
                  angle: Math.PI,
                  offsetX: 0,
                  offsetZ: -this.tileSize * 0.505,
                }
              : dungeon.grid[west.y]?.[west.x] === WALL
                ? {
                    cell: west,
                    angle: Math.PI / 2,
                    offsetX: this.tileSize * 0.505,
                    offsetZ: 0,
                  }
                : null;
        if (wall) {
          const position = gridToWorld(dungeon, wall.cell, this.tileSize);
          this.tempEuler.set(0, wall.angle, 0, "YXZ");
          this.tempQuaternion.setFromEuler(this.tempEuler);
          const artMatrix = new THREE.Matrix4().compose(
            new THREE.Vector3(position.x + wall.offsetX, 1.89, position.z + wall.offsetZ),
            this.tempQuaternion.clone(),
            new THREE.Vector3(0.74, 0.74, 1),
          );
          const mapIndex = plannedWall?.mapIndex ?? Math.abs(room.id) % 4;
          const artEntries = classicWallArtPlacements.get(mapIndex) ?? [];
          artEntries.push({ cell: wall.cell, matrix: artMatrix });
          classicWallArtPlacements.set(mapIndex, artEntries);
          for (const seat of wallSeats) {
            if (
              seat.cell.x - seat.intoDx === wall.cell.x &&
              seat.cell.y - seat.intoDy === wall.cell.y
            ) {
              this.reserveWallObjectCell(seat.cell);
            }
          }
          this.stats.props += 1;
        }
      }
      for (const cell of byRoom.get(room.id) ?? []) {
        const { kind, rot } = cell;
        // Molten's open rack seats carry low salvage in the floor batch.
        if (this.activeMood.id === "molten" && kind === "weapon-rack") continue;
        const p = gridToWorld(dungeon, cell, this.tileSize);
        const position = new THREE.Vector3(p.x, 0, p.z);
        let yaw = rot;
        let support: GridCell | undefined;
        if (kind === "banner" && dungeon.options.circuit === "campaign") {
          const side = Math.sign(cell.x - room.center.x);
          const x = cell.x + side;
          support = byRoom
            .get(room.id)
            ?.find((other) => other.kind === "pillar" && other.x === x && other.y === cell.y);
          // A narrow room can end before the post. Use its wall, but
          // never suspend a standard in a passage cleared for traversal.
          if (!support) {
            if (dungeon.grid[cell.y]?.[x]) continue;
            position.x += side * (this.tileSize * 0.5 - 0.17);
          }
          position.y = 0.41;
          yaw = (-side * Math.PI) / 2;
        }
        this.stats.props += 1;
        if (kind === "campfire") {
          this.addCampfire(position, rot, room.id);
          this.queueStaticContactShadowPlacement({ ...p, width: 1.4, depth: 1.4 });
          continue;
        }
        const furniture = kind === "bookshelf" || kind === "ossuary-cabinet";
        const service =
          kind === "pillar" &&
          (this.activeMood.id === "iron" || this.activeMood.id === "backrooms");
        const office = this.activeMood.id === "backrooms" && (furniture || kind === "high-chair");
        const fluted = this.activeMood.id === "obsidian" && kind === "pillar";
        const ice = kind === "shardIce";
        const variant = iceIndex % 4;
        if (ice) iceIndex++;
        const grimCoffin = this.activeMood.id === "grim" && (kind === "coffin" || kind === "sarco");
        const memorial = kind === "pillar" && this.activeMood.id === "grim";
        const broken = memorial && room.role === "exit" && cell.y < room.center.y;
        const pier =
          kind === "pillar" &&
          ["ancient", "molten", "frost", "ash", "verdant"].includes(this.activeMood.id);
        // Opposite posts used to show the same device. Alternate along
        // both axes without changing the rail or its support.
        const badge =
          kind !== "banner"
            ? undefined
            : this.activeMood.id === "backrooms"
              ? 2
              : dungeon.options.circuit === "campaign"
                ? (dungeon.seedHash +
                    Number(cell.x < room.center.x) +
                    Number(cell.y < room.center.y)) &
                  1
                : (bannerIndex++ + dungeon.seedHash) & 1;
        // The biome belongs in the cache key, not the shared pillar family name.
        const shape =
          badge !== undefined
            ? "banner" + badge
            : ice
              ? kind + variant
              : broken
                ? "broken-pier"
                : kind;
        const key = `${this.activeMood.id}:${shape}`;
        let prop = this.mapProps.get(key);
        if (!prop) {
          const template = office
            ? officeModel(
                this.materials,
                kind === "bookshelf" ? 1 : 0,
                kind === "high-chair" ? "chair" : "archive",
              )
            : memorial
              ? grimPillar(broken)
              : service
                ? serviceColumn(
                    this.materials,
                    this.activeMood.id === "backrooms",
                    this.wallHeight,
                    this.surfaceMaterials.corridor.wall,
                  )
                : furniture
                  ? ancientFurniture(kind)
                  : (reclaimed(fluted ? "obsidian-pillar" : kind, grimCoffin, this.activeMood.id) ??
                    createRoomProp(
                      badge !== undefined
                        ? { ...cell, v: badge }
                        : ice
                          ? { ...cell, v: variant }
                          : cell,
                      this.materials,
                      this.textureSink,
                    ));
          if (!template) throw new Error(`Missing map prop ${kind}`);
          if (office) paintArchive(template);
          else if (furniture) bindArchive(template, kind === "bookshelf", this.activeMood.id);
          if (fluted) template.add(mineralCrown(this.materials.stone));
          try {
            const batches = createStaticPropTemplateBatches(template, {
              resourceCatalog: this.resourceCatalog,
              catalogKey:
                office || furniture || service || fluted || memorial || grimCoffin || pier
                  ? key
                  : `map-prop/v1:${shape}`,
              materialKey: (material) => this.staticMaterialKey(material),
              resourceType: "map-prop-batch-geometry/v1",
            });
            // Measure each baked mesh once. A rotated leg's local box can
            // extend below the actual sole and leave the table floating.
            const bounds = new THREE.Box3();
            for (const { geometry, material } of batches) {
              // Map batching strips the vertex tint used by loose salvage.
              // Bake the shaded foot back onto the finished, joined geometry.
              if (material === salvageMaterial && !geometry.hasAttribute("color")) {
                const p = geometry.getAttribute("position");
                const colors = new Float32Array(p.count * 3);
                const tint = pier ? pierFinish(this.activeMood.id) : undefined;
                for (let i = 0; i < p.count; i++) {
                  const gain = 0.48 + 0.74 * THREE.MathUtils.smoothstep(p.getY(i), 0, 0.34);
                  if (tint) {
                    colors[i * 3] = tint.r * gain;
                    colors[i * 3 + 1] = tint.g * gain;
                    colors[i * 3 + 2] = tint.b * gain;
                  } else colors.fill(gain, i * 3, i * 3 + 3);
                }
                geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
              }
              if (!geometry.boundingBox) geometry.computeBoundingBox();
              bounds.union(geometry.boundingBox!);
            }
            prop = { bounds, batches };
            if (furniture && !office) fitAncientFootprint(prop.bounds, kind);
            this.mapProps.set(key, prop);
          } finally {
            disposeTemplateGeometries(template);
          }
        }
        const scale =
          office || furniture || service
            ? 1
            : dungeon.options.circuit === "campaign" && kind === "banner"
              ? 1.12
              : getRoomPropScale(cell);
        // Snap feet to the floor, preserving intentional offsets on decals,
        // banners and ceiling mounts.
        if (ice) position.y = -0.048;
        else if (prop.bounds.min.y < 0.005) position.y -= prop.bounds.min.y * scale;
        let seatCell: GridCell = cell;
        let fallen = false;
        if (
          dungeon.options.circuit === "campaign" &&
          (kind === "bookshelf" || kind === "ossuary-cabinet")
        ) {
          // Keep the planned quadrant, but put the back against masonry.
          let best = Infinity;
          for (const seat of wallSeats) {
            const c = seat.cell;
            const own = cell.x === c.x && cell.y === c.y;
            if (
              isProtectedTraversalCell(dungeon, c) ||
              occupancy.hasAny(
                c.x,
                c.y,
                FloorOccupancyBit.Objective |
                  FloorOccupancyBit.Hazard |
                  FloorOccupancyBit.Solid |
                  FloorOccupancyBit.WallDecoration |
                  (own ? 0 : FloorOccupancyBit.Object),
              )
            )
              continue;
            const cost = (cell.x - c.x) ** 2 + (cell.y - c.y) ** 2;
            if (cost >= best) continue;
            best = cost;
            seatCell = c;
            const world = gridToWorld(dungeon, c, this.tileSize);
            const delta = wallHugWorldOffset(
              seat.intoDx,
              seat.intoDy,
              this.tileSize,
              -prop.bounds.min.z * scale + 0.016,
            );
            position.x = world.x + delta.x;
            position.z = world.z + delta.z;
            yaw = facingRotation(seat.intoDx, seat.intoDy);
          }
          fallen = !Number.isFinite(best);
          if (!fallen) {
            // Free the original reservation for loot and enemy spawns.
            if (
              (cell.x !== seatCell.x || cell.y !== seatCell.y) &&
              occupancy.getMask(cell.x, cell.y) === FloorOccupancyBit.Object &&
              !dungeon.decoration?.some(
                (other) => other !== cell && other.x === cell.x && other.y === cell.y,
              )
            ) {
              this.handles.objectOccupiedCells.delete(`${cell.x},${cell.y}`);
              occupancy.unmark(cell.x, cell.y, FloorOccupancyBit.Object);
            }
            this.reserveWallObjectCell(seatCell);
          }
        }
        const matrix = new THREE.Matrix4()
          .makeRotationY(yaw)
          .scale(new THREE.Vector3(scale, scale, scale))
          .setPosition(position);
        // Preserve the authored socket and yaw. The final scaled matrix
        // also sets the solid bounds used by the player.
        if (kind === "pillar" && room.role === "exit") {
          const diagonal = (cell.x - room.center.x) * (cell.y - room.center.y);
          if (fluted && diagonal < 0) matrix.scale(new THREE.Vector3(0.95, 0.84, 1));
          if (this.activeMood.id === "iron" && diagonal > 0)
            matrix.scale(new THREE.Vector3(0.77, 1, 1));
        }
        if (fallen) {
          // A full wall leaves only floor space. Rest the cabinet on its
          // back, centred in its planned cell with the doors facing up.
          matrix
            .makeRotationY((Math.round(yaw / (Math.PI / 2)) * Math.PI) / 2)
            .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
            .scale(new THREE.Vector3(scale, scale, scale));
          const box = prop.bounds.clone().applyMatrix4(matrix);
          matrix.setPosition(
            p.x - (box.max.x + box.min.x) / 2,
            -box.min.y,
            p.z - (box.max.z + box.min.z) / 2,
          );
        }
        if (support) rails.set(support, matrix);
        const entries = placements.get(shape) ?? [];
        entries.push({ kind, cell: seatCell, matrix });
        placements.set(shape, entries);
        if (
          office ||
          kind === "pillar" ||
          kind === "grave" ||
          kind === "sarco" ||
          (dungeon.options.circuit === "campaign" &&
            ["bench", "bookshelf", "ossuary-cabinet"].includes(kind))
        ) {
          this.registerSolidBounds(prop.bounds.clone().applyMatrix4(matrix), {
            x: seatCell.x,
            y: seatCell.y,
          });
        } else if (prop.bounds.max.y > 0.14 && prop.bounds.min.y < 0.15) {
          const size = prop.bounds.clone().applyMatrix4(matrix).getSize(new THREE.Vector3());
          this.queueStaticContactShadowPlacement({ ...p, width: size.x, depth: size.z });
        }
      }
    };

    const commit = (): void => {
      const wallSpriteRoughness =
        this.activeMood.id === "iron"
          ? 0.94
          : getBiomeDecorationProfile(this.activeMood.id).doorRoughness + 0.04;
      const backroomsWallArtSlots = [4, 5, 4, 0] as const;
      for (const [mapIndex, artEntries] of classicWallArtPlacements) {
        if (this.activeMood.id === "backrooms") {
          const officeSlot = backroomsWallArtSlots[mapIndex % backroomsWallArtSlots.length]!;
          const catalog = biomeSpriteDecorCatalog("backrooms");
          const atlas = this.assets.biomeSpriteDecorAtlas("backrooms");
          const artGeometry = this.resourceCatalog.borrowGeometry(
            `rigid-prop/v2:family:backrooms-wall-art:slot:${officeSlot}:size:2.1000`,
            () => {
              const g = fittingGeometry("backrooms", officeSlot, 2.1);
              applyBiomeDecorAtlasUv(g, officeSlot);
              return g;
            },
            "classic-wall-art-geometry/v2",
          );
          const material = this.getBiomeWallDecalMaterial(
            atlas,
            catalog.runtime.occlusion.alphaTest,
          );
          for (const [chunkKey, chunkEntries] of groupBySpatialChunk(
            artEntries,
            (entry) => entry.cell,
          )) {
            const batch = new THREE.InstancedMesh(artGeometry, material, chunkEntries.length);
            batch.name = `Room wall artwork ${mapIndex + 1} chunk ${chunkKey}`;
            batch.castShadow = false;
            batch.receiveShadow = true;
            batch.userData.distanceLod = "disabled";
            chunkEntries.forEach((entry, index) => batch.setMatrixAt(index, entry.matrix));
            batch.instanceMatrix.needsUpdate = true;
            this.finalizeSpatialInstancedBatch(batch, chunkKey, "dressing");
            this.add(batch);
          }
          continue;
        }
        const subject = gallerySubject(this.activeMood.id, mapIndex);
        const artGeometry = this.resourceCatalog.borrowGeometry(
          `rigid-prop/v2:family:classic-wall-art:topology:relief:${subject}:width:2.3000:height:2.3000`,
          () => galleryRelief(subject),
          "classic-wall-art-geometry/v2",
        );
        const material = createWallSpriteMaterial(
          this.assets.wallArtPbr(subject),
          this.activeMood,
          wallSpriteRoughness,
        );
        material.normalScale.setScalar(1.12);
        material.emissiveMap = material.map;
        material.emissive.setRGB(0.11, 0.105, 0.1);
        material.opacity = 1;
        material.color.multiplyScalar(this.activeMood.id === "iron" ? 0.72 : 0.86);
        if (this.lightGrid) lightRoomProp(material, this.lightGrid, false);
        softenCloseLight(material, new THREE.Uniform(0.34));
        for (const [chunkKey, chunkEntries] of groupBySpatialChunk(
          artEntries,
          (entry) => entry.cell,
        )) {
          const batch = new THREE.InstancedMesh(artGeometry, material, chunkEntries.length);
          batch.name = `Room wall artwork ${mapIndex + 1} chunk ${chunkKey}`;
          batch.castShadow = false;
          batch.receiveShadow = true;
          batch.userData.distanceLod = "disabled";
          chunkEntries.forEach((entry, index) => batch.setMatrixAt(index, entry.matrix));
          if (subject < 2)
            registerPainting(
              this.currentResidentFloor!.root,
              batch,
              subject === 0 ? "elder" : "doctor",
              2.3,
              2.3,
            );
          batch.instanceMatrix.needsUpdate = true;
          this.finalizeSpatialInstancedBatch(batch, chunkKey, "dressing");
          this.add(batch);
        }
      }

      // Room decorations can list the cloth before the matching pillar.
      for (const [shape, entries] of placements) {
        if (entries[0]!.kind !== "pillar") continue;
        const post = this.mapProps.get(`${this.activeMood.id}:${shape}`)!;
        for (const { cell, matrix } of entries) {
          const rail = rails.get(cell);
          if (rail) seatStandard(rail, matrix, post);
        }
      }
      for (const [kind, entries] of placements) {
        const model = entries[0]!.kind;
        const enamel =
          this.activeMood.id === "backrooms" &&
          ["ossuary-cabinet", "bookshelf", "high-chair"].includes(model);
        const display = [
          "banner",
          "bench",
          "grave",
          "ossuary-cabinet",
          "bookshelf",
          "weapon-rack",
          "urns",
          "high-chair",
          "debris",
        ].includes(model);
        const surface =
          model === "shardIce" ? "ice" : enamel ? "enamel" : display ? "display" : undefined;
        const templateBatches = this.mapProps.get(`${this.activeMood.id}:${kind}`)!.batches;
        for (const [chunkKey, chunkEntries] of groupBySpatialChunk(
          entries,
          (entry) => entry.cell,
        )) {
          for (const [partIndex, part] of templateBatches.entries()) {
            const batch = new THREE.InstancedMesh(
              part.geometry,
              Array.isArray(part.material)
                ? part.material.map((m) => this.litProp(m))
                : this.litProp(part.material, false, surface),
              chunkEntries.length,
            );
            // Keep the placement name stable across crest, ice and pier variants.
            batch.name = `Map ${model} chunk ${chunkKey} batch ${partIndex + 1}`;
            batch.castShadow = part.castShadow;
            batch.receiveShadow = part.receiveShadow;
            chunkEntries.forEach((entry, index) => batch.setMatrixAt(index, entry.matrix));
            if (model === "banner")
              this.currentResidentFloor!.fixedSceneEffects.hangings.register(
                batch,
                RAIL_HEIGHT,
                kind === "banner2" ? 8 : 5,
              );
            if (this.activeMood.id === "grim" && kind === "ossuary-cabinet") stainOssuaries(batch);
            registerSkulls(this.currentResidentFloor!.root, batch);
            batch.instanceMatrix.needsUpdate = true;
            this.finalizeSpatialInstancedBatch(batch, chunkKey, "dressing");
            this.add(batch);
          }
        }
      }
    };

    return { dressRoom, commit };
  }

  private chestRootMatrix(dungeon: DungeonData, cell: GridCell, rotation: number): THREE.Matrix4 {
    const position = gridToWorld(dungeon, cell, this.tileSize);
    const size = this.activeMood.id === "ancient" ? 1.04 : 0.95;
    return new THREE.Matrix4().compose(
      new THREE.Vector3(position.x, 0, position.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation),
      new THREE.Vector3(size, size, size),
    );
  }

  private addInteractiveChest(
    dungeon: DungeonData,
    cell: GridCell,
    rotation: number,
    rewardKind: ChestRewardKind,
    stableId?: string,
  ): void {
    const runtime = this.requireCurrentResidentFloor("Chest registration");
    const kit = this.createRuntimeChestKit();
    kit.root.name = `${rewardKind} chest ${cell.x},${cell.y}`;
    kit.root.userData.rewardKind = rewardKind;
    if (stableId) kit.root.userData.catalogKey = stableId;
    kit.root.userData.autoActivatesReward = chestRewardAutoActivates(rewardKind);
    this.chestRootMatrix(dungeon, cell, rotation).decompose(
      kit.root.position,
      kit.root.quaternion,
      kit.root.scale,
    );
    this.add(kit.root);
    kit.root.updateMatrix();
    this.registerSolidBounds(
      clearChestLanes(
        dungeon,
        cell,
        this.runtimeBoundsScratch
          .copy(this.runtimeChestTemplateBounds)
          .applyMatrix4(kit.root.matrix),
      ),
      { x: cell.x, y: cell.y },
      this.activeMood.id === "ancient",
    );

    const anchor = new THREE.Vector3(0, 0.91, 0.02);
    kit.root.localToWorld(anchor);
    (this.currentFloorRenderGroup ?? this.currentResidentFloor?.root)?.worldToLocal(anchor);
    const item = this.createRewardObject(rewardKind);
    if (rewardKind === "shotgun") {
      // This chest is its own stand. Keep the glow in the bowl, clear of the hinge.
      item.getObjectByName("Shotgun floor stand")?.removeFromParent();
      const gun = item.getObjectByName("Shotgun")!;
      gun.position.set(0.28, 0.86, 0.34);
    }
    preparePickupOpacity(item);
    item.name = `${rewardKind} reward from chest`;
    item.userData.floorIndex = runtime.floorIndex;
    if (stableId) item.userData.catalogKey = stableId;
    const rewardScale = this.rewardScaleForKind(rewardKind);
    const baseScale = new THREE.Vector3(rewardScale, rewardScale, rewardScale);
    // Clear the far edge of the open lid even from the hinge side.
    const baseY = anchor.y + 0.82;
    item.position.set(anchor.x, baseY - 0.34, anchor.z);
    // Keep the root and PointLights in the graph while dormant meshes stay out
    // of the render list until reveal.
    setPickupDormant(item, true);
    const reward: StaticPickupActor = {
      floorIndex: runtime.floorIndex,
      id: stableId ?? `${dungeon.seedHash}:floor:${runtime.floorIndex}:reward:${cell.x},${cell.y}`,
      kind: rewardKind,
      object: item,
      collected: false,
      collectTime: 0,
      collectOriginX: anchor.x,
      collectOriginY: baseY,
      collectOriginZ: anchor.z,
      available: false,
      revealTime: 0,
      baseY,
      baseScale,
      autoCollect: chestRewardAutoActivates(rewardKind),
    };
    this.attachRewardSignals(reward, rewardKind, item);
    runtime.registerPickup(reward);
    this.pickups.push(reward);
    const chest: StaticChestActor = {
      id: stableId ?? `${dungeon.seedHash}:floor:${runtime.floorIndex}:${cell.x},${cell.y}`,
      root: kit.root,
      lid: kit.lid,
      reward,
      opened: false,
      openness: 0,
      runtimeBatch: null,
    };
    runtime.registerChest(chest);
    this.chests.push(chest);
    const pending = this.pendingChestBatchesByRuntime.get(runtime);
    if (!pending) throw new Error("Chest registration requires a pending resident batch.");
    pending.push({ kit, chest });
    this.add(item);
    this.stats.props += 1;
  }

  /**
   * Clone the pre-merged chest instead of rebuilding its authored parts for every reward seat in a map.
   */
  private createRuntimeChestKit(): ChestKit {
    if (!this.runtimeChestTemplate) {
      this.runtimeChestTemplate =
        this.activeMood.id === "ancient" ? ancientChest() : createChest(this.materials);
      addChestHardware(this.runtimeChestTemplate, this.materials);
      batchChestForRuntime(this.runtimeChestTemplate, {
        geometryStrategy: this.runtimeModelBatchingGeometryStrategy,
        geometryKeyPrefix: this.runtimeChestCatalogKey(),
      });
      // The player's feet and enemy paths collide with the case, excluding handles and lid spikes.
      const halfWidth = this.activeMood.id === "ancient" ? 0.6 : 0.65;
      this.runtimeChestTemplateBounds.min.set(-halfWidth, 0, -0.41);
      this.runtimeChestTemplateBounds.max.set(halfWidth, 1, 0.42);
      const authoringRuntime = this.runtimeChestTemplate.root.userData.sculptRuntime as
        | Record<string, unknown>
        | undefined;
      if (authoringRuntime) {
        // These authoring maps point at the original mesh tree. Runtime uses the
        // preserved semantic groups and sockets directly, so cloning stale
        // Object3D references would add cost and expose the wrong nodes.
        delete authoringRuntime.nodes;
        delete authoringRuntime.meshes;
        delete authoringRuntime.sockets;
        delete authoringRuntime.parts;
      }
    }
    const root = this.runtimeChestTemplate.root.clone(true);
    const lid = root.getObjectByName(this.runtimeChestTemplate.lid.name);
    if (!(lid instanceof THREE.Group)) {
      throw new Error("Runtime chest template lost its lid hinge.");
    }
    return { root, lid };
  }

  /** Commit only source kits that share one resident-local coordinate frame. */
  private commitChestBatches(runtime: ResidentFloorRuntimeOwner): void {
    const pending = this.pendingChestBatchesByRuntime.get(runtime);
    if (!pending || pending.length === 0) return;
    const result = batchChestsForRuntime(
      pending.map(({ kit }) => kit),
      runtime.root,
      {
        geometryStrategy: this.runtimeModelBatchingGeometryStrategy,
        geometryKeyPrefix: this.runtimeChestCatalogKey(),
      },
    );
    result.root.traverse((o) => {
      if (o instanceof THREE.Mesh)
        o.material = Array.isArray(o.material)
          ? o.material.map((m: THREE.Material) => this.litProp(m, true))
          : this.litProp(o.material, true);
    });
    result.root.name = `Runtime chest floor ${runtime.floorIndex + 1} batches`;
    result.root.userData.floorIndex = runtime.floorIndex;
    result.root.userData.runtimeBatchOwner = "resident-chests";
    runtime.root.add(result.root);
    runtime.registerChestBatchRoot(result.root);
    result.handles.forEach((handle, index) => {
      const chest = pending[index]?.chest;
      if (chest) chest.runtimeBatch = handle;
    });
    pending.length = 0;
  }

  /** Commit only frame sources from one floor so no instance crosses a slab. */
  private commitDoorFrameBatches(runtime: ResidentFloorRuntimeOwner): void {
    const pending = this.pendingDoorActorsByRuntime.get(runtime);
    if (!pending || pending.length === 0) return;
    const result = batchDoorFramesForRuntime(pending, runtime.root, {
      geometryStrategy: this.runtimeModelBatchingGeometryStrategy,
      geometryKeyPrefix: "rigid-prop/v2:family:door-frame:bake:normalized",
      keyForDoor: (door) => String(door.root.userData.staticDoorFrameTopology ?? "unknown"),
    });
    result.root.name = `Runtime door frame floor ${runtime.floorIndex + 1} batches`;
    result.root.userData.floorIndex = runtime.floorIndex;
    result.root.userData.runtimeBatchOwner = "resident-door-frames";
    runtime.root.add(result.root);
    runtime.registerDoorBatchRoot(result.root);
    result.handles.forEach((handle, index) => {
      const door = pending[index];
      if (door) door.runtimeBatch = handle;
    });
    pending.length = 0;
  }

  private commitResidentInteractiveBatches(): void {
    for (const runtime of this.residentFloorsByIndex.values()) {
      this.commitDoorFrameBatches(runtime);
      this.commitChestBatches(runtime);
    }
  }

  private registerSolidBounds(
    bounds: THREE.Box3,
    cell: GridCell,
    shadowOnly = false,
    shadowScale = 1,
  ): void {
    if (bounds.isEmpty()) return;
    // Inset the solid slightly so decorative edges and fat AABBs do not glue the
    // player to a prop after a jump. Keep a usable core for low crates/benches.
    const inset = 0.05;
    let minX = bounds.min.x + inset;
    let maxX = bounds.max.x - inset;
    let minZ = bounds.min.z + inset;
    let maxZ = bounds.max.z - inset;
    if (maxX - minX < 0.14) {
      const cx = (bounds.min.x + bounds.max.x) * 0.5;
      minX = cx - 0.07;
      maxX = cx + 0.07;
    }
    if (maxZ - minZ < 0.14) {
      const cz = (bounds.min.z + bounds.max.z) * 0.5;
      minZ = cz - 0.07;
      maxZ = cz + 0.07;
    }
    const minY = bounds.min.y;
    // Slightly lower than visual max so feet clear the bulk of jumpable props.
    const maxY = Math.max(minY + 0.1, bounds.max.y - 0.05);
    this.handles.solidCells.set(`${cell.x},${cell.y}`, { ...cell });
    this.markActiveFloorOccupancy(cell, FloorOccupancyBit.Solid);
    this.reserveObjectCell(cell);
    this.addSolidColliders({
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
    });
    if (maxY > 0.14) {
      this.queueStaticContactShadowPlacement({
        x: (minX + maxX) * 0.5,
        z: (minZ + maxZ) * 0.5,
        width: (maxX - minX) * shadowScale,
        depth: (maxZ - minZ) * shadowScale,
        shadowOnly,
      });
    }
  }

  private queueStaticContactShadowPlacement(placement: {
    x: number;
    z: number;
    width: number;
    depth: number;
    shadowOnly?: boolean;
  }): void {
    const runtime = this.currentResidentFloor;
    if (!runtime) return;
    const placements = this.staticContactShadowPlacementsByRuntime.get(runtime);
    if (placements) placements.push(placement);
    else this.staticContactShadowPlacementsByRuntime.set(runtime, [placement]);
  }

  private commitStaticContactShadows(): void {
    const runtime = this.currentResidentFloor;
    const placements = runtime
      ? (this.staticContactShadowPlacementsByRuntime.get(runtime) ?? [])
      : [];
    if (placements.length === 0) return;
    this.staticContactShadowPlacementsByRuntime.delete(runtime!);
    const geometry = this.resourceCatalog.borrowGeometry(
      "rigid-prop/v2:family:contact-shadow:topology:circle:radius:0.5000:segments:18",
      () => new THREE.CircleGeometry(0.5, 18),
      "static-contact-shadow-geometry/v2",
    );
    const material = new THREE.MeshBasicMaterial({
      name: "Static prop contact shadow material",
      map: this.getStaticContactShadowTexture(),
      // The lit paving now carries the pigment. Keep this unlit grain in shadow.
      color: new THREE.Color(deposit[this.activeMood.id]).multiplyScalar(0.19),
      transparent: true,
      opacity: this.activeMood.id === "backrooms" ? 0.26 : 0.61,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const batch = new THREE.InstancedMesh(geometry, material, placements.length);
    batch.name = "Static prop contact shadows";
    batch.renderOrder = 1;
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI / 2,
    );
    placements.forEach((placement, index) => {
      // Keep the contact gradient under Ancient chests without the gold grit.
      if (placement.shadowOnly) batch.setColorAt(index, new THREE.Color(0));
      this.tempMatrix.compose(
        new THREE.Vector3(placement.x, 0.009, placement.z),
        rotation,
        new THREE.Vector3(
          THREE.MathUtils.clamp(placement.width * 1.66, 0.48, 2.8),
          THREE.MathUtils.clamp(placement.depth * 1.66, 0.48, 2.8),
          1,
        ),
      );
      batch.setMatrixAt(index, this.tempMatrix);
    });
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingBox();
    batch.computeBoundingSphere();
    this.add(batch);
  }

  private *addLightProps(
    dungeon: DungeonData,
    floorPlan?: ResidentDungeonFloorPlan,
  ): Generator<void> {
    if (this.activeMood.id === "backrooms") {
      this.addBackroomsLightProps(dungeon, floorPlan);
    }
    for (const fixture of floorPlan?.light.fixtures ?? []) {
      if (fixture.kind !== "classic-brazier") continue;
      yield;
      const cell = fixture.cell;
      if (
        this.isObjectiveClearanceCell(cell) ||
        this.isObjectOccupiedCell(cell) ||
        dungeon.decoration?.some((prop) => prop.x === cell.x && prop.y === cell.y)
      )
        continue;
      const center = gridToWorld(dungeon, cell, this.tileSize);
      this.reserveObjectCell(cell);
      this.addBrazier(
        new THREE.Vector3(center.x + fixture.offsetX!, 0, center.z + fixture.offsetZ!),
        fixture.phase,
      );
      this.stats.props++;
    }
  }

  private *addWallTorches(
    dungeon: DungeonData,
    soot: WallSoot,
    floorPlan?: ResidentDungeonFloorPlan,
  ): Generator<void> {
    const random = createSeededRandom(floorPlan?.light.seed ?? `${dungeon.seed}:fire-props`);
    const candidates: Array<{ wall: GridCell; floor: GridCell }> = [];
    for (const wall of collectBoundaryWalls(dungeon)) {
      for (const [dx, dy] of CARDINAL_NEIGHBORS) {
        const floor = { x: wall.x + dx, y: wall.y + dy };
        if (
          dungeon.grid[floor.y]?.[floor.x] === FLOOR &&
          !this.isObjectiveClearanceCell(floor) &&
          !this.isObjectOccupiedCell(floor)
        ) {
          candidates.push({ wall, floor });
          break;
        }
      }
    }
    for (let index = candidates.length - 1; index > 0; index -= 1) {
      const swap = random.integer(0, index);
      [candidates[index], candidates[swap]] = [candidates[swap]!, candidates[index]!];
    }
    // Even coverage across the map — no preferential ring around the player spawn.
    const office = this.activeMood.id === "backrooms";
    const takeable = Math.max(7, Math.min(11, 5 + Math.round(dungeon.rooms.length / 4)));
    const target = office
      ? takeable
      : floorPlan?.light.mode === "classic"
        ? floorPlan.light.torchTarget
        : Math.max(10, Math.round((12 + dungeon.rooms.length * 0.7) * this.decorDensity));
    // A sconce can share the wall beside a doorway, never the floor
    // reserved for its frame. Keep the seeded order of the other seats.
    const frames = new Set(
      (floorPlan?.doorways ?? dungeon.topology?.doorways ?? []).map(
        ({ cell }) => cell.y * dungeon.width + cell.x,
      ),
    );
    const torches = selectTorchSeats(
      dungeon,
      candidates.filter(({ floor }) => !frames.has(floor.y * dungeon.width + floor.x)),
      floorPlan?.objectives ?? [],
      target,
      takeable,
    );

    for (const [index, candidate] of torches.entries()) {
      const wall = gridToWorld(dungeon, candidate.wall, this.tileSize);
      const floor = gridToWorld(dungeon, candidate.floor, this.tileSize);
      const direction = new THREE.Vector3(floor.x - wall.x, 0, floor.z - wall.z).normalize();
      const position = new THREE.Vector3(wall.x, 1.42, wall.z).addScaledVector(
        direction,
        this.tileSize * 0.505,
      );
      // The office bracket occupies the wall, leaving the aisle below it walkable.
      this.reserveWallObjectCell(candidate.floor, !office);
      soot.mark(candidate.wall, candidate.floor);
      this.addTorch(position, index * 1.73, direction, index < takeable);
      yield;
    }

    this.stats.props += torches.length;
    this.stats.lights = MAX_DYNAMIC_FIRE_LIGHTS;
  }

  /**
   * Replace fantasy fire with a fixed-budget fluorescent ceiling kit. Each
   * fixture uses the same distance/LOS light path as a torch, but stays silent.
   */
  private addBackroomsLightProps(dungeon: DungeonData, floorPlan?: ResidentDungeonFloorPlan): void {
    const plannedCells = floorPlan?.light.fixtures
      .filter((fixture) => fixture.kind === "backrooms")
      .map((fixture) => fixture.cell);
    const cells =
      plannedCells && plannedCells.length > 0
        ? plannedCells
        : [
            dungeon.spawn,
            dungeon.exit,
            ...dungeon.rooms.filter((room) => room.role === "room").map((room) => room.center),
          ];
    const seen = new Set<string>();
    const anchors = cells.filter((cell) => {
      const key = `${cell.x},${cell.y}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return dungeon.grid[cell.y]?.[cell.x] === FLOOR;
    });
    const target = Math.min(MAX_DYNAMIC_FIRE_LIGHTS, anchors.length);
    for (let index = 0; index < target; index += 1) {
      const cell = anchors[index]!;
      const plannedPhase = floorPlan?.light.fixtures.find(
        (fixture) =>
          fixture.kind === "backrooms" && fixture.cell.x === cell.x && fixture.cell.y === cell.y,
      )?.phase;
      const position = gridToWorld(dungeon, cell, this.tileSize);
      const root = new THREE.Group();
      root.name = "Backrooms fluorescent ceiling fixture";
      root.position.set(position.x, this.wallHeight - 0.04, position.z);
      // Leave the entry hatch clear. It sits below the fluorescent panel.
      if (cell.x === dungeon.spawn.x && cell.y === dungeon.spawn.y) {
        const dx = Math.sign(dungeon.exit.x - cell.x),
          dz = Math.sign(dungeon.exit.y - cell.y);
        for (let step = 1; step <= 2; step++) {
          if (!dungeon.grid[cell.y + dz * step]?.[cell.x + dx * step]) break;
          root.position.x += dx * this.tileSize;
          root.position.z += dz * this.tileSize;
        }
      }
      const aboveGate = cell.x === dungeon.exit.x && cell.y === dungeon.exit.y;
      if (aboveGate) {
        const { yaw } = gateApproach(dungeon);
        root.position.x += Math.sin(yaw) * 1.63;
        root.position.z += Math.cos(yaw) * 1.63;
        root.rotation.y = yaw;
      } else root.rotation.y = index % 2 === 0 ? 0 : Math.PI / 2;

      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.48), this.materials.iron);
      frame.name = "Fluorescent fixture frame";
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.035, 0.31),
        new THREE.MeshStandardMaterial({
          color: 0xe7dfaa,
          emissive: 0xbcb36f,
          emissiveIntensity: 1.45,
          roughness: 0.48,
        }),
      );
      panel.name = "Fluorescent light panel glow";
      panel.position.y = -0.065;
      // A central ballast separates the two tubes. The cone shares the
      // ceiling fixture transform and terminates at the carpet.
      const rail = new THREE.Mesh(ballast(index), this.materials.iron);
      rail.position.y = -0.072;
      root.add(frame, panel, rail);
      if (
        dungeon.options.circuit === "campaign" &&
        !aboveGate &&
        cell.x === dungeon.spawn.x &&
        cell.y === dungeon.spawn.y
      )
        slippedLight(root, frame, dungeon.exit.x - cell.x, dungeon.exit.y - cell.y);

      this.add(root);
      this.registerFireEffect({
        root,
        flame: panel,
        flameDetails: [],
        halos: [],
        light: null,
        baseIntensity: 0,
        baseY: panel.position.y,
        baseFlameScaleY: panel.scale.y,
        currentLightFactor: 1,
        cutoffDistance: aboveGate ? 21 : 14,
        phase: plannedPhase ?? index * 2.47,
        losOpen: true,
        losAge: deterministicLosAge(plannedPhase ?? index * 2.47),
        audio: false,
      });
    }
    this.stats.props += target;
    this.stats.lights = MAX_DYNAMIC_FIRE_LIGHTS;
  }

  private addTorch(
    position: THREE.Vector3,
    phase: number,
    facing: THREE.Vector3,
    takeable: boolean,
  ): void {
    const fixtureKind = takeable ? "torch" : "lantern";
    const torch =
      fixtureKind === "lantern"
        ? createWallLantern(position, facing, true, this.materials)
        : createWallTorch(position, facing, true, this.materials);
    this.add(torch.root);
    const light = this.removeFireLight(torch.root, torch.light, torch.halos);
    const effect: StaticFireEffect = {
      root: torch.root,
      flame: torch.flame,
      flameDetails: torch.flameDetails,
      halos: torch.halos,
      light,
      baseIntensity: torch.baseIntensity,
      baseY: torch.baseY,
      baseFlameScaleY: torch.flame.scale.y,
      currentLightFactor: light ? 1 : 0,
      cutoffDistance: FIRE_LIGHT_TUNING.wallRange,
      phase,
      losOpen: true,
      losAge: deterministicLosAge(phase),
      takeable,
      taken: false,
    };
    torch.root.userData.wallTorchTakeable = true;
    this.registerFireEffect(effect);
    this.pendingWallFireFixtures.push({
      fixture: { kind: fixtureKind, root: torch.root },
      effect,
    });
  }

  private addBrazier(position: THREE.Vector3, phase: number): void {
    const root = createLightingPropBase("brazier", this.materials, Math.floor(phase * 10));
    root.position.copy(position);
    root.name = "brazier fire prop";
    const flameSocket = root.getObjectByName("Brazier flame socket");
    const flamePosition = flameSocket!.position;
    const coldFlame = this.activeMood.id === "frost";
    const emberNodes = root.getObjectByName("Brazier restrained ember nodes");
    if (emberNodes instanceof THREE.InstancedMesh) {
      // The whole fixture can start outside fire LOD. Compile its unique
      // instanced emissive variant before the first approach to a brazier.
      emberNodes.userData.warmupVariant = "brazier-embers";
      const emberMaterial = emberNodes.material;
      if (emberMaterial instanceof THREE.MeshStandardMaterial) {
        emberMaterial.color.setHex(coldFlame ? 0x44231d : 0x572619);
        emberMaterial.emissive.setHex(coldFlame ? 0xa94c2b : 0xb9471e);
        emberMaterial.emissiveIntensity = coldFlame ? 0.18 : 0.28;
        emberMaterial.userData.biomeAdjustedEmber = true;
      }
      emberNodes.scale.set(0.72, 0.58, 0.72);
    }
    const flameVfx = createNoiseFlame({
      name: "Brazier runtime procedural noise flame",
      width: 0.56,
      height: 0.76,
      phase,
      palette: coldFlame ? FROST_NOISE_FLAME_PALETTE : WARM_NOISE_FLAME_PALETTE,
      opacity: coldFlame ? 0.92 : 0.98,
      turbulence: 1.18,
      lean: -0.07,
      emberCount: 8,
    });
    const flame = flameVfx.flame;
    flame.position.copy(flamePosition);
    flame.rotation.y = phase * 0.17;
    flame.userData.decorativeVfx = true;

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 14),
      new THREE.MeshBasicMaterial({
        color: coldFlame ? 0x547f9e : 0xa9683e,
        transparent: true,
        opacity: coldFlame ? 0.018 : 0.035,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    halo.name = "Brazier restrained flame halo";
    halo.rotation.x = -Math.PI / 2;
    halo.position.copy(flamePosition).add(new THREE.Vector3(0, 0.018, 0));
    halo.renderOrder = 3;
    halo.userData.decorativeVfx = true;
    root.add(flame, halo);
    // Keep the effect origin in world metres for positional sound and LOD.
    // Scale the body, socket and fire together before recording the anchors.
    for (const part of root.children) {
      part.position.multiplyScalar(0.8);
      part.scale.multiplyScalar(0.8);
    }
    const baseIntensity = coldFlame ? 6.5 : 18;
    const lightRange = coldFlame ? 5.5 : 8;
    this.add(root);
    this.registerFireEffect({
      root,
      flame,
      flameDetails: flameVfx.details,
      halos: [halo],
      light: null,
      baseIntensity,
      baseY: flame.position.y,
      baseFlameScaleY: flame.scale.y,
      currentLightFactor: 0,
      cutoffDistance: lightRange,
      phase,
      losOpen: true,
      losAge: deterministicLosAge(phase),
    });
  }

  private addCampfire(position: THREE.Vector3, rotation: number, phase: number): void {
    const campfire = createFloorCampfire(position, true, this.materials, phase, false);
    campfire.root.rotation.y = rotation;
    this.add(campfire.root);
    this.registerFireEffect({
      root: campfire.root,
      flame: campfire.flame,
      flameDetails: campfire.flameDetails,
      halos: campfire.halos,
      light: null,
      baseIntensity: campfire.baseIntensity,
      baseY: campfire.baseY,
      baseFlameScaleY: campfire.flame.scale.y,
      currentLightFactor: 0,
      cutoffDistance: FIRE_LIGHT_TUNING.candleRange,
      phase,
      losOpen: true,
      losAge: deterministicLosAge(phase),
    });
  }

  private commitWallFireBatches(): void {
    if (this.pendingWallFireFixtures.length === 0) return;
    const runtime = this.requireCurrentResidentFloor("Wall-fire batch registration");
    const result = batchWallFireFixturesForRuntime(
      this.pendingWallFireFixtures.map((entry) => entry.fixture),
      runtime.root,
    );
    result.root.name = `Runtime wall-fire floor ${runtime.floorIndex + 1} batches`;
    result.root.userData.floorIndex = runtime.floorIndex;
    result.root.userData.runtimeBatchOwner = "resident-wall-fire";
    runtime.root.add(result.root);
    runtime.registerWallFireBatchRoot(result.root);
    result.handles.forEach((handle, index) => {
      const entry = this.pendingWallFireFixtures[index];
      if (entry) entry.effect.runtimeFixture = handle;
    });
    this.pendingWallFireFixtures.length = 0;
  }

  private removeFireLight(
    root: THREE.Group,
    light: THREE.PointLight | null,
    halos: THREE.Object3D[],
  ): null {
    light?.removeFromParent();
    const resourceDisposer = new ThreeResourceDisposer();
    for (const halo of halos) {
      halo.removeFromParent();
      resourceDisposer.dispose(halo);
    }
    halos.length = 0;
    root.updateMatrixWorld(true);
    return null;
  }

  private *addAtmosphereProps(
    dungeon: DungeonData,
    floorPlan?: ResidentDungeonFloorPlan,
  ): Generator<void> {
    const random = createSeededRandom(floorPlan?.atmosphere.seed ?? `${dungeon.seed}:atmosphere`);
    this.scatterCobwebs(dungeon, random);
    yield;
    yield* this.scatterRoomAtmosphereProps(dungeon, random);
  }

  private getAtmosphereTemplate(key: string, factory: () => THREE.Group): THREE.Group {
    const existing = this.runtimeAtmosphereTemplates.get(key);
    if (existing) return existing;
    const template = factory();
    this.runtimeAtmosphereTemplates.set(key, template);
    return template;
  }

  /** A flush mask on the underside of the ceiling. At a grazing angle
   * the deep slots occlude the light behind the bars. */
  private addShaftOpening(beam: THREE.Object3D, color: number, radius: number): void {
    const size = radius * 2.4;
    const orifice = this.activeMood.id === "inferno";
    const plane = orifice
      ? new THREE.RingGeometry(0, size * 0.4, 28, 4)
      : new THREE.PlaneGeometry(size, size, 13, 13);
    const mask = plane.toNonIndexed();
    plane.dispose();
    const colors = new THREE.BufferAttribute(
      new Float32Array(mask.attributes.position.count * 3),
      3,
    );
    // A puckered hole in the vault. The tissue closes over its rim.
    const spot = mask.attributes.position;
    for (let i = 0; orifice && i < spot.count; i++) {
      const x = spot.getX(i),
        y = spot.getY(i),
        angle = Math.atan2(y, x);
      const rim = 0.86 + 0.09 * Math.sin(angle * 3 + 0.8) + 0.05 * Math.sin(angle * 7);
      const value = Math.max(0, 1 - (Math.hypot(x, y) / (size * 0.4 * rim)) ** 2) ** 0.7;
      spot.setXY(i, x * rim, y * rim);
      colors.setXYZ(i, value, value * 0.8, value * 0.74);
    }
    for (let i = 0; !orifice && i < 13 * 13; i++) {
      const x = i % 13,
        y = Math.floor(i / 13);
      const edge = Math.min(x, y, 12 - x, 12 - y);
      const slot = edge > 0 && x % 3 !== 0 && y !== 6;
      const value = slot ? (edge === 1 ? 0.48 : 1) : 0.015;
      for (let j = i * 6; j < i * 6 + 6; j++) colors.setXYZ(j, value, value, value);
    }
    mask.setAttribute("color", colors);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true });
    const opening = new THREE.Mesh(mask, material);
    opening.name = "Ceiling light grate";
    opening.position.y = this.wallHeight - 0.018 - beam.position.y;
    opening.rotation.x = Math.PI / 2;
    const eye = new THREE.Vector3(),
      cameraPosition = new THREE.Vector3();
    opening.onBeforeRender = (_renderer, _scene, camera) => {
      opening.getWorldPosition(eye).sub(camera.getWorldPosition(cameraPosition));
      const through = THREE.MathUtils.smoothstep(eye.y / eye.length(), 0.22, 0.81);
      material.color.setHex(color).multiplyScalar(0.013 + 1.2 * through * through);
    };
    beam.add(opening);
  }

  /** Small luminous details sit flush with the opening that casts each pool. */
  private addLightSource(beam: THREE.Object3D, mood: DungeonMood, ground: boolean): void {
    const id = mood.id;
    if (!ground && id !== "frost") {
      this.addShaftOpening(beam, roomLight[id].shaft, beam.userData.sourceRadius);
      return;
    }
    const facets = id === "obsidian" || id === "fungal" || id === "grim" || id === "frost";
    const count = id === "iron" ? 17 : id === "molten" ? 37 : 13;
    const source = new THREE.InstancedMesh<THREE.BufferGeometry>(
      id === "frost"
        ? new THREE.CylinderGeometry(1, 0.04, 1, 5)
        : facets || id === "molten"
          ? new THREE.OctahedronGeometry(1)
          : new THREE.BoxGeometry(1, 1, 1),
      id === "obsidian"
        ? new THREE.MeshBasicMaterial({
            color: roomLight.obsidian.shaft,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
          })
        : id === "frost"
          ? new THREE.MeshBasicMaterial({ color: roomLight.frost.shaft, vertexColors: true })
          : new THREE.MeshStandardMaterial({
              color: 0x161413,
              emissive: roomLight[id].shaft,
              emissiveIntensity:
                id === "iron" ? 0.085 : id === "fungal" || id === "grim" ? 0.16 : 0.63,
              roughness: 0.94,
            }),
      count,
    );
    if (id === "frost") {
      // Hard facets at the mouth of the crack, fading towards the tips.
      const crystal = source.geometry.toNonIndexed();
      source.geometry.dispose();
      source.geometry = crystal;
      const { position, normal } = crystal.attributes;
      const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
      for (let i = 0; i < position.count; i += 3) {
        const glint = Math.max(0, normal.getX(i) + normal.getZ(i) * 0.6);
        for (let j = i; j < i + 3; j++) {
          const v = (0.24 + glint * glint * 1.75) * (position.getY(j) + 0.78);
          colors.setXYZ(j, v, v, v);
        }
      }
      crystal.setAttribute("color", colors);
    }
    if (id === "obsidian") {
      // Let the stone show through the fissure. Each face catches a different
      // share of the violet spill and loses it towards the tip.
      const { position, normal } = source.geometry.attributes;
      const colors = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
      for (let i = 0; i < position.count; i++) {
        const face = 0.36 + 0.16 * normal.getX(i) - 0.22 * normal.getZ(i);
        const edge = Math.abs(position.getY(i));
        colors.setXYZW(i, face, face, face, 0.72 * (1 - edge));
      }
      source.geometry.setAttribute("color", colors);
    }
    source.name = mood.label + " light source";
    source.userData.warmupVariant = "room-light";
    source.position.set(beam.position.x, ground ? 0.016 : this.wallHeight - 0.022, beam.position.z);
    if (beam.userData.leak) source.scale.setScalar(0.46);
    const piece = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const t = i - (count - 1) / 2;
      const a = i * 2.4,
        r = 0.13 * Math.sqrt(i);
      const size = 0.04 + 0.035 * Math.cos(a);
      if (id === "iron") {
        // Broken oxide flakes around the vent catch the same light as the floor.
        piece.position.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.7);
        piece.rotation.y = a;
        piece.scale.set(size * 0.84, 0.014, size * 1.65);
        source.setColorAt(i, new THREE.Color().setRGB(0.86, 0.48, 0.26));
      } else if (id === "molten") {
        // A broken bed of embers follows the hot seam in the stone.
        const x = t * 0.078;
        piece.position.set(x, 0, -Math.sin(x * 2.4) * 0.53 + Math.sin(a) * 0.18);
        piece.rotation.y = a;
        piece.scale.set(0.026 + size, 0.012 + size * 0.33, 0.009 + size * 0.45);
      } else if (id === "frost") {
        source.setColorAt(i, new THREE.Color().setScalar(hangingIce(piece, beam, i, t)));
      } else {
        const spike = id === "obsidian";
        const radius = id === "grim" ? 0.32 : id === "fungal" ? r * 1.6 : r;
        piece.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
        piece.scale.set(
          size + 0.026,
          spike ? 0.1 + size * 4 : id === "grim" ? 0.016 : size,
          size + 0.021,
        );
        piece.rotation.z = spike ? Math.cos(a) * 0.44 : 0;
      }
      piece.updateMatrix();
      source.setMatrixAt(i, piece.matrix);
    }
    this.add(source);
  }

  private chainIron(): THREE.MeshStandardMaterial {
    return getDungeonMaterialVariant(this.materials.iron, "ancient-chain", (iron) => {
      iron.color.setHex(0x83a5c2);
      iron.emissiveIntensity = 0;
      iron.metalness = 0.48;
      iron.roughness = 0.69;
      iron.envMapIntensity = 0.46;
    });
  }

  /** The moving iron pivots at the eye. The plate stays fixed to the stone. */
  private hangShaftChain(beam: THREE.Object3D, index: number): void {
    const template = this.getAtmosphereTemplate("shaft-iron", () => {
      const root = createHanging(this.materials, "chain", 2.25);
      const mount = addBoltedCeilingMount(new THREE.Group(), this.materials, "ceiling-mount", 0.22);
      const assembly = root.getObjectByName("Six-link chain assembly pivot")!;
      const iron = this.chainIron();

      const parts = new THREE.Group();
      for (const part of [mount, assembly]) {
        const g = new THREE.Group();
        g.add(part);
        part.traverse((piece) => {
          if (piece instanceof THREE.Mesh) piece.material = iron;
        });
        const batches = createStaticPropTemplateBatches(g, {
          resourceCatalog: this.resourceCatalog,
          catalogKey: "atmosphere/v2:shaft-" + part.userData.partId,
          materialKey: (material) => this.staticMaterialKey(material),
          resourceType: "atmosphere-static-prop-batch-geometry/v2",
        });
        disposeTemplateGeometries(g);
        for (const batch of batches) {
          const piece = new THREE.Mesh(batch.geometry, batch.material);
          piece.name = part === mount ? "Forged plate" : "Swinging hook";
          parts.add(piece);
        }
      }
      disposeTemplateGeometries(root);
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.38, 1.22),
        new THREE.MeshBasicMaterial({
          map: this.getStaticContactShadowTexture(),
          color: 0x140802,
          transparent: true,
          depthWrite: false,
          opacity: 0.92,
        }),
      );
      shadow.rotation.x = Math.PI / 2;
      shadow.position.y = -0.009;
      parts.add(shadow);
      return parts;
    });
    const hanger = template.clone();
    hanger.name = "Shaft chain";
    hanger.position.set(index % 2 ? -0.88 : 0.88, this.wallHeight - beam.position.y, 0.42);
    hanger.rotation.y = index * 2.39996 + 0.74;
    hanger.scale.set(0.76, 0.86 + 0.09 * (index % 3), 0.76);
    beam.add(hanger);
  }

  /** Sparse shafts leave the rest of the room in shade. */
  private addAmbientGodrays(
    dungeon: DungeonData,
    mood: DungeonMood,
    floorPlan?: ResidentDungeonFloorPlan,
  ): void {
    if (this.decorDensity < 0.18 || mood.id === "backrooms") return;
    const random = createSeededRandom(
      floorPlan?.atmosphere.ambientSeed ?? `${dungeon.seed}:ambient-godrays`,
    );
    const candidates = dungeon.rooms
      .filter(
        (room) =>
          (room.role === "room" || (mood.id === "ancient" && room.role === "exit")) &&
          (mood.id === "ancient"
            ? room.width * room.height >= 30
            : room.width >= 5 && room.height >= 5) &&
          Math.hypot(room.center.x - dungeon.spawn.x, room.center.y - dungeon.spawn.y) >= 5,
      )
      .map((room) => ({ room, tie: room.role === "exit" ? 1 : random.next() }))
      .sort((left, right) => left.tie - right.tie);
    const count =
      mood.id === "ancient"
        ? candidates.length
        : Math.min(candidates.length, this.decorDensity >= 0.72 ? 3 : 2);
    const shaft = roomLight[mood.id];
    // The entrance is opposite the camp. Preserve the room random stream.
    const angle = Math.atan2(dungeon.exit.x - dungeon.spawn.x, dungeon.exit.y - dungeon.spawn.y);
    for (let index = -1; index < count; index++) {
      const entry = index < 0;
      const room = entry ? null : candidates[index]!.room;
      const center = gridToWorld(dungeon, room?.center ?? dungeon.spawn, this.tileSize);
      if (entry) {
        const side = dungeon.seedHash & 1 ? -1 : 1;
        // A narrow doorway may occupy the preferred side. Keep both the
        // opening and its pool on the visible side of the masonry.
        const spawn = gridToWorld(dungeon, dungeon.spawn, this.tileSize);
        for (const [forward, across] of [
          [2.23, 0.81],
          [2.23, 0.14],
          [1.32, 0.65],
          [1, 0],
        ] as const) {
          center.x =
            spawn.x + this.tileSize * (Math.sin(angle) * forward + side * Math.cos(angle) * across);
          center.z =
            spawn.z + this.tileSize * (Math.cos(angle) * forward - side * Math.sin(angle) * across);
          const cell = worldToGrid(dungeon, center, this.tileSize);
          if (
            dungeon.grid[cell.y]?.[cell.x] === FLOOR &&
            hasGridLineOfSight(dungeon, spawn, center, this.tileSize)
          )
            break;
        }
      }
      if (room && mood.id === "ancient") {
        center.x += (index % 2 ? -1 : 1) * (room.width / 2 - 1.5) * this.tileSize;
        center.z += (index % 3 ? 1 : -1) * (room.height / 2 - 1.5) * this.tileSize;
      }
      const aperture = mood.id === "frost" ? 1.34 : mood.id === "ancient" ? 1.54 : shaft.width;
      // Bury the soft start above the ceiling so the beam fills the opening.
      const overhead = shaft.height >= 3.5 && mood.id !== "frost";
      const height = overhead ? this.wallHeight * 1.05 : shaft.height;
      // Only the aperture, its chain and an emitter anchor. The post pass
      // integrates scatter up to the first visible surface.
      const beam = new THREE.Group();
      beam.userData.sourceRadius = overhead ? aperture * 0.43 : Math.min(aperture * 0.24, 0.28);
      beam.name = `Ambient godray ${index + 1}`;
      beam.position.set(
        center.x + (entry ? 0 : (random.next() - 0.5) * this.tileSize * 0.7),
        overhead ? height : shaft.height + 0.14,
        center.z + (entry ? 0 : (random.next() - 0.5) * this.tileSize * 0.7),
      );
      if (mood.id === "ash" && index === 0 && dungeon.options.circuit === "campaign")
        ashOpening(dungeon, this.tileSize, beam);
      beam.userData.entry = entry;
      beam.rotation.y = entry ? angle + 0.24 : random.next() * Math.PI;
      if (shaft.height < 3.5) {
        beam.position.y = 0.06;
        beam.rotation.x = Math.PI;
      }
      this.addLightSource(beam, mood, shaft.height < 3.5);
      if (mood.id === "ancient") this.hangShaftChain(beam, entry ? 2 : index);
      this.registerAmbientBeam(beam);
      this.add(beam);
      this.stats.beams += 1;
    }
  }

  /** Cobwebs in inside-corners (concave wall junctions) and ceiling drops. */
  private scatterCobwebs(
    dungeon: DungeonData,
    random: ReturnType<typeof createSeededRandom>,
  ): void {
    // Find inside-corners: WALL cells with FLOOR on two ADJACENT cardinals form a
    // concave corner the player can see — the classic cobweb spot.
    type Corner = { x: number; y: number; ax: number; ay: number; bx: number; by: number };
    const corners: Corner[] = [];
    for (let y = 1; y < dungeon.height - 1; y += 1) {
      for (let x = 1; x < dungeon.width - 1; x += 1) {
        if (dungeon.grid[y]?.[x] !== FLOOR) continue;
        const open: Array<[number, number]> = [];
        for (const [dx, dy] of CARDINAL_NEIGHBORS) {
          if (dungeon.grid[y + dy]?.[x + dx] === FLOOR) open.push([dx, dy]);
        }
        // An inside corner has open space on at most 2 adjacent cardinals and
        // walls on the other two (concave). Pick the wall-facing pair.
        if (open.length !== 2) continue;
        const [a, b] = open;
        if (!a || !b) continue;
        const adjacent = a[0] * b[0] + a[1] * b[1] === 0; // perpendicular = adjacent
        if (!adjacent) continue;
        corners.push({ x, y, ax: -a[0], ay: -a[1], bx: -b[0], by: -b[1] });
      }
    }
    if (corners.length === 0) return;

    // Density: a fraction of corners get a web, scaled by decorDensity. Min 4.
    const profile = getBiomeDecorationProfile(this.activeMood.id);
    const target = Math.max(
      4,
      Math.min(Math.round(corners.length * 0.4 * this.decorDensity * profile.webDensity), 210),
    );
    // Pick a well-spread subset.
    const chosen: Corner[] = [];
    const shuffled = [...corners];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = random.integer(0, i);
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    for (const corner of shuffled) {
      if (chosen.length >= target) break;
      // Min Chebyshev separation so webs don't clump.
      if (chosen.some((c) => Math.max(Math.abs(c.x - corner.x), Math.abs(c.y - corner.y)) < 2))
        continue;
      chosen.push(corner);
    }
    if (chosen.length === 0) return;

    const geometry = createCobwebGeometry(0);
    const material = createCobwebMaterial(
      this.activeMood.dustColor,
      0.3 + this.decorDensity * 0.08,
      0,
    );
    const batch = new THREE.InstancedMesh(geometry, material, chosen.length);
    batch.name = "Corner cobwebs";
    batch.renderOrder = 3;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const basis = new THREE.Matrix4();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const zAxis = new THREE.Vector3();
    chosen.forEach((corner, index) => {
      const p = gridToWorld(dungeon, corner, this.tileSize);
      // Anchor at the physical wall intersection, then extend both sheets back
      // into the two open floor directions.
      position.set(
        p.x + (corner.ax + corner.bx) * this.tileSize * 0.5,
        this.wallHeight - 0.08,
        p.z + (corner.ay + corner.by) * this.tileSize * 0.5,
      );
      xAxis.set(-corner.ax, 0, -corner.ay);
      zAxis.set(-corner.bx, 0, -corner.by);
      if (xAxis.x * zAxis.z - xAxis.z * zAxis.x < 0) {
        const swapX = xAxis.x;
        const swapZ = xAxis.z;
        xAxis.copy(zAxis);
        zAxis.set(swapX, 0, swapZ);
      }
      basis.makeBasis(xAxis, yAxis, zAxis);
      quaternion.setFromRotationMatrix(basis);
      const sizeScale = 0.85 + random.next() * 0.5;
      scale.set(sizeScale, sizeScale, sizeScale);
      matrix.compose(position, quaternion, scale);
      batch.setMatrixAt(index, matrix);
    });
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingBox();
    batch.computeBoundingSphere();
    this.add(batch);
    this.stats.props += chosen.length;
  }

  private scatterBiomeSpriteProps(dungeon: DungeonData): void {
    if (this.activeMood.id === "inferno" || this.decorDensity <= 0) return;

    const profile = getBiomeDecorationProfile(this.activeMood.id);
    const random = createSeededRandom(`${dungeon.seed}:biome-sprite-props`);
    const catalog = biomeSpriteDecorCatalog(this.activeMood.id);
    const atlas = this.assets.biomeSpriteDecorAtlas(this.activeMood.id);
    const wallDefinitions = catalog.props.filter((definition) => definition.surface === "wall");
    const ceilingDefinitions = catalog.props.filter(
      (definition) => definition.surface === "ceiling",
    );
    const occupancy = this.requireActiveFloorOccupancy("Biome sprite props");
    const occupiedBits =
      FloorOccupancyBit.Object |
      FloorOccupancyBit.Solid |
      FloorOccupancyBit.Objective |
      FloorOccupancyBit.WallDecoration |
      FloorOccupancyBit.Hazard |
      FloorOccupancyBit.CeilingDecoration;
    const placementOverlay = new FloorOccupancyOverlay(dungeon.width, dungeon.height);
    const isWallOccupied = (cell: GridCell): boolean =>
      occupancy.hasAny(
        cell.x,
        cell.y,
        occupiedBits & ~FloorOccupancyBit.Object & ~FloorOccupancyBit.CeilingDecoration,
      ) || placementOverlay.isOccupied(cell.x, cell.y);
    const isCeilingOccupied = (cell: GridCell): boolean =>
      occupancy.hasAny(
        cell.x,
        cell.y,
        FloorOccupancyBit.Solid |
          FloorOccupancyBit.Objective |
          FloorOccupancyBit.Hazard |
          FloorOccupancyBit.CeilingDecoration,
      );
    const rooms = dungeon.rooms.filter((room) => room.role === "room" || room.role === "entrance");
    const corridorCells = collectCorridorFloorSeats(dungeon);
    const corridorRoomId = (cell: GridCell): number =>
      -1 -
      (Math.floor(cell.x / 6) + Math.floor(cell.y / 6) * Math.max(1, Math.ceil(dungeon.width / 6)));
    const entranceRoomId = rooms.find((room) => room.role === "entrance")?.id;
    const selectWithEntrance = <T extends { roomId: number; corridor: boolean }>(
      candidates: readonly T[],
      count: number,
      salt: number,
    ): T[] => {
      if (count <= 0 || candidates.length === 0) return [];
      const corridorTarget = Math.min(
        candidates.filter((candidate) => candidate.corridor).length,
        Math.max(2, Math.round(count * 0.24)),
      );
      const corridor = selectFairBiomeDecorPlacements(
        candidates.filter((candidate) => candidate.corridor),
        corridorTarget,
        salt + 7,
      );
      const corridorSet = new Set(corridor);
      const entranceCandidates =
        entranceRoomId === undefined
          ? []
          : candidates.filter(
              (candidate) => candidate.roomId === entranceRoomId && !corridorSet.has(candidate),
            );
      const entrance = selectFairBiomeDecorPlacements(entranceCandidates, 1, salt)[0];
      const remaining = candidates.filter(
        (candidate) => candidate !== entrance && !corridorSet.has(candidate),
      );
      const selected = selectFairBiomeDecorPlacements(
        remaining,
        count - corridor.length - (entrance ? 1 : 0),
        salt + 17,
      );
      return [...corridor, ...(entrance ? [entrance] : []), ...selected];
    };
    // Wall decals batch cheaply, while hanging cards remain individual animated
    // meshes. Bias density toward architecture without returning floor clutter.
    const copiesPerDefinition = Object.freeze({ wall: 3, ceiling: 2 });
    const wallBudget = wallDefinitions.length * copiesPerDefinition.wall;
    const ceilingBudget = ceilingDefinitions.length * copiesPerDefinition.ceiling;
    const maxProps = wallBudget + ceilingBudget;
    // These seats also exclude enemy spawns. Thin only the visible dressing,
    // keeping each seed's gameplay occupancy and random sequence intact.
    const seatsPerDefinition = { wall: 5, ceiling: 4 };
    const wallSeatsBudget = wallDefinitions.length * seatsPerDefinition.wall;
    const ceilingSeatsBudget = ceilingDefinitions.length * seatsPerDefinition.ceiling;
    const wallCandidatesPerRoom = Math.ceil(wallSeatsBudget / Math.max(rooms.length, 1)) + 1;
    const ceilingCandidatesPerRoom = Math.ceil(ceilingSeatsBudget / Math.max(rooms.length, 1)) + 3;

    const wallCandidates: Array<{
      seat: ReturnType<typeof collectRoomWallSeats>[number];
      roomId: number;
      corridor: boolean;
    }> = [];
    for (const room of rooms) {
      const isEntrance = room.role === "entrance";
      const wallSeats = this.getRoomWallSeats(dungeon, room).filter(
        (seat) => !isWallOccupied(seat.cell) && !isProtectedTraversalCell(dungeon, seat.cell),
      );
      const wallCount = Math.min(wallSeats.length, wallCandidatesPerRoom);
      wallCandidates.push(
        ...pickSeparatedWallSeats(
          wallSeats,
          isEntrance ? Math.max(1, wallCount) : wallCount,
          dungeon.seedHash + room.id * 67,
        ).map((seat) => ({ seat, roomId: room.id, corridor: false })),
      );
    }
    for (const cell of corridorCells) {
      for (const [wallDx, wallDy] of CARDINAL_NEIGHBORS) {
        if (dungeon.grid[cell.y + wallDy]?.[cell.x + wallDx] !== WALL) continue;
        const seat = { cell, intoDx: -wallDx, intoDy: -wallDy };
        if (!isWallOccupied(cell)) {
          wallCandidates.push({ seat, roomId: corridorRoomId(cell), corridor: true });
        }
      }
    }
    const selectedWalls = selectWithEntrance(
      wallCandidates,
      wallSeatsBudget,
      dungeon.seedHash + 101,
    );
    selectedWalls.forEach(({ seat }) =>
      placementOverlay.mark(seat.cell.x, seat.cell.y, FloorOccupancyBit.WallDecoration),
    );

    const ceilingCandidates: Array<{ cell: GridCell; roomId: number; corridor: boolean }> = [];
    for (const room of rooms) {
      const ceilingSeats = collectRoomInteriorSeats(dungeon, room, 1).filter(
        (cell) => !isCeilingOccupied(cell) && !isProtectedTraversalCell(dungeon, cell),
      );
      const ceilingCount = Math.min(ceilingSeats.length, ceilingCandidatesPerRoom);
      ceilingCandidates.push(
        ...pickSpreadSeats(
          ceilingSeats,
          room.role === "entrance" ? Math.max(1, ceilingCount) : ceilingCount,
          dungeon.seedHash + room.id * 79,
        ).map((cell) => ({ cell, roomId: room.id, corridor: false })),
      );
    }
    for (const cell of corridorCells) {
      if (!isCeilingOccupied(cell)) {
        ceilingCandidates.push({ cell, roomId: corridorRoomId(cell), corridor: true });
      }
    }
    const selectedCeilings = selectWithEntrance(
      ceilingCandidates,
      ceilingSeatsBudget,
      dungeon.seedHash + 307,
    );
    selectedCeilings.forEach(({ cell }) =>
      placementOverlay.mark(cell.x, cell.y, FloorOccupancyBit.CeilingDecoration),
    );

    if (this.activeMood.id === "ancient") {
      const runtime = this.requireCurrentResidentFloor("Ancient props");
      const material = new THREE.MeshStandardMaterial({
        map: atlas,
        // G and B hold roughness and exposed metal. Both are linear data.
        roughness: 1,
        metalness: 1,
        roughnessMap: spriteRelief(atlas),
        metalnessMap: spriteRelief(atlas),
      });
      const lit = this.litProp(material);
      const set = new AncientProps(lit, (mesh) => this.add(mesh));
      runtime.fixedSceneEffects.ancient = set;
      // One wall bay per scene. Keep furniture out of protected routes and
      // keep the near edge of every solid inside its reserved tile.
      let furnished = 0;
      let count = 0;
      for (const room of rooms) {
        if (furnished >= ancientRoomLimit) break;
        const candidate = wallCandidates.find(
          ({ seat, roomId, corridor }) =>
            !corridor &&
            roomId === room.id &&
            !occupancy.hasAny(seat.cell.x, seat.cell.y, occupiedBits),
        );
        if (!candidate) continue;
        const { seat } = candidate;
        const theme = ancientRooms[((dungeon.seedHash >>> 0) + furnished++) % ancientRooms.length]!;
        const p = gridToWorld(dungeon, seat.cell, this.tileSize);
        const yaw = facingRotation(seat.intoDx, seat.intoDy);
        const offset = wallHugWorldOffset(seat.intoDx, seat.intoDy, this.tileSize, 0);
        const x = p.x + offset.x,
          z = p.z + offset.z;
        count += set.furnish(theme, x, z, yaw, this.wallHeight, (bounds) =>
          this.registerSolidBounds(bounds, seat.cell),
        );
        this.reserveWallObjectCell(seat.cell);
        if (theme.pieces.some((piece) => piece.mount === "ceiling"))
          this.reserveCeilingObjectCell(seat.cell);
        if (theme.bones) {
          const bones = createBonePile(this.materials, room.id);
          bones.scale.setScalar(theme.bones.scale);
          bones.rotation.y = yaw + theme.bones.yaw;
          bones.position.set(
            x + seat.intoDx * theme.bones.z + seat.intoDy * theme.bones.x,
            0,
            z + seat.intoDy * theme.bones.z - seat.intoDx * theme.bones.x,
          );
          this.add(bones);
          count++;
        }
      }
      set.addWebs(
        createCobwebGeometry(1),
        createCobwebMaterial(this.activeMood.dustColor, 0.41, 1),
        this.wallHeight,
      );

      set.addContact(this.getStaticContactShadowTexture());

      selectedWalls.forEach(({ seat }) => this.reserveWallObjectCell(seat.cell));
      selectedCeilings.forEach(({ cell }) => this.reserveCeilingObjectCell(cell));
      this.stats.props += count;
      return;
    }

    const wallPlacements = selectedWalls.slice(0, wallBudget).map((candidate, index) => ({
      ...candidate,
      definition: balancedBiomeDecorItem(wallDefinitions, index, dungeon.seedHash + 401),
    }));
    // Group related fittings within a room, leaving unoccupied stretches
    // between groups. Only draw from seats already reserved by the planner.
    const available = selectedCeilings.slice();
    const ceilingPlacements = selectedCeilings.slice(0, ceilingBudget).map((_, index) => {
      const definition = balancedBiomeDecorItem(ceilingDefinitions, index, dungeon.seedHash + 431);
      const related = wallBelow[this.activeMood.id][definition.slot - 20];
      let best = 0;
      let nearest = 10;
      for (const { seat, roomId, definition: wall } of wallPlacements) {
        if (wall.slot !== related) continue;
        for (let i = 0; i < available.length; i++) {
          const candidate = available[i]!;
          if (candidate.roomId !== roomId) continue;
          const d = (candidate.cell.x - seat.cell.x) ** 2 + (candidate.cell.y - seat.cell.y) ** 2;
          if (d < nearest) {
            nearest = d;
            best = i;
          }
        }
      }
      return { ...available.splice(best, 1)[0]!, definition };
    });

    selectedWalls.forEach(({ seat }) => this.reserveWallObjectCell(seat.cell));
    selectedCeilings.forEach(({ cell }) => this.reserveCeilingObjectCell(cell));

    this.requireCurrentResidentFloor(
      "Biome decor diagnostics",
    ).root.userData.biomeSpriteDecorDistribution = {
      biome: this.activeMood.id,
      copiesPerDefinition,
      requestedTotal: maxProps,
      budget: { wall: wallBudget, ceiling: ceilingBudget },
      placements: [
        ...wallPlacements.map(({ seat, roomId, corridor, definition }) => ({
          roomId,
          corridor,
          cell: { ...seat.cell },
          surface: "wall",
          slot: wallArtworkSlot(this.activeMood.id, definition.slot),
          id: definition.id,
        })),
        ...ceilingPlacements.map(({ cell, roomId, corridor, definition }) => ({
          roomId,
          corridor,
          cell: { ...cell },
          surface: "ceiling",
          slot: definition.slot,
          id: definition.id,
        })),
      ],
    };

    let added = 0;
    const stains: THREE.Matrix4[] = [];
    const sockets =
      dungeon.options.circuit === "campaign"
        ? this.currentResidentFloor!.fixedSceneEffects.hangings.standardSockets()
        : [];
    const mount = new THREE.Object3D();
    const wallBatches = new Map<
      string,
      { definition: BiomeSpriteDecorDefinition; matrices: THREE.Matrix4[] }
    >();
    for (const { seat, definition } of wallPlacements) {
      const p = gridToWorld(dungeon, seat.cell, this.tileSize);
      const scale = profile.wallDecorScale * (0.95 + random.next() * 0.1);
      const offset = wallHugWorldOffset(
        seat.intoDx,
        seat.intoDy,
        this.tileSize,
        Math.max(BIOME_WALL_DECAL_OFFSET, definition.mount.planeOffset),
      );
      const range = definition.mount.heightRange ?? [1.2, 2.4];
      const centerY = THREE.MathUtils.clamp(
        range[0] + random.next() * (range[1] - range[0]),
        definition.worldSize.height * scale * 0.5,
        this.wallHeight - definition.worldSize.height * scale * 0.5,
      );
      this.tempPosition.set(p.x + offset.x, centerY, p.z + offset.z);
      this.tempEuler.set(0, facingRotation(seat.intoDx, seat.intoDy), 0, "YXZ");
      this.tempQuaternion.setFromEuler(this.tempEuler);
      this.tempScale.set(scale, scale, scale);
      this.tempMatrix.compose(this.tempPosition, this.tempQuaternion, this.tempScale);
      // All placements of a fitting share the same shell and draw.
      const key = `${definition.slot}`;
      const batch = wallBatches.get(key) ?? { definition, matrices: [] };
      batch.matrices.push(this.tempMatrix.clone());
      const { width, height } = definition.worldSize;
      const frameSlot = wallArtworkSlot(this.activeMood.id, definition.slot);
      mount.position.copy(this.tempPosition);
      mount.quaternion.copy(this.tempQuaternion);
      mount.translateZ(-0.018);
      mount.position.y -= height * scale * 0.04;
      mount.scale.set(width * scale * 1.18, height * scale * 1.15, 1);
      mount.updateMatrix();
      stains.push(mount.matrix.clone());
      // Seat a compact hidden cleat strictly behind solid mechanical wall mounts;
      // never skewer organic motifs or hollow openings.
      const cleatSpan = wallCleatSpan(this.activeMood.id, frameSlot);
      if (cleatSpan > 0) {
        mount.position.copy(this.tempPosition);
        mount.translateZ(-0.024);
        mount.position.y += height * scale * 0.23;
        mount.scale.set(width * scale * cleatSpan, 0.056, 0.036);
        mount.updateMatrix();
        sockets.push(mount.matrix.clone());
      }
      wallBatches.set(key, batch);
    }
    for (const { definition, matrices } of wallBatches.values()) {
      // The artist already letterboxed each silhouette in a square atlas cell.
      // A second aspect correction squeezed ladders and stretched pipework.
      const size = Math.max(definition.worldSize.width, definition.worldSize.height);
      const frameSlot = wallArtworkSlot(this.activeMood.id, definition.slot);
      const geometry =
        definition.id === "ceramic-flue-cluster"
          ? ceramicFlues(size)
          : fittingGeometry(this.activeMood.id, frameSlot, size);
      geometry.translate(
        (0.5 - definition.anchor.x) * definition.worldSize.width,
        (definition.anchor.y - 0.5) * definition.worldSize.height,
        0,
      );
      applyBiomeDecorAtlasUv(geometry, frameSlot);
      const batch = new THREE.InstancedMesh(
        geometry,
        this.getBiomeWallDecalMaterial(atlas, catalog.runtime.occlusion.alphaTest),
        matrices.length,
      );
      batch.name = `${this.activeMood.label} ${definition.label} wall-mounted batch`;
      // Mounts and art belong below room mist (1) and ground fog (3).
      batch.renderOrder = 0;
      batch.castShadow = false;
      batch.receiveShadow = true;
      // FloorSight checks the individual wall placements on a single slab.
      batch.userData.floorSightInstances = true;
      batch.frustumCulled = false;
      const metadata = {
        biome: this.activeMood.id,
        id: definition.id,
        slot: frameSlot,
        surface: "wall",
        placement: definition.placement,
        orientation: definition.orientation,
        view: definition.view,
        anchor: definition.anchor,
        culling: catalog.runtime.culling,
        occlusion: catalog.runtime.occlusion,
        batched: true,
      };
      batch.userData.biomeSpriteDecor = metadata;
      batch.userData.biomeSpriteProp = metadata;
      matrices.forEach((matrix, index) => batch.setMatrixAt(index, matrix));
      registerPainting(
        this.currentResidentFloor!.root,
        batch,
        definition.id,
        definition.worldSize.width,
        definition.worldSize.height,
      );
      batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      batch.instanceMatrix.needsUpdate = true;
      this.add(batch);
      added += matrices.length;
    }

    for (const { cell, definition, corridor } of ceilingPlacements) {
      const p = gridToWorld(dungeon, cell, this.tileSize);
      const scale = profile.wallDecorScale * (0.96 + random.next() * 0.08) * 0.82;
      const width = definition.worldSize.width * scale;
      const rawHeight = definition.worldSize.height * scale;
      // Hang beneath the ceiling ribs without lowering a piece into the walking lane.
      // Seat the laths and cooling fins below their crossing beam and pipe.
      const drop =
        definition.id === "collapsed-roof-lath-comb"
          ? 0.34
          : definition.id === "suspended-cooling-fin-rack"
            ? 0.44
            : 0;
      const height = Math.min(this.wallHeight - 2.36 - drop, Math.max(width, rawHeight) * 1.54);
      const geometry = fittingGeometry(this.activeMood.id, definition.slot, height);
      geometry.translate(
        (0.5 - definition.anchor.x) * width,
        (definition.anchor.y - 0.5) * height,
        0,
      );
      applyBiomeDecorAtlasUv(geometry, definition.slot);
      const material = this.getBiomeFloorSpriteMaterial(
        atlas,
        definition.placement,
        catalog.runtime.occlusion.alphaTest,
      );
      const motion = biomeDecorMotion(this.activeMood, definition.slot, cell);
      const corridorFacing = corridor ? corridorHangerFacing(dungeon, cell) : null;
      const baseYaw = corridorFacing?.baseYaw ?? 0;
      const maxWallTurn = corridorFacing?.maxWallTurn;
      const sprite = new THREE.Mesh(geometry, material);
      sprite.position.set(p.x, this.wallHeight - definition.mount.planeOffset - drop, p.z);
      mount.position.set(p.x, this.wallHeight - 0.009, p.z);
      mount.rotation.set(Math.PI / 2, 0, 0);
      mount.scale.set(width * 1.05, width * 1.05, 1);
      mount.updateMatrix();
      stains.push(mount.matrix.clone());
      if (ceilingSocketEnabled(this.activeMood.id)) {
        mount.rotation.set(0, baseYaw, 0);
        mount.position.y -= 0.045 + drop / 2;
        mount.scale.set(Math.min(0.24, width * 0.26), 0.1 + drop, Math.min(0.22, width * 0.24));
        mount.updateMatrix();
        sockets.push(mount.matrix.clone());
      }
      sprite.rotation.order = "YXZ";
      sprite.rotation.y = baseYaw;
      sprite.name = `${this.activeMood.label} ${definition.label} ceiling hanging`;
      // The entire ceiling set can be outside the initial visibility window.
      // Include one representative per material in the WebGPU compile pass.
      sprite.userData.warmupVariant = material.uuid;
      sprite.castShadow = false;
      sprite.receiveShadow = true;
      sprite.renderOrder = 0;
      sprite.frustumCulled = catalog.runtime.culling.frustum;
      const metadata = {
        biome: this.activeMood.id,
        id: definition.id,
        slot: definition.slot,
        surface: "ceiling",
        placement: definition.placement,
        orientation: definition.orientation,
        view: definition.view,
        anchor: definition.anchor,
        culling: catalog.runtime.culling,
        occlusion: catalog.runtime.occlusion,
        animated: true,
        animation: "biome-sway",
        ...(maxWallTurn !== undefined ? { maxWallTurn } : {}),
      };
      sprite.userData.biomeSpriteDecor = metadata;
      sprite.userData.biomeSpriteProp = metadata;
      this.registerCeilingBiomeSprite({
        mesh: sprite,
        material,
        baseOpacity: material.opacity,
        x: sprite.position.x,
        z: sprite.position.z,
        baseYaw,
        ...(maxWallTurn !== undefined ? { maxWallTurn } : {}),
        maxDistance: catalog.runtime.culling.maxDistance.ceiling,
        hysteresis: catalog.runtime.culling.hysteresis,
        sharedMaterial: true,
        animationPhase: motion.phase,
        animationSpeed: motion.speed,
        // Corridor hangers keep a quieter sway so the card stays off masonry.
        swayAmplitude: corridorFacing ? motion.amplitude * 0.45 : motion.amplitude,
      });
      this.add(sprite);
      added += 1;
    }
    if (stains.length) {
      const grime = new THREE.MeshBasicMaterial({
        map: this.getStaticContactShadowTexture(),
        color: new THREE.Color(deposit[this.activeMood.id]).multiplyScalar(0.16),
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const contact = new THREE.InstancedMesh(
        new THREE.CircleGeometry(0.5, 20),
        grime,
        stains.length,
      );
      contact.name = "Damp around fixings";
      contact.renderOrder = -1;
      stains.forEach((matrix, index) => contact.setMatrixAt(index, matrix));
      this.add(contact);
    }
    if (sockets.length) {
      const iron = new THREE.InstancedMesh(
        cleatGeometry(),
        this.litProp(livery, false, "hardware"),
        sockets.length,
      );
      iron.name = "Wall clamps and ceiling sockets";
      sockets.forEach((matrix, index) => iron.setMatrixAt(index, matrix));
      this.add(iron);
    }
    this.stats.props += added;
  }

  private getBiomeWallDecalMaterial(texture: THREE.Texture, alphaTest: number): BiomeDecorMaterial {
    const key = `${this.activeMood.id}:v2-wall:${alphaTest}`;
    const cached = this.biomeWallDecalMaterials.get(key);
    if (cached) return cached;
    const material = createBiomeWallDecalMaterial(texture, this.activeMood, alphaTest);
    material.name = `${this.activeMood.label} v2 biome wall props`;
    if (this.activeMood.id === "iron") {
      material.roughness = 0.74;
      material.metalness = 0.27;
    }
    if (this.lightGrid) lightRoomProp(material, this.lightGrid, false);
    temperFitting(material);
    this.biomeWallDecalMaterials.set(key, material);
    return material;
  }

  private getBiomeFloorSpriteMaterial(
    texture: THREE.Texture,
    placement: BiomeSpriteDecorPlacement,
    alphaTest: number,
  ): BiomeDecorMaterial {
    const key = `${this.activeMood.id}:v2:${placement}:${alphaTest}`;
    const cached = this.biomeFloorSpriteMaterials.get(key);
    if (cached) return cached;
    const material = createBiomeFloorSpriteMaterial(texture, this.activeMood, placement, alphaTest);
    material.name = `${this.activeMood.label} v2 ${placement} biome props`;
    if (this.lightGrid) lightRoomProp(material, this.lightGrid, false);
    temperFitting(material);
    this.biomeFloorSpriteMaterials.set(key, material);
    return material;
  }

  /** Hang chains and vines from the ceiling in rooms and corridors. */
  private *scatterRoomAtmosphereProps(
    dungeon: DungeonData,
    random: ReturnType<typeof createSeededRandom>,
  ): Generator<void> {
    type Placement = {
      template: THREE.Group;
      cells: Array<{ cell: GridCell; rot: number; y: number; scaleY?: number }>;
    };
    const hangingPlacements: Placement[] = [];
    const hangingTemplates = new Map<string, THREE.Group>();
    const makeHanger = (kind: Parameters<typeof createHanging>[1], style: number) => {
      const root = createHanging(this.materials, kind, profile.hangingLength, style);
      if (
        root.userData.propFamily === "iron-cage" ||
        root.userData.propFamily === "hanging-chain"
      ) {
        root.traverse((part) => {
          if (part instanceof THREE.Mesh) part.material = livery;
        });
      }
      return root;
    };
    const profile = getBiomeDecorationProfile(this.activeMood.id);

    for (const room of dungeon.rooms) {
      yield;
      if (room.role !== "room") continue;
      const wallSeats = this.getRoomWallSeats(dungeon, room);
      const interior = this.getRoomInteriorSeats(dungeon, room);
      if (wallSeats.length === 0 && interior.length === 0) continue;

      // Hanging chains/vines from the ceiling. Most rooms get some; larger
      // rooms denser. Several length/style templates keep silhouettes varied.
      const hangingArea = room.width * room.height;
      if (hangingArea >= 9 || room.width >= 4 || room.height >= 4) {
        const count = Math.max(
          1,
          Math.min(
            10,
            Math.round(
              (hangingArea / 14) * this.decorDensity * 2.6 * profile.hangingDensity +
                (room.width >= 6 || room.height >= 6 ? 1.2 : 0.35),
            ),
          ),
        );
        const cells = this.pickAtmosphereCells(dungeon, wallSeats, interior, count, random);
        if (cells.length > 0) {
          const hangPool = [...new Set([profile.hangingKind, ...profile.hangingKinds])].slice(0, 2);
          // Length varies per instance. Kind and style keep the useful shape
          // range without multiplying the draw calls by five length templates.
          const byTemplate = new Map<
            THREE.Group,
            Array<{ cell: GridCell; rot: number; y: number; scaleY?: number }>
          >();
          const lengthScales = [0.52, 0.72, 0.92, 1.12, 1.32];
          for (const [seatIndex, seat] of cells.entries()) {
            // Bias toward the primary kind, but mix the full biome hang pool.
            const kind =
              random.next() < 0.68
                ? profile.hangingKind
                : hangPool[random.integer(0, hangPool.length - 1)]!;
            let kindHash = 0;
            for (let index = 0; index < kind.length; index += 1) {
              kindHash = (kindHash * 31 + kind.charCodeAt(index)) >>> 0;
            }
            const style = kindHash % 2;
            const lengthScale = lengthScales[random.integer(0, lengthScales.length - 1)]!;
            const key = `${kind}:${style}`;
            const rot = random.next() * Math.PI * 2;
            if (this.activeMood.id !== "ancient" && seatIndex % 2) continue;
            let template = hangingTemplates.get(key);
            if (!template) {
              template = this.getAtmosphereTemplate(
                `hanging:${this.activeMood.id}:${kind}:${profile.hangingLength}:${style}`,
                () => makeHanger(kind, style),
              );
              hangingTemplates.set(key, template);
            }
            const list = byTemplate.get(template) ?? [];
            list.push({
              cell: seat.cell,
              rot,
              y: this.wallHeight,
              scaleY: lengthScale,
            });
            byTemplate.set(template, list);
          }
          for (const [template, seats] of byTemplate) {
            hangingPlacements.push({ template, cells: seats });
          }
        }
      }
    }

    const corridorHangSeats = collectCorridorFloorSeats(dungeon).filter(
      (cell) =>
        !this.requireActiveFloorOccupancy("Corridor hanging props").hasAny(
          cell.x,
          cell.y,
          FloorOccupancyBit.Solid |
            FloorOccupancyBit.Objective |
            FloorOccupancyBit.Hazard |
            FloorOccupancyBit.CeilingDecoration,
        ),
    );
    const corridorHangCount = Math.min(
      12,
      Math.max(0, Math.round((corridorHangSeats.length / 8) * this.decorDensity)),
    );
    const selectedCorridorHangs = pickSpreadSeats(
      corridorHangSeats,
      corridorHangCount,
      dungeon.seedHash + 887,
    );
    if (selectedCorridorHangs.length > 0) {
      const kind = profile.hangingKind;
      const style = Math.abs(dungeon.seedHash) % 4;
      const template = this.getAtmosphereTemplate(
        `hanging:${this.activeMood.id}:${kind}:${profile.hangingLength}:${style}`,
        () => makeHanger(kind, style),
      );
      for (const cell of selectedCorridorHangs) this.reserveCeilingObjectCell(cell);
      hangingPlacements.push({
        template,
        cells: selectedCorridorHangs
          .filter((_, i) => i % 2 === 0)
          .map((cell, index) => ({
            cell,
            rot: (index * 2.399963 + random.next() * 0.35) % (Math.PI * 2),
            y: this.wallHeight,
            scaleY: 0.62 + (index % 4) * 0.18,
          })),
      });
    }

    yield;
    this.commitAtmosphereBatch(dungeon, hangingPlacements);
  }

  /** Pick N distinct cells from wall/interior seats, avoiding protected cells. */
  private pickAtmosphereCells(
    dungeon: DungeonData,
    wallSeats: ReadonlyArray<{ cell: GridCell; intoDx: number; intoDy: number }>,
    interior: ReadonlyArray<GridCell>,
    count: number,
    random: ReturnType<typeof createSeededRandom>,
  ): Array<{ cell: GridCell }> {
    const occupancy = this.requireActiveFloorOccupancy("Atmosphere prop seats");
    const pool = [...wallSeats.map((s) => s.cell), ...interior].filter(
      (cell) =>
        !isProtectedTraversalCell(dungeon, cell) &&
        !this.isObjectiveClearanceCell(cell) &&
        !occupancy.hasAny(
          cell.x,
          cell.y,
          FloorOccupancyBit.Solid |
            FloorOccupancyBit.Objective |
            FloorOccupancyBit.Hazard |
            FloorOccupancyBit.CeilingDecoration,
        ),
    );
    const picked: GridCell[] = [];
    // `pool` is already a fresh array from filter; shuffle it in place to
    // avoid a second full copy for every room/family on the cold stack build.
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = random.integer(0, i);
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    for (const cell of pool) {
      if (picked.length >= count) break;
      if (picked.some((p) => Math.max(Math.abs(p.x - cell.x), Math.abs(p.y - cell.y)) < 2))
        continue;
      picked.push(cell);
      this.reserveCeilingObjectCell(cell);
    }
    return picked.map((cell) => ({ cell }));
  }

  /** Everything seated on the shell. The tissue keeps its original plane there. */
  private fleshMounts(dungeon: DungeonData, { runtime, occupancy }: FloorBuildContext) {
    const mounts: FleshMount[] = [];
    const tile = this.tileSize,
      half = this.wallHeight / 2;
    const plate = (cell: GridCell, size: number) => {
      const p = gridToWorld(dungeon, cell, tile);
      mounts.push({
        x: p.x,
        y: 0,
        z: p.z,
        radius: 0.04,
        box: { x: size, y: 0.1, z: size, yaw: 0 },
      });
    };
    for (const { root } of runtime.doors) {
      const { x, z } = root.position;
      const box = { x: 1.36, y: half, z: 0.17, yaw: root.rotation.y };
      mounts.push({ x, y: half, z, radius: 0.08, lift: 0.04, box });
    }
    const gate = this.gateRoot!;
    const yaw = gate.rotation.y;
    mounts.push({
      x: gate.position.x - 0.36 * Math.sin(yaw),
      y: half,
      z: gate.position.z - 0.36 * Math.cos(yaw),
      radius: 0.05,
      box: { x: 1.95, y: half, z: 0.86, yaw },
    });
    const hole = dungeon.hiddenRoom;
    if (hole) {
      const p = gridToWorld(dungeon, hole.approach, tile);
      mounts.push({
        x: p.x + hole.dx * (tile / 2 + 0.38),
        y: half,
        z: p.z + hole.dy * (tile / 2 + 0.38),
        radius: 0.05,
        // Hold still around the hole, proud of its rim.
        lift: 0.12,
        box: { x: tile / 2, y: half, z: 0.46, yaw: Math.atan2(hole.dx, hole.dy) },
      });
    }
    for (const { root } of runtime.fires) {
      const { x, y, z } = root.position;
      mounts.push({ x, y, z, radius: 0.16, lift: 0.01, burn: true });
    }
    for (const { cell } of runtime.hazardTileSystem?.placements ?? []) plate(cell, tile * 0.41);
    for (const cell of dungeon.decoration ?? [])
      if (cell.kind === "pool" || cell.kind === "lake") plate(cell, tile * 0.5);
    for (let y = 0; y < dungeon.height; y++)
      for (let x = 0; x < dungeon.width; x++) {
        if (!occupancy.isOccupied(x, y, FloorOccupancyBit.CeilingDecoration)) continue;
        const p = gridToWorld(dungeon, { x, y }, tile);
        mounts.push({ x: p.x, y: this.wallHeight, z: p.z, radius: 0.24 });
      }
    if (this.watchers && "mounts" in this.watchers)
      mounts.push(...(this.watchers.mounts as FleshMount[]));
    else
      for (const { x, y, z } of this.watchers?.positions ?? [])
        mounts.push({ x, y, z, radius: 0.5, lift: 0.02 });
    return mounts;
  }

  private watchers?: ReturnType<typeof placeWatchers>;
  updateEyes(delta: number, player: THREE.Vector3, torch: boolean, calm: boolean, keys: number) {
    if (!this.watchers || delta <= 0) return;
    this.watchers.group.visible = this.activeMood.id !== "ancient" || keys > 0;
    if (this.watchers.group.visible) this.watchers.update(delta, player, torch, calm);
  }
  /**
   * Fan a list of {template, cells} placements out into InstancedMesh batches —
   * one batch per template mesh-part across all instances. Takes pre-built
   * templates and per-cell rotations.
   */
  private commitAtmosphereBatch(
    dungeon: DungeonData,
    placements: Array<{
      template: THREE.Group;
      cells: Array<{ cell: GridCell; rot: number; y: number; scaleY?: number }>;
    }>,
  ): void {
    if (placements.length === 0) return;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    type AtmosphereCell = { cell: GridCell; rot: number; y: number; scaleY?: number };
    const grouped = new Map<THREE.Group, AtmosphereCell[]>();
    for (const placement of placements) {
      const cells = grouped.get(placement.template) ?? [];
      cells.push(...placement.cells);
      grouped.set(placement.template, cells);
    }

    // PERF-35: one template per family, then split by spatial chunk so each
    // InstancedMesh has a local bounding sphere and frustum culling works.
    for (const [template, cells] of grouped) {
      if (cells.length === 0) continue;
      // Measure the assembled drop, including the hook or weight below the links.
      const drop = -new THREE.Box3().setFromObject(template).min.y;
      const maxScaleY = (this.wallHeight - 2.35) / Math.max(0.01, drop);
      const templateName = template.name;
      const family = template.userData.propFamily;
      const width = family === "oil-lantern" ? 1.38 : family === "hanging-chain" ? 1.12 : 0.93;
      if (family === "hanging-chain" || family === "iron-cage") {
        for (const { cell, y, scaleY } of cells) {
          const point = gridToWorld(dungeon, cell, this.tileSize);
          this.currentResidentFloor!.registerHangingIron({
            ...point,
            y: y - drop * Math.min(scaleY ?? 1, maxScaleY) * 0.5,
          });
        }
      }
      const batchKey = `${this.activeMood.id}:${templateName}`;
      let templateBatches = this.runtimeAtmosphereBatches.get(batchKey);
      if (!templateBatches) {
        templateBatches = createStaticPropTemplateBatches(template, {
          resourceCatalog: this.resourceCatalog,
          catalogKey: `atmosphere/v2:${encodeURIComponent(templateName)}`,
          materialKey: (material) => this.staticMaterialKey(material),
          resourceType: "atmosphere-static-prop-batch-geometry/v2",
        });
        for (const part of templateBatches) if (part.material === livery) pitIron(part.geometry);
        this.runtimeAtmosphereBatches.set(batchKey, templateBatches);
      }
      const byChunk = new Map<string, AtmosphereCell[]>();
      for (const entry of cells) {
        const key = spatialChunkKey(entry.cell);
        const list = byChunk.get(key) ?? [];
        list.push(entry);
        byChunk.set(key, list);
      }
      let instanceCount = 0;
      for (const [chunkKey, chunkCells] of byChunk) {
        if (chunkCells.length === 0) continue;
        instanceCount += chunkCells.length;
        for (const [partIndex, part] of templateBatches.entries()) {
          const material = Array.isArray(part.material)
            ? part.material.map((partMaterial) => this.litProp(partMaterial, false, "pendant"))
            : this.litProp(part.material, false, "pendant");
          const batch = new THREE.InstancedMesh(part.geometry, material, chunkCells.length);
          batch.name = `Atmosphere ${templateName} chunk ${chunkKey} batch ${partIndex + 1}`;
          if (part.material === livery) batch.userData.warmupVariant = "hanging-iron";
          batch.castShadow = part.castShadow;
          batch.receiveShadow = part.receiveShadow;
          chunkCells.forEach((cell, index) => {
            const p = gridToWorld(dungeon, cell.cell, this.tileSize);
            position.set(p.x, cell.y, p.z);
            euler.set(0, cell.rot, 0, "YXZ");
            quaternion.setFromEuler(euler);
            const length = cell.scaleY ?? 1;
            // Preserve the arch of a fork even at the shortest seat.
            const fall =
              family === "root-cluster"
                ? length + 0.62 * Math.max(0, 1 - length)
                : family === "oil-lantern"
                  ? 0.56 + 0.72 * length
                  : length;
            scale.set(width, Math.min(fall, maxScaleY), width);
            matrix.compose(position, quaternion, scale);
            batch.setMatrixAt(index, matrix);
          });
          this.currentResidentFloor!.fixedSceneEffects.hangings.register(batch);
          registerSkulls(this.currentResidentFloor!.root, batch);
          batch.instanceMatrix.needsUpdate = true;
          this.finalizeSpatialInstancedBatch(batch, chunkKey, "dressing");
          this.add(batch);
        }
      }
      this.stats.props += instanceCount;
    }
  }

  private addMarkers(
    dungeon: DungeonData,
    mood: DungeonMood,
    floorPlan?: ResidentDungeonFloorPlan,
  ): void {
    const entrance = gridToWorld(dungeon, dungeon.spawn, this.tileSize);
    const gateCell = floorPlan?.gate.cell ?? dungeon.exit;
    const exit = gridToWorld(dungeon, gateCell, this.tileSize);
    this.exitPosition.set(exit.x, 0, exit.z);

    const hatch = createEntryHatch(this.materials);
    hatch.root.position.set(entrance.x, this.wallHeight - 0.04, entrance.z);
    // The living vault has already healed over the drop.
    if (this.activeMood.id === "inferno") hatch.root.clear();
    this.handles.entryHatch = hatch;
    const molten = mood.id === "molten";
    const entranceLight = new THREE.PointLight(
      molten ? 0xffb576 : roomLight[mood.id].shaft,
      molten ? 17 : 11,
      9,
      2.4,
    );
    entranceLight.position.set(entrance.x, 2.85, entrance.z);
    entranceLight.userData.hatch = true;

    const gateVisual = createGate(
      mood.id,
      this.materials,
      this.surfaceMaterials.corridor.wall,
      dungeon.seedHash,
      hasLowerFloor(dungeon),
    );
    const gate = gateVisual.root;
    gate.position.set(exit.x, 0, exit.z);
    gate.rotation.y = gateApproach(dungeon).yaw;
    this.addSolidColliders(...gateMasonry(exit, gate.rotation.y, hasLowerFloor(dungeon)));
    gate.userData.catalogKey = floorPlan?.gate.catalogKey ?? "gate/v2:runtime";
    this.gateRoot = gate;
    for (const side of [-1, 1]) {
      this.queueStaticContactShadowPlacement({
        x: exit.x + side * 1.52 * Math.cos(gate.rotation.y),
        z: exit.z - side * 1.52 * Math.sin(gate.rotation.y),
        width: 1.3,
        depth: 1.3,
      });
    }

    const exitBeam = createVolumetricBeam(gateVisual.profile.beamColor, 1, 0.96, 0.083, {
      role: "ambient",
      topRadius: 0.39,
      blending: THREE.NormalBlending,
      fog: true,
      toneMapped: true,
    });
    exitBeam.position.set(exit.x, 0, exit.z);
    exitBeam.rotation.y = gate.rotation.y;
    exitBeam.scale.z = 0.12;
    exitBeam.visible = false;
    this.gateBeam = exitBeam;
    this.add(hatch.root, gate, exitBeam, entranceLight);
    this.stats.beams += 1;
  }

  private *addStaticObjectives(
    dungeon: DungeonData,
    keyPlacements: readonly KeyPlacement[],
    floorPlan: ResidentDungeonFloorPlan,
    heart: GridCell,
  ): Generator<void, () => void> {
    const runtime = this.requireCurrentResidentFloor("Static objective registration");
    const rankedRooms = dungeon.rooms
      .filter((room) => room.role === "room")
      .sort((left, right) => roomDistance(dungeon, left) - roomDistance(dungeon, right));
    // Shared editor/runtime placement keeps objective diamonds tied to the real rooms.
    const keyRooms = keyPlacements.map((placement) => placement.room);
    for (const placement of keyPlacements) {
      const { keyId } = placement;
      const keyVisual = createKey(keyId, this.materials, this.activeMood.id, {
        floorMap: this.surfaceMaterials.corridor.floor.map,
        detailMap:
          this.surfaceMaterials.corridor.wall.aoMap ?? this.surfaceMaterials.corridor.floor.aoMap,
        lightGrid: this.lightGrid,
      });
      keyVisual.root.userData.floorIndex = runtime.floorIndex;
      keyVisual.root.userData.catalogKey = `floor:${runtime.floorIndex}:key:${keyId}`;
      const p = gridToWorld(dungeon, placement.cell, this.tileSize);
      keyVisual.root.position.set(p.x + placement.offsetX, 0, p.z + placement.offsetZ);
      // Only the fixed stone blocks movement. The key and its beam leave with the pickup.
      keyVisual.plinth.updateWorldMatrix(true, false);
      const bounds = this.runtimeBoundsScratch.setFromObject(keyVisual.plinth);
      if (this.activeMood.id === "ancient") {
        fitAncientFootprint(bounds, "pedestal");
        bounds.translate(keyVisual.root.position);
      }
      this.registerSolidBounds(
        bounds,
        placement.cell,
        false,
        this.activeMood.id === "ancient" ? 1 : 1.42,
      );
      keyVisual.light.userData.keyLight = true;
      const pickup: StaticPickupActor = {
        floorIndex: runtime.floorIndex,
        id: `floor:${runtime.floorIndex}:key:${keyId}`,
        kind: "key",
        keyId,
        object: keyVisual.root,
        collected: false,
        collectTime: 0,
        collectOriginX: keyVisual.root.position.x,
        collectOriginY: 0,
        collectOriginZ: keyVisual.root.position.z,
        available: true,
        revealTime: 1,
        baseY: 0,
        baseScale: new THREE.Vector3(1, 1, 1),
        autoCollect: false,
        keySignal: keyVisual,
      };
      runtime.registerPickup(pickup);
      this.pickups.push(pickup);
      const beam = createVolumetricBeam(keyVisual.effectColor, 3.8, 0.5, 0.025, {
        signalStyle: "objective",
        topRadius: 0.1,
      });
      beam.position.set(
        keyVisual.root.position.x,
        this.wallHeight - 0.03,
        keyVisual.root.position.z,
      );
      beam.name = `${keyId} key beacon`;
      pickup.keySignal!.beam = beam;
      // Continuing at an open gate hides every key before WebGPU compiles
      // the scene. Include one body and beacon for the next floor in that
      // same pass. The warmup restores their visibility before drawing.
      if (hasLowerFloor(dungeon)) {
        keyVisual.keyAssembly.userData.warmupVariant = "key-body";
        beam.userData.warmupVariant = "key-beacon";
      }
      this.registerKeyBeam(beam);
      // PointLight stays parented to the pickup so its world position follows the key.
      this.add(keyVisual.root, beam);
      this.stats.beams += 1;
      yield;
    }

    const keyRoomSet = new Set(keyRooms);
    const occupancy = this.requireActiveFloorOccupancy("Static objectives");
    const selected = new FloorOccupancyOverlay(dungeon.width, dungeon.height);
    const excludedBits =
      FloorOccupancyBit.Object |
      FloorOccupancyBit.Solid |
      FloorOccupancyBit.WallDecoration |
      FloorOccupancyBit.Hazard |
      FloorOccupancyBit.Objective;
    const pickupExcluded: CellOccupancyQuery = {
      isOccupied: (x, y) => occupancy.hasAny(x, y, excludedBits) || selected.isOccupied(x, y),
    };
    // Power chests: two time-freeze + two wards + one annihilation pulse, spread along route
    // depth so pressure relief is not stacked in one wing of the map.
    const chestSeats = new ChestSeatPlanner({
      dungeon,
      isOccupied: (x, y) => pickupExcluded.isOccupied(x, y),
      interiorSeats: (room) => this.getRoomInteriorSeats(dungeon, room),
    });
    const placeChest = (
      rewardKind: ChestRewardKind,
      depthFraction: number,
      salt: number,
      stableId?: string,
    ): void => {
      const roomSeat = chestSeats.takeChestSeat(depthFraction, salt);
      // Every room is full: the reward lies on the floor. A curse stays behind a lid.
      if (!roomSeat && rewardKind.endsWith("-curse")) return;
      const seat = roomSeat ?? chestSeats.takeLooseSeat(depthFraction, salt);
      if (!seat) return;
      const { room, cell } = seat;
      selected.mark(cell.x, cell.y, FloorOccupancyBit.Objective);
      this.reserveObjectiveClearanceCell(cell);
      if (!roomSeat) {
        this.addFloorPickup(dungeon, cell, rewardKind, stableId);
        return;
      }
      this.addInteractiveChest(
        dungeon,
        cell,
        roomSeat.rotation ?? rotationToNearestDoor(dungeon, room.id, cell),
        rewardKind,
        stableId,
      );
    };

    const rewardSlots = [...floorPlan.rewards.slots];
    const hole = dungeon.hiddenRoom;
    const cacheSlots = hole ? rewardSlots.splice(-hole.chests.length) : [];
    // Curses need lids. Preserve the shotgun reveal before spilling support loot.
    if (rewardSlots.length > chestSeats.remainingCapacity) {
      const priority = (kind: ChestRewardKind) => {
        if (kind.endsWith("-curse")) return 2;
        return kind === "shotgun" ? 1 : 0;
      };
      rewardSlots.sort((a, b) => priority(b.kind) - priority(a.kind));
    }
    for (const slot of rewardSlots) {
      placeChest(slot.kind, slot.depthFraction, slot.salt, slot.id);
      yield;
    }

    // Rank-scaled free loot + health: harder biomes get more recoverability
    // while the shotgun is shared with the offense chest.
    const loot = floorPlan.rewards;
    const reward = loot.freePickups.find(
      (pickup) => pickup.source === "abandoned-heart" || pickup.source === "route-flask",
    )!;
    this.addFloorPickup(dungeon, heart, "resolve", reward.id, reward.source === "abandoned-heart");
    const healthRooms = rankedRooms.filter((room) => !keyRoomSet.has(room));
    for (const [index, depth] of loot.healthDepths.entries()) {
      placeChest("resolve", depth, 29, loot.healthChestIds[index]);
      yield;
    }

    const placeFloor = (
      kind: ChestRewardKind,
      cell: GridCell | undefined,
      plannedPickup?: ResidentDungeonFreePickupPlan,
    ): void => {
      if (!cell) return;
      if (pickupExcluded.isOccupied(cell.x, cell.y)) return;
      selected.mark(cell.x, cell.y, FloorOccupancyBit.Objective);
      this.reserveObjectiveClearanceCell(cell);
      this.addFloorPickup(dungeon, cell, kind, plannedPickup?.id);
    };

    // Phoenix first among free floor loot: claims a free corner far from spawn
    // so later flasks/powers cannot stack on the same cell.
    if (loot.placePhoenix) {
      const seat = selectPhoenixEggSeat(
        dungeon,
        healthRooms,
        pickupExcluded,
        dungeon.seedHash + 907,
      );
      placeFloor(
        "phoenix-egg",
        seat ?? undefined,
        loot.freePickups.find((pickup) => pickup.source === "phoenix"),
      );
    }

    yield;
    const corridorCells = collectCorridorPickupSeats(dungeon, pickupExcluded);
    const roomFreeCells: GridCell[] = [];
    for (const room of healthRooms) {
      for (const seat of this.getRoomInteriorSeats(dungeon, room)) {
        if (pickupExcluded.isOccupied(seat.x, seat.y) || isProtectedTraversalCell(dungeon, seat)) {
          continue;
        }
        roomFreeCells.push(seat);
      }
    }

    const shotgun = loot.freePickups.find((pickup) => pickup.source === "shotgun");
    if (shotgun && !loot.slots.some((slot) => slot.kind === "shotgun")) {
      // The armory seat was reserved before placing doors and loot.
      if (dungeon.shotgunSeat) {
        this.addFloorPickup(dungeon, dungeon.shotgunSeat, "shotgun", shotgun.id);
      } else {
        const [seat] = selectShotgunFloorSeats(dungeon, 1, pickupExcluded, roomFreeCells);
        placeFloor("shotgun", seat, shotgun);
      }
    }

    const corridorFlaskCells = pickSpreadSeats(
      corridorCells,
      loot.corridorFlasks,
      dungeon.seedHash + 401,
    );
    const corridorPickups = loot.freePickups.filter((pickup) => pickup.source === "corridor-flask");
    corridorFlaskCells.forEach((cell, index) =>
      placeFloor("resolve", cell, corridorPickups[index]),
    );

    yield;
    const remainingFlasks = Math.max(0, loot.freeFlasks - corridorFlaskCells.length);
    const roomFlaskCells = pickSpreadSeats(
      roomFreeCells.filter((cell) => !pickupExcluded.isOccupied(cell.x, cell.y)),
      remainingFlasks,
      dungeon.seedHash + 409,
    );
    const roomPickups = loot.freePickups.filter((pickup) => pickup.source === "room-flask");
    roomFlaskCells.forEach((cell, index) => placeFloor("resolve", cell, roomPickups[index]));

    yield;
    const freePowerDepths = spreadDepthFractions(loot.freePowers.length, 0.22, 0.6);
    const freePowerPickups = loot.freePickups.filter((pickup) => pickup.source === "free-power");
    loot.freePowers.forEach((kind: FloorFreePowerKind, index) => {
      const depth = freePowerDepths[index] ?? 0.4;
      // Prefer corridors for free powers so they read as route finds.
      const fromCorridor = pickSpreadSeats(
        corridorCells.filter((cell) => !pickupExcluded.isOccupied(cell.x, cell.y)),
        1,
        dungeon.seedHash + 420 + index * 13,
      )[0];
      if (fromCorridor) {
        placeFloor(kind, fromCorridor, freePowerPickups[index]);
        return;
      }
      const room = healthRooms[Math.floor(healthRooms.length * depth)] ?? healthRooms[0] ?? null;
      if (!room) return;
      const seat = pickSpreadSeats(
        this.getRoomInteriorSeats(dungeon, room).filter(
          (cell) =>
            !pickupExcluded.isOccupied(cell.x, cell.y) && !isProtectedTraversalCell(dungeon, cell),
        ),
        1,
        dungeon.seedHash + room.id * 51 + index,
      )[0];
      placeFloor(kind, seat, freePowerPickups[index]);
    });
    // Loose supplies float above otherwise empty cells. Reserving clearance here
    // would change seeded dressing and subsequent enemy positions.
    return () => {
      stockChests(
        dungeon.seed,
        runtime.chests,
        loot.freePickups.filter((p) => p.kind === "shell-box").map((p) => p.id),
        () => ancientItemModel("shell-box"),
        (box) => {
          runtime.registerPickup(box);
          this.pickups.push(box);
          this.add(box.object);
          this.stats.props++;
        },
      );
      // Stock the ordinary chests and shells independently of the cache.
      if (hole) {
        const yaw = Math.atan2(-hole.dx, -hole.dy);
        cacheSlots.forEach((s, i) =>
          this.addInteractiveChest(
            dungeon,
            hole.chests[i]!,
            yaw + (i ? -0.28 : 0.28),
            s.kind,
            s.id,
          ),
        );
        loot.freePickups
          .filter((p) => p.source === "cache")
          .forEach((s, i) => this.addFloorPickup(dungeon, hole.shells[i]!, s.kind, s.id));
      }
      const supplies = loot.freePickups.filter((p) => p.source === "supply" && p.kind === "shell");
      if (supplies.length) {
        const seats = pickSpreadSeats(
          [...corridorCells, ...roomFreeCells].filter((c) => !pickupExcluded.isOccupied(c.x, c.y)),
          supplies.length,
          dungeon.seedHash + 817,
        );
        supplies.forEach((s, i) => {
          const cell = seats[i];
          if (cell) this.addFloorPickup(dungeon, cell, s.kind, s.id);
        });
      }
      const fireSupplies = loot.freePickups.filter(
        (p) => p.source === "fire-supply" && p.kind === "fire-shell",
      );
      if (fireSupplies.length) {
        const usedKeys = new Set(
          this.pickups
            .filter((p) => p.floorIndex === runtime.floorIndex)
            .map((p) => {
              const c = worldToGrid(dungeon, p.object.position, this.tileSize);
              return `${c.x},${c.y}`;
            }),
        );
        const fireSeats = pickSpreadSeats(
          [...corridorCells, ...roomFreeCells].filter(
            (c) => !pickupExcluded.isOccupied(c.x, c.y) && !usedKeys.has(`${c.x},${c.y}`),
          ),
          fireSupplies.length,
          dungeon.seedHash + 947,
        );
        fireSupplies.forEach((s, i) => {
          const cell = fireSeats[i];
          if (cell) this.addFloorPickup(dungeon, cell, s.kind, s.id);
        });
      }
    };
  }

  legacyMap?: LegacyMap;
  private pendingPhoenixArmed = false;

  /** When true, the next build skips spawning a phoenix egg (player already armed). */
  setPhoenixArmedForNextBuild(armed: boolean): void {
    this.pendingPhoenixArmed = armed === true;
  }

  private sanitizeRuntimeRewardTemplate(template: THREE.Object3D): void {
    template.traverse((object) => {
      const runtimeUserData: Record<string, unknown> = {};
      for (const key of [
        "pickupKind",
        "flatPickup",
        "vfxOnly",
        "componentId",
        "closedProfile",
      ] as const) {
        const value = object.userData[key];
        if (typeof value === "string" || typeof value === "boolean") runtimeUserData[key] = value;
      }
      object.userData = runtimeUserData;
    });
  }

  private cloneRuntimeRewardTemplate(template: THREE.Object3D): THREE.Object3D {
    const clone = template.clone(true);
    // Geometry and materials stay shared with the resident template until a
    // mutable opacity/glow path calls the explicit pickup COW seam.
    markPickupMaterialsShared(clone);
    return clone;
  }

  private createRewardObject(rewardKind: ChestRewardKind): THREE.Object3D {
    return this.cloneRuntimeRewardTemplate(this.rewardTemplate(rewardKind));
  }

  // The HUD borrows the pristine geometry and finishes, even if a saved
  // power is still active on a floor without this particular drop.
  rewardTemplate(rewardKind: ChestRewardKind): THREE.Object3D {
    const sculpted =
      isAncientItem(rewardKind) && (rewardKind !== "resolve" || this.activeMood.id === "ancient");
    const key = this.activeMood.id === "ancient" ? "ancient:" + rewardKind : rewardKind;
    let template = this.runtimeRewardTemplates.get(key);
    if (!template) {
      if (sculpted) {
        const model = ancientItemModel(rewardKind);
        if (this.activeMood.id !== "ancient") addRelicSignal(model, rewardKind);
        template = model;
      } else if (rewardKind === "luminous-ward") template = createSunMedallion();
      else if (rewardKind === "shotgun") template = createShotgunPickup(this.materials);
      else if (isCurseRewardKind(rewardKind))
        template = createCurseVessel(this.materials, rewardKind);
      else template = createResolveFlask(this.materials);
      if (!sculpted) this.detachRewardTemplateMaterials(template);
      preparePickupOpacity(template);
      this.catalogRewardTemplateGeometries(rewardKind, template);
      this.sanitizeRuntimeRewardTemplate(template);
      markPickupMaterialsShared(template);
      this.runtimeRewardTemplates.set(key, template);
    }
    return template;
  }

  /** Keep reward templates isolated from the world material palette once. */
  private detachRewardTemplateMaterials(template: THREE.Object3D): void {
    template.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const clone = (material: THREE.Material): THREE.Material => {
        // Tagged materials own runtime textures through a non-enumerable
        // lifecycle seam. Three.js material.clone() does not copy that tag,
        // so cloning here would orphan those textures from the disposer. Retain the explicit owner.
        if (hasTaggedOwnedMaterialTextures(material)) return material;
        const owned =
          material instanceof THREE.MeshStandardMaterial && material.type === "MeshStandardMaterial"
            ? new CloseLightMaterial().copy(material)
            : material.clone();
        owned.userData.sharedDungeonMaterial = false;
        owned.userData.pickupSharedTemplate = false;
        return owned;
      };
      object.material = Array.isArray(object.material)
        ? object.material.map(clone)
        : clone(object.material);
    });
  }

  /** Catalog immutable reward geometry; runtime clones detach materials on write. */
  private catalogRewardTemplateGeometries(
    rewardKind: ChestRewardKind,
    template: THREE.Object3D,
  ): void {
    const seen = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    let meshIndex = 0;
    template.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const generated = object.geometry;
      const existing = seen.get(generated);
      if (existing) {
        object.geometry = existing;
        return;
      }
      const key = [
        "pickup/v2",
        encodeURIComponent(rewardKind),
        "part",
        meshIndex,
        encodeURIComponent(object.name || "mesh"),
      ].join(":");
      meshIndex += 1;
      const borrowed = this.resourceCatalog.borrowGeometry(
        key,
        () => generated,
        "pickup-reward-geometry/v2",
      );
      if (borrowed !== generated) generated.dispose();
      seen.set(generated, borrowed);
      object.geometry = borrowed;
    });
  }

  private rewardScaleForKind(rewardKind: ChestRewardKind): number {
    if (rewardKind === "shotgun") return 1.08 / 2.6904;
    if (rewardKind === "luminous-ward") return 0.48 / 1.48;
    if (rewardKind === "resolve" && this.activeMood.id !== "ancient") return 0.32 / 0.994;
    if (isAncientItem(rewardKind)) return 1;
    return 0.32 / 1.071;
  }

  private attachRewardSignals(
    reward: StaticPickupActor,
    rewardKind: ChestRewardKind,
    item: THREE.Object3D,
  ): void {
    const pickupLight = (name: string) => {
      const light = item.getObjectByName(name);
      if (!(light instanceof THREE.PointLight)) return;
      if (!reward.available) light.intensity = 0;
      return light;
    };
    if (rewardKind === "time-freeze") {
      const light = pickupLight("Time freeze pickup light");
      if (!light) return;
      if (reward.available) light.intensity = light.intensity || TIME_FREEZE_PICKUP_LIGHT_INTENSITY;
      reward.timeFreezeSignal = {
        light,
        baseIntensity: TIME_FREEZE_PICKUP_LIGHT_INTENSITY,
      };
    } else if (rewardKind === "luminous-ward") {
      const light = pickupLight("Sun pickup light");
      if (!light) return;
      reward.luminousWardSignal = {
        light,
        glow: item.getObjectByName("Sun glint") as THREE.Mesh,
        baseIntensity: LUMINOUS_WARD_PICKUP_LIGHT_INTENSITY,
        baseGlowOpacity: LUMINOUS_WARD_PICKUP_GLOW_OPACITY,
      };
    } else if (rewardKind === "annihilation-pulse") {
      const light = pickupLight("Annihilation pulse pickup light");
      if (!light) return;
      reward.annihilationPulseSignal = {
        light,
        glow: item.getObjectByName("Annihilation pulse pickup halo") as THREE.Mesh,
        baseIntensity: ANNIHILATION_PULSE_PICKUP_LIGHT_INTENSITY,
        baseGlowOpacity: ANNIHILATION_PULSE_PICKUP_GLOW_OPACITY,
      };
    } else if (rewardKind === "cull-brand") {
      const light = pickupLight("Cull brand pickup light");
      if (!light) return;
      reward.cullBrandSignal = {
        light,
        glow: item.getObjectByName("Cull brand halo") as THREE.Mesh,
        baseIntensity: CULL_BRAND_PICKUP_LIGHT_INTENSITY,
        baseGlowOpacity: CULL_BRAND_PICKUP_GLOW_OPACITY,
      };
    } else if (rewardKind === "shotgun") {
      const light = pickupLight("Shotgun pickup light");
      if (!light) return;
      reward.shotgunSignal = {
        light,
        glow: item.getObjectByName("Shotgun pickup halo") as THREE.Mesh,
        baseIntensity: SHOTGUN_PICKUP_LIGHT_INTENSITY,
        baseGlowOpacity: SHOTGUN_PICKUP_GLOW_OPACITY,
      };
    } else if (rewardKind === "phoenix-egg") {
      const light = pickupLight("Phoenix egg pickup light");
      if (!light) return;
      reward.phoenixEggSignal = {
        light,
        glow: item.getObjectByName("Phoenix egg halo") as THREE.Mesh,
        baseIntensity: PHOENIX_EGG_PICKUP_LIGHT_INTENSITY,
        baseGlowOpacity: PHOENIX_EGG_PICKUP_GLOW_OPACITY,
      };
    }
  }

  /** Floor-spawned pickup (no chest lid); collection is proximity-based. */
  private addFloorPickup(
    dungeon: DungeonData,
    cell: GridCell,
    rewardKind: ChestRewardKind | Supply,
    stableId?: string,
    abandonedHeart = false,
  ): void {
    const runtime = this.requireCurrentResidentFloor("Floor pickup registration");
    const world = gridToWorld(dungeon, cell, this.tileSize);
    const item = abandonedHeart
      ? abandonedHeartModel()
      : isSupply(rewardKind)
        ? supplyModel(rewardKind)
        : this.createRewardObject(rewardKind);
    if (rewardKind === "fire-shell") addFireShellSignal(item);
    preparePickupOpacity(item);
    item.name = `${rewardKind} floor pickup ${cell.x},${cell.y}`;
    item.userData.floorIndex = runtime.floorIndex;
    if (stableId) item.userData.catalogKey = stableId;
    const rewardScale = abandonedHeart
      ? 1.65
      : isSupply(rewardKind)
        ? 1
        : this.rewardScaleForKind(rewardKind);
    const baseScale = new THREE.Vector3(rewardScale, rewardScale, rewardScale);
    // The shotgun stand extends down from the pickup origin.
    const baseY = abandonedHeart
      ? 0.86
      : rewardKind === "shotgun"
        ? 0.955 * rewardScale
        : rewardKind === "resolve"
          ? 0.42
          : 0.48;
    item.position.set(world.x, baseY, world.z);
    item.scale.copy(baseScale);
    const collected = abandonedHeart && this.legacyMap === "heart-taken";
    setPickupDormant(item, collected);
    const reward: StaticPickupActor = {
      floorIndex: runtime.floorIndex,
      abandonedHeart,
      id: stableId ?? `${dungeon.seedHash}:floor:${runtime.floorIndex}:pickup:${cell.x},${cell.y}`,
      kind: rewardKind,
      object: item,
      collected,
      collectTime: 0,
      collectOriginX: world.x,
      collectOriginY: baseY,
      collectOriginZ: world.z,
      available: true,
      revealTime: 1,
      baseY,
      baseScale,
      // Loose map loot must be collected by walking over it.  `autoCollect`
      // is reserved for a chest reward after its explicit reveal; leaving it
      // enabled here makes DungeonWorld accept any horizontal distance and
      // pulls every free pickup to the player on the first frame.
      autoCollect: false,
    };
    if (!isSupply(rewardKind)) this.attachRewardSignals(reward, rewardKind, item);
    else if (rewardKind === "fire-shell") {
      const light = item.getObjectByName("Fire shell pickup light");
      const glow = item.getObjectByName("Fire shell halo");
      if (light instanceof THREE.PointLight && glow instanceof THREE.Mesh) {
        reward.fireShellSignal = {
          light,
          glow,
          baseIntensity: FIRE_SHELL_PICKUP_LIGHT_INTENSITY,
          baseGlowOpacity: FIRE_SHELL_PICKUP_GLOW_OPACITY,
        };
        light.intensity = FIRE_SHELL_PICKUP_LIGHT_INTENSITY * 0.85;
      }
    }
    // Floor free powers keep lights live; flasks stay unlit for budget.
    if (reward.timeFreezeSignal) {
      reward.timeFreezeSignal.light.intensity = reward.timeFreezeSignal.baseIntensity * 0.85;
    }
    if (reward.luminousWardSignal) {
      reward.luminousWardSignal.light.intensity = reward.luminousWardSignal.baseIntensity * 0.75;
    }
    if (reward.phoenixEggSignal) {
      reward.phoenixEggSignal.light.intensity = reward.phoenixEggSignal.baseIntensity * 0.9;
    }
    if (reward.shotgunSignal) {
      reward.shotgunSignal.light.intensity = reward.shotgunSignal.baseIntensity * 0.85;
    }
    runtime.registerPickup(reward);
    this.pickups.push(reward);
    this.add(item);
    this.stats.props += 1;
  }

  // STATIC_SCENE_METHODS
}

const BIOME_WALL_DECAL_OFFSET = 0.026;

type DungeonWallSeat = ReturnType<typeof collectRoomWallSeats>[number];

function pickSeparatedWallSeats<T extends DungeonWallSeat>(
  seats: readonly T[],
  count: number,
  seedSalt: number,
): T[] {
  if (seats.length === 0 || count <= 0) return [];
  const ordered = pickSpreadSeats(seats, seats.length, seedSalt);
  const picked: T[] = [];
  for (const seat of ordered) {
    if (picked.length >= count) break;
    const separated = picked.every(
      (other) => Math.hypot(seat.cell.x - other.cell.x, seat.cell.y - other.cell.y) >= 1.15,
    );
    if (separated) picked.push(seat);
  }
  return picked;
}

function roomDistance(dungeon: DungeonData, room: DungeonRoom): number {
  return dungeon.distances[room.center.y * dungeon.width + room.center.x] ?? -1;
}

export function chestRewardAutoActivates(kind: ChestRewardKind): boolean {
  // Phoenix arms a charge without firing; still auto-collects on contact.
  return kind !== "resolve";
}

function isCurseRewardKind(
  kind: ChestRewardKind,
): kind is
  | "swarm-curse"
  | "slow-curse"
  | "frenzy-curse"
  | "gloom-curse"
  | "mirror-curse"
  | "spin-curse" {
  return (
    kind === "swarm-curse" ||
    kind === "slow-curse" ||
    kind === "frenzy-curse" ||
    kind === "gloom-curse" ||
    kind === "mirror-curse" ||
    kind === "spin-curse"
  );
}

function deterministicLosAge(phase: number): number {
  const noise = Math.sin(phase * 12.9898) * 43758.5453;
  return (noise - Math.floor(noise)) * 0.12;
}
