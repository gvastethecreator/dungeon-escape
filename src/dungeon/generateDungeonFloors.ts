import { generateDungeon } from "./generateDungeon";
import type {
  DungeonData,
  DungeonFloorMetadata,
  DungeonOptions,
} from "./types";

/** Campaign sequence ceiling; each entry is an independent escape map. */
export const MAX_DUNGEON_FLOORS = 4;

export interface DungeonFloorSet {
  rootSeed: string;
  floors: DungeonData[];
  signature: string;
}

export type DungeonGenerator = (seed?: string, options?: DungeonOptions) => DungeonData;

/**
 * Campaign floor sequence. Floors are materialized deterministically on first
 * access; gates move the run forward instead of walkable stair shafts.
 */
export class DungeonFloorCampaign {
  readonly rootSeed: string;
  readonly count: number;
  private readonly cache = new Map<number, DungeonData>();
  private materialized = false;
  private readonly initialFloor: DungeonData | undefined;

  constructor(
    seed = "BLACK-FLAG",
    private readonly options: DungeonOptions = {},
    requestedFloorCount = 1,
    private readonly generator: DungeonGenerator = generateDungeon,
    initialFloor?: DungeonData,
  ) {
    this.rootSeed = seed.trim() || "BLACK-FLAG";
    this.count = clampFloorCount(requestedFloorCount);
    if (initialFloor) {
      if (this.count === 1) {
        this.cache.set(0, withFloorMetadata(initialFloor, this.rootSeed, 0, 1));
        this.materialized = true;
      } else {
        this.initialFloor = initialFloor;
      }
    }
  }

  floor(index: number): DungeonData | null {
    const safeIndex = Math.trunc(index);
    if (safeIndex < 0 || safeIndex >= this.count) return null;
    this.ensureMaterialized();
    return this.cache.get(safeIndex) ?? null;
  }

  get cachedFloorCount(): number {
    return this.cache.size;
  }

  /** All floors of the stack in order. */
  allFloors(): DungeonData[] {
    this.ensureMaterialized();
    return Array.from({ length: this.count }, (_, index) => this.cache.get(index)!);
  }

  /** Generate and link the complete resident stack before Play can use it. */
  materialize(): this {
    this.ensureMaterialized();
    return this;
  }

  /**
   * Same as `materialize`, but yields after each floor so a load cover can
   * keep painting instead of blocking the tab on a four-floor campaign.
   */
  async materializeWithYield(yieldToMain: () => Promise<void>): Promise<this> {
    if (this.materialized) return this;
    const raw: DungeonData[] = [];
    for (let index = 0; index < this.count; index += 1) {
      raw.push(this.buildRawFloor(index));
      await yieldToMain();
    }
    this.linkAndCacheFloors(raw);
    await yieldToMain();
    return this;
  }

  private ensureMaterialized(): void {
    if (this.materialized) return;
    const raw = Array.from({ length: this.count }, (_, index) => this.buildRawFloor(index));
    this.linkAndCacheFloors(raw);
  }

  private buildRawFloor(index: number): DungeonData {
    const floorSeed = index === 0 ? this.rootSeed : `${this.rootSeed}:F${index + 1}`;
    return index === 0 && this.initialFloor
      ? cloneDungeonGrid(this.initialFloor)
      : this.generator(floorSeed, this.options);
  }

  private linkAndCacheFloors(raw: DungeonData[]): void {
    if (this.materialized) return;
    raw.forEach((dungeon, index) => {
      this.cache.set(index, withFloorMetadata(dungeon, this.rootSeed, index, this.count));
    });
    this.materialized = true;
  }
}

export function createDungeonFloorCampaign(
  seed = "BLACK-FLAG",
  options: DungeonOptions = {},
  requestedFloorCount = 1,
  initialFloor?: DungeonData,
): DungeonFloorCampaign {
  return new DungeonFloorCampaign(
    seed,
    options,
    requestedFloorCount,
    generateDungeon,
    initialFloor,
  ).materialize();
}

/** Pending campaign owner. Call `materializeWithYield` before Play uses the stack. */
export function createPendingDungeonFloorCampaign(
  seed = "BLACK-FLAG",
  options: DungeonOptions = {},
  requestedFloorCount = 1,
  initialFloor?: DungeonData,
): DungeonFloorCampaign {
  return new DungeonFloorCampaign(
    seed,
    options,
    requestedFloorCount,
    generateDungeon,
    initialFloor,
  );
}

function clampFloorCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_DUNGEON_FLOORS, Math.max(1, Math.floor(value)));
}

function cloneDungeonGrid(dungeon: DungeonData): DungeonData {
  return {
    ...dungeon,
    ...(dungeon.topology
      ? { topology: { ...dungeon.topology, corridors: dungeon.topology.corridors.slice() } }
      : {}),
    grid: dungeon.grid.map((row) => new Uint8Array(row)),
    rooms: dungeon.rooms.map((room) => ({
      ...room,
      center: { ...room.center },
    })),
    edges: dungeon.edges.map((edge) => ({ ...edge })),
    spawn: { ...dungeon.spawn },
    exit: { ...dungeon.exit },
    distances: new Int32Array(dungeon.distances),
  };
}

function withFloorMetadata(
  dungeon: DungeonData,
  rootSeed: string,
  index: number,
  count: number,
): DungeonData {
  const floor: DungeonFloorMetadata = {
    index,
    number: index + 1,
    count,
    rootSeed,
  };
  return {
    ...dungeon,
    floor,
    topologySignature: `${dungeon.topologySignature}:floor=${index + 1}/${count}`,
  };
}

/**
 * Materialize a deterministic sequence of independent escape maps.
 */
export function generateDungeonFloorSet(
  seed = "BLACK-FLAG",
  options: DungeonOptions = {},
  requestedFloorCount = 1,
): DungeonFloorSet {
  const campaign = createDungeonFloorCampaign(seed, options, requestedFloorCount);
  const floors = campaign.allFloors();
  return {
    rootSeed: campaign.rootSeed,
    floors,
    signature: floors.map((floor) => floor.topologySignature).join("||"),
  };
}
