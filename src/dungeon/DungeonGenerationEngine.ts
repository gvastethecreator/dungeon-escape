import { hashSeed } from "../core/random";
import { resolveDungeonMood } from "../systems/DungeonMood";
import { parseBiomeId } from "../systems/BiomeIdentity";
import type { DungeonParams } from "../domain/core";
import { generateDungeon } from "./generateDungeon";
import {
  createDungeonFloorCampaign,
  createPendingDungeonFloorCampaign,
  type DungeonFloorCampaign,
} from "./generateDungeonFloors";
import type { DungeonData, DungeonOptions } from "./types";

export interface DungeonGenerationRequest {
  seed: string;
  params: Readonly<DungeonParams>;
  floorCount?: number;
  activeFloor?: number;
  initialFloor?: DungeonData;
}

export interface DungeonGenerationResult {
  dungeon: DungeonData;
  floorSet: DungeonFloorCampaign | null;
  options: DungeonOptions;
}

/** Convert the product settings into the smaller topology-generator contract. */
export function dungeonOptionsFromParams(params: Readonly<DungeonParams>): DungeonOptions {
  const biome = parseBiomeId(params.profile.replace(/^biome-/, ""));
  return {
    ...(biome ? { biome } : {}),
    roomTarget: params.roomTarget,
    decorDensity: params.decorDensity / 100,
    extraConnectionRate: params.loopRate / 100,
    width: params.mapWidth,
    height: params.mapHeight,
    minRoomSize: params.minRoomSize,
    maxRoomSize: params.maxRoomSize,
    corridorRadius: params.corridorRadius,
    roomPadding: params.roomPadding,
  };
}

function generationOptions(request: DungeonGenerationRequest, seed: string): DungeonOptions {
  const options = dungeonOptionsFromParams(request.params);
  options.biome ??=
    request.initialFloor?.options.biome ??
    resolveDungeonMood({ seedHash: hashSeed(seed) }, request.params.profile).id;
  return options;
}

function resolveGenerationSeed(request: DungeonGenerationRequest): string {
  return request.seed.trim() || "BLACK-FLAG";
}

function resolveRequestedFloorCount(request: DungeonGenerationRequest): number {
  return Number.isFinite(request.floorCount) ? Math.max(1, Math.trunc(request.floorCount!)) : 1;
}

function selectGeneratedFloor(
  floorSet: DungeonFloorCampaign,
  request: DungeonGenerationRequest,
): DungeonData {
  const requestedActiveFloor = Number.isFinite(request.activeFloor)
    ? Math.max(0, Math.trunc(request.activeFloor!))
    : 0;
  const activeFloor = Math.min(floorSet.count - 1, requestedActiveFloor);
  const dungeon = floorSet.floor(activeFloor);
  if (!dungeon) throw new Error(`Dungeon floor ${activeFloor + 1} was not generated.`);
  return dungeon;
}

/**
 * Pure generation boundary. It does not read DOM state or call editor code.
 * Multi-floor requests materialize the complete resident stack before return.
 */
export function generateDungeonBuild(request: DungeonGenerationRequest): DungeonGenerationResult {
  const seed = resolveGenerationSeed(request);
  const options = generationOptions(request, seed);
  const requestedFloorCount = resolveRequestedFloorCount(request);

  if (requestedFloorCount === 1) {
    return {
      dungeon: request.initialFloor ?? generateDungeon(seed, options),
      floorSet: null,
      options,
    };
  }

  const floorSet = createDungeonFloorCampaign(
    seed,
    options,
    requestedFloorCount,
    request.initialFloor,
  );
  return { dungeon: selectGeneratedFloor(floorSet, request), floorSet, options };
}

/**
 * Same as `generateDungeonBuild`, yielding after each campaign floor so the
 * host can keep a load cover alive. Still DOM-free: the host supplies yield.
 */
export async function generateDungeonBuildWithYield(
  request: DungeonGenerationRequest,
  yieldToMain: () => Promise<void>,
): Promise<DungeonGenerationResult> {
  const seed = resolveGenerationSeed(request);
  const options = generationOptions(request, seed);
  const requestedFloorCount = resolveRequestedFloorCount(request);

  if (requestedFloorCount === 1) {
    await yieldToMain();
    const dungeon = request.initialFloor ?? generateDungeon(seed, options);
    await yieldToMain();
    return { dungeon, floorSet: null, options };
  }

  const floorSet = createPendingDungeonFloorCampaign(
    seed,
    options,
    requestedFloorCount,
    request.initialFloor,
  );
  await floorSet.materializeWithYield(yieldToMain);
  return { dungeon: selectGeneratedFloor(floorSet, request), floorSet, options };
}
