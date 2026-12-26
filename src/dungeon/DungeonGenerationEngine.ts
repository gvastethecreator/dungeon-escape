import { hashSeed } from "../core/random";
import { resolveDungeonMood } from "../systems/DungeonMood";
import { parseBiomeId } from "../systems/BiomeIdentity";
import type { DungeonParams } from "../domain/core";
import { generateDungeon } from "./generateDungeon";
import { MAX_DUNGEON_FLOORS } from "./generateDungeonFloors";
import type { DungeonData, DungeonOptions } from "./types";

export interface DungeonGenerationRequest {
  seed: string;
  params: Readonly<DungeonParams>;
  floorCount?: number;
  activeFloor?: number;
}

export interface DungeonGenerationResult {
  dungeon: DungeonData;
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
  options.biome ??= resolveDungeonMood({ seedHash: hashSeed(seed) }, request.params.profile).id;
  return options;
}

function resolveGenerationSeed(request: DungeonGenerationRequest): string {
  return request.seed.trim() || "BLACK-FLAG";
}

/** Generate exactly the map being entered. Campaign indices never move the world vertically. */
export function generateDungeonBuild(request: DungeonGenerationRequest): DungeonGenerationResult {
  const rootSeed = resolveGenerationSeed(request);
  const options = generationOptions(request, rootSeed);
  const count = Number.isFinite(request.floorCount)
    ? Math.min(MAX_DUNGEON_FLOORS, Math.max(1, Math.trunc(request.floorCount!)))
    : 1;
  const index = Number.isFinite(request.activeFloor)
    ? Math.min(count - 1, Math.max(0, Math.trunc(request.activeFloor!)))
    : 0;
  const seed = index === 0 ? rootSeed : `${rootSeed}:F${index + 1}`;
  const dungeon = generateDungeon(seed, options);
  if (count > 1) {
    dungeon.floor = { index, number: index + 1, count, rootSeed };
    dungeon.topologySignature += `:floor=${index + 1}/${count}`;
  }
  return { dungeon, options };
}

export async function generateDungeonBuildWithYield(
  request: DungeonGenerationRequest,
  yieldToMain: () => Promise<void>,
): Promise<DungeonGenerationResult> {
  await yieldToMain();
  const result = generateDungeonBuild(request);
  await yieldToMain();
  return result;
}
