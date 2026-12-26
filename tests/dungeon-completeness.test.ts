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
  return keys;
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
        const keys = checkObjectives(opening);
        if (biomeId !== "ancient") {
          // Preserve the choice to cut through the map instead of taking four outer corners.
          const xs = opening.rooms.map((room) => room.center.x);
          const ys = opening.rooms.map((room) => room.center.y);
          const corners = keys.filter(
            ({ cell: { x, y } }) =>
              (x === Math.min(...xs) || x === Math.max(...xs)) &&
              (y === Math.min(...ys) || y === Math.max(...ys)),
          );
          expect(corners.length).toBeLessThan(4);
        }
        expect(opening.rooms.length).toBe(params.roomTarget);
        const { spawn, exit } = opening;
        const dx = Math.abs(exit.x - spawn.x);
        const dy = Math.abs(exit.y - spawn.y);
        expect(dx * dy).toBe(0);
        expect(opening.stats.exitDistance).toBe(dx + dy);
        expect(opening.stats.loopCount).toBeGreaterThan(0);
        const silhouettes = opening.rooms.map(({ x, y, width, height }) =>
          opening.grid
            .slice(y, y + height)
            .map((row) => row.slice(x, x + width).join(""))
            .join("/"),
        );
        const neighbors = opening.rooms.map(() => new Set<number>());
        for (const edge of opening.edges) {
          const a = opening.rooms[edge.left]!;
          const b = opening.rooms[edge.right]!;
          const span = Math.abs(a.center.x - b.center.x) + Math.abs(a.center.y - b.center.y);
          const size = a.center.y === b.center.y ? a.width + b.width : a.height + b.height;
          expect(span - size / 2).toBeGreaterThanOrEqual(3);
          if (biomeId !== "ancient") expect(silhouettes[a.id]).not.toBe(silhouettes[b.id]);
          neighbors[a.id]!.add(b.id);
          neighbors[b.id]!.add(a.id);
        }
        for (const adjacent of neighbors) expect(adjacent.size).toBeGreaterThanOrEqual(2);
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
