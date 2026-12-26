import { describe, expect, test } from "bun:test";

import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { generateDungeon, isExitReachable } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import {
  hasValidKeyPlacementContract,
  hasValidGatePlacementContract,
  selectKeyPlacements,
} from "../src/world/KeyPlacement";

function checkObjectives(dungeon: DungeonData) {
  expect(isExitReachable(dungeon)).toBe(true);
  expect(dungeon.stats.reachableFloorCount).toBeGreaterThanOrEqual(6);
  expect(hasValidGatePlacementContract(dungeon)).toBe(true);
  const keys = selectKeyPlacements(dungeon);
  expect(hasValidKeyPlacementContract(dungeon, keys)).toBe(true);
  expect(keys).toHaveLength(4);
}

describe("dungeon play completeness", () => {
  test("campaign biomes always produce completable layouts", () => {
    for (const biomeId of listBiomeIds()) {
      const params = biomeCampaignParams(biomeId);
      for (let index = 0; index < 8; index += 1) {
        const dungeon = generateDungeon(`COMPLETE-${biomeId}-${index}`, {
          roomTarget: params.roomTarget,
          extraConnectionRate: params.loopRate / 100,
          width: params.mapWidth,
          height: params.mapHeight,
          minRoomSize: params.minRoomSize,
          maxRoomSize: params.maxRoomSize,
          corridorRadius: params.corridorRadius,
          roomPadding: params.roomPadding,
        });
        checkObjectives(dungeon);
        expect(dungeon.seed).toBe(`COMPLETE-${biomeId}-${index}`);
        const { dungeon: opening } = generateDungeonBuild({ seed: dungeon.seed, params });
        checkObjectives(opening);
        expect(opening.rooms.length).toBe(params.roomTarget);
        const { spawn, exit } = opening;
        const dx = Math.abs(exit.x - spawn.x);
        const dy = Math.abs(exit.y - spawn.y);
        expect(dx * dy).toBe(0);
        expect(opening.stats.exitDistance).toBe(dx + dy);
        expect(opening.stats.loopCount).toBeGreaterThan(0);
        const degree = new Map<number, number>();
        for (const edge of opening.edges) {
          const a = opening.rooms[edge.left]!;
          const b = opening.rooms[edge.right]!;
          const span = Math.abs(a.center.x - b.center.x) + Math.abs(a.center.y - b.center.y);
          expect(span - (a.width + b.width) / 2).toBeGreaterThanOrEqual(3);
          for (const id of [edge.left, edge.right]) degree.set(id, (degree.get(id) ?? 0) + 1);
        }
        for (const room of opening.rooms) expect(degree.get(room.id)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  test("tight maps keep all objectives reachable", () => {
    for (let index = 0; index < 20; index += 1) {
      const dungeon = generateDungeon(`TIGHT-${index}`, {
        roomTarget: 8,
        minRoomSize: 3,
        maxRoomSize: 5,
        width: 41,
        height: 41,
        roomPadding: 1,
        corridorRadius: 0,
      });
      checkObjectives(dungeon);
    }
  });
});
